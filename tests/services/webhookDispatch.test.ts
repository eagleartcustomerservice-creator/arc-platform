/**
 * WebhookDispatchService Tests
 *
 * Tests outbound webhook dispatch: HMAC signing, delivery recording,
 * subscription filtering, retryable delivery lookup, endpoint health,
 * retry with backoff, max-retry failure, and query methods.
 */
import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { WebhookDispatchService } from '../../dist-app/services/webhookDispatch.js';
import { EventEmitter } from '../../dist-app/services/eventEmitter.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

describe('WebhookDispatchService', () => {
  let db: any;
  let service: WebhookDispatchService;
  let emitter: EventEmitter;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    service = new WebhookDispatchService(db, silentLogger);
    emitter = new EventEmitter(db, silentLogger);
  });

  /**
   * Helper: seed a developer account + webhook endpoint.
   */
  function seedEndpoint(opts: {
    endpointId: string;
    events: string[];
    isActive?: boolean;
    secret?: string;
    maxRetries?: number;
  }) {
    const devId = `dev_${opts.endpointId}`;
    // Seed a minimal developer account
    db.prepare(`
      INSERT OR IGNORE INTO developer_accounts (developer_id, user_id, developer_type, account_status, tier)
      VALUES (?, 'test-user', 'individual', 'active', 'starter')
    `).run(devId);

    const now = Math.floor(Date.now() / 1000);
    db.prepare(`
      INSERT OR REPLACE INTO webhook_endpoints (
        endpoint_id, developer_id, url, secret, is_active, events,
        max_retries, timeout_seconds, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 30, ?, ?)
    `).run(
      opts.endpointId,
      devId,
      `https://example.com/webhooks/${opts.endpointId}`,
      opts.secret || 'test-secret-key-32chars-minimum',
      opts.isActive !== false ? 1 : 0,
      JSON.stringify(opts.events),
      opts.maxRetries ?? 3,
      now,
      now,
    );
  }

  // -------------------------------------------------------------------
  // 1. HMAC-SHA256 signing produces correct hex digest
  // -------------------------------------------------------------------
  it('signs payload with HMAC-SHA256 correctly', () => {
    const payload = '{"event_type":"test","data":{}}';
    const secret = 'my-webhook-secret';

    const sig = WebhookDispatchService.signPayload(payload, secret);

    assert.ok(sig, 'should produce a signature');
    assert.equal(sig.length, 64, 'SHA-256 hex digest should be 64 chars');
    // Signing same payload+secret should be deterministic
    assert.equal(
      WebhookDispatchService.signPayload(payload, secret),
      sig,
      'same input should produce same signature',
    );
    // Different secret should produce different signature
    assert.notEqual(
      WebhookDispatchService.signPayload(payload, 'different-secret'),
      sig,
      'different secret should produce different signature',
    );
  });

  // -------------------------------------------------------------------
  // 2. Dispatches event to subscribed endpoints — records delivery
  // -------------------------------------------------------------------
  it('dispatches event to subscribed endpoints and records delivery in DB', () => {
    seedEndpoint({
      endpointId: 'wh_dispatch_test_1',
      events: ['partner.order_submitted', 'partner.quote_generated'],
    });

    const eventId = 'evt-dispatch-test-1';
    const results = service.dispatchEvent(
      'partner.order_submitted',
      eventId,
      { order_id: 'test-order-1', partner_order_id: 'po-1' },
    );

    // Should have at least one result for our endpoint
    const matching = results.filter(r => r.endpoint_id === 'wh_dispatch_test_1');
    assert.ok(matching.length > 0, 'should have dispatched to subscribed endpoint');
    assert.equal(matching[0].event_type, 'partner.order_submitted');
    assert.equal(matching[0].attempt_number, 1);

    // Verify delivery was recorded in the database
    const delivery: any = db.prepare(
      `SELECT * FROM webhook_deliveries WHERE delivery_id = ?`
    ).get(matching[0].delivery_id);
    assert.ok(delivery, 'delivery should be recorded in DB');
    assert.equal(delivery.endpoint_id, 'wh_dispatch_test_1');
    assert.equal(delivery.event_type, 'partner.order_submitted');
    assert.equal(delivery.event_id, eventId);
    assert.equal(delivery.status, 'pending');
  });

  // -------------------------------------------------------------------
  // 3. Skips inactive endpoints
  // -------------------------------------------------------------------
  it('skips inactive endpoints', () => {
    seedEndpoint({
      endpointId: 'wh_inactive_test',
      events: ['partner.order_submitted'],
      isActive: false,
    });

    const results = service.dispatchEvent(
      'partner.order_submitted',
      'evt-inactive-test',
      { order_id: 'test-order-inactive' },
    );

    const matching = results.filter(r => r.endpoint_id === 'wh_inactive_test');
    assert.equal(matching.length, 0, 'should not dispatch to inactive endpoint');
  });

  // -------------------------------------------------------------------
  // 4. Skips endpoints not subscribed to the event type
  // -------------------------------------------------------------------
  it('skips endpoints not subscribed to the event type', () => {
    seedEndpoint({
      endpointId: 'wh_unsub_test',
      events: ['partner.quote_generated'], // Only quote events, not order events
    });

    const results = service.dispatchEvent(
      'partner.asset_authorized',
      'evt-unsub-test',
      { order_id: 'test-order-unsub' },
    );

    const matching = results.filter(r => r.endpoint_id === 'wh_unsub_test');
    assert.equal(matching.length, 0, 'should not dispatch to unsubscribed endpoint');
  });

  // -------------------------------------------------------------------
  // 5. Returns retryable deliveries with next_retry_at in the past
  // -------------------------------------------------------------------
  it('returns retryable deliveries with next_retry_at in the past', () => {
    const now = Math.floor(Date.now() / 1000);
    const pastRetry = now - 60; // 1 minute ago

    seedEndpoint({
      endpointId: 'wh_retry_test',
      events: ['partner.status_updated'],
    });

    // Insert a retrying delivery manually
    db.prepare(`
      INSERT INTO webhook_deliveries (
        delivery_id, endpoint_id, event_id, event_type,
        payload, status, attempt_number, next_retry_at, created_at
      ) VALUES (?, ?, ?, ?, ?, 'retrying', 1, ?, ?)
    `).run(
      'wdel_retry_test_1',
      'wh_retry_test',
      'evt-retry-1',
      'partner.status_updated',
      '{"test":true}',
      pastRetry,
      now - 120,
    );

    const retryable = service.getRetryableDeliveries();
    const matching = retryable.filter((d: any) => d.delivery_id === 'wdel_retry_test_1');
    assert.ok(matching.length > 0, 'should find the retryable delivery');
  });

  // -------------------------------------------------------------------
  // 6. Reports endpoint health (success/failure counts)
  // -------------------------------------------------------------------
  it('reports endpoint health with success/failure counts', () => {
    seedEndpoint({
      endpointId: 'wh_health_test',
      events: ['partner.order_submitted'],
    });

    const now = Math.floor(Date.now() / 1000);

    // Insert some deliveries with different statuses
    for (let i = 0; i < 3; i++) {
      db.prepare(`
        INSERT INTO webhook_deliveries (
          delivery_id, endpoint_id, event_id, event_type,
          payload, status, attempt_number, created_at
        ) VALUES (?, ?, ?, ?, ?, 'success', 1, ?)
      `).run(
        `wdel_health_s${i}`,
        'wh_health_test',
        `evt-health-s${i}`,
        'partner.order_submitted',
        '{"test":true}',
        now,
      );
    }
    // One failed delivery
    db.prepare(`
      INSERT INTO webhook_deliveries (
        delivery_id, endpoint_id, event_id, event_type,
        payload, status, attempt_number, created_at
      ) VALUES (?, ?, ?, ?, ?, 'failed', 3, ?)
    `).run(
      'wdel_health_f1',
      'wh_health_test',
      'evt-health-f1',
      'partner.order_submitted',
      '{"test":true}',
      now,
    );

    const health = service.getEndpointHealth('wh_health_test');
    assert.equal(health.endpoint_id, 'wh_health_test');
    assert.equal(health.success, 3, 'should have 3 successful deliveries');
    assert.equal(health.failed, 1, 'should have 1 failed delivery');
    assert.equal(health.total, 4, 'should have 4 total deliveries');
    assert.ok(health.failure_rate > 0, 'failure rate should be > 0');
    assert.ok(health.failure_rate < 1, 'failure rate should be < 1');
  });

  // -------------------------------------------------------------------
  // 7. retryDelivery increments attempt and sets backoff
  // -------------------------------------------------------------------
  it('retryDelivery increments attempt_number and sets next_retry_at', () => {
    seedEndpoint({
      endpointId: 'wh_retry_inc',
      events: ['partner.order_submitted'],
      maxRetries: 5,
    });

    const now = Math.floor(Date.now() / 1000);
    db.prepare(`
      INSERT INTO webhook_deliveries (
        delivery_id, endpoint_id, event_id, event_type,
        payload, status, attempt_number, created_at
      ) VALUES (?, ?, ?, ?, ?, 'retrying', 1, ?)
    `).run('wdel_retry_inc_1', 'wh_retry_inc', 'evt-ri-1', 'partner.order_submitted', '{}', now);

    const result = service.retryDelivery('wdel_retry_inc_1');

    assert.equal(result.delivery_id, 'wdel_retry_inc_1');
    assert.equal(result.attempt_number, 2);
    assert.equal(result.status, 'pending'); // Not yet failed

    // Verify DB updated with next_retry_at
    const row: any = db.prepare('SELECT * FROM webhook_deliveries WHERE delivery_id = ?').get('wdel_retry_inc_1');
    assert.equal(row.attempt_number, 2);
    assert.equal(row.status, 'retrying');
    assert.ok(row.next_retry_at > now, 'next_retry_at should be in the future');
  });

  // -------------------------------------------------------------------
  // 8. retryDelivery marks as failed when max retries exceeded
  // -------------------------------------------------------------------
  it('retryDelivery marks delivery as failed when max retries exceeded', () => {
    seedEndpoint({
      endpointId: 'wh_retry_max',
      events: ['partner.order_submitted'],
      maxRetries: 3,
    });

    const now = Math.floor(Date.now() / 1000);
    db.prepare(`
      INSERT INTO webhook_deliveries (
        delivery_id, endpoint_id, event_id, event_type,
        payload, status, attempt_number, created_at
      ) VALUES (?, ?, ?, ?, ?, 'retrying', 3, ?)
    `).run('wdel_retry_max_1', 'wh_retry_max', 'evt-rm-1', 'partner.order_submitted', '{}', now);

    const result = service.retryDelivery('wdel_retry_max_1');

    assert.equal(result.status, 'failed');
    assert.equal(result.attempt_number, 4);

    // Verify DB
    const row: any = db.prepare('SELECT * FROM webhook_deliveries WHERE delivery_id = ?').get('wdel_retry_max_1');
    assert.equal(row.status, 'failed');
    assert.equal(row.error_message, 'Max retries exceeded');
  });

  // -------------------------------------------------------------------
  // 9. retryDelivery throws for unknown delivery_id
  // -------------------------------------------------------------------
  it('retryDelivery throws for unknown delivery_id', () => {
    assert.throws(
      () => service.retryDelivery('wdel_nonexistent'),
      /Delivery 'wdel_nonexistent' not found/,
    );
  });

  // -------------------------------------------------------------------
  // 10. getDeliveriesByEvent returns all deliveries for an event
  // -------------------------------------------------------------------
  it('getDeliveriesByEvent returns deliveries for a specific event', () => {
    seedEndpoint({
      endpointId: 'wh_byevent_ep',
      events: ['partner.order_submitted'],
    });

    // Dispatch an event
    const eventId = 'evt-byevent-test-1';
    service.dispatchEvent('partner.order_submitted', eventId, { order_id: 'o1' });

    const deliveries = service.getDeliveriesByEvent(eventId);
    assert.ok(deliveries.length > 0, 'should find deliveries for this event');
    for (const d of deliveries) {
      assert.equal(d.event_id, eventId, 'all deliveries should match event_id');
    }
  });

  it('getDeliveriesByEvent returns empty for unknown event_id', () => {
    const deliveries = service.getDeliveriesByEvent('evt-nonexistent-999');
    assert.equal(deliveries.length, 0, 'should return empty for unknown event');
  });

  // -------------------------------------------------------------------
  // 11. getDeliveriesByEndpoint returns deliveries for an endpoint
  // -------------------------------------------------------------------
  it('getDeliveriesByEndpoint returns deliveries for a specific endpoint', () => {
    seedEndpoint({
      endpointId: 'wh_byep_test',
      events: ['partner.order_submitted'],
    });

    // Dispatch multiple events to create deliveries
    service.dispatchEvent('partner.order_submitted', 'evt-byep-1', { order_id: 'o1' });
    service.dispatchEvent('partner.order_submitted', 'evt-byep-2', { order_id: 'o2' });

    const deliveries = service.getDeliveriesByEndpoint('wh_byep_test');
    const matching = deliveries.filter((d: any) => d.endpoint_id === 'wh_byep_test');
    assert.ok(matching.length >= 2, 'should find at least 2 deliveries');
  });

  it('getDeliveriesByEndpoint respects limit parameter', () => {
    seedEndpoint({
      endpointId: 'wh_byep_limit',
      events: ['partner.order_submitted'],
    });

    // Dispatch 5 events
    for (let i = 0; i < 5; i++) {
      service.dispatchEvent('partner.order_submitted', `evt-limit-${i}`, { order_id: `o${i}` });
    }

    const limited = service.getDeliveriesByEndpoint('wh_byep_limit', 2);
    assert.equal(limited.length, 2, 'should limit to 2 deliveries');
  });

  // -------------------------------------------------------------------
  // 12. Exponential backoff calculation verification
  // -------------------------------------------------------------------
  it('should apply exponential backoff on retry', () => {
    seedEndpoint({
      endpointId: 'wh_backoff_test',
      events: ['partner.order_submitted'],
      maxRetries: 10,
    });

    const now = Math.floor(Date.now() / 1000);

    // Insert delivery at attempt 1
    db.prepare(`
      INSERT INTO webhook_deliveries (
        delivery_id, endpoint_id, event_id, event_type,
        payload, status, attempt_number, created_at
      ) VALUES (?, ?, ?, ?, ?, 'retrying', 1, ?)
    `).run('wdel_backoff_1', 'wh_backoff_test', 'evt-bo-1', 'partner.order_submitted', '{}', now);

    service.retryDelivery('wdel_backoff_1');
    const row2: any = db.prepare('SELECT next_retry_at FROM webhook_deliveries WHERE delivery_id = ?').get('wdel_backoff_1');
    const backoff2 = row2.next_retry_at - now;

    // Insert another at attempt 2
    db.prepare(`
      INSERT INTO webhook_deliveries (
        delivery_id, endpoint_id, event_id, event_type,
        payload, status, attempt_number, created_at
      ) VALUES (?, ?, ?, ?, ?, 'retrying', 3, ?)
    `).run('wdel_backoff_2', 'wh_backoff_test', 'evt-bo-2', 'partner.order_submitted', '{}', now);

    service.retryDelivery('wdel_backoff_2');
    const row4: any = db.prepare('SELECT next_retry_at FROM webhook_deliveries WHERE delivery_id = ?').get('wdel_backoff_2');
    const backoff4 = row4.next_retry_at - now;

    // Backoff at attempt 4 should be > backoff at attempt 2
    assert.ok(backoff4 > backoff2,
      `backoff at attempt 4 (${backoff4}s) should exceed attempt 2 (${backoff2}s)`);
  });

  // -------------------------------------------------------------------
  // 13. Delivery payload includes event structure
  // -------------------------------------------------------------------
  it('delivery payload includes event_id, event_type, and data', () => {
    seedEndpoint({
      endpointId: 'wh_payload_test',
      events: ['partner.quote_generated'],
    });

    const results = service.dispatchEvent(
      'partner.quote_generated',
      'evt-payload-1',
      { quote_id: 'q1', price_cents: 5000 },
    );

    const matching = results.filter(r => r.endpoint_id === 'wh_payload_test');
    assert.ok(matching.length > 0);

    const row: any = db.prepare('SELECT payload FROM webhook_deliveries WHERE delivery_id = ?')
      .get(matching[0].delivery_id);
    const payload = JSON.parse(row.payload);

    assert.equal(payload.event_id, 'evt-payload-1');
    assert.equal(payload.event_type, 'partner.quote_generated');
    assert.equal(payload.data.quote_id, 'q1');
    assert.equal(payload.data.price_cents, 5000);
    assert.ok(payload.created_at, 'payload should include created_at timestamp');
  });
});
