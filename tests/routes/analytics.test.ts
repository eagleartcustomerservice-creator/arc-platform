/**
 * Analytics Route Tests
 *
 * Tests for GET /analytics/* endpoints covering:
 * - Conversion funnel metrics
 * - Print lab SLA compliance
 * - Top artists by revenue
 * - QC defect rates
 * - Event counts by type
 * - Event stream for a specific aggregate
 * - Recent events with limit
 *
 * All analytics routes are read-only. An empty in-memory DB returns
 * well-formed responses with zero-length arrays / zero counts, which
 * is exactly what we assert against.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import analyticsRoutes from '../../dist-app/routes/analytics.js';

describe('Analytics Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';

    // Migrate in-memory DB (creates domain_event table required by EventEmitter)
    db = migrate();

    // Build a minimal Fastify instance with the analytics routes
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    await app.register(analyticsRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ---------------------------------------------------------------
  // 1. GET /analytics/funnel returns funnel data with default 30 days
  // ---------------------------------------------------------------
  it('should return conversion funnel with default 30-day period', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/analytics/funnel',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data, 'response should contain a data field');
    assert.equal(body.data.period_days, 30, 'default period should be 30 days');
    assert.ok(Array.isArray(body.data.funnel), 'funnel should be an array');
  });

  // ---------------------------------------------------------------
  // 2. GET /analytics/lab-sla returns SLA compliance data
  // ---------------------------------------------------------------
  it('should return lab SLA compliance metrics', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/analytics/lab-sla',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data, 'response should contain a data field');
    assert.equal(body.data.period_days, 30, 'default period should be 30 days');
    assert.equal(typeof body.data.total_jobs, 'number', 'total_jobs should be a number');
    assert.equal(body.data.sla_target_hours, 48, 'SLA target should be 48 hours');
  });

  // ---------------------------------------------------------------
  // 3. GET /analytics/top-artists returns artists array
  // ---------------------------------------------------------------
  it('should return top artists by revenue', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/analytics/top-artists',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data, 'response should contain a data field');
    assert.equal(typeof body.data.period_days, 'number', 'period_days should be a number');
    assert.ok(Array.isArray(body.data.artists), 'artists should be an array');
  });

  // ---------------------------------------------------------------
  // 4. GET /analytics/defect-rates returns weekly QC data
  // ---------------------------------------------------------------
  it('should return QC defect rates with weekly breakdown', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/analytics/defect-rates',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data, 'response should contain a data field');
    assert.equal(typeof body.data.period_days, 'number', 'period_days should be a number');
    assert.ok(Array.isArray(body.data.weekly_qc), 'weekly_qc should be an array');
  });

  // ---------------------------------------------------------------
  // 5. GET /analytics/event-counts returns event counts by type
  // ---------------------------------------------------------------
  it('should return event counts by type', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/analytics/event-counts',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data, 'response should contain a data field');
    assert.ok(
      body.data.period_days !== undefined,
      'period_days should be present'
    );
    assert.ok(
      body.data.event_counts !== undefined,
      'event_counts should be present'
    );
  });

  // ---------------------------------------------------------------
  // 6. GET /analytics/event-stream/:aggregate_type/:aggregate_id
  // ---------------------------------------------------------------
  it('should return event stream for a specific aggregate', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/analytics/event-stream/master_asset/test-id',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data, 'response should contain a data field');
    assert.equal(body.data.aggregate_type, 'master_asset');
    assert.equal(body.data.aggregate_id, 'test-id');
    assert.equal(typeof body.data.event_count, 'number', 'event_count should be a number');
    assert.ok(Array.isArray(body.data.events), 'events should be an array');
  });

  // ---------------------------------------------------------------
  // 7. GET /analytics/recent-events?limit=5 returns limited events
  // ---------------------------------------------------------------
  it('should return recent events respecting the limit parameter', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/analytics/recent-events?limit=5',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data, 'response should contain a data field');
    assert.equal(body.data.limit, 5, 'limit should reflect the query parameter');
    assert.ok(Array.isArray(body.data.events), 'events should be an array');
  });
});
