/**
 * Admin Expense Route Tests
 *
 * Covers admin expense routes (src/routes/adminExpenses.ts):
 *   POST   /admin/expenses                         — create expense (draft)
 *   GET    /admin/expenses                         — list expenses
 *   GET    /admin/expenses/summary                 — summary stats
 *   GET    /admin/expenses/:expense_id             — get single
 *   PATCH  /admin/expenses/:expense_id             — update (draft only)
 *   POST   /admin/expenses/:expense_id/submit      — draft → submitted
 *   POST   /admin/expenses/:expense_id/approve     — submitted → approved
 *   POST   /admin/expenses/:expense_id/reject      — submitted → rejected
 *   POST   /admin/expenses/:expense_id/pay         — approved → paid
 *   DELETE /admin/expenses/:expense_id             — void
 *   POST   /admin/expense-categories              — create category
 *   GET    /admin/expense-categories              — list categories
 *   PATCH  /admin/expense-categories/:category_id — update category
 *   DELETE /admin/expense-categories/:category_id — deactivate category
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import adminExpenseRoutes from '../../dist-app/routes/adminExpenses.js';
import { errorHandler } from '../../dist-app/utils/response.js';

const ACTOR_ID = `expense-test-actor-${randomUUID().slice(0, 8)}`;

// Today's date as YYYY-MM-DD
const TODAY = new Date().toISOString().split('T')[0];

describe('Admin Expense Routes', () => {
  let app: FastifyInstance;
  let db: any;
  let categoryId: string;   // VENDOR category
  let softwareCategoryId: string; // SOFTWARE category (for isolation)

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorate('requireCapability', () => async () => {});
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      if ((request as any).actor) return;
      (request as any).actor = { person_id: ACTOR_ID };
    });
    app.setErrorHandler(errorHandler);
    await app.register(adminExpenseRoutes);
    await app.ready();

    // Resolve category IDs seeded by migration
    const vendorCat = db
      .prepare(`SELECT category_id FROM expense_category WHERE code = 'VENDOR'`)
      .get() as any;
    categoryId = vendorCat.category_id;

    const softwareCat = db
      .prepare(`SELECT category_id FROM expense_category WHERE code = 'SOFTWARE'`)
      .get() as any;
    softwareCategoryId = softwareCat.category_id;
  });

  after(async () => {
    await app.close();
    db.close();
  });

  beforeEach(() => {
    // Isolate each test — delete all expenses between tests
    db.prepare('DELETE FROM expense').run();
  });

  // ── Helpers ────────────────────────────────────────────────────────────────

  function insertExpense(overrides: Partial<{
    expense_id: string;
    category_id: string;
    vendor_name: string;
    description: string;
    amount_cents: number;
    expense_date: string;
    status: string;
    submitted_by: string;
    created_by: string;
  }> = {}): string {
    const id = overrides.expense_id ?? randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO expense (
        expense_id, category_id, vendor_name, description,
        amount_cents, expense_date, status,
        submitted_by, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      overrides.category_id   ?? categoryId,
      overrides.vendor_name   ?? 'Test Vendor',
      overrides.description   ?? 'Test expense',
      overrides.amount_cents  ?? 5000,
      overrides.expense_date  ?? TODAY,
      overrides.status        ?? 'draft',
      overrides.submitted_by  ?? ACTOR_ID,
      overrides.created_by    ?? ACTOR_ID,
      now,
      now,
    );
    return id;
  }

  function advanceToSubmitted(expenseId: string): void {
    const num = `EXP-TEST-${randomUUID().slice(0, 6)}`;
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE expense
      SET status = 'submitted', expense_number = ?, submitted_at = ?, updated_at = ?
      WHERE expense_id = ?
    `).run(num, now, now, expenseId);
  }

  function advanceToApproved(expenseId: string): void {
    advanceToSubmitted(expenseId);
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE expense
      SET status = 'approved', approved_by = ?, approved_at = ?, updated_at = ?
      WHERE expense_id = ?
    `).run(ACTOR_ID, now, now, expenseId);
  }

  // ── POST /admin/expenses ───────────────────────────────────────────────────

  describe('POST /admin/expenses', () => {
    it('creates expense and returns 201 with { ok: true, data: { expense } }', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/expenses',
        payload: {
          category_id:  categoryId,
          vendor_name:  'Acme Corp',
          description:  'Monthly service fee',
          amount_cents: 12000,
          expense_date: TODAY,
          submitted_by: ACTOR_ID,
        },
      });

      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.expense);
      assert.equal(body.data.expense.vendor_name, 'Acme Corp');
      assert.equal(body.data.expense.amount_cents, 12000);
      assert.equal(body.data.expense.status, 'draft');
      assert.equal(body.data.expense.category_id, categoryId);
      assert.ok(body.data.expense.expense_id);
      assert.equal(body.data.expense.expense_number, null);
    });

    it('returns 400 for missing required fields (no vendor_name)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/expenses',
        payload: {
          category_id:  categoryId,
          // vendor_name missing
          description:  'Some expense',
          amount_cents: 1000,
          expense_date: TODAY,
          submitted_by: ACTOR_ID,
        },
      });

      assert.equal(res.statusCode, 400);
    });

    it('returns 400 for invalid category_id (CATEGORY_NOT_FOUND)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/expenses',
        payload: {
          category_id:  randomUUID(),   // non-existent
          vendor_name:  'Ghost Vendor',
          description:  'No such category',
          amount_cents: 500,
          expense_date: TODAY,
          submitted_by: ACTOR_ID,
        },
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── GET /admin/expenses ────────────────────────────────────────────────────

  describe('GET /admin/expenses', () => {
    it('returns list with { ok: true, data: { expenses, total } }', async () => {
      insertExpense({ vendor_name: 'Alpha Vendor', amount_cents: 1000 });
      insertExpense({ vendor_name: 'Beta Vendor',  amount_cents: 2000 });

      const res = await app.inject({
        method: 'GET',
        url: '/admin/expenses',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.expenses));
      assert.equal(body.data.expenses.length, 2);
      assert.equal(body.data.total, 2);
      // Each expense should include an embedded category
      assert.ok(body.data.expenses[0].category);
    });

    it('filters by status query param', async () => {
      insertExpense({ vendor_name: 'Draft Vendor',     status: 'draft' });
      const subId = insertExpense({ vendor_name: 'Submitted Vendor', status: 'draft' });
      advanceToSubmitted(subId);

      const res = await app.inject({
        method: 'GET',
        url: '/admin/expenses?status=submitted',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.expenses.length, 1);
      assert.equal(body.data.expenses[0].vendor_name, 'Submitted Vendor');
    });

    it('returns empty list for non-matching filter', async () => {
      insertExpense({ vendor_name: 'Draft Only', status: 'draft' });

      const res = await app.inject({
        method: 'GET',
        url: '/admin/expenses?status=approved',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.expenses.length, 0);
      assert.equal(body.data.total, 0);
    });
  });

  // ── GET /admin/expenses/summary ────────────────────────────────────────────

  describe('GET /admin/expenses/summary', () => {
    it('returns summary with { ok: true, data: { summary, period } }', async () => {
      insertExpense({ amount_cents: 3000, expense_date: TODAY });
      const subId = insertExpense({ amount_cents: 7500, expense_date: TODAY });
      advanceToSubmitted(subId);

      const res = await app.inject({
        method: 'GET',
        url: `/admin/expenses/summary?date_from=${TODAY}&date_to=${TODAY}`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.summary);
      assert.ok(body.data.period);
      assert.equal(body.data.period.from, TODAY);
      assert.equal(body.data.period.to, TODAY);
      // summary fields
      assert.ok('count_draft' in body.data.summary);
      assert.ok('count_submitted' in body.data.summary);
      assert.ok('count_approved' in body.data.summary);
      assert.ok('count_paid' in body.data.summary);
      assert.ok('total_submitted_cents' in body.data.summary);
      assert.ok(Array.isArray(body.data.summary.by_category));
      assert.ok(Array.isArray(body.data.summary.by_month));
    });

    it('uses default period (current month) when no date params', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/expenses/summary',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.period.from);
      assert.ok(body.data.period.to);
      // Default from should be first day of current month
      const firstOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
        .toISOString()
        .split('T')[0];
      assert.equal(body.data.period.from, firstOfMonth);
    });
  });

  // ── GET /admin/expenses/:expense_id ───────────────────────────────────────

  describe('GET /admin/expenses/:expense_id', () => {
    it('returns expense with category attached', async () => {
      const id = insertExpense({ vendor_name: 'Lookup Vendor', amount_cents: 9999 });

      const res = await app.inject({
        method: 'GET',
        url: `/admin/expenses/${id}`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.expense);
      assert.equal(body.data.expense.expense_id, id);
      assert.equal(body.data.expense.vendor_name, 'Lookup Vendor');
      assert.equal(body.data.expense.amount_cents, 9999);
      // Category should be embedded
      assert.ok(body.data.expense.category);
      assert.equal(body.data.expense.category.category_id, categoryId);
      assert.equal(body.data.expense.category.code, 'VENDOR');
    });

    it('returns 404 for non-existent ID', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/admin/expenses/${randomUUID()}`,
      });

      assert.equal(res.statusCode, 404);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── PATCH /admin/expenses/:expense_id ─────────────────────────────────────

  describe('PATCH /admin/expenses/:expense_id', () => {
    it('updates a draft expense', async () => {
      const id = insertExpense({ vendor_name: 'Old Vendor', amount_cents: 1000 });

      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/expenses/${id}`,
        payload: { vendor_name: 'New Vendor', amount_cents: 2500 },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.expense.vendor_name, 'New Vendor');
      assert.equal(body.data.expense.amount_cents, 2500);
      assert.equal(body.data.expense.status, 'draft');
    });

    it('returns 400 for updating a non-draft expense (submitted)', async () => {
      const id = insertExpense({ vendor_name: 'Submitted Vendor' });
      advanceToSubmitted(id);

      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/expenses/${id}`,
        payload: { vendor_name: 'Cannot Update' },
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── POST /admin/expenses/:expense_id/submit ───────────────────────────────

  describe('POST /admin/expenses/:expense_id/submit', () => {
    it('submits a draft expense and assigns expense_number', async () => {
      const id = insertExpense({ vendor_name: 'Submit Test Vendor' });

      const res = await app.inject({
        method: 'POST',
        url: `/admin/expenses/${id}/submit`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.expense.status, 'submitted');
      assert.ok(body.data.expense.expense_number, 'expense_number should be assigned on submit');
      assert.match(body.data.expense.expense_number, /^EXP-\d{6}-\d{5}$/);
    });

    it('returns 400 when submitting a non-draft expense', async () => {
      const id = insertExpense();
      advanceToSubmitted(id);

      const res = await app.inject({
        method: 'POST',
        url: `/admin/expenses/${id}/submit`,
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── POST /admin/expenses/:expense_id/approve ──────────────────────────────

  describe('POST /admin/expenses/:expense_id/approve', () => {
    it('approves a submitted expense', async () => {
      const id = insertExpense();
      advanceToSubmitted(id);

      const res = await app.inject({
        method: 'POST',
        url: `/admin/expenses/${id}/approve`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.expense.status, 'approved');
      assert.ok(body.data.expense.approved_by);
      assert.ok(body.data.expense.approved_at);
    });

    it('returns 400 when approving a non-submitted expense', async () => {
      const id = insertExpense({ status: 'draft' });

      const res = await app.inject({
        method: 'POST',
        url: `/admin/expenses/${id}/approve`,
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── POST /admin/expenses/:expense_id/reject ───────────────────────────────

  describe('POST /admin/expenses/:expense_id/reject', () => {
    it('rejects a submitted expense with a reason', async () => {
      const id = insertExpense();
      advanceToSubmitted(id);

      const res = await app.inject({
        method: 'POST',
        url: `/admin/expenses/${id}/reject`,
        payload: { reason: 'Missing receipt documentation' },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.expense.status, 'rejected');
      assert.equal(body.data.expense.rejected_reason, 'Missing receipt documentation');
      assert.ok(body.data.expense.rejected_at);
    });

    it('returns 400 when reason is missing from body', async () => {
      const id = insertExpense();
      advanceToSubmitted(id);

      const res = await app.inject({
        method: 'POST',
        url: `/admin/expenses/${id}/reject`,
        payload: {},
      });

      // Fastify schema (required: ['reason']) rejects before handler
      assert.ok(res.statusCode === 400);
    });
  });

  // ── POST /admin/expenses/:expense_id/pay ──────────────────────────────────

  describe('POST /admin/expenses/:expense_id/pay', () => {
    it('marks an approved expense as paid', async () => {
      const id = insertExpense();
      advanceToApproved(id);

      const res = await app.inject({
        method: 'POST',
        url: `/admin/expenses/${id}/pay`,
        payload: { payment_method: 'bank_transfer' },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.expense.status, 'paid');
      assert.ok(body.data.expense.paid_at);
      assert.equal(body.data.expense.payment_method, 'bank_transfer');
    });

    it('returns 400 when paying a non-approved expense', async () => {
      const id = insertExpense({ status: 'draft' });

      const res = await app.inject({
        method: 'POST',
        url: `/admin/expenses/${id}/pay`,
        payload: { payment_method: 'cash' },
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── DELETE /admin/expenses/:expense_id ────────────────────────────────────

  describe('DELETE /admin/expenses/:expense_id', () => {
    it('voids a draft expense with a reason', async () => {
      const id = insertExpense({ vendor_name: 'Void Me', status: 'draft' });

      const res = await app.inject({
        method: 'DELETE',
        url: `/admin/expenses/${id}`,
        payload: { reason: 'Entered in error' },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.expense.status, 'void');
      assert.equal(body.data.expense.voided_reason, 'Entered in error');
      assert.ok(body.data.expense.voided_at);
      assert.ok(body.data.expense.voided_by);
    });

    it('returns 400 when voiding an approved expense (cannot void)', async () => {
      const id = insertExpense();
      advanceToApproved(id);

      const res = await app.inject({
        method: 'DELETE',
        url: `/admin/expenses/${id}`,
        payload: { reason: 'Trying to void approved' },
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── POST /admin/expense-categories ────────────────────────────────────────

  describe('POST /admin/expense-categories', () => {
    it('creates a category with valid GL account and returns 201', async () => {
      const code = `TESTCAT${randomUUID().slice(0, 4).toUpperCase()}`;

      const res = await app.inject({
        method: 'POST',
        url: '/admin/expense-categories',
        payload: {
          name:            'Test Expense Category',
          code,
          gl_account_code: '5060',   // seeded: Vendor Expenses
          description:     'For test purposes',
        },
      });

      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.category);
      assert.equal(body.data.category.code, code);
      assert.equal(body.data.category.gl_account_code, '5060');
      assert.equal(body.data.category.is_active, 1);
      assert.ok(body.data.category.category_id);
    });

    it('returns 400 for invalid GL account (GL_ACCOUNT_NOT_FOUND)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/expense-categories',
        payload: {
          name:            'Bad GL Category',
          code:            `BADGL${randomUUID().slice(0, 4).toUpperCase()}`,
          gl_account_code: '9999',   // non-existent account code
        },
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── GET /admin/expense-categories ─────────────────────────────────────────

  describe('GET /admin/expense-categories', () => {
    it('returns all categories including seeded ones from migration', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/expense-categories',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.categories));
      // Migration seeds 6 categories: VENDOR, EMPLOYEE, SOFTWARE, OFFICE, TRAVEL, OPERATING
      assert.ok(body.data.categories.length >= 6, `Expected >= 6 seeded categories, got ${body.data.categories.length}`);
      assert.equal(body.data.total, body.data.categories.length);
      const codes = body.data.categories.map((c: any) => c.code);
      assert.ok(codes.includes('VENDOR'));
      assert.ok(codes.includes('TRAVEL'));
    });

    it('active_only=true filters out inactive categories', async () => {
      // Deactivate the SOFTWARE category temporarily
      db.prepare(`UPDATE expense_category SET is_active = 0 WHERE category_id = ?`).run(softwareCategoryId);

      try {
        const res = await app.inject({
          method: 'GET',
          url: '/admin/expense-categories?active_only=true',
        });

        assert.equal(res.statusCode, 200);
        const body = res.json();
        assert.equal(body.ok, true);
        const codes = body.data.categories.map((c: any) => c.code);
        assert.ok(!codes.includes('SOFTWARE'), 'SOFTWARE category should be filtered out');
        assert.ok(codes.includes('VENDOR'), 'Active categories should still appear');
        // All returned categories should be active
        assert.ok(body.data.categories.every((c: any) => c.is_active === 1));
      } finally {
        // Restore SOFTWARE category
        db.prepare(`UPDATE expense_category SET is_active = 1 WHERE category_id = ?`).run(softwareCategoryId);
      }
    });
  });

  // ── PATCH /admin/expense-categories/:category_id ──────────────────────────

  describe('PATCH /admin/expense-categories/:category_id', () => {
    it('updates the category name', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/expense-categories/${categoryId}`,
        payload: { name: 'Updated Vendor Payments' },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.category.name, 'Updated Vendor Payments');
      assert.equal(body.data.category.category_id, categoryId);

      // Restore original name for other tests
      db.prepare(`UPDATE expense_category SET name = 'Vendor Payments' WHERE category_id = ?`).run(categoryId);
    });

    it('returns 404 for non-existent category', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/expense-categories/${randomUUID()}`,
        payload: { name: 'Ghost Category' },
      });

      assert.equal(res.statusCode, 404);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── DELETE /admin/expense-categories/:category_id ─────────────────────────

  describe('DELETE /admin/expense-categories/:category_id', () => {
    it('deactivates a category (sets is_active = 0)', async () => {
      // Create a throwaway category to deactivate
      const tempCode = `TEMP${randomUUID().slice(0, 6).toUpperCase()}`;
      const tempCat = db.prepare(`
        INSERT INTO expense_category (name, code, gl_account_code, description)
        VALUES ('Temp Category', ?, '5060', 'Throwaway for deactivation test')
        RETURNING category_id
      `).get(tempCode) as any;
      const tempId = tempCat.category_id;

      // Verify active before
      const before = db.prepare('SELECT is_active FROM expense_category WHERE category_id = ?').get(tempId) as any;
      assert.equal(before.is_active, 1);

      const res = await app.inject({
        method: 'DELETE',
        url: `/admin/expense-categories/${tempId}`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.category.is_active, 0);
      assert.equal(body.data.category.category_id, tempId);
    });

    it('returns 404 for non-existent category', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/admin/expense-categories/${randomUUID()}`,
      });

      assert.equal(res.statusCode, 404);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });
});
