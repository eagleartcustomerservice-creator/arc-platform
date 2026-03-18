import { randomUUID } from 'crypto';

/**
 * Event Emitter Service
 *
 * Emits domain events to the event spine for analytics, audit trails, and ML training.
 * Events are append-only and never modified.
 */

export interface DomainEvent {
  event_id: string;
  event_type: string;
  event_version: string;
  occurred_at: string;
  ingested_at?: string;
  aggregate_type: string;
  aggregate_id: string;
  actor_id?: string;
  actor_type?: 'person' | 'system' | 'integration';
  event_data: Record<string, any>;
  correlation_id?: string;
  causation_id?: string;
  metadata?: Record<string, any>;
  partition_key: string;
}

export class EventEmitter {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Emit a domain event
   */
  async emit(
    eventType: string,
    aggregateType: string,
    aggregateId: string,
    eventData: Record<string, any>,
    options: {
      actorId?: string;
      actorType?: 'person' | 'system' | 'integration';
      correlationId?: string;
      causationId?: string;
      metadata?: Record<string, any>;
    } = {},
  ): Promise<string> {
    const eventId = randomUUID();
    const occurredAt = new Date().toISOString();
    const partitionKey = occurredAt.split('T')[0]; // YYYY-MM-DD

    const event: DomainEvent = {
      event_id: eventId,
      event_type: eventType,
      event_version: '1.0',
      occurred_at: occurredAt,
      aggregate_type: aggregateType,
      aggregate_id: aggregateId,
      actor_id: options.actorId,
      actor_type: options.actorType || (options.actorId ? 'person' : 'system'),
      event_data: eventData,
      correlation_id: options.correlationId,
      causation_id: options.causationId,
      metadata: options.metadata,
      partition_key: partitionKey,
    };

    try {
      this.db
        .prepare(
          `
        INSERT INTO domain_event (
          event_id, event_type, event_version, occurred_at, ingested_at,
          aggregate_type, aggregate_id, actor_id, actor_type,
          event_data, correlation_id, causation_id, metadata, partition_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        )
        .run(
          event.event_id,
          event.event_type,
          event.event_version,
          event.occurred_at,
          event.occurred_at, // ingested_at = occurred_at to satisfy CHECK constraint
          event.aggregate_type,
          event.aggregate_id,
          event.actor_id || null,
          event.actor_type || null,
          JSON.stringify(event.event_data),
          event.correlation_id || null,
          event.causation_id || null,
          event.metadata ? JSON.stringify(event.metadata) : null,
          event.partition_key,
        );

      this.logger.info(
        {
          event_id: eventId,
          event_type: eventType,
          aggregate_type: aggregateType,
          aggregate_id: aggregateId,
        },
        'Event emitted',
      );

      return eventId;
    } catch (err: any) {
      this.logger.error(
        {
          error: err.message,
          event_type: eventType,
          aggregate_id: aggregateId,
        },
        'Failed to emit event',
      );
      throw err;
    }
  }

  /**
   * Get event stream for an aggregate
   */
  getEventStream(aggregateType: string, aggregateId: string): DomainEvent[] {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT * FROM domain_event
      WHERE aggregate_type = ? AND aggregate_id = ?
      ORDER BY occurred_at ASC
    `,
      )
      .all(aggregateType, aggregateId);

    return rows.map((row) => ({
      ...row,
      event_data: JSON.parse(row.event_data),
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
    }));
  }

  /**
   * Get events by type in time range
   */
  getEventsByType(eventType: string, startDate: Date, endDate: Date): DomainEvent[] {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT * FROM domain_event
      WHERE event_type = ?
        AND occurred_at >= ?
        AND occurred_at < ?
      ORDER BY occurred_at ASC
    `,
      )
      .all(eventType, startDate.toISOString(), endDate.toISOString());

    return rows.map((row) => ({
      ...row,
      event_data: JSON.parse(row.event_data),
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
    }));
  }

  /**
   * Get events by correlation ID (trace a flow)
   */
  getEventsByCorrelation(correlationId: string): DomainEvent[] {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT * FROM domain_event
      WHERE correlation_id = ?
      ORDER BY occurred_at ASC
    `,
      )
      .all(correlationId);

    return rows.map((row) => ({
      ...row,
      event_data: JSON.parse(row.event_data),
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
    }));
  }

  /**
   * Get recent events (for monitoring)
   */
  getRecentEvents(limit: number = 100): DomainEvent[] {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT * FROM domain_event
      ORDER BY occurred_at DESC
      LIMIT ?
    `,
      )
      .all(limit);

    return rows.map((row) => ({
      ...row,
      event_data: JSON.parse(row.event_data),
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
    }));
  }

  /**
   * Get event counts by type
   */
  getEventCounts(startDate?: Date, endDate?: Date): Record<string, number> {
    let query = 'SELECT event_type, COUNT(*) as count FROM domain_event';
    const params: any[] = [];

    if (startDate && endDate) {
      query += ' WHERE occurred_at >= ? AND occurred_at < ?';
      params.push(startDate.toISOString(), endDate.toISOString());
    }

    query += ' GROUP BY event_type ORDER BY count DESC';

    const rows: any[] = this.db.prepare(query).all(...params);

    return rows.reduce(
      (acc, row) => {
        acc[row.event_type] = row.count;
        return acc;
      },
      {} as Record<string, number>,
    );
  }
}

/**
 * Event Type Constants
 */
export const EventTypes = {
  // Order Events
  ORDER_CREATED: 'order.created',
  ORDER_PAID: 'order.paid',
  ORDER_FULFILLED: 'order.fulfilled',
  ORDER_CANCELLED: 'order.cancelled',
  ORDER_REFUNDED: 'order.refunded',

  // Asset Events
  ASSET_CREATED: 'asset.created',
  ASSET_CERTIFIED: 'asset.certified',
  ASSET_METADATA_GENERATED: 'asset.metadata_generated',
  ASSET_ARCHIVED: 'asset.archived',
  ASSET_LOCKED: 'asset.locked',

  // Token Events
  TOKEN_MINTED: 'token.minted',
  TOKEN_LISTED: 'token.listed',
  TOKEN_SOLD: 'token.sold',
  TOKEN_TRANSFERRED: 'token.transferred',
  TOKEN_BURNED: 'token.burned',

  // Lab Events
  LAB_JOB_CLAIMED: 'lab.job_claimed',
  LAB_PRINTING_STARTED: 'lab.printing_started',
  LAB_PRINT_COMPLETED: 'lab.print_completed',
  LAB_QC_PASSED: 'lab.qc_passed',
  LAB_QC_FAILED: 'lab.qc_failed',
  LAB_PACKED: 'lab.packed',
  LAB_SHIPMENT_CREATED: 'lab.shipment_created',
  LAB_SHIPPED: 'lab.shipped',
  LAB_DELIVERED: 'lab.delivered',

  // Financial Events
  FINANCIAL_PAYMENT_RECEIVED: 'financial.payment_received',
  FINANCIAL_FEE_COLLECTED: 'financial.fee_collected',
  FINANCIAL_ROYALTY_ACCRUED: 'financial.royalty_accrued',
  FINANCIAL_PAYOUT_CREATED: 'financial.payout_created',
  FINANCIAL_PAYOUT_COMPLETED: 'financial.payout_completed',

  // Media Events
  MEDIA_UPLOADED: 'media.uploaded',
  MEDIA_ATTACHED: 'media.attached',
  MEDIA_DERIVATIVE_CREATED: 'media.derivative_created',

  // Master Analysis Events
  MASTER_ANALYZED: 'master.analyzed',

  // Derivative Engine Events
  DERIVATIVE_ANALYZE_COMPLETED: 'derivative.analyze_completed',
  DERIVATIVE_PLAN_COMPLETED: 'derivative.plan_completed',
  DERIVATIVE_RENDER_COMPLETED: 'derivative.render_completed',
  DERIVATIVE_VALIDATE_COMPLETED: 'derivative.validate_completed',
  DERIVATIVE_RENDER_FAILED: 'derivative.render_failed',
  DERIVATIVE_REPLAN_STARTED: 'derivative.replan_started',
  DERIVATIVE_REPLAN_COMPLETED: 'derivative.replan_completed',
  DERIVATIVE_MOVED_TO_DLQ: 'derivative.moved_to_dlq',
  DERIVATIVE_DLQ_RESOLVED: 'derivative.dlq_resolved',
  DERIVATIVE_POINTER_FLIPPED: 'derivative.pointer_flipped',

  // Tile Engine Events
  TILE_RENDER_STARTED: 'tile.render_started',
  TILE_RENDER_COMPLETED: 'tile.render_completed',
  TILE_RENDER_FAILED: 'tile.render_failed',

  // Print Derivative Events
  PRINT_RENDER_STARTED: 'print.render_started',
  PRINT_RENDER_COMPLETED: 'print.render_completed',
  PRINT_RENDER_FAILED: 'print.render_failed',
  PRINT_QA_FAILED: 'print.qa_failed',

  // Partner / Provider Events
  PARTNER_ORDER_SUBMITTED: 'partner.order_submitted',
  PARTNER_ORDER_ACCEPTED: 'partner.order_accepted',
  PARTNER_STATUS_UPDATED: 'partner.status_updated',
  PARTNER_WEBHOOK_RECEIVED: 'partner.webhook_received',
  PARTNER_ASSET_AUTHORIZED: 'partner.asset_authorized',
  PARTNER_QUOTE_GENERATED: 'partner.quote_generated',
  PARTNER_JOB_TICKET_CREATED: 'partner.job_ticket_created',
  PARTNER_JOB_PACKAGE_ASSEMBLED: 'partner.job_package_assembled',
  PARTNER_ASSET_FETCHED: 'partner.asset_fetched',
  PARTNER_ASSET_EXPIRED: 'partner.asset_expired',
  PARTNER_ASSET_REVOKED: 'partner.asset_revoked',

  // Exchange Events
  EXCHANGE_ORDER_PLACED: 'exchange.order_placed',
  EXCHANGE_ORDER_MATCHED: 'exchange.order_matched',
  EXCHANGE_ORDER_CANCELLED: 'exchange.order_cancelled',
  EXCHANGE_TRADE_SETTLED: 'exchange.trade_settled',
  EXCHANGE_HALT_TRIGGERED: 'exchange.halt_triggered',
  EXCHANGE_HALT_LIFTED: 'exchange.halt_lifted',
  EXCHANGE_POSITION_OPENED: 'exchange.position_opened',
  EXCHANGE_POSITION_CLOSED: 'exchange.position_closed',
  EXCHANGE_MARGIN_CALL: 'exchange.margin_call',
  EXCHANGE_SURVEILLANCE_ALERT: 'exchange.surveillance_alert',

  // Licensing Events
  LICENSING_DEAL_CREATED: 'licensing.deal_created',
  LICENSING_DEAL_SIGNED: 'licensing.deal_signed',
  LICENSING_DEAL_EXPIRED: 'licensing.deal_expired',
  LICENSING_DEAL_TERMINATED: 'licensing.deal_terminated',
  LICENSING_ROYALTY_ACCRUED: 'licensing.royalty_accrued',
  LICENSING_ROYALTY_PAID: 'licensing.royalty_paid',
  LICENSING_USAGE_REPORTED: 'licensing.usage_reported',
  LICENSING_VIOLATION_DETECTED: 'licensing.violation_detected',

  // Community Events
  COMMUNITY_POST_CREATED: 'community.post_created',
  COMMUNITY_REACTION_ADDED: 'community.reaction_added',
  COMMUNITY_FOLLOW_CREATED: 'community.follow_created',
  COMMUNITY_FOLLOW_REMOVED: 'community.follow_removed',
  COMMUNITY_BADGE_EARNED: 'community.badge_earned',
  COMMUNITY_MESSAGE_SENT: 'community.message_sent',
  COMMUNITY_EVENT_CREATED: 'community.event_created',
  COMMUNITY_GALLERY_PUBLISHED: 'community.gallery_published',

  // Creator Events
  CREATOR_WORK_PUBLISHED: 'creator.work_published',
  CREATOR_WORK_UPDATED: 'creator.work_updated',
  CREATOR_VERIFICATION_COMPLETED: 'creator.verification_completed',
  CREATOR_PAYOUT_INITIATED: 'creator.payout_initiated',
  CREATOR_PAYOUT_COMPLETED: 'creator.payout_completed',
  CREATOR_PROFILE_UPDATED: 'creator.profile_updated',
  CREATOR_ANALYTICS_MILESTONE: 'creator.analytics_milestone',

  // EFOS / Sublimation Events
  EFOS_JOB_SUBMITTED: 'efos.job_submitted',
  EFOS_CALIBRATION_PASSED: 'efos.calibration_passed',
  EFOS_CALIBRATION_FAILED: 'efos.calibration_failed',
  EFOS_SUBLIMATION_STARTED: 'efos.sublimation_started',
  EFOS_SUBLIMATION_COMPLETED: 'efos.sublimation_completed',
  EFOS_SUBLIMATION_FAILED: 'efos.sublimation_failed',
  EFOS_WATERMARK_APPLIED: 'efos.watermark_applied',
  EFOS_NODE_ASSIGNED: 'efos.node_assigned',

  // Trust / Moderation Events
  TRUST_SCAN_COMPLETED: 'trust.scan_completed',
  TRUST_SCAN_BLOCKED: 'trust.scan_blocked',
  TRUST_SCAN_APPROVED: 'trust.scan_approved',
  TRUST_RISK_SCORED: 'trust.risk_scored',
  TRUST_CERTIFICATE_ISSUED: 'trust.certificate_issued',
  TRUST_ARTWORK_REGISTERED: 'trust.artwork_registered',
  TRUST_PENALTY_APPLIED: 'trust.penalty_applied',
  TRUST_PROVENANCE_LOGGED: 'trust.provenance_logged',

  // Marketplace Events
  MARKETPLACE_CART_CHECKOUT: 'marketplace.cart_checkout',
  MARKETPLACE_LISTING_CREATED: 'marketplace.listing_created',
  MARKETPLACE_LISTING_CANCELLED: 'marketplace.listing_cancelled',

  // Print Order Events
  PRINT_ORDER_CREATED: 'print.order_created',
  PRINT_ORDER_SUBMITTED: 'print.order_submitted',

  // Admin Events
  ADMIN_ACTION: 'admin.action',
  ADMIN_BILLING_CREATED: 'admin.billing_created',
  ADMIN_CUSTOMER_UPDATED: 'admin.customer_updated',
  ADMIN_PRODUCT_UPDATED: 'admin.product_updated',
  ADMIN_GOVERNANCE_DECISION: 'admin.governance_decision',

  // Cortex AI Engine Events
  CORTEX_EXECUTION_STARTED: 'cortex.execution_started',
  CORTEX_EXECUTION_COMPLETED: 'cortex.execution_completed',
  CORTEX_EXECUTION_FAILED: 'cortex.execution_failed',
  CORTEX_EXECUTION_CANCELLED: 'cortex.execution_cancelled',
  CORTEX_GOAL_CREATED: 'cortex.goal_created',
  CORTEX_GOAL_STARTED: 'cortex.goal_started',
  CORTEX_GOAL_PROGRESS: 'cortex.goal_progress',
  CORTEX_GOAL_COMPLETED: 'cortex.goal_completed',
  CORTEX_GOAL_FAILED: 'cortex.goal_failed',
  CORTEX_AGENT_DISPATCHED: 'cortex.agent_dispatched',
  CORTEX_AGENT_COMPLETED: 'cortex.agent_completed',
  CORTEX_TOOL_INVOKED: 'cortex.tool_invoked',
  CORTEX_WORKFLOW_STARTED: 'cortex.workflow_started',
  CORTEX_WORKFLOW_COMPLETED: 'cortex.workflow_completed',
  CORTEX_POLICY_DECISION: 'cortex.policy_decision',
  CORTEX_LEARNING_RECORDED: 'cortex.learning_recorded',
} as const;

export type EventType = (typeof EventTypes)[keyof typeof EventTypes];

export default EventEmitter;
