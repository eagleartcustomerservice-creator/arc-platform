/**
 * Request Logger & Observability Tests (P6)
 *
 * Tests:
 *   1. GET    /ops/observability/requests       — Query request logs
 *   2. GET    /ops/observability/performance    — Aggregated performance metrics
 *   3. GET    /ops/observability/errors         — Error rate & breakdown
 *   4. GET    /ops/observability/slow           — Slow request analysis
 *   5. POST   /ops/observability/rollup         — Trigger metrics rollup
 *
 * Also tests the RequestLoggerService directly:
 *   - Buffered writes and flush
 *   - Query with filters
 *   - Slow query detection
 *   - Error rate calculation
 *   - Percentile rollups (p50/p95/p99)
 *   - Buffer overflow auto-flush
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import observabilityRoutes from '../../dist-app/routes/observability.js';
import { RequestLoggerService } from '../../dist-app/services/requestLogger.js';

// ── Test Setup ──────────────────────────────────────────────────

let app: FastifyInstance;
let db: any;

/** Convert JS Date to SQLite datetime format 'YYYY-MM-DD HH:MM:SS'. */
function toSqliteDatetime(date: Date): string {
  return date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
}

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();

  app = Fastify({ logger: false });
  (app as any).decorate('db', db);

  // Decorate with RequestLoggerService at root scope (required by observability routes after v1.6)
  const requestLogger = new RequestLoggerService(db);
  requestLogger.start();
  (app as any).decorate('requestLogger', requestLogger);

  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: 'test-obs-admin',
      roles: ['admin'],
      caps: [
        'cap:ops.observability.read',
      ],
      scopes: ['admin'],
      ip_ref: '127.0.0.1',
      device_ref: 'test',
      session_id: 'sess-test',
    };
  });

  await app.register(observabilityRoutes);
  await app.ready();
});

after(async () => {
  // Stop the request logger timer to prevent test from hanging
  const rl = (app as any).requestLogger;
  if (rl) rl.stop();
  await app.close();
});

// ── Helper: seed request log entries directly ───────────────────

function seedLogEntry(svc: RequestLoggerService, overrides: Partial<{
  method: string;
  path: string;
  status_code: number;
  response_time_ms: number;
  ip_address: string;
  actor_id: string;
  timestamp: string;
  error_code: string;
  correlation_id: string;
  user_agent: string;
}> = {}): void {
  svc.log({
    timestamp: overrides.timestamp || toSqliteDatetime(new Date()),
    method: overrides.method || 'GET',
    path: overrides.path || '/api/test',
    status_code: overrides.status_code ?? 200,
    response_time_ms: overrides.response_time_ms ?? 50,
    ip_address: overrides.ip_address || '10.0.0.1',
    actor_id: overrides.actor_id || null,
    user_agent: overrides.user_agent || 'test-agent',
    error_code: overrides.error_code || null,
    correlation_id: overrides.correlation_id || null,
  });
}

// ── Service Direct Tests ─────────────────────────────────────────

describe('RequestLoggerService — direct tests', () => {

  it('log and flush writes entries to DB', () => {
    const svc = new RequestLoggerService(db);
    seedLogEntry(svc, { path: '/flush-test' });
    seedLogEntry(svc, { path: '/flush-test' });

    const flushed = svc.flush();
    assert.equal(flushed, 2);

    const rows = svc.query({ path: '/flush-test' });
    assert.equal(rows.length, 2);
  });

  it('flush returns 0 when buffer is empty', () => {
    const svc = new RequestLoggerService(db);
    const flushed = svc.flush();
    assert.equal(flushed, 0);
  });

  it('buffer auto-flushes at 100 entries', () => {
    const svc = new RequestLoggerService(db);

    for (let i = 0; i < 100; i++) {
      seedLogEntry(svc, { path: '/auto-flush-test' });
    }

    // Buffer should have auto-flushed at 100
    assert.equal(svc.getBufferSize(), 0);

    const rows = svc.query({ path: '/auto-flush-test', limit: 200 });
    assert.equal(rows.length, 100);
  });

  it('query filters by path', () => {
    const svc = new RequestLoggerService(db);
    seedLogEntry(svc, { path: '/unique-path-a' });
    seedLogEntry(svc, { path: '/unique-path-b' });
    svc.flush();

    const results = svc.query({ path: '/unique-path-a' });
    assert.equal(results.length, 1);
    assert.equal(results[0].path, '/unique-path-a');
  });

  it('query filters by minStatus', () => {
    const svc = new RequestLoggerService(db);
    seedLogEntry(svc, { path: '/status-filter', status_code: 200 });
    seedLogEntry(svc, { path: '/status-filter', status_code: 404 });
    seedLogEntry(svc, { path: '/status-filter', status_code: 500 });
    svc.flush();

    const errors = svc.query({ path: '/status-filter', minStatus: 400 });
    assert.equal(errors.length, 2);
    for (const e of errors) {
      assert.ok(e.status_code >= 400);
    }
  });

  it('query filters by method', () => {
    const svc = new RequestLoggerService(db);
    seedLogEntry(svc, { path: '/method-filter', method: 'POST' });
    seedLogEntry(svc, { path: '/method-filter', method: 'GET' });
    svc.flush();

    const posts = svc.query({ path: '/method-filter', method: 'POST' });
    assert.equal(posts.length, 1);
    assert.equal(posts[0].method, 'POST');
  });

  it('getSlowQueries returns entries above threshold', () => {
    const svc = new RequestLoggerService(db);
    seedLogEntry(svc, { path: '/slow-test', response_time_ms: 50 });
    seedLogEntry(svc, { path: '/slow-test', response_time_ms: 2000 });
    seedLogEntry(svc, { path: '/slow-test', response_time_ms: 5000 });
    svc.flush();

    const slow = svc.getSlowQueries(1000);
    assert.ok(slow.length >= 2);
    for (const entry of slow) {
      assert.ok(entry.response_time_ms >= 1000);
    }
  });

  it('getErrorRate computes correct rate', () => {
    const svc = new RequestLoggerService(db);
    const since = toSqliteDatetime(new Date());

    // Seed 8 OK + 2 errors
    for (let i = 0; i < 8; i++) {
      seedLogEntry(svc, { path: '/error-rate', status_code: 200, timestamp: toSqliteDatetime(new Date(Date.now() + 1000)) });
    }
    for (let i = 0; i < 2; i++) {
      seedLogEntry(svc, { path: '/error-rate', status_code: 500, timestamp: toSqliteDatetime(new Date(Date.now() + 1000)) });
    }
    svc.flush();

    const rate = svc.getErrorRate(since);
    assert.ok(rate.total >= 10);
    assert.ok(rate.errors >= 2);
    assert.ok(rate.rate > 0);
    assert.ok(rate.rate <= 1);
  });

  it('rollupMetrics creates aggregated metrics', () => {
    const svc = new RequestLoggerService(db);
    const hourAgo = toSqliteDatetime(new Date(Date.now() - 3600_000));
    const now = toSqliteDatetime(new Date());

    // Seed entries with varied response times
    seedLogEntry(svc, { path: '/rollup-test', response_time_ms: 10, timestamp: toSqliteDatetime(new Date(Date.now() - 1800_000)) });
    seedLogEntry(svc, { path: '/rollup-test', response_time_ms: 50, timestamp: toSqliteDatetime(new Date(Date.now() - 1700_000)) });
    seedLogEntry(svc, { path: '/rollup-test', response_time_ms: 100, timestamp: toSqliteDatetime(new Date(Date.now() - 1600_000)) });
    seedLogEntry(svc, { path: '/rollup-test', response_time_ms: 200, timestamp: toSqliteDatetime(new Date(Date.now() - 1500_000)) });
    seedLogEntry(svc, { path: '/rollup-test', response_time_ms: 500, timestamp: toSqliteDatetime(new Date(Date.now() - 1400_000)) });
    svc.flush();

    const created = svc.rollupMetrics(hourAgo, now);
    assert.ok(created >= 1);

    const metrics = svc.getMetrics({ path: '/rollup-test' });
    assert.ok(metrics.length >= 1);

    const m = metrics[0];
    assert.equal(m.request_count, 5);
    assert.ok(m.p50_ms !== null);
    assert.ok(m.p95_ms !== null);
    assert.ok(m.p99_ms !== null);
    assert.ok(m.avg_ms !== null);
    assert.ok((m.avg_ms as number) > 0);
  });

  it('rollupMetrics is idempotent', () => {
    const svc = new RequestLoggerService(db);
    const hourAgo = toSqliteDatetime(new Date(Date.now() - 7200_000));
    const now = toSqliteDatetime(new Date(Date.now() - 3600_000));

    // Seed a unique path for this test
    seedLogEntry(svc, { path: '/idempotent-rollup', response_time_ms: 100, timestamp: toSqliteDatetime(new Date(Date.now() - 5400_000)) });
    svc.flush();

    const first = svc.rollupMetrics(hourAgo, now);
    const second = svc.rollupMetrics(hourAgo, now);

    // Second run should create 0 new metrics
    assert.equal(second, 0);
  });

  it('getMetrics returns empty for unknown path', () => {
    const svc = new RequestLoggerService(db);
    const metrics = svc.getMetrics({ path: '/nonexistent-path-xyz' });
    assert.equal(metrics.length, 0);
  });
});

// ── Route Tests ─────────────────────────────────────────────────

describe('GET /ops/observability/requests', () => {

  it('returns request logs', async () => {
    // Seed some entries directly
    const svc = new RequestLoggerService(db);
    seedLogEntry(svc, { path: '/route-test-requests', status_code: 200 });
    seedLogEntry(svc, { path: '/route-test-requests', status_code: 404 });
    svc.flush();

    const res = await app.inject({
      method: 'GET',
      url: '/ops/observability/requests?path=%2Froute-test-requests',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.ok(body.count >= 2);
    assert.ok(Array.isArray(body.entries));
  });

  it('filters by min_status', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/observability/requests?min_status=400',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    for (const entry of body.entries) {
      assert.ok(entry.status_code >= 400);
    }
  });
});

describe('GET /ops/observability/performance', () => {

  it('returns performance metrics', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/observability/performance',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.metrics));
  });
});

describe('GET /ops/observability/errors', () => {

  it('returns error rate data', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/observability/errors',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.ok(typeof body.total === 'number');
    assert.ok(typeof body.errors === 'number');
    assert.ok(typeof body.rate === 'number');
    assert.ok(Array.isArray(body.top_errors));
  });
});

describe('GET /ops/observability/slow', () => {

  it('returns slow requests with default threshold', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/observability/slow',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.equal(body.threshold_ms, 1000);
    assert.ok(Array.isArray(body.entries));
  });

  it('accepts custom threshold_ms', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/observability/slow?threshold_ms=100',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.threshold_ms, 100);
  });
});

describe('POST /ops/observability/rollup', () => {

  it('triggers metrics rollup', async () => {
    // Seed some data first
    const svc = new RequestLoggerService(db);
    seedLogEntry(svc, {
      path: '/rollup-route-test',
      response_time_ms: 150,
      timestamp: toSqliteDatetime(new Date(Date.now() - 1800_000)),
    });
    svc.flush();

    const res = await app.inject({
      method: 'POST',
      url: '/ops/observability/rollup',
      payload: {},
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.ok(typeof body.metrics_created === 'number');
    assert.ok(body.period_start);
    assert.ok(body.period_end);
  });

  it('accepts custom period', async () => {
    const periodStart = toSqliteDatetime(new Date(Date.now() - 7200_000));
    const periodEnd = toSqliteDatetime(new Date(Date.now() - 3600_000));

    const res = await app.inject({
      method: 'POST',
      url: '/ops/observability/rollup',
      payload: {
        period_start: periodStart,
        period_end: periodEnd,
      },
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.equal(body.period_start, periodStart);
    assert.equal(body.period_end, periodEnd);
  });
});
