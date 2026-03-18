/**
 * Print Order State Machine
 *
 * Enforces valid state transitions for print orders and their associated
 * print_queue entries. Every transition atomically:
 *
 *  1. Validates the transition is legal
 *  2. Updates print_orders.status
 *  3. Updates print_queue.state + per-state timestamp columns
 *  4. Inserts a print_status_event (append-only audit trail)
 *  5. Emits a typed DomainEvent for CDC / analytics
 *
 * The transition map follows the physical print production lifecycle:
 *
 *   print_intent_created
 *     → print_job_issued
 *       → claimed → printing → printed_qc_pending
 *         → qc_passed → packed → shipment_created → shipped → completed
 *         → qc_failed → (re-issue)
 *     → cancelled
 *     → failed
 */

import { randomUUID } from 'crypto';
import { PrintOrderStatus, PrintEventSource, insertPrintStatusEvent } from './printWorkflow.js';
import { EventEmitter, EventTypes } from './eventEmitter.js';
import { setSLADeadline, clearSLADeadline } from './slaEnforcement.js';

// ============================================================
// TRANSITION MAP
// ============================================================

/**
 * Allowed transitions: source → Set<target>.
 * Any transition not in this map is rejected.
 */
const TRANSITION_MAP: Record<PrintOrderStatus, Set<PrintOrderStatus>> = {
  print_intent_created: new Set(['print_job_issued', 'cancelled']),
  print_job_issued: new Set(['claimed', 'cancelled', 'failed']),
  claimed: new Set(['printing', 'cancelled', 'failed']),
  printing: new Set(['printed_qc_pending', 'failed']),
  printed_qc_pending: new Set(['qc_passed', 'qc_failed']),
  qc_passed: new Set(['packed', 'failed']),
  qc_failed: new Set(['print_job_issued', 'cancelled', 'failed']),
  packed: new Set(['shipment_created', 'failed']),
  shipment_created: new Set(['shipped', 'failed']),
  shipped: new Set(['completed', 'failed']),
  completed: new Set([]), // terminal
  failed: new Set(['print_job_issued']), // re-issue only
  cancelled: new Set([]), // terminal
};

/**
 * Map from target status → the DomainEvent type to emit.
 */
const EVENT_TYPE_MAP: Record<string, string> = {
  print_job_issued: EventTypes.ORDER_CREATED, // job issued
  claimed: EventTypes.LAB_JOB_CLAIMED,
  printing: EventTypes.LAB_PRINTING_STARTED,
  printed_qc_pending: EventTypes.LAB_PRINT_COMPLETED,
  qc_passed: EventTypes.LAB_QC_PASSED,
  qc_failed: EventTypes.LAB_QC_FAILED,
  packed: EventTypes.LAB_PACKED,
  shipment_created: EventTypes.LAB_SHIPMENT_CREATED,
  shipped: EventTypes.LAB_SHIPPED,
  completed: EventTypes.LAB_DELIVERED,
  failed: EventTypes.ORDER_CANCELLED,
  cancelled: EventTypes.ORDER_CANCELLED,
};

/**
 * Map from target status → print_queue timestamp column to update.
 */
const QUEUE_TIMESTAMP_MAP: Record<string, string> = {
  claimed: 'claimed_at',
  printing: 'printing_started_at',
  printed_qc_pending: 'printed_at',
  qc_passed: 'qc_completed_at',
  qc_failed: 'qc_completed_at',
  packed: 'packed_at',
  shipped: 'shipped_at',
  completed: 'completed_at',
  failed: 'failed_at',
  cancelled: 'cancelled_at',
};

// ============================================================
// TYPES
// ============================================================

export interface TransitionRequest {
  orderId: string;
  toStatus: PrintOrderStatus;
  source: PrintEventSource;
  actorPersonId?: string | null;
  reasonCode?: string | null;
  note?: string | null;
  payload?: Record<string, any>;
  /** Operator ID to record on print_queue.assigned_to (for claimed) */
  assignedTo?: string | null;
  /** Shipment ID (for shipment_created) */
  shipmentId?: string | null;
  /** Tracking number (for shipped) */
  trackingNumber?: string | null;
}

export interface TransitionResult {
  success: boolean;
  orderId: string;
  fromStatus: PrintOrderStatus;
  toStatus: PrintOrderStatus;
  eventId?: string;
  error?: string;
}

// ============================================================
// SERVICE
// ============================================================

export class PrintOrderStateMachine {
  private db: any;
  private logger: any;
  private eventEmitter: EventEmitter;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.eventEmitter = new EventEmitter(db, logger);
  }

  // ----------------------------------------------------------
  // PUBLIC API
  // ----------------------------------------------------------

  /**
   * Check if a transition is valid without executing it.
   */
  isValidTransition(fromStatus: PrintOrderStatus, toStatus: PrintOrderStatus): boolean {
    const allowed = TRANSITION_MAP[fromStatus];
    return allowed ? allowed.has(toStatus) : false;
  }

  /**
   * Get the list of valid next states from a given status.
   */
  getValidTransitions(fromStatus: PrintOrderStatus): PrintOrderStatus[] {
    const allowed = TRANSITION_MAP[fromStatus];
    return allowed ? Array.from(allowed) : [];
  }

  /**
   * Execute a state transition atomically.
   */
  transition(request: TransitionRequest): TransitionResult {
    const { orderId, toStatus, source, actorPersonId, reasonCode, note, payload } = request;

    // 1. Fetch current order
    const order: any = this.db
      .prepare(`SELECT order_id, status, active_queue_id FROM print_orders WHERE order_id = ?`)
      .get(orderId);

    if (!order) {
      return {
        success: false,
        orderId,
        fromStatus: 'print_intent_created' as PrintOrderStatus,
        toStatus,
        error: `Print order '${orderId}' not found`,
      };
    }

    const fromStatus = order.status as PrintOrderStatus;

    // 2. Validate transition
    if (!this.isValidTransition(fromStatus, toStatus)) {
      return {
        success: false,
        orderId,
        fromStatus,
        toStatus,
        error: `Invalid transition: '${fromStatus}' → '${toStatus}'. Allowed: [${this.getValidTransitions(fromStatus).join(', ')}]`,
      };
    }

    const now = new Date().toISOString();
    const correlationId = randomUUID();

    // 3. Execute atomically in a transaction
    const txn = this.db.transaction(() => {
      // 3a. Update print_orders.status
      this.db
        .prepare(`UPDATE print_orders SET status = ?, updated_at = ? WHERE order_id = ?`)
        .run(toStatus, now, orderId);

      // 3b. Update print_queue.state + per-state timestamp
      //     Skip when the current queue state is terminal (qc_failed, failed, cancelled, completed)
      //     — the DB trigger trg_print_queue_state_guard doesn't allow transitions out of those states.
      //     In re-issue flows (qc_failed/failed → print_job_issued), the old queue stays frozen
      //     and a new queue entry will be created by the issue-job endpoint.
      const QUEUE_TERMINAL_STATES = new Set(['qc_failed', 'failed', 'cancelled', 'completed']);
      if (order.active_queue_id && !QUEUE_TERMINAL_STATES.has(fromStatus)) {
        const timestampCol = QUEUE_TIMESTAMP_MAP[toStatus];
        if (timestampCol) {
          this.db
            .prepare(`UPDATE print_queue SET state = ?, ${timestampCol} = ?, updated_at = ? WHERE queue_id = ?`)
            .run(toStatus, now, now, order.active_queue_id);
        } else {
          this.db
            .prepare(`UPDATE print_queue SET state = ?, updated_at = ? WHERE queue_id = ?`)
            .run(toStatus, now, order.active_queue_id);
        }

        // Set assigned_to for claimed
        if (toStatus === 'claimed' && request.assignedTo) {
          this.db
            .prepare(`UPDATE print_queue SET assigned_to = ? WHERE queue_id = ?`)
            .run(request.assignedTo, order.active_queue_id);
        }

        // Set shipment_id for shipment_created
        if (toStatus === 'shipment_created' && request.shipmentId) {
          this.db
            .prepare(`UPDATE print_queue SET shipment_id = ? WHERE queue_id = ?`)
            .run(request.shipmentId, order.active_queue_id);
        }
      }

      // 3c. Update partner tracking number on print_orders (for shipped)
      if (toStatus === 'shipped' && request.trackingNumber) {
        this.db
          .prepare(`UPDATE print_orders SET partner_tracking_number = ? WHERE order_id = ?`)
          .run(request.trackingNumber, orderId);
      }

      // 3d. Insert print_status_event (append-only audit)
      insertPrintStatusEvent(this.db, {
        orderId,
        queueId: order.active_queue_id,
        actorPersonId: actorPersonId ?? null,
        fromStatus,
        toStatus,
        source,
        reasonCode: reasonCode ?? toStatus,
        note: note ?? null,
        payload: {
          ...payload,
          correlation_id: correlationId,
          assigned_to: request.assignedTo,
          shipment_id: request.shipmentId,
          tracking_number: request.trackingNumber,
        },
      });
    });

    txn();

    // 3b. Set SLA deadline for the new status (non-fatal)
    try {
      const terminalStates = new Set(['completed', 'cancelled', 'failed', 'qc_failed']);
      if (terminalStates.has(toStatus)) {
        clearSLADeadline(this.db, orderId);
      } else {
        setSLADeadline(this.db, orderId, toStatus);
      }
    } catch {
      // SLA columns may not exist in older schemas — graceful fallback
    }

    // 4. Emit domain event (non-fatal — don't block state transition)
    let eventId: string | undefined;
    try {
      const eventType = EVENT_TYPE_MAP[toStatus];
      if (eventType) {
        // Fire-and-forget (Promise), but we don't await to keep sync return
        this.eventEmitter
          .emit(
            eventType,
            'print_order',
            orderId,
            {
              from_status: fromStatus,
              to_status: toStatus,
              queue_id: order.active_queue_id,
              source,
              actor_person_id: actorPersonId,
              reason_code: reasonCode,
              assigned_to: request.assignedTo,
              shipment_id: request.shipmentId,
              tracking_number: request.trackingNumber,
              ...payload,
            },
            {
              actorId: actorPersonId ?? undefined,
              actorType: actorPersonId ? 'person' : 'system',
              correlationId,
            },
          )
          .then((id) => {
            eventId = id;
          })
          .catch((err) => {
            this.logger.error(
              {
                error: err.message,
                order_id: orderId,
                transition: `${fromStatus} → ${toStatus}`,
              },
              'Failed to emit domain event for transition (non-fatal)',
            );
          });
      }
    } catch (err: any) {
      this.logger.error(
        {
          error: err.message,
          order_id: orderId,
        },
        'Domain event emission error (non-fatal)',
      );
    }

    this.logger.info(
      {
        order_id: orderId,
        from: fromStatus,
        to: toStatus,
        queue_id: order.active_queue_id,
        source,
        actor: actorPersonId,
      },
      'Print order transition executed',
    );

    return {
      success: true,
      orderId,
      fromStatus,
      toStatus,
      eventId,
    };
  }

  /**
   * Get the full transition history for an order.
   */
  getHistory(orderId: string): any[] {
    return this.db
      .prepare(
        `
      SELECT * FROM print_status_events
      WHERE order_id = ?
      ORDER BY timestamp ASC
    `,
      )
      .all(orderId);
  }

  /**
   * Get current order with queue details.
   */
  getOrderWithQueue(orderId: string): any {
    return this.db
      .prepare(
        `
      SELECT
        po.*,
        pq.queue_id,
        pq.state as queue_state,
        pq.assigned_to,
        pq.priority,
        pq.attempts,
        pq.claimed_at,
        pq.printing_started_at,
        pq.printed_at,
        pq.qc_completed_at,
        pq.packed_at,
        pq.shipped_at,
        pq.completed_at
      FROM print_orders po
      LEFT JOIN print_queue pq ON po.active_queue_id = pq.queue_id
      WHERE po.order_id = ?
    `,
      )
      .get(orderId);
  }
}

export default PrintOrderStateMachine;
