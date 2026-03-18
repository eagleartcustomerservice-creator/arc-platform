/**
 * Admin Recurring Enhanced Route Tests — Batch 5
 *
 * Covers: prorate, plan-change, failures, retry
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminRecurringRoutes from '../../dist-app/src/routes/adminRecurring.js';

let app: FastifyInstance;
let db: Database;
const testScheduleId = 'sched_enhanced_1';
const testAccountId = 'acct_rec_test';

describe('Admin Recurring Enhanced Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { actor_person_id: 'admin_1' };
    });

    await app.register(adminRecurringRoutes);
    await app.ready();

    // Seed account using correct table name (billing_account)
    db.prepare(`
      INSERT OR IGNORE INTO billing_account (account_id, account_type, name, currency, created_at, updated_at)
      VALUES (?, 'org', 'Recurring Test Corp', 'USD', datetime('now'), datetime('now'))
    `).run(testAccountId);

    // Seed schedule using correct table name (recurring_schedule)
    db.prepare(`
      INSERT OR IGNORE INTO recurring_schedule (schedule_id, account_id, frequency, currency, status, next_run_date, start_date, created_by, created_at, updated_at)
      VALUES (?, ?, 'monthly', 'USD', 'active', datetime('now', '+30 days'), datetime('now'), 'admin_1', datetime('now'), datetime('now'))
    `).run(testScheduleId, testAccountId);
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ── Prorate ──
  it('POST /admin/recurring/:schedule_id/prorate calculates proration', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/recurring/${testScheduleId}/prorate`,
      payload: { new_amount_cents: 75000 },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(typeof body.data.prorated_amount_cents === 'number');
  });

  it('POST /admin/recurring/:schedule_id/prorate returns 404 for unknown', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/recurring/sched_unknown/prorate',
      payload: { new_amount_cents: 10000 },
    });
    assert.equal(res.statusCode, 404);
  });

  // ── Plan Change ──
  it('PATCH /admin/recurring/:schedule_id/plan-change changes plan', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/admin/recurring/${testScheduleId}/plan-change`,
      payload: { new_amount_cents: 75000 },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  // ── Failures ──
  it('GET /admin/recurring/:schedule_id/failures returns 200', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/recurring/${testScheduleId}/failures`,
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
  });

  // ── Retry ──
  it('POST /admin/recurring/:schedule_id/failures/:failure_id/retry returns 404 for unknown', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/recurring/${testScheduleId}/failures/fail_unknown/retry`,
    });
    assert.equal(res.statusCode, 404);
  });
});
