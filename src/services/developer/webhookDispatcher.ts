import { randomUUID, createHmac } from 'crypto';

export interface WebhookDeliveryResult {
  deliveryId: string;
  endpointId: string;
  status: 'success' | 'failed';
  httpStatusCode: number | null;
  errorMessage: string | null;
}

export class WebhookDispatcher {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  async dispatch(eventType: string, payload: Record<string, unknown>): Promise<WebhookDeliveryResult[]> {
    // Find all active endpoints subscribed to this event
    const endpoints = this.db.prepare(
      "SELECT * FROM webhook_endpoints WHERE is_active = 1",
    ).all() as any[];

    const results: WebhookDeliveryResult[] = [];

    for (const ep of endpoints) {
      // Check if endpoint subscribes to this event
      let events: string[] = [];
      try { events = JSON.parse(ep.events || '[]'); } catch { events = []; }

      if (events.length > 0 && !events.includes(eventType) && !events.includes('*')) {
        continue; // not subscribed
      }

      const result = await this.deliverToEndpoint(ep.endpoint_id, eventType, payload);
      results.push(result);
    }

    return results;
  }

  async deliverToEndpoint(endpointId: string, eventType: string, payload: Record<string, unknown>): Promise<WebhookDeliveryResult> {
    const endpoint = this.db.prepare('SELECT * FROM webhook_endpoints WHERE endpoint_id = ?').get(endpointId) as any;
    if (!endpoint) {
      return { deliveryId: '', endpointId, status: 'failed', httpStatusCode: null, errorMessage: 'Endpoint not found' };
    }

    const deliveryId = randomUUID();
    const eventId = randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const payloadJson = JSON.stringify(payload);

    // Generate HMAC signature
    const signature = this.generateSignature(payloadJson, endpoint.secret || '');

    // Record delivery attempt
    this.db.prepare(`
      INSERT INTO webhook_deliveries (
        delivery_id, endpoint_id, event_id, event_type, payload,
        status, attempt_number, created_at
      ) VALUES (?, ?, ?, ?, ?, 'pending', 1, ?)
    `).run(deliveryId, endpointId, eventId, eventType, payloadJson, now);

    // Attempt HTTP delivery
    let httpStatus: number | null = null;
    let responseBody: string | null = null;
    let errorMessage: string | null = null;
    let status: 'success' | 'failed' = 'failed';

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), (endpoint.timeout_seconds || 30) * 1000);

      const response = await fetch(endpoint.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-ARC-Signature': signature,
          'X-ARC-Event': eventType,
          'X-ARC-Delivery': deliveryId,
        },
        body: payloadJson,
        signal: controller.signal,
      });

      clearTimeout(timeout);
      httpStatus = response.status;
      responseBody = await response.text().catch(() => '');

      if (response.ok) {
        status = 'success';
        // Trigger on webhook_deliveries status update handles failure_count reset
      } else {
        errorMessage = `HTTP ${response.status}`;
        // Trigger on webhook_deliveries status update handles failure_count increment
      }
    } catch (err: any) {
      errorMessage = err.message || 'Delivery failed';

      // Schedule retry if retries remaining
      const maxRetries = endpoint.max_retries ?? 3;
      if (maxRetries > 1) {
        const retryDelay = 60; // 1 minute in seconds
        const nextRetry = now + retryDelay;
        this.db.prepare('UPDATE webhook_deliveries SET status = ?, next_retry_at = ? WHERE delivery_id = ?').run('retrying', nextRetry, deliveryId);

        this.logger.info?.({ delivery_id: deliveryId, endpoint: endpoint.url, event: eventType, status: 'retrying' }, 'Webhook delivery scheduled for retry');

        return { deliveryId, endpointId, status: 'failed', httpStatusCode: null, errorMessage };
      }
    }

    // Update delivery record
    this.db.prepare(`
      UPDATE webhook_deliveries SET status = ?, http_status_code = ?, response_body = ?, error_message = ?, delivered_at = ?
      WHERE delivery_id = ?
    `).run(status, httpStatus, responseBody, errorMessage, status === 'success' ? now : null, deliveryId);

    this.logger.info?.({ delivery_id: deliveryId, endpoint: endpoint.url, event: eventType, status }, 'Webhook delivered');

    return { deliveryId, endpointId, status, httpStatusCode: httpStatus, errorMessage };
  }

  generateSignature(payload: string, secret: string): string {
    return createHmac('sha256', secret).update(payload).digest('hex');
  }

  retryFailedDeliveries(): number {
    const now = Math.floor(Date.now() / 1000);
    const retryable = this.db.prepare(
      "SELECT * FROM webhook_deliveries WHERE status = 'retrying' AND next_retry_at <= ?",
    ).all(now) as any[];

    let retried = 0;
    for (const delivery of retryable) {
      const endpoint = this.db.prepare('SELECT * FROM webhook_endpoints WHERE endpoint_id = ?').get(delivery.endpoint_id) as any;
      if (!endpoint) continue;

      const maxRetries = endpoint.max_retries ?? 3;
      if (delivery.attempt_number >= maxRetries) {
        this.db.prepare("UPDATE webhook_deliveries SET status = 'failed' WHERE delivery_id = ?").run(delivery.delivery_id);
        continue;
      }

      // Increment attempt and retry
      this.db.prepare('UPDATE webhook_deliveries SET attempt_number = attempt_number + 1 WHERE delivery_id = ?').run(delivery.delivery_id);

      let payload: Record<string, unknown> = {};
      try { payload = JSON.parse(delivery.payload || '{}'); } catch { /* empty */ }

      // Fire and forget the retry
      this.deliverToEndpoint(delivery.endpoint_id, delivery.event_type, payload).catch(() => {});
      retried++;
    }

    this.logger.info?.({ retried }, 'Webhook retry cycle completed');
    return retried;
  }

  getDeliveryHistory(endpointId: string, limit: number = 50): any[] {
    return this.db.prepare(
      'SELECT * FROM webhook_deliveries WHERE endpoint_id = ? ORDER BY created_at DESC LIMIT ?',
    ).all(endpointId, limit);
  }

  getDeliveryStats(): { total: number; successful: number; failed: number; retrying: number } {
    const row = this.db.prepare(`
      SELECT COUNT(*) as total,
        COUNT(CASE WHEN status='success' THEN 1 END) as successful,
        COUNT(CASE WHEN status='failed' THEN 1 END) as failed,
        COUNT(CASE WHEN status='retrying' THEN 1 END) as retrying
      FROM webhook_deliveries
    `).get() as any;
    return { total: row?.total ?? 0, successful: row?.successful ?? 0, failed: row?.failed ?? 0, retrying: row?.retrying ?? 0 };
  }
}
