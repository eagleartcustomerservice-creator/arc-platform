/**
 * Webhook Outbox Worker Tests (Sprint P14)
 *
 * Tests the background webhook delivery worker: batch processing,
 * dev-mode auto-success, HTTP client delivery, retry backoff,
 * permanent failure, and stats tracking.
 *
 * 10 tests across 3 describe blocks.
 */
import { describe, it, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { WebhookOutboxWorker } from '../../dist-app/jobs/webhookOutboxWorker.js';

// ============================================================
// HELPERS
// ============================================================

let db: any;

const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {}
};

/** Seed a person (developer_accounts FK → people.person_id) */
function seedPerson(personId: string) {
  const isoNow = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, full_name, email, identity_type, created_at, updated_at)
     VALUES (?, ?, ?, 'collector', ?, ?)`
  ).run(personId, personId, `${personId}@test.com`, isoNow, isoNow);
}

function seedEndpoint(opts?: { endpointId?: string; active?: boolean; maxRetries?: number }): string {
  const id = opts?.endpointId || `wh_${randomUUID().slice(0, 12)}`;
  const userId = `user-${randomUUID().slice(0, 8)}`;
  const devId = `dev-${randomUUID().slice(0, 8)}`;
  const now = Math.floor(Date.now() / 1000);

  seedPerson(userId);
  db.prepare(
    `INSERT OR IGNORE INTO developer_accounts (developer_id, user_id, developer_type, tier, account_status, created_at, updated_at)
     VALUES (?, ?, 'individual', 'free', 'active', ?, ?)`
  ).run(devId, userId, now, now);
  db.prepare(
    `INSERT INTO webhook_endpoints (endpoint_id, developer_id, url, secret, is_active, events, max_retries, timeout_seconds, created_at, updated_at)
     VALUES (?, ?, 'https://example.com/webhook', 'secret123', ?, '["test.event"]', ?, 30, ?, ?)`
  ).run(id, devId, opts?.active !== false ? 1 : 0, opts?.maxRetries ?? 3, now, now);
  return id;
}

function seedDelivery(opts: {
  endpointId: string;
  status?: string;
  attemptNumber?: number;
  nextRetryAt?: number;
  deliveryId?: string;
}): string {
  const id = opts.deliveryId || `wdel_${randomUUID().slice(0, 12)}`;
  const now = Math.floor(Date.now() / 1000);
  db.prepare(
    `INSERT INTO webhook_deliveries (delivery_id, endpoint_id, event_id, event_type, payload, status, attempt_number, next_retry_at, created_at)
     VALUES (?, ?, ?, 'test.event', '{"test":true}', ?, ?, ?, ?)`
  ).run(id, opts.endpointId, `evt-${randomUUID().slice(0, 8)}`, opts.status ?? 'pending', opts.attemptNumber ?? 1, opts.nextRetryAt ?? null, now);
  return id;
}

// ============================================================
// TESTS
// ============================================================

before(() => {
  db = migrate();
});

describe('processBatch — dev mode (no httpClient)', () => {
  it('marks pending deliveries as success in dev mode', async () => {
    const endpointId = seedEndpoint();
    const deliveryId = seedDelivery({ endpointId, status: 'pending' });

    const worker = new WebhookOutboxWorker(db, { batchSize: 10 }, silentLogger);
    const processed = await worker.processBatch();

    assert.ok(processed >= 1);
    const row: any = db.prepare('SELECT * FROM webhook_deliveries WHERE delivery_id = ?').get(deliveryId);
    assert.equal(row.status, 'success');
    assert.ok(row.delivered_at);
  });

  it('returns 0 when no pending deliveries exist', async () => {
    const worker = new WebhookOutboxWorker(db, { batchSize: 10 }, silentLogger);
    // Ensure no pending deliveries (previous tests marked them success)
    const count = await worker.processBatch();
    assert.equal(count, 0);
  });

  it('marks delivery as failed when endpoint is inactive', async () => {
    const endpointId = seedEndpoint({ active: false });
    const deliveryId = seedDelivery({ endpointId, status: 'pending' });

    const worker = new WebhookOutboxWorker(db, { batchSize: 10 }, silentLogger);
    await worker.processBatch();

    const row: any = db.prepare('SELECT * FROM webhook_deliveries WHERE delivery_id = ?').get(deliveryId);
    assert.equal(row.status, 'failed');
    assert.ok(row.error_message?.includes('inactive'));
  });
});

describe('processBatch — with httpClient', () => {
  it('marks delivery as success on 200 response', async () => {
    const endpointId = seedEndpoint();
    const deliveryId = seedDelivery({ endpointId, status: 'pending' });

    const mockHttp = async () => ({ status: 200, body: 'ok' });
    const worker = new WebhookOutboxWorker(db, { batchSize: 10, httpClient: mockHttp }, silentLogger);
    await worker.processBatch();

    const row: any = db.prepare('SELECT * FROM webhook_deliveries WHERE delivery_id = ?').get(deliveryId);
    assert.equal(row.status, 'success');
    assert.equal(row.http_status_code, 200);
  });

  it('retries delivery on 500 response', async () => {
    const endpointId = seedEndpoint({ maxRetries: 3 });
    const deliveryId = seedDelivery({ endpointId, status: 'pending', attemptNumber: 1 });

    const mockHttp = async () => ({ status: 500, body: 'error' });
    const worker = new WebhookOutboxWorker(db, { batchSize: 10, httpClient: mockHttp }, silentLogger);
    await worker.processBatch();

    const row: any = db.prepare('SELECT * FROM webhook_deliveries WHERE delivery_id = ?').get(deliveryId);
    assert.equal(row.status, 'retrying');
    assert.equal(row.attempt_number, 2);
    assert.ok(row.next_retry_at, 'should have next_retry_at set');
  });

  it('marks delivery as failed when max retries exceeded', async () => {
    const endpointId = seedEndpoint({ maxRetries: 2 });
    const deliveryId = seedDelivery({ endpointId, status: 'pending', attemptNumber: 2 });

    const mockHttp = async () => ({ status: 500, body: 'error' });
    const worker = new WebhookOutboxWorker(db, { batchSize: 10, httpClient: mockHttp }, silentLogger);
    await worker.processBatch();

    const row: any = db.prepare('SELECT * FROM webhook_deliveries WHERE delivery_id = ?').get(deliveryId);
    assert.equal(row.status, 'failed');
    assert.equal(row.attempt_number, 3);
  });

  it('retries on network error (thrown exception)', async () => {
    const endpointId = seedEndpoint({ maxRetries: 5 });
    const deliveryId = seedDelivery({ endpointId, status: 'pending', attemptNumber: 1 });

    const mockHttp = async () => { throw new Error('ECONNREFUSED'); };
    const worker = new WebhookOutboxWorker(db, { batchSize: 10, httpClient: mockHttp }, silentLogger);
    await worker.processBatch();

    const row: any = db.prepare('SELECT * FROM webhook_deliveries WHERE delivery_id = ?').get(deliveryId);
    assert.equal(row.status, 'retrying');
    assert.ok(row.error_message?.includes('ECONNREFUSED'));
  });
});

describe('start / stop / getStats', () => {
  it('start and stop without errors', async () => {
    const worker = new WebhookOutboxWorker(db, { intervalMs: 100000 }, silentLogger);
    worker.start();
    // Wait a tick for the immediate processBatch() to run
    await new Promise(r => setTimeout(r, 50));
    worker.stop();
    // Should not throw
  });

  it('getStats returns status counts', () => {
    const worker = new WebhookOutboxWorker(db, {}, silentLogger);
    const stats = worker.getStats();
    assert.ok('pending' in stats);
    assert.ok('retrying' in stats);
    assert.ok('failed' in stats);
    assert.ok('success' in stats);
    assert.ok(typeof stats.success === 'number');
  });
});
