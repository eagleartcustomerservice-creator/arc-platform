/**
 * Dashboard Route Tests
 *
 * Covers: overview, health, components, timeseries, issues, alerts, summary
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import dashboardRoutes from '../../dist-app/routes/dashboards.js';

describe('Dashboard Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    await app.register(dashboardRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── GET /ops/dashboard/overview ──────────────────────────────

  it('GET /ops/dashboard/overview returns full overview', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/overview' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data);
    assert.ok(body.timestamp);
  });

  // ─── GET /ops/dashboard/health ────────────────────────────────

  it('GET /ops/dashboard/health returns system health', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/health' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.health);
    assert.ok(['healthy', 'degraded', 'critical'].includes(body.data.health.overall_status));
    assert.ok(typeof body.data.status_code === 'number');
  });

  // ─── GET /ops/dashboard/components ────────────────────────────

  it('GET /ops/dashboard/components returns component metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/components' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.components));
    assert.ok(typeof body.data.total_components === 'number');
    assert.ok(typeof body.data.healthy_components === 'number');
  });

  // ─── GET /ops/dashboard/timeseries ────────────────────────────

  it('GET /ops/dashboard/timeseries returns time-series data', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/timeseries' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.timeseries);
    assert.ok(body.data.period_hours > 0);
  });

  it('GET /ops/dashboard/timeseries accepts hours param', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/timeseries?hours=6' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.data.period_hours, 6);
  });

  it('GET /ops/dashboard/timeseries rejects invalid hours', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/timeseries?hours=500' });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().ok, false);
  });

  // ─── GET /ops/dashboard/issues ────────────────────────────────

  it('GET /ops/dashboard/issues returns top issues', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/issues' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.issues));
    assert.ok(typeof body.data.count === 'number');
    assert.ok(typeof body.data.critical_count === 'number');
  });

  it('GET /ops/dashboard/issues accepts limit param', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/issues?limit=3' });
    assert.equal(res.statusCode, 200);
    assert.ok(res.json().data.issues.length <= 3);
  });

  // ─── GET /ops/dashboard/alerts ────────────────────────────────

  it('GET /ops/dashboard/alerts returns active alerts', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/alerts' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.alerts));
    assert.ok(typeof body.data.total_alerts === 'number');
    assert.ok(typeof body.data.critical_alerts === 'number');
  });

  // ─── GET /ops/dashboard/summary ──────────────────────────────

  it('GET /ops/dashboard/summary returns status page summary', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/dashboard/summary' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.status);
    assert.ok(typeof body.data.active_alerts === 'number');
    assert.ok(typeof body.data.orders_today === 'number');
  });
});
