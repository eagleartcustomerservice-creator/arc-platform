/**
 * Business Metrics + Dashboard Route Tests
 *
 * Tests operational monitoring routes that now use fastify.db (previously getDatabase).
 * Covers: GMV, conversion, revenue, marketplace, artist metrics, and dashboard overview.
 *
 * 10 tests.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import Fastify from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import { randomUUID } from 'crypto';

describe('Business Metrics Routes', () => {
  let app: any;
  let db: any;

  beforeEach(async () => {
    db = migrate();
    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request: any) => {
      request.actor = { actor_person_id: 'admin-1', roles: ['admin'] };
    });
    const businessMetricsRoutes = (await import('../../dist-app/routes/businessMetrics.js')).default;
    await app.register(businessMetricsRoutes);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('GET /ops/metrics/business returns all metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/metrics/business' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data);
  });

  it('GET /ops/metrics/gmv returns GMV metrics with numeric values', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/metrics/gmv' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data.gmv);
    assert.ok(body.data.summary);
    assert.strictEqual(typeof body.data.gmv.all_time_usd, 'number');
  });

  it('GET /ops/metrics/conversion returns conversion data', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/metrics/conversion' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.strictEqual(typeof body.data.conversion.cart_to_order_rate, 'number');
  });

  it('GET /ops/metrics/revenue returns revenue breakdown', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/metrics/revenue' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.strictEqual(typeof body.data.revenue.net_revenue_usd, 'number');
  });

  it('GET /ops/metrics/marketplace returns marketplace health', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/metrics/marketplace' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(typeof body.data.marketplace.active_listings === 'number');
  });

  it('GET /ops/metrics/summary returns all-in-one summary', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/metrics/summary' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data.summary);
    assert.ok('gmv_today' in body.data.summary);
    assert.ok('active_listings' in body.data.summary);
  });
});

describe('Dashboard Routes', () => {
  let app: any;
  let db: any;

  beforeEach(async () => {
    db = migrate();
    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request: any) => {
      request.actor = { actor_person_id: 'admin-1', roles: ['admin'] };
    });
    const dashboardRoutes = (await import('../../dist-app/routes/dashboards.js')).default;
    await app.register(dashboardRoutes);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('GET /ops/dashboard/overview returns comprehensive overview', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/overview' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data);
  });

  it('GET /ops/dashboard/health returns system health', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/health' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data.health);
  });

  it('GET /ops/dashboard/issues returns top issues', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/issues' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data.issues));
  });

  it('GET /ops/dashboard/summary returns quick summary', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/summary' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok('status' in body.data);
  });
});
