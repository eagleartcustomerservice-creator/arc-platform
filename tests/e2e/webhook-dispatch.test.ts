/**
 * Webhook Dispatch E2E Test
 *
 * Tests the complete webhook lifecycle from event dispatch through delivery:
 * 1. Register a webhook endpoint (DB seed — developer + endpoint)
 * 2. Dispatch an event via WebhookDispatchService
 * 3. Verify delivery record created with status='pending'
 * 4. Run outbox worker processBatch() in dev mode → delivery succeeds
 * 5. Verify delivery status='success' with delivered_at
 * 6. Dispatch event to multiple endpoints → each gets a delivery
 * 7. Inactive endpoint → skipped during dispatch
 * 8. Outbox worker with mock HTTP client → success on 200
 * 9. Outbox worker with mock HTTP client → retry on 500
 * 10. Max retries exhausted → delivery permanently failed
 * 11. Event type subscription filtering → only matching endpoints receive
 * 12. HMAC signing produces consistent signatures
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { WebhookDispatchService } from '../../dist-app/services/webhookDispatch.js';
import { WebhookOutboxWorker } from '../../dist-app/jobs/webhookOutboxWorker.js';

const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
};

let db: any;

// ─── Seed helpers ──────────────────────────────────────────────

function seedPerson(personId: string) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO people
      (person_id, full_name, email, identity_type, created_at, updated_at)
    VALUES (?, ?, ?, 'collector', ?, ?)
  `).run(personId, personId, `${personId}@test.com`, now, now);
}

function seedDeveloper(devId: string, userId: string) {
  seedPerson(userId);
  const now = Math.floor(Date.now() / 1000);
  db.prepare(`
    INSERT OR IGNORE INTO developer_accounts
      (developer_id, user_id, developer_type, tier, account_status, created_at, updated_at)
    VALUES (?, ?, 'individual', 'free', 'active', ?, ?)
  `).run(devId, userId, now, now);
}

function seedEndpoint(opts: {
  endpointId: string;
  devId: string;
  url?: string;
  secret?: string;
  active?: boolean;
  events?: string[];
  maxRetries?: number;
}) {
  const now = Math.floor(Date.now() / 1000);
  db.prepare(`
    INSERT INTO webhook_endpoints
      (endpoint_id, developer_id, url, secret, is_active, events,
       max_retries, timeout_seconds, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 30, ?, ?)
  `).run(
    opts.endpointId,
    opts.devId,
    opts.url ?? 'https://example.com/webhook',
    opts.secret ?? `whsec_${randomUUID().replace(/-/g, '').slice(0, 32)}`,
    opts.active !== false ? 1 : 0,
    JSON.stringify(opts.events ?? ['partner.order_submitted']),
    opts.maxRetries ?? 3,
    now,
    now,
  );
}

// ─── Setup ─────────────────────────────────────────────────────

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
});

// ─── E2E: Full dispatch → delivery chain ───────────────────────

describe('Webhook Dispatch E2E', () => {
  const devId1 = `dev-${randomUUID().slice(0, 8)}`;
  const userId1 = `user-${randomUUID().slice(0, 8)}`;
  const endpointId1 = `wh_e2e_${randomUUID().slice(0, 8)}`;
  let service: WebhookDispatchService;

  before(() => {
    seedDeveloper(devId1, userId1);
    seedEndpoint({
      endpointId: endpointId1,
      devId: devId1,
      events: ['partner.order_submitted', 'partner.status_updated'],
    });
    service = new WebhookDispatchService(db, silentLogger);
  });

  // ─── Step 1: Dispatch creates pending delivery ──────────────

  it('Step 1: dispatchEvent creates a pending delivery record', () => {
    const eventId = `evt-${randomUUID().slice(0, 8)}`;
    const results = service.dispatchEvent(
      'partner.order_submitted',
      eventId,
      { order_id: 'ord-e2e-1', partner: 'test-lab' },
    );

    assert.ok(results.length >= 1, 'should create at least one delivery');
    assert.equal(results[0].endpoint_id, endpointId1);
    assert.equal(results[0].status, 'pending');
    assert.equal(results[0].event_type, 'partner.order_submitted');

    // Verify in DB
    const row: any = db.prepare(
      'SELECT * FROM webhook_deliveries WHERE delivery_id = ?'
    ).get(results[0].delivery_id);
    assert.ok(row, 'delivery row should exist');
    assert.equal(row.status, 'pending');
    assert.equal(row.event_id, eventId);
    assert.equal(row.attempt_number, 1);
  });

  // ─── Step 2: Outbox worker dev-mode → success ──────────────

  it('Step 2: outbox worker processes pending delivery to success (dev mode)', async () => {
    const eventId = `evt-${randomUUID().slice(0, 8)}`;
    const results = service.dispatchEvent(
      'partner.order_submitted',
      eventId,
      { order_id: 'ord-e2e-2' },
    );
    const deliveryId = results[0].delivery_id;

    // Dev mode = no httpClient → auto-success
    const worker = new WebhookOutboxWorker(db, { batchSize: 50 }, silentLogger);
    const processed = await worker.processBatch();

    assert.ok(processed >= 1, 'should process at least 1 delivery');

    const row: any = db.prepare(
      'SELECT * FROM webhook_deliveries WHERE delivery_id = ?'
    ).get(deliveryId);
    assert.equal(row.status, 'success');
    assert.ok(row.delivered_at, 'should have delivered_at timestamp');
  });

  // ─── Step 3: Event type subscription filtering ─────────────

  it('Step 3: only endpoints subscribed to event type receive deliveries', () => {
    // endpointId1 subscribes to partner.order_submitted + partner.status_updated
    // Dispatch an event it does NOT subscribe to
    const results = service.dispatchEvent(
      'artwork.created',
      `evt-${randomUUID().slice(0, 8)}`,
      { artwork_id: 'art-1' },
    );

    // Should produce no deliveries for endpointId1 (wrong event type)
    const matching = results.filter(r => r.endpoint_id === endpointId1);
    assert.equal(matching.length, 0, 'endpoint should not receive unsubscribed events');
  });

  // ─── Step 4: Multiple endpoints receive same event ─────────

  it('Step 4: dispatches to multiple subscribed endpoints', () => {
    const devId2 = `dev-${randomUUID().slice(0, 8)}`;
    const userId2 = `user-${randomUUID().slice(0, 8)}`;
    const endpointId2 = `wh_e2e_${randomUUID().slice(0, 8)}`;

    seedDeveloper(devId2, userId2);
    seedEndpoint({
      endpointId: endpointId2,
      devId: devId2,
      events: ['partner.order_submitted'],
    });

    const results = service.dispatchEvent(
      'partner.order_submitted',
      `evt-${randomUUID().slice(0, 8)}`,
      { order_id: 'ord-e2e-multi' },
    );

    const ep1 = results.find(r => r.endpoint_id === endpointId1);
    const ep2 = results.find(r => r.endpoint_id === endpointId2);
    assert.ok(ep1, 'endpoint 1 should receive delivery');
    assert.ok(ep2, 'endpoint 2 should receive delivery');
    assert.equal(ep1!.status, 'pending');
    assert.equal(ep2!.status, 'pending');
  });

  // ─── Step 5: Inactive endpoint is skipped ──────────────────

  it('Step 5: inactive endpoint does not receive deliveries', () => {
    const devId3 = `dev-${randomUUID().slice(0, 8)}`;
    const userId3 = `user-${randomUUID().slice(0, 8)}`;
    const inactiveId = `wh_inactive_${randomUUID().slice(0, 8)}`;

    seedDeveloper(devId3, userId3);
    seedEndpoint({
      endpointId: inactiveId,
      devId: devId3,
      events: ['partner.order_submitted'],
      active: false,
    });

    const results = service.dispatchEvent(
      'partner.order_submitted',
      `evt-${randomUUID().slice(0, 8)}`,
      { order_id: 'ord-e2e-inactive' },
    );

    const inactive = results.find(r => r.endpoint_id === inactiveId);
    assert.equal(inactive, undefined, 'inactive endpoint should not receive delivery');
  });

  // ─── Step 6: HMAC signing is deterministic ─────────────────

  it('Step 6: HMAC signing produces consistent hex digest', () => {
    const payload = JSON.stringify({ event: 'test', id: '123' });
    const secret = 'my-webhook-secret';

    const sig1 = WebhookDispatchService.signPayload(payload, secret);
    const sig2 = WebhookDispatchService.signPayload(payload, secret);

    assert.equal(sig1, sig2, 'same payload + secret should produce same signature');
    assert.equal(sig1.length, 64, 'SHA-256 hex digest is 64 chars');
    assert.match(sig1, /^[0-9a-f]{64}$/, 'should be lowercase hex');
  });

  // ─── Step 7: Different payloads produce different signatures ─

  it('Step 7: different payloads produce different signatures', () => {
    const secret = 'my-webhook-secret';
    const sig1 = WebhookDispatchService.signPayload('{"a":1}', secret);
    const sig2 = WebhookDispatchService.signPayload('{"a":2}', secret);
    assert.notEqual(sig1, sig2);
  });
});

// ─── Outbox Worker: HTTP client flows ──────────────────────────

describe('Webhook Outbox Worker E2E', () => {
  // ─── Step 8: Mock HTTP 200 → success ──────────────────────

  it('Step 8: HTTP 200 response marks delivery as success', async () => {
    const devId = `dev-${randomUUID().slice(0, 8)}`;
    const userId = `user-${randomUUID().slice(0, 8)}`;
    const endpointId = `wh_http_${randomUUID().slice(0, 8)}`;

    seedDeveloper(devId, userId);
    seedEndpoint({ endpointId, devId, events: ['test.event'] });

    // Seed a pending delivery directly
    const deliveryId = `wdel_${randomUUID().slice(0, 12)}`;
    const now = Math.floor(Date.now() / 1000);
    db.prepare(`
      INSERT INTO webhook_deliveries
        (delivery_id, endpoint_id, event_id, event_type, payload, status, attempt_number, created_at)
      VALUES (?, ?, ?, 'test.event', '{"ok":true}', 'pending', 1, ?)
    `).run(deliveryId, endpointId, `evt-${randomUUID().slice(0, 8)}`, now);

    const mockHttp = async () => ({ status: 200, body: 'OK' });
    const worker = new WebhookOutboxWorker(db, {
      batchSize: 10,
      httpClient: mockHttp,
    }, silentLogger);

    await worker.processBatch();

    const row: any = db.prepare(
      'SELECT * FROM webhook_deliveries WHERE delivery_id = ?'
    ).get(deliveryId);
    assert.equal(row.status, 'success');
    assert.ok(row.delivered_at);
    assert.equal(row.http_status_code, 200);
  });

  // ─── Step 9: Mock HTTP 500 → retry ────────────────────────

  it('Step 9: HTTP 500 response triggers retry with backoff', async () => {
    const devId = `dev-${randomUUID().slice(0, 8)}`;
    const userId = `user-${randomUUID().slice(0, 8)}`;
    const endpointId = `wh_retry_${randomUUID().slice(0, 8)}`;

    seedDeveloper(devId, userId);
    seedEndpoint({ endpointId, devId, events: ['test.event'], maxRetries: 3 });

    const deliveryId = `wdel_${randomUUID().slice(0, 12)}`;
    const now = Math.floor(Date.now() / 1000);
    db.prepare(`
      INSERT INTO webhook_deliveries
        (delivery_id, endpoint_id, event_id, event_type, payload, status, attempt_number, created_at)
      VALUES (?, ?, ?, 'test.event', '{"ok":true}', 'pending', 1, ?)
    `).run(deliveryId, endpointId, `evt-${randomUUID().slice(0, 8)}`, now);

    const mockHttp = async () => ({ status: 500, body: 'Internal Server Error' });
    const worker = new WebhookOutboxWorker(db, {
      batchSize: 10,
      httpClient: mockHttp,
    }, silentLogger);

    await worker.processBatch();

    const row: any = db.prepare(
      'SELECT * FROM webhook_deliveries WHERE delivery_id = ?'
    ).get(deliveryId);
    assert.equal(row.status, 'retrying', 'should be retrying after first failure');
    assert.ok(row.next_retry_at, 'should have next_retry_at set');
    assert.ok(row.next_retry_at > now, 'next_retry_at should be in the future');
    assert.equal(row.attempt_number, 2, 'attempt_number should increment');
  });

  // ─── Step 10: Max retries exhausted → permanent failure ───

  it('Step 10: exhausted retries mark delivery as permanently failed', async () => {
    const devId = `dev-${randomUUID().slice(0, 8)}`;
    const userId = `user-${randomUUID().slice(0, 8)}`;
    const endpointId = `wh_fail_${randomUUID().slice(0, 8)}`;

    seedDeveloper(devId, userId);
    seedEndpoint({ endpointId, devId, events: ['test.event'], maxRetries: 2 });

    // Delivery already at max attempts, set next_retry_at to past so worker picks it up
    const deliveryId = `wdel_${randomUUID().slice(0, 12)}`;
    const past = Math.floor(Date.now() / 1000) - 60;
    db.prepare(`
      INSERT INTO webhook_deliveries
        (delivery_id, endpoint_id, event_id, event_type, payload, status, attempt_number, next_retry_at, created_at)
      VALUES (?, ?, ?, 'test.event', '{"ok":true}', 'retrying', ?, ?, ?)
    `).run(deliveryId, endpointId, `evt-${randomUUID().slice(0, 8)}`, 2, past, past);

    const mockHttp = async () => ({ status: 503, body: 'Unavailable' });
    const worker = new WebhookOutboxWorker(db, {
      batchSize: 10,
      httpClient: mockHttp,
    }, silentLogger);

    await worker.processBatch();

    const row: any = db.prepare(
      'SELECT * FROM webhook_deliveries WHERE delivery_id = ?'
    ).get(deliveryId);
    assert.equal(row.status, 'failed', 'should be permanently failed');
    assert.ok(row.error_message, 'should have error_message');
  });

  // ─── Step 11: Endpoint health tracking ────────────────────

  it('Step 11: getEndpointHealth returns accurate success/failure counts', () => {
    const service = new WebhookDispatchService(db, silentLogger);
    const devId = `dev-${randomUUID().slice(0, 8)}`;
    const userId = `user-${randomUUID().slice(0, 8)}`;
    const endpointId = `wh_health_${randomUUID().slice(0, 8)}`;

    seedDeveloper(devId, userId);
    seedEndpoint({ endpointId, devId, events: ['test.event'] });

    const now = Math.floor(Date.now() / 1000);
    // Seed 3 success + 1 failed deliveries
    for (let i = 0; i < 3; i++) {
      db.prepare(`
        INSERT INTO webhook_deliveries
          (delivery_id, endpoint_id, event_id, event_type, payload, status, attempt_number, delivered_at, created_at)
        VALUES (?, ?, ?, 'test.event', '{}', 'success', 1, ?, ?)
      `).run(`wdel_s${i}_${randomUUID().slice(0, 6)}`, endpointId, `evt-s${i}`, now, now);
    }
    db.prepare(`
      INSERT INTO webhook_deliveries
        (delivery_id, endpoint_id, event_id, event_type, payload, status, attempt_number, error_message, created_at)
      VALUES (?, ?, ?, 'test.event', '{}', 'failed', 3, 'Max retries', ?)
    `).run(`wdel_f1_${randomUUID().slice(0, 6)}`, endpointId, 'evt-f1', now);

    const health = service.getEndpointHealth(endpointId);
    assert.equal(health.endpoint_id, endpointId);
    assert.equal(health.total, 4);
    assert.equal(health.success, 3);
    assert.equal(health.failed, 1);
    assert.ok(health.failure_rate > 0 && health.failure_rate < 1);
  });

  // ─── Step 12: Query deliveries by event ───────────────────

  it('Step 12: getDeliveriesByEvent returns all deliveries for an event', () => {
    const service = new WebhookDispatchService(db, silentLogger);
    const devId = `dev-${randomUUID().slice(0, 8)}`;
    const userId = `user-${randomUUID().slice(0, 8)}`;
    const ep1 = `wh_q1_${randomUUID().slice(0, 8)}`;
    const ep2 = `wh_q2_${randomUUID().slice(0, 8)}`;

    seedDeveloper(devId, userId);
    seedEndpoint({ endpointId: ep1, devId, events: ['query.test'] });
    seedEndpoint({ endpointId: ep2, devId, events: ['query.test'] });

    const eventId = `evt-query-${randomUUID().slice(0, 8)}`;
    const results = service.dispatchEvent('query.test', eventId, { data: 'test' });
    assert.ok(results.length >= 2, 'should dispatch to both endpoints');

    const deliveries = service.getDeliveriesByEvent(eventId);
    assert.ok(deliveries.length >= 2, 'should find deliveries for both endpoints');
    for (const d of deliveries) {
      assert.equal(d.event_id, eventId);
    }
  });
});
