/**
 * Admin Expenses Enhanced Route Tests — Batch 2
 *
 * Covers: batch-approve, batch-reject, budget-check
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminExpenseRoutes from '../../dist-app/src/routes/adminExpenses.js';

let app: FastifyInstance;
let db: Database;
let expenseIds: string[] = [];

describe('Admin Expenses Enhanced Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { actor_person_id: 'admin_1', email: 'admin@test.com' };
    });

    await app.register(adminExpenseRoutes);
    await app.ready();

    // Ensure gl account exists first (FK target for expense_category)
    db.prepare(`
      INSERT OR IGNORE INTO chart_of_accounts (account_code, account_name, account_type, normal_balance, created_at)
      VALUES ('EXP-000', 'Test Expenses', 'expense', 'debit', datetime('now'))
    `).run();

    // Seed an expense category
    db.prepare(`
      INSERT OR IGNORE INTO expense_category (category_id, name, code, gl_account_code)
      VALUES ('cat_test', 'Test Category', 'TST', 'EXP-000')
    `).run();

    // Seed submitted expenses using correct table name
    for (let i = 0; i < 3; i++) {
      const id = `exp_batch_${i}`;
      db.prepare(`
        INSERT OR IGNORE INTO expense (expense_id, category_id, vendor_name, description, amount_cents, currency, expense_date, status, submitted_by, created_by, created_at, updated_at)
        VALUES (?, 'cat_test', 'Test Vendor', 'Test expense', 5000, 'USD', '2026-02-01', 'submitted', 'admin_1', 'admin_1', datetime('now'), datetime('now'))
      `).run(id);
      expenseIds.push(id);
    }
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ── Batch Approve ──
  it('POST /admin/expenses/batch-approve approves multiple', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/expenses/batch-approve',
      payload: { expense_ids: [expenseIds[0], expenseIds[1]] },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(typeof body.data.approved === 'number');
  });

  it('POST /admin/expenses/batch-approve rejects empty array', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/expenses/batch-approve',
      payload: { expense_ids: [] },
    });
    assert.equal(res.statusCode, 400);
  });

  // ── Batch Reject ──
  it('POST /admin/expenses/batch-reject rejects multiple', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/expenses/batch-reject',
      payload: { expense_ids: [expenseIds[2]], reason: 'duplicate' },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  it('POST /admin/expenses/batch-reject rejects empty array', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/expenses/batch-reject',
      payload: { expense_ids: [] },
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /admin/expenses/batch-reject requires reason', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/expenses/batch-reject',
      payload: { expense_ids: ['exp_x'] },
    });
    assert.equal(res.statusCode, 400);
  });

  // ── Budget Check ──
  it('GET /admin/expenses/budget-check returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/expenses/budget-check' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });
});
