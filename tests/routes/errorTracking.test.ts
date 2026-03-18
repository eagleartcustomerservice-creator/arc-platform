/**
 * Error Tracking + Payout Monitoring Route Tests
 *
 * Tests operational monitoring routes for error events, alerts,
 * payout health, ledger reconciliation, and financial health.
 *
 * 10 tests.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import Fastify from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import { randomUUID, createHash } from 'crypto';

describe('Error Tracking Routes', () => {
  let app: any;
  let db: any;

  beforeEach(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request: any) => {
      request.actor = { actor_person_id: 'admin-1', roles: ['admin'] };
    });
    const errorTrackingRoutes = (await import('../../dist-app/routes/errorTracking.js')).default;
    await app.register(errorTrackingRoutes);
    await app.ready();

    // Seed error event
    const now = new Date().toISOString();
    const fingerprint = createHash('sha256').update('test-error').digest('hex').slice(0, 64);
    const errorId = randomUUID();
    const contextId = randomUUID();
    (app as any)._testErrorId = errorId;
    db.prepare(`INSERT INTO error_events (error_id, error_type, error_message, error_fingerprint, severity, occurrence_count, first_seen_at, last_seen_at) VALUES (?, 'TypeError', 'Cannot read property', ?, 'error', 3, ?, ?)`).run(errorId, fingerprint, now, now);
    db.prepare(`INSERT INTO error_contexts (context_id, error_id, request_method, request_url, occurred_at) VALUES (?, ?, 'GET', '/api/test', ?)`).run(contextId, errorId, now);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('GET /ops/errors/recent returns recent errors', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/errors/recent' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data.errors));
    assert.ok(body.data.count >= 1);
  });

  it('GET /ops/errors/:error_id returns error details', async () => {
    const res = await app.inject({ method: 'GET', url: `/ops/errors/${(app as any)._testErrorId}` });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
  });

  it('GET /ops/errors/:error_id returns 404 for unknown error', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/errors/nonexistent' });
    assert.strictEqual(res.statusCode, 404);
  });

  it('GET /ops/errors/stats returns error statistics', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/errors/stats' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(typeof body.data.stats.total_errors === 'number');
  });

  it('GET /ops/alerts/active returns active alerts', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/alerts/active' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data.alerts));
  });
});

describe('Payout Monitoring Routes', () => {
  let app: any;
  let db: any;

  beforeEach(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request: any) => {
      request.actor = { actor_person_id: 'admin-1', roles: ['admin'] };
    });
    const payoutMonitoringRoutes = (await import('../../dist-app/routes/payoutMonitoring.js')).default;
    await app.register(payoutMonitoringRoutes);
    await app.ready();
  });

  it('GET /ops/payouts/health returns payout health', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/payouts/health' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data.health);
  });

  it('GET /ops/payouts/failed returns failed payouts', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/payouts/failed' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data.failed_payouts));
  });

  it('GET /ops/ledger/reconciliation returns reconciliation status', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/ledger/reconciliation' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data.reconciliation);
  });

  it('GET /ops/financial/health returns financial health summary', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/financial/health' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data.summary);
    assert.ok('overall_status' in body.data);
  });

  it('GET /ops/payouts/summary returns quick monitoring summary', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/payouts/summary' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data.summary);
    assert.ok('status' in body.data);
  });
});
