/**
 * Admin Reports Enhanced Route Tests — Batch 1
 *
 * Covers: customer-acquisition, customer-ltv, product-profitability,
 * vendor-aging, scheduled reports CRUD
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminReportRoutes from '../../dist-app/src/routes/adminReports.js';

let app: FastifyInstance;
let db: Database;

describe('Admin Reports Enhanced Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { actor_person_id: 'admin_1' };
    });

    await app.register(adminReportRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  it('GET /admin/reports/customer-acquisition returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/reports/customer-acquisition' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data.report);
  });

  it('GET /admin/reports/customer-ltv returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/reports/customer-ltv' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data.report);
  });

  it('GET /admin/reports/product-profitability returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/reports/product-profitability' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  it('GET /admin/reports/vendor-aging returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/reports/vendor-aging' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  // ── Scheduled Reports ──
  it('POST /admin/reports/schedules creates a schedule', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/reports/schedules',
      payload: { report_type: 'profit-loss', frequency: 'weekly', recipients: ['admin@test.com'] },
    });
    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data.schedule_id);
  });

  it('GET /admin/reports/schedules returns schedules', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/reports/schedules' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
  });

  it('DELETE /admin/reports/schedules/:id deletes a schedule', async () => {
    // Create one first
    const create = await app.inject({
      method: 'POST',
      url: '/admin/reports/schedules',
      payload: { report_type: 'revenue', frequency: 'daily' },
    });
    const id = JSON.parse(create.payload).data.schedule_id;

    const res = await app.inject({ method: 'DELETE', url: `/admin/reports/schedules/${id}` });
    assert.equal(res.statusCode, 200);
  });

  it('DELETE /admin/reports/schedules/:id returns 404 for unknown', async () => {
    const res = await app.inject({ method: 'DELETE', url: '/admin/reports/schedules/sched_unknown' });
    assert.equal(res.statusCode, 404);
  });

  it('POST /admin/reports/schedules rejects invalid frequency', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/reports/schedules',
      payload: { report_type: 'revenue', frequency: 'hourly' },
    });
    assert.equal(res.statusCode, 400);
  });
});
