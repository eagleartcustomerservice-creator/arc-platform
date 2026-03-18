/**
 * Webhook Dispatch Service
 *
 * Dispatches outbound webhooks to subscribed endpoints when domain events occur.
 * - Finds active endpoints subscribed to the event type
 * - Signs payloads with HMAC-SHA256 using the endpoint's secret
 * - Records delivery attempts in webhook_deliveries
 * - Supports retry with exponential backoff
 *
 * In test/development mode, records delivery intent without making HTTP calls.
 * Production integration plugs in an httpClient function.
 */

import { createHmac, randomUUID } from 'crypto';

// ============================================================
// TYPES
// ============================================================

export interface DispatchResult {
  delivery_id: string;
  endpoint_id: string;
  event_type: string;
  status: 'pending' | 'success' | 'failed';
  attempt_number: number;
}

export interface WebhookDelivery {
  delivery_id: string;
  endpoint_id: string;
  event_id: string;
  event_type: string;
  payload: string;
  status: string;
  http_status_code: number | null;
  response_body: string | null;
  error_message: string | null;
  attempt_number: number;
  next_retry_at: number | null;
  delivered_at: number | null;
  created_at: number;
}

export interface EndpointHealth {
  endpoint_id: string;
  total: number;
  success: number;
  failed: number;
  failure_rate: number;
}

export interface WebhookDispatchOptions {
  httpClient?: (
    url: string,
    options: {
      method: string;
      headers: Record<string, string>;
      body: string;
      timeout: number;
    },
  ) => Promise<{ status: number; body: string }>;
}

// ============================================================
// SERVICE
// ============================================================

export class WebhookDispatchService {
  private db: any;
  private logger: any;
  private httpClient?: WebhookDispatchOptions['httpClient'];

  constructor(db: any, logger?: any, options?: WebhookDispatchOptions) {
    this.db = db;
    this.logger = logger || console;
    this.httpClient = options?.httpClient;
  }

  /**
   * Dispatch an event to all subscribed webhook endpoints.
   *
   * Finds active endpoints whose `events` JSON array includes the event_type,
   * signs the payload, records the delivery, and optionally calls the HTTP client.
   */
  dispatchEvent(eventType: string, eventId: string, payload: object): DispatchResult[] {
    const results: DispatchResult[] = [];

    // Find all active endpoints subscribed to this event type
    const endpoints: any[] = this.db
      .prepare(
        `
      SELECT endpoint_id, url, secret, events, timeout_seconds, max_retries
      FROM webhook_endpoints
      WHERE is_active = 1
    `,
      )
      .all();

    for (const endpoint of endpoints) {
      // Check if endpoint is subscribed to this event type
      let subscribedEvents: string[];
      try {
        subscribedEvents = JSON.parse(endpoint.events);
      } catch {
        continue; // Skip malformed events JSON
      }

      if (!subscribedEvents.includes(eventType)) {
        continue;
      }

      // Build the delivery payload
      const deliveryPayload = JSON.stringify({
        event_id: eventId,
        event_type: eventType,
        created_at: new Date().toISOString(),
        data: payload,
      });

      // Sign the payload
      const _signature = WebhookDispatchService.signPayload(deliveryPayload, endpoint.secret);

      // Record the delivery
      const deliveryId = `wdel_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
      const now = Math.floor(Date.now() / 1000);

      this.db
        .prepare(
          `
        INSERT INTO webhook_deliveries (
          delivery_id, endpoint_id, event_id, event_type,
          payload, status, attempt_number, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)
      `,
        )
        .run(
          deliveryId,
          endpoint.endpoint_id,
          eventId,
          eventType,
          deliveryPayload,
          this.httpClient ? 'pending' : 'pending',
          now,
        );

      // Outbox pattern: dispatchEvent is INSERT-only.
      // The WebhookOutboxWorker polls webhook_deliveries and delivers.
      results.push({
        delivery_id: deliveryId,
        endpoint_id: endpoint.endpoint_id,
        event_type: eventType,
        status: 'pending',
        attempt_number: 1,
      });

      this.logger.info(
        {
          delivery_id: deliveryId,
          endpoint_id: endpoint.endpoint_id,
          event_type: eventType,
          event_id: eventId,
        },
        'Webhook delivery recorded',
      );
    }

    return results;
  }

  /**
   * Sign a payload with HMAC-SHA256.
   * Same pattern as AssetAccessSigner — produces hex digest.
   */
  static signPayload(payload: string, secret: string): string {
    return createHmac('sha256', secret).update(payload).digest('hex');
  }

  /**
   * Get retryable deliveries — those with status='retrying' and next_retry_at in the past.
   */
  getRetryableDeliveries(limit: number = 50): WebhookDelivery[] {
    const now = Math.floor(Date.now() / 1000);
    return this.db
      .prepare(
        `
      SELECT * FROM webhook_deliveries
      WHERE status = 'retrying' AND next_retry_at <= ?
      ORDER BY next_retry_at ASC
      LIMIT ?
    `,
      )
      .all(now, limit);
  }

  /**
   * Retry a failed delivery.
   * Increments attempt_number. On max retries exceeded → status='failed'.
   */
  retryDelivery(deliveryId: string): DispatchResult {
    const delivery: any = this.db.prepare(`SELECT * FROM webhook_deliveries WHERE delivery_id = ?`).get(deliveryId);

    if (!delivery) {
      throw new Error(`Delivery '${deliveryId}' not found`);
    }

    const endpoint: any = this.db
      .prepare(`SELECT * FROM webhook_endpoints WHERE endpoint_id = ?`)
      .get(delivery.endpoint_id);

    if (!endpoint) {
      throw new Error(`Endpoint '${delivery.endpoint_id}' not found`);
    }

    const newAttempt = delivery.attempt_number + 1;
    const maxRetries = endpoint.max_retries || 3;
    const now = Math.floor(Date.now() / 1000);

    if (newAttempt > maxRetries) {
      // Max retries exceeded
      this.db
        .prepare(
          `
        UPDATE webhook_deliveries
        SET status = 'failed', attempt_number = ?, error_message = 'Max retries exceeded'
        WHERE delivery_id = ?
      `,
        )
        .run(newAttempt, deliveryId);

      // Increment endpoint failure count
      this.db
        .prepare(
          `
        UPDATE webhook_endpoints
        SET failure_count = failure_count + 1, last_failure_at = ?
        WHERE endpoint_id = ?
      `,
        )
        .run(now, endpoint.endpoint_id);

      return {
        delivery_id: deliveryId,
        endpoint_id: endpoint.endpoint_id,
        event_type: delivery.event_type,
        status: 'failed',
        attempt_number: newAttempt,
      };
    }

    // Calculate next retry with exponential backoff: 2^attempt * 30 seconds
    const backoffSeconds = Math.pow(2, newAttempt) * 30;
    const nextRetryAt = now + backoffSeconds;

    this.db
      .prepare(
        `
      UPDATE webhook_deliveries
      SET status = 'retrying', attempt_number = ?, next_retry_at = ?
      WHERE delivery_id = ?
    `,
      )
      .run(newAttempt, nextRetryAt, deliveryId);

    return {
      delivery_id: deliveryId,
      endpoint_id: endpoint.endpoint_id,
      event_type: delivery.event_type,
      status: 'pending',
      attempt_number: newAttempt,
    };
  }

  /**
   * Get deliveries for a given event ID.
   */
  getDeliveriesByEvent(eventId: string): WebhookDelivery[] {
    return this.db.prepare(`SELECT * FROM webhook_deliveries WHERE event_id = ? ORDER BY created_at DESC`).all(eventId);
  }

  /**
   * Get deliveries for a given endpoint.
   */
  getDeliveriesByEndpoint(endpointId: string, limit: number = 50): WebhookDelivery[] {
    return this.db
      .prepare(`SELECT * FROM webhook_deliveries WHERE endpoint_id = ? ORDER BY created_at DESC LIMIT ?`)
      .all(endpointId, limit);
  }

  /**
   * Get health metrics for an endpoint.
   */
  getEndpointHealth(endpointId: string): EndpointHealth {
    const row: any = this.db
      .prepare(
        `
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as success,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed
      FROM webhook_deliveries
      WHERE endpoint_id = ?
    `,
      )
      .get(endpointId);

    const total = row?.total || 0;
    const success = row?.success || 0;
    const failed = row?.failed || 0;

    return {
      endpoint_id: endpointId,
      total,
      success,
      failed,
      failure_rate: total > 0 ? Math.round((failed / total) * 10000) / 10000 : 0,
    };
  }
}

export default WebhookDispatchService;
