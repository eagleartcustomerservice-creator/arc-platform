/**
 * Performance Monitoring Route Tests
 *
 * Covers: metrics, queries, cache, slow-queries, health, reset, threshold, summary
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import performanceRoutes from '../../dist-app/routes/performance.js';

describe('Performance Monitoring Routes', () => {
  let app: FastifyInstance;

  before(async () => {
    process.env.NODE_ENV = 'test';
    app = Fastify({ logger: false });
    await app.register(performanceRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
  });

  // ─── GET /ops/performance/metrics ──────────────────────────────

  it('GET /ops/performance/metrics returns comprehensive metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/performance/metrics' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.health);
    assert.ok(body.data.timestamp);
  });

  // ─── GET /ops/performance/queries ─────────────────────────────

  it('GET /ops/performance/queries returns query metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/performance/queries' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.timestamp);
  });

  // ─── GET /ops/performance/cache ───────────────────────────────

  it('GET /ops/performance/cache returns cache metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/performance/cache' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.hitRatioPercentage);
  });

  // ─── GET /ops/performance/slow-queries ────────────────────────

  it('GET /ops/performance/slow-queries returns slow query list', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/performance/slow-queries' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.slowQueries));
    assert.ok(typeof body.data.count === 'number');
    assert.ok(body.data.threshold >= 0);
  });

  it('GET /ops/performance/slow-queries respects limit param', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/performance/slow-queries?limit=5' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.data.slowQueries.length <= 5);
  });

  // ─── GET /ops/performance/health ──────────────────────────────

  it('GET /ops/performance/health returns health status', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/performance/health' });
    // Fresh metrics should be healthy (200)
    assert.ok([200, 429, 503].includes(res.statusCode));
    const body = res.json();
    assert.ok(['healthy', 'degraded', 'unhealthy'].includes(body.health));
    assert.ok(body.checks);
    assert.ok(body.checks.queries);
    assert.ok(body.checks.cache);
    assert.ok(body.checks.responseTime);
  });

  // ─── POST /ops/performance/reset ──────────────────────────────

  it('POST /ops/performance/reset clears metrics', async () => {
    const res = await app.inject({ method: 'POST', url: '/ops/performance/reset' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.message, 'Performance metrics reset');
  });

  // ─── PUT /ops/performance/threshold ──────────────────────────

  it('PUT /ops/performance/threshold updates slow query threshold', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/ops/performance/threshold',
      payload: { threshold: 50 },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.threshold, 50);
  });

  it('PUT /ops/performance/threshold rejects invalid threshold', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/ops/performance/threshold',
      payload: { threshold: 5000 },
    });
    assert.equal(res.statusCode, 400);
    // Schema validation (threshold > 1000) returns Fastify's default error or app's custom error
    const body = res.json();
    assert.ok(body.ok === false || body.error === 'Bad Request', `Expected validation error, got: ${JSON.stringify(body)}`);
  });

  it('PUT /ops/performance/threshold rejects zero', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/ops/performance/threshold',
      payload: { threshold: 0 },
    });
    assert.equal(res.statusCode, 400);
  });

  // ─── GET /ops/performance/summary ─────────────────────────────

  it('GET /ops/performance/summary returns dashboard summary', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/performance/summary' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.health);
    assert.ok(body.data.summary);
    assert.ok(typeof body.data.summary.totalQueries === 'number');
    assert.ok(body.data.summary.uptime);
  });
});
