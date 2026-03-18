/**
 * Webhook Outbox Worker
 *
 * Background worker that processes pending webhook deliveries from the
 * webhook_deliveries table (outbox pattern).
 *
 * Modeled on CDCWorker: start()/stop()/setInterval with batch processing.
 *
 * Flow:
 * 1. Poll webhook_deliveries WHERE status = 'pending' (FIFO, oldest first)
 * 2. For each delivery, look up the endpoint URL + secret
 * 3. Attempt HTTP POST with HMAC signature
 * 4. On success → status = 'success', delivered_at = now
 * 5. On failure → status = 'retrying', next_retry_at = backoff, or 'failed' if max retries exceeded
 *
 * In dev/test mode (no httpClient), marks all pending as 'success' immediately
 * to prevent the outbox from growing unbounded.
 */

import { WebhookDispatchService } from '../services/webhookDispatch.js';

export interface OutboxConfig {
  batchSize: number;
  intervalMs: number;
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

export class WebhookOutboxWorker {
  private db: any;
  private logger: any;
  private config: OutboxConfig;
  private timer: NodeJS.Timeout | null = null;

  constructor(db: any, config: Partial<OutboxConfig> = {}, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.config = {
      batchSize: config.batchSize || 50,
      intervalMs: config.intervalMs || 5000, // 5 seconds
      httpClient: config.httpClient,
    };
  }

  /**
   * Start the outbox worker.
   */
  start(): void {
    if (this.timer) {
      this.logger.warn('Webhook outbox worker already running');
      return;
    }

    this.logger.info(
      {
        batch_size: this.config.batchSize,
        interval_ms: this.config.intervalMs,
        has_http_client: !!this.config.httpClient,
      },
      'Starting webhook outbox worker',
    );

    // Run immediately
    this.processBatch().catch((err) => {
      this.logger.error({ error: err.message }, 'Webhook outbox worker error');
    });

    // Then run on interval
    this.timer = setInterval(() => {
      this.processBatch().catch((err) => {
        this.logger.error({ error: err.message }, 'Webhook outbox worker error');
      });
    }, this.config.intervalMs);
  }

  /**
   * Stop the outbox worker.
   */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.logger.info('Webhook outbox worker stopped');
    }
  }

  /**
   * Process a batch of pending deliveries.
   */
  async processBatch(): Promise<number> {
    const now = Math.floor(Date.now() / 1000);

    // Get pending deliveries (new) + retryable deliveries (backoff expired)
    const deliveries: any[] = this.db
      .prepare(
        `
      SELECT d.*, e.url, e.secret, e.timeout_seconds, e.max_retries, e.is_active
      FROM webhook_deliveries d
      LEFT JOIN webhook_endpoints e ON d.endpoint_id = e.endpoint_id
      WHERE (d.status = 'pending' OR (d.status = 'retrying' AND d.next_retry_at <= ?))
      ORDER BY d.created_at ASC
      LIMIT ?
    `,
      )
      .all(now, this.config.batchSize);

    if (deliveries.length === 0) {
      return 0;
    }

    let processed = 0;

    for (const delivery of deliveries) {
      try {
        await this.processDelivery(delivery);
        processed++;
      } catch (err: any) {
        this.logger.error(
          {
            delivery_id: delivery.delivery_id,
            error: err.message,
          },
          'Failed to process webhook delivery',
        );
      }
    }

    if (processed > 0) {
      this.logger.info({ processed, total: deliveries.length }, 'Webhook outbox batch processed');
    }

    return processed;
  }

  /**
   * Process a single delivery.
   */
  private async processDelivery(delivery: any): Promise<void> {
    const now = Math.floor(Date.now() / 1000);

    // Skip if endpoint is inactive or missing
    if (!delivery.url || !delivery.is_active) {
      this.db
        .prepare(
          `
        UPDATE webhook_deliveries
        SET status = 'failed', error_message = 'Endpoint inactive or not found'
        WHERE delivery_id = ?
      `,
        )
        .run(delivery.delivery_id);
      return;
    }

    // If no httpClient (dev/test mode), mark as success immediately
    if (!this.config.httpClient) {
      this.db
        .prepare(
          `
        UPDATE webhook_deliveries
        SET status = 'success', delivered_at = ?
        WHERE delivery_id = ?
      `,
        )
        .run(now, delivery.delivery_id);
      return;
    }

    // Attempt HTTP delivery
    const signature = WebhookDispatchService.signPayload(delivery.payload, delivery.secret);

    try {
      const response = await this.config.httpClient(delivery.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-ARC-Signature': signature,
          'X-ARC-Event-Type': delivery.event_type,
          'X-ARC-Delivery-ID': delivery.delivery_id,
        },
        body: delivery.payload,
        timeout: (delivery.timeout_seconds || 30) * 1000,
      });

      if (response.status >= 200 && response.status < 300) {
        // Success
        this.db
          .prepare(
            `
          UPDATE webhook_deliveries
          SET status = 'success', http_status_code = ?, delivered_at = ?, response_body = ?
          WHERE delivery_id = ?
        `,
          )
          .run(response.status, now, response.body?.substring(0, 1000), delivery.delivery_id);

        // Update endpoint success tracking
        this.db
          .prepare(
            `
          UPDATE webhook_endpoints SET last_success_at = ? WHERE endpoint_id = ?
        `,
          )
          .run(now, delivery.endpoint_id);
      } else {
        // HTTP error — retry or fail
        this.handleFailure(delivery, `HTTP ${response.status}`, response.status);
      }
    } catch (err: any) {
      // Network error — retry or fail
      this.handleFailure(delivery, err.message, null);
    }
  }

  /**
   * Handle a delivery failure — schedule retry or mark as failed.
   */
  private handleFailure(delivery: any, errorMessage: string, httpStatus: number | null): void {
    const now = Math.floor(Date.now() / 1000);
    const maxRetries = delivery.max_retries || 3;
    const nextAttempt = delivery.attempt_number + 1;

    if (nextAttempt > maxRetries) {
      // Max retries exceeded → permanent failure
      this.db
        .prepare(
          `
        UPDATE webhook_deliveries
        SET status = 'failed', attempt_number = ?, http_status_code = ?,
            error_message = ?
        WHERE delivery_id = ?
      `,
        )
        .run(nextAttempt, httpStatus, errorMessage, delivery.delivery_id);

      this.db
        .prepare(
          `
        UPDATE webhook_endpoints SET failure_count = failure_count + 1, last_failure_at = ?
        WHERE endpoint_id = ?
      `,
        )
        .run(now, delivery.endpoint_id);

      this.logger.warn(
        {
          delivery_id: delivery.delivery_id,
          endpoint_id: delivery.endpoint_id,
          attempts: nextAttempt,
        },
        'Webhook delivery permanently failed',
      );
    } else {
      // Schedule retry with exponential backoff: 2^attempt * 30s
      const backoffSeconds = Math.pow(2, nextAttempt) * 30;
      const nextRetryAt = now + backoffSeconds;

      this.db
        .prepare(
          `
        UPDATE webhook_deliveries
        SET status = 'retrying', attempt_number = ?, next_retry_at = ?,
            http_status_code = ?, error_message = ?
        WHERE delivery_id = ?
      `,
        )
        .run(nextAttempt, nextRetryAt, httpStatus, errorMessage, delivery.delivery_id);

      this.logger.info(
        {
          delivery_id: delivery.delivery_id,
          attempt: nextAttempt,
          next_retry_at: nextRetryAt,
          backoff_seconds: backoffSeconds,
        },
        'Webhook delivery scheduled for retry',
      );
    }
  }

  /**
   * Get outbox stats.
   */
  getStats(): { pending: number; retrying: number; failed: number; success: number } {
    const row: any = this.db
      .prepare(
        `
      SELECT
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
        SUM(CASE WHEN status = 'retrying' THEN 1 ELSE 0 END) as retrying,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
        SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as success
      FROM webhook_deliveries
    `,
      )
      .get();

    return {
      pending: row?.pending || 0,
      retrying: row?.retrying || 0,
      failed: row?.failed || 0,
      success: row?.success || 0,
    };
  }
}

export default WebhookOutboxWorker;
