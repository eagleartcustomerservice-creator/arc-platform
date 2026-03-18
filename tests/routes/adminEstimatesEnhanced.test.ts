/**
 * Admin Estimates Enhanced Route Tests — Batch 5
 *
 * Covers: versions, analytics, followups CRUD
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminEstimateRoutes from '../../dist-app/src/routes/adminEstimates.js';

let app: FastifyInstance;
let db: Database;
const testEstimateId = 'est_enhanced_1';
const testAccountId = 'acct_est_test';

describe('Admin Estimates Enhanced Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { actor_person_id: 'admin_1' };
    });

    await app.register(adminEstimateRoutes);
    await app.ready();

    // Seed account using correct table name (billing_account)
    db.prepare(`
      INSERT OR IGNORE INTO billing_account (account_id, account_type, name, currency, created_at, updated_at)
      VALUES (?, 'org', 'Estimate Test Corp', 'USD', datetime('now'), datetime('now'))
    `).run(testAccountId);

    // Seed estimate using correct table name (estimate)
    db.prepare(`
      INSERT OR IGNORE INTO estimate (estimate_id, account_id, status, currency, valid_until, created_by, created_at, updated_at)
      VALUES (?, ?, 'draft', 'USD', datetime('now', '+30 days'), 'admin_1', datetime('now'), datetime('now'))
    `).run(testEstimateId, testAccountId);
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ── Versions ──
  it('GET /admin/estimates/:estimate_id/versions returns 200', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/estimates/${testEstimateId}/versions`,
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
  });

  // ── Analytics ──
  it('GET /admin/estimates/analytics returns metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/estimates/analytics' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  // ── Followups ──
  it('POST /admin/estimates/:estimate_id/followups creates a followup', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/estimates/${testEstimateId}/followups`,
      payload: { action_type: 'call', due_date: '2026-03-15', notes: 'Follow up on pricing' },
    });
    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data.followup_id);
  });

  it('GET /admin/estimates/:estimate_id/followups lists followups', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/estimates/${testEstimateId}/followups`,
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data.length >= 1);
  });

  it('PATCH /admin/estimates/:estimate_id/followups/:followup_id updates', async () => {
    const create = await app.inject({
      method: 'POST',
      url: `/admin/estimates/${testEstimateId}/followups`,
      payload: { action_type: 'email', due_date: '2026-04-01', notes: 'Send revised quote' },
    });
    const fId = JSON.parse(create.payload).data.followup_id;

    const res = await app.inject({
      method: 'PATCH',
      url: `/admin/estimates/${testEstimateId}/followups/${fId}`,
      payload: { status: 'completed' },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  it('PATCH /admin/estimates/:estimate_id/followups/:followup_id returns 404 for unknown', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/admin/estimates/${testEstimateId}/followups/fu_unknown`,
      payload: { status: 'completed' },
    });
    assert.equal(res.statusCode, 404);
  });
});
