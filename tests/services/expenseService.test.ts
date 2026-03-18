/**
 * ExpenseService — test suite
 *
 * Covers:
 *   - createExpense (validation, defaults)
 *   - getExpense (nested category object)
 *   - listExpenses (filters, pagination, totals)
 *   - updateExpense (draft-only editability)
 *   - Full lifecycle: submitExpense → approveExpense → markPaid
 *   - rejectExpense, voidExpense
 *   - GL entry verification (approve and pay)
 *   - getExpenseSummary (counts, by_category, by_month)
 *   - Category CRUD (createCategory, listCategories, deactivateCategory)
 */

import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { LedgerService } from '../../dist-app/services/ledger.js';
import { ExpenseService } from '../../dist-app/services/expenseService.js';

// ── Shared fixtures ────────────────────────────────────────────────────────────

const logger = { info: () => {}, warn: () => {}, error: () => {}, fatal: () => {} };

const ACTOR = 'actor-user-001';
const VENDOR = 'Acme Corp';

/** Fetch the seeded VENDOR category_id from the DB. */
function getVendorCategoryId(db: any): string {
  const row = db.prepare(`SELECT category_id FROM expense_category WHERE code = 'VENDOR'`).get() as any;
  if (!row) throw new Error('VENDOR seed category not found — migration 116 may not have run');
  return row.category_id;
}

/** Fetch the seeded TRAVEL category_id (GL 5100). */
function getTravelCategoryId(db: any): string {
  const row = db.prepare(`SELECT category_id FROM expense_category WHERE code = 'TRAVEL'`).get() as any;
  if (!row) throw new Error('TRAVEL seed category not found');
  return row.category_id;
}

/** Create a minimal valid expense and return it. */
function makeExpense(
  service: ExpenseService,
  categoryId: string,
  overrides: Partial<{
    amount_cents: number;
    expense_date: string;
    vendor_name: string;
    description: string;
    currency: string;
  }> = {},
) {
  return service.createExpense({
    category_id:  categoryId,
    vendor_name:  overrides.vendor_name ?? VENDOR,
    description:  overrides.description ?? 'Test expense',
    amount_cents: overrides.amount_cents ?? 5000,
    expense_date: overrides.expense_date ?? '2026-01-15',
    submitted_by: ACTOR,
    created_by:   ACTOR,
    currency:     overrides.currency,
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. createExpense
// ═════════════════════════════════════════════════════════════════════════════

describe('ExpenseService — createExpense', () => {
  let db: any;
  let service: ExpenseService;
  let categoryId: string;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const ledger = new LedgerService(db, logger);
    service = new ExpenseService(db, ledger, logger);
    categoryId = getVendorCategoryId(db);
  });

  afterEach(() => {
    db.close();
  });

  it('creates a draft expense with required fields', () => {
    const expense = service.createExpense({
      category_id:  categoryId,
      vendor_name:  VENDOR,
      description:  'Office printer ink',
      amount_cents: 4999,
      expense_date: '2026-01-10',
      submitted_by: ACTOR,
      created_by:   ACTOR,
    });

    assert.ok(expense.expense_id, 'should have an expense_id');
    assert.equal(expense.category_id, categoryId);
    assert.equal(expense.vendor_name, VENDOR);
    assert.equal(expense.description, 'Office printer ink');
    assert.equal(expense.amount_cents, 4999);
    assert.equal(expense.expense_date, '2026-01-10');
    assert.equal(expense.submitted_by, ACTOR);
    assert.equal(expense.created_by, ACTOR);
  });

  it('sets correct defaults (status=draft, currency=usd, expense_number=null)', () => {
    const expense = makeExpense(service, categoryId);

    assert.equal(expense.status, 'draft');
    assert.equal(expense.currency, 'usd');
    assert.equal(expense.expense_number, null);
    assert.equal(expense.submitted_at, null);
    assert.equal(expense.approved_by, null);
    assert.equal(expense.paid_at, null);
  });

  it('throws CATEGORY_NOT_FOUND for invalid category_id', () => {
    assert.throws(
      () => makeExpense(service, 'nonexistent-category-id'),
      (err: any) => err.message === 'CATEGORY_NOT_FOUND',
    );
  });

  it('throws CATEGORY_NOT_FOUND for inactive category', () => {
    // Deactivate the VENDOR category directly in DB
    db.prepare(`UPDATE expense_category SET is_active = 0 WHERE code = 'VENDOR'`).run();

    assert.throws(
      () => makeExpense(service, categoryId),
      (err: any) => err.message === 'CATEGORY_NOT_FOUND',
    );
  });

  it('throws AMOUNT_MUST_BE_POSITIVE for amount_cents = 0', () => {
    assert.throws(
      () => makeExpense(service, categoryId, { amount_cents: 0 }),
      (err: any) => err.message === 'AMOUNT_MUST_BE_POSITIVE',
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. getExpense
// ═════════════════════════════════════════════════════════════════════════════

describe('ExpenseService — getExpense', () => {
  let db: any;
  let service: ExpenseService;
  let categoryId: string;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const ledger = new LedgerService(db, logger);
    service = new ExpenseService(db, ledger, logger);
    categoryId = getVendorCategoryId(db);
  });

  after(() => {
    db.close();
  });

  it('returns expense with nested category object', () => {
    const created = makeExpense(service, categoryId);
    const fetched = service.getExpense(created.expense_id);

    assert.ok(fetched, 'should return the expense');
    assert.equal(fetched.expense_id, created.expense_id);
    assert.ok(fetched.category, 'should have nested category');
    assert.equal(fetched.category.category_id, categoryId);
  });

  it('returns null for non-existent ID', () => {
    const result = service.getExpense('00000000-0000-0000-0000-000000000000');
    assert.equal(result, null);
  });

  it('category object has name, code, gl_account_code', () => {
    const created = makeExpense(service, categoryId);
    const fetched = service.getExpense(created.expense_id);

    assert.ok(fetched?.category.name, 'category should have a name');
    assert.equal(fetched?.category.code, 'VENDOR');
    assert.equal(fetched?.category.gl_account_code, '5060');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. listExpenses
// ═════════════════════════════════════════════════════════════════════════════

describe('ExpenseService — listExpenses', () => {
  let db: any;
  let service: ExpenseService;
  let categoryId: string;
  let travelCategoryId: string;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const ledger = new LedgerService(db, logger);
    service = new ExpenseService(db, ledger, logger);
    categoryId      = getVendorCategoryId(db);
    travelCategoryId = getTravelCategoryId(db);

    // Seed 5 expenses
    makeExpense(service, categoryId, { expense_date: '2026-01-05', amount_cents: 1000 });
    makeExpense(service, categoryId, { expense_date: '2026-01-10', amount_cents: 2000 });
    makeExpense(service, categoryId, { expense_date: '2026-01-15', amount_cents: 3000 });
    makeExpense(service, travelCategoryId, { expense_date: '2026-02-01', amount_cents: 4000 });
    makeExpense(service, travelCategoryId, { expense_date: '2026-02-10', amount_cents: 5000 });
  });

  after(() => {
    db.close();
  });

  it('returns all expenses with default pagination', () => {
    const result = service.listExpenses();
    assert.equal(result.expenses.length, 5);
    assert.equal(result.total, 5);
  });

  it('filters by status', () => {
    const result = service.listExpenses({ status: 'draft' });
    assert.equal(result.total, 5);
    for (const e of result.expenses) {
      assert.equal(e.status, 'draft');
    }
  });

  it('filters by category_id', () => {
    const result = service.listExpenses({ category_id: travelCategoryId });
    assert.equal(result.total, 2);
    for (const e of result.expenses) {
      assert.equal(e.category_id, travelCategoryId);
    }
  });

  it('filters by date_from and date_to', () => {
    const result = service.listExpenses({ date_from: '2026-01-10', date_to: '2026-01-15' });
    assert.equal(result.total, 2);
    for (const e of result.expenses) {
      assert.ok(e.expense_date >= '2026-01-10' && e.expense_date <= '2026-01-15');
    }
  });

  it('respects limit and offset', () => {
    const page1 = service.listExpenses({ limit: 2, offset: 0 });
    const page2 = service.listExpenses({ limit: 2, offset: 2 });

    assert.equal(page1.expenses.length, 2);
    assert.equal(page2.expenses.length, 2);
    assert.equal(page1.total, 5);
    assert.equal(page2.total, 5);
    // Pages should not overlap
    const ids1 = page1.expenses.map(e => e.expense_id);
    const ids2 = page2.expenses.map(e => e.expense_id);
    assert.ok(!ids1.some(id => ids2.includes(id)), 'pages should be distinct');
  });

  it('returns correct total count independently of limit', () => {
    const result = service.listExpenses({ limit: 1, offset: 0 });
    assert.equal(result.expenses.length, 1);
    assert.equal(result.total, 5);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. updateExpense
// ═════════════════════════════════════════════════════════════════════════════

describe('ExpenseService — updateExpense', () => {
  let db: any;
  let service: ExpenseService;
  let categoryId: string;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const ledger = new LedgerService(db, logger);
    service = new ExpenseService(db, ledger, logger);
    categoryId = getVendorCategoryId(db);
  });

  afterEach(() => {
    db.close();
  });

  it('updates draft expense fields', () => {
    const expense = makeExpense(service, categoryId, { amount_cents: 1000 });

    const updated = service.updateExpense(expense.expense_id, {
      vendor_name:  'Updated Vendor',
      amount_cents: 9999,
      notes:        'Updated notes',
    });

    assert.equal(updated.vendor_name, 'Updated Vendor');
    assert.equal(updated.amount_cents, 9999);
    assert.equal(updated.notes, 'Updated notes');
    assert.equal(updated.status, 'draft');
  });

  it('throws EXPENSE_NOT_EDITABLE for non-draft expense', () => {
    const expense = makeExpense(service, categoryId);
    // Transition to submitted so it is no longer draft
    service.submitExpense(expense.expense_id, ACTOR);

    assert.throws(
      () => service.updateExpense(expense.expense_id, { vendor_name: 'Changed' }),
      (err: any) => err.message === 'EXPENSE_NOT_EDITABLE',
    );
  });

  it('throws CATEGORY_NOT_FOUND for invalid category on update', () => {
    const expense = makeExpense(service, categoryId);

    assert.throws(
      () => service.updateExpense(expense.expense_id, { category_id: 'bad-category-id' }),
      (err: any) => err.message === 'CATEGORY_NOT_FOUND',
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. submitExpense
// ═════════════════════════════════════════════════════════════════════════════

describe('ExpenseService — submitExpense', () => {
  let db: any;
  let service: ExpenseService;
  let categoryId: string;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const ledger = new LedgerService(db, logger);
    service = new ExpenseService(db, ledger, logger);
    categoryId = getVendorCategoryId(db);
  });

  afterEach(() => {
    db.close();
  });

  it('transitions draft to submitted', () => {
    const expense = makeExpense(service, categoryId);
    assert.equal(expense.status, 'draft');

    const submitted = service.submitExpense(expense.expense_id, ACTOR);
    assert.equal(submitted.status, 'submitted');
  });

  it('assigns an EXP-YYYYMM-NNNNN expense number', () => {
    const expense = makeExpense(service, categoryId);
    const submitted = service.submitExpense(expense.expense_id, ACTOR);

    assert.ok(submitted.expense_number, 'should have an expense_number');
    assert.match(
      submitted.expense_number!,
      /^EXP-\d{6}-\d{5}$/,
      'expense_number should match EXP-YYYYMM-NNNNN pattern',
    );
  });

  it('sets submitted_at timestamp', () => {
    const expense = makeExpense(service, categoryId);
    const submitted = service.submitExpense(expense.expense_id, ACTOR);

    assert.ok(submitted.submitted_at, 'submitted_at should be set');
    const ts = new Date(submitted.submitted_at!).getTime();
    assert.ok(ts > 0, 'submitted_at should be a valid timestamp');
  });

  it('throws EXPENSE_NOT_DRAFT for already-submitted expense', () => {
    const expense = makeExpense(service, categoryId);
    service.submitExpense(expense.expense_id, ACTOR);

    assert.throws(
      () => service.submitExpense(expense.expense_id, ACTOR),
      (err: any) => err.message === 'EXPENSE_NOT_DRAFT',
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 6. approveExpense
// ═════════════════════════════════════════════════════════════════════════════

describe('ExpenseService — approveExpense', () => {
  let db: any;
  let service: ExpenseService;
  let categoryId: string;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const ledger = new LedgerService(db, logger);
    service = new ExpenseService(db, ledger, logger);
    categoryId = getVendorCategoryId(db);
  });

  afterEach(() => {
    db.close();
  });

  it('transitions submitted to approved', () => {
    const expense = makeExpense(service, categoryId);
    service.submitExpense(expense.expense_id, ACTOR);

    const approved = service.approveExpense(expense.expense_id, 'approver-001');
    assert.equal(approved.status, 'approved');
  });

  it('sets approved_by and approved_at', () => {
    const expense = makeExpense(service, categoryId);
    service.submitExpense(expense.expense_id, ACTOR);

    const approved = service.approveExpense(expense.expense_id, 'approver-001');
    assert.equal(approved.approved_by, 'approver-001');
    assert.ok(approved.approved_at, 'approved_at should be set');
  });

  it('posts GL entries: DR expense GL account / CR 2000', () => {
    const expense = makeExpense(service, categoryId, { amount_cents: 7500 });
    service.submitExpense(expense.expense_id, ACTOR);
    const approved = service.approveExpense(expense.expense_id, 'approver-001');

    const txId = `expense_approve:${approved.expense_id}`;
    const entries: any[] = db
      .prepare(`SELECT * FROM ledger_entries WHERE transaction_id = ? ORDER BY entry_type DESC`)
      .all(txId);

    assert.equal(entries.length, 2, 'should have exactly 2 GL entries');

    const debit  = entries.find((e: any) => e.entry_type === 'debit');
    const credit = entries.find((e: any) => e.entry_type === 'credit');

    assert.ok(debit, 'should have a debit entry');
    assert.ok(credit, 'should have a credit entry');

    // DR to the expense category's GL account (5060 for VENDOR)
    assert.equal(debit.account_code, '5060');
    // CR to Accounts Payable (2000)
    assert.equal(credit.account_code, '2000');
  });

  it('GL entries have correct amount_cents', () => {
    const expense = makeExpense(service, categoryId, { amount_cents: 12500 });
    service.submitExpense(expense.expense_id, ACTOR);
    const approved = service.approveExpense(expense.expense_id, 'approver-001');

    const txId = `expense_approve:${approved.expense_id}`;
    const entries: any[] = db
      .prepare(`SELECT * FROM ledger_entries WHERE transaction_id = ?`)
      .all(txId);

    for (const entry of entries) {
      assert.equal(entry.amount_cents, 12500, 'each GL entry should carry the full expense amount');
    }
  });

  it('throws EXPENSE_NOT_SUBMITTED for non-submitted expense', () => {
    const expense = makeExpense(service, categoryId);
    // Still draft — not submitted

    assert.throws(
      () => service.approveExpense(expense.expense_id, 'approver-001'),
      (err: any) => err.message === 'EXPENSE_NOT_SUBMITTED',
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 7. rejectExpense
// ═════════════════════════════════════════════════════════════════════════════

describe('ExpenseService — rejectExpense', () => {
  let db: any;
  let service: ExpenseService;
  let categoryId: string;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const ledger = new LedgerService(db, logger);
    service = new ExpenseService(db, ledger, logger);
    categoryId = getVendorCategoryId(db);
  });

  afterEach(() => {
    db.close();
  });

  it('transitions submitted to rejected', () => {
    const expense = makeExpense(service, categoryId);
    service.submitExpense(expense.expense_id, ACTOR);

    const rejected = service.rejectExpense(expense.expense_id, 'reviewer-001', 'Does not meet policy');
    assert.equal(rejected.status, 'rejected');
  });

  it('sets rejected_reason', () => {
    const expense = makeExpense(service, categoryId);
    service.submitExpense(expense.expense_id, ACTOR);

    const rejected = service.rejectExpense(expense.expense_id, 'reviewer-001', 'Missing receipt');
    assert.equal(rejected.rejected_reason, 'Missing receipt');
    assert.ok(rejected.rejected_at, 'rejected_at should be set');
  });

  it('throws EXPENSE_NOT_SUBMITTED for draft expense', () => {
    const expense = makeExpense(service, categoryId);
    // Still draft

    assert.throws(
      () => service.rejectExpense(expense.expense_id, 'reviewer-001', 'Not valid'),
      (err: any) => err.message === 'EXPENSE_NOT_SUBMITTED',
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 8. markPaid
// ═════════════════════════════════════════════════════════════════════════════

describe('ExpenseService — markPaid', () => {
  let db: any;
  let service: ExpenseService;
  let categoryId: string;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const ledger = new LedgerService(db, logger);
    service = new ExpenseService(db, ledger, logger);
    categoryId = getVendorCategoryId(db);
  });

  afterEach(() => {
    db.close();
  });

  it('transitions approved to paid', () => {
    const expense = makeExpense(service, categoryId);
    service.submitExpense(expense.expense_id, ACTOR);
    service.approveExpense(expense.expense_id, 'approver-001');

    const paid = service.markPaid(expense.expense_id, 'payer-001', 'bank_transfer');
    assert.equal(paid.status, 'paid');
  });

  it('sets paid_at and payment_method', () => {
    const expense = makeExpense(service, categoryId);
    service.submitExpense(expense.expense_id, ACTOR);
    service.approveExpense(expense.expense_id, 'approver-001');

    const paid = service.markPaid(expense.expense_id, 'payer-001', 'check');
    assert.ok(paid.paid_at, 'paid_at should be set');
    assert.equal(paid.payment_method, 'check');
  });

  it('posts GL entries: DR 2000 / CR 1010', () => {
    const expense = makeExpense(service, categoryId, { amount_cents: 8800 });
    service.submitExpense(expense.expense_id, ACTOR);
    service.approveExpense(expense.expense_id, 'approver-001');
    const paid = service.markPaid(expense.expense_id, 'payer-001', 'bank_transfer');

    const txId = `expense_pay:${paid.expense_id}`;
    const entries: any[] = db
      .prepare(`SELECT * FROM ledger_entries WHERE transaction_id = ? ORDER BY entry_type DESC`)
      .all(txId);

    assert.equal(entries.length, 2, 'should have exactly 2 GL entries');

    const debit  = entries.find((e: any) => e.entry_type === 'debit');
    const credit = entries.find((e: any) => e.entry_type === 'credit');

    // DR Accounts Payable (2000) — clearing the payable
    assert.equal(debit.account_code, '2000');
    // CR Cash - Bank Account (1010)
    assert.equal(credit.account_code, '1010');
    assert.equal(debit.amount_cents, 8800);
    assert.equal(credit.amount_cents, 8800);
  });

  it('throws EXPENSE_NOT_APPROVED for non-approved expense', () => {
    const expense = makeExpense(service, categoryId);
    service.submitExpense(expense.expense_id, ACTOR);
    // Not yet approved

    assert.throws(
      () => service.markPaid(expense.expense_id, 'payer-001'),
      (err: any) => err.message === 'EXPENSE_NOT_APPROVED',
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 9. voidExpense
// ═════════════════════════════════════════════════════════════════════════════

describe('ExpenseService — voidExpense', () => {
  let db: any;
  let service: ExpenseService;
  let categoryId: string;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const ledger = new LedgerService(db, logger);
    service = new ExpenseService(db, ledger, logger);
    categoryId = getVendorCategoryId(db);
  });

  afterEach(() => {
    db.close();
  });

  it('voids a draft expense', () => {
    const expense = makeExpense(service, categoryId);
    const voided = service.voidExpense(expense.expense_id, ACTOR, 'Created in error');

    assert.equal(voided.status, 'void');
    assert.equal(voided.voided_by, ACTOR);
    assert.equal(voided.voided_reason, 'Created in error');
    assert.ok(voided.voided_at, 'voided_at should be set');
  });

  it('voids a submitted expense', () => {
    const expense = makeExpense(service, categoryId);
    service.submitExpense(expense.expense_id, ACTOR);

    const voided = service.voidExpense(expense.expense_id, ACTOR, 'Duplicate submission');
    assert.equal(voided.status, 'void');
  });

  it('throws EXPENSE_CANNOT_VOID for an approved expense', () => {
    const expense = makeExpense(service, categoryId);
    service.submitExpense(expense.expense_id, ACTOR);
    service.approveExpense(expense.expense_id, 'approver-001');

    assert.throws(
      () => service.voidExpense(expense.expense_id, ACTOR, 'Try to void approved'),
      (err: any) => err.message === 'EXPENSE_CANNOT_VOID',
    );
  });

  it('throws EXPENSE_CANNOT_VOID for a paid expense', () => {
    const expense = makeExpense(service, categoryId);
    service.submitExpense(expense.expense_id, ACTOR);
    service.approveExpense(expense.expense_id, 'approver-001');
    service.markPaid(expense.expense_id, 'payer-001', 'bank_transfer');

    assert.throws(
      () => service.voidExpense(expense.expense_id, ACTOR, 'Try to void paid'),
      (err: any) => err.message === 'EXPENSE_CANNOT_VOID',
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 10. getExpenseSummary
// ═════════════════════════════════════════════════════════════════════════════

describe('ExpenseService — getExpenseSummary', () => {
  let db: any;
  let service: ExpenseService;
  let categoryId: string;
  let travelCategoryId: string;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const ledger = new LedgerService(db, logger);
    service = new ExpenseService(db, ledger, logger);
    categoryId       = getVendorCategoryId(db);
    travelCategoryId = getTravelCategoryId(db);

    // Draft: 2 expenses
    makeExpense(service, categoryId, { expense_date: '2026-01-05', amount_cents: 1000 });
    makeExpense(service, categoryId, { expense_date: '2026-01-06', amount_cents: 2000 });

    // Submitted: 1 expense
    const subExp = makeExpense(service, travelCategoryId, { expense_date: '2026-01-10', amount_cents: 3000 });
    service.submitExpense(subExp.expense_id, ACTOR);

    // Approved: 1 expense
    const approveExp = makeExpense(service, categoryId, { expense_date: '2026-01-20', amount_cents: 4000 });
    service.submitExpense(approveExp.expense_id, ACTOR);
    service.approveExpense(approveExp.expense_id, 'approver-001');

    // Paid: 1 expense (in Feb)
    const paidExp = makeExpense(service, travelCategoryId, { expense_date: '2026-02-05', amount_cents: 5000 });
    service.submitExpense(paidExp.expense_id, ACTOR);
    service.approveExpense(paidExp.expense_id, 'approver-001');
    service.markPaid(paidExp.expense_id, 'payer-001', 'bank_transfer');

    // Voided: should not appear in totals
    const voidExp = makeExpense(service, categoryId, { expense_date: '2026-01-25', amount_cents: 9999 });
    service.voidExpense(voidExp.expense_id, ACTOR, 'Error');
  });

  after(() => {
    db.close();
  });

  it('returns correct count_draft, count_submitted, count_approved, count_paid', () => {
    const summary = service.getExpenseSummary('2026-01-01', '2026-12-31');

    assert.equal(summary.count_draft, 2);
    assert.equal(summary.count_submitted, 1);
    assert.equal(summary.count_approved, 1);
    assert.equal(summary.count_paid, 1);
    assert.equal(summary.count_rejected, 0);
  });

  it('returns by_category breakdown for approved and paid expenses', () => {
    const summary = service.getExpenseSummary('2026-01-01', '2026-12-31');

    // Approved is VENDOR (4000), Paid is TRAVEL (5000)
    assert.ok(summary.by_category.length >= 2, 'should have at least 2 category rows');

    const vendorRow = summary.by_category.find((r: any) => r.code === 'VENDOR');
    const travelRow = summary.by_category.find((r: any) => r.code === 'TRAVEL');

    assert.ok(vendorRow, 'should have a VENDOR category entry');
    assert.ok(travelRow, 'should have a TRAVEL category entry');
    assert.equal(vendorRow.total_cents, 4000);
    assert.equal(travelRow.total_cents, 5000);
  });

  it('returns by_month breakdown', () => {
    const summary = service.getExpenseSummary('2026-01-01', '2026-12-31');

    // Jan: approved 4000; Feb: paid 5000
    assert.ok(summary.by_month.length >= 1, 'should have at least 1 month');

    const janRow = summary.by_month.find((r: any) => r.month === '2026-01');
    const febRow = summary.by_month.find((r: any) => r.month === '2026-02');

    assert.ok(janRow, 'should have a January entry');
    assert.ok(febRow, 'should have a February entry');
    assert.equal(janRow.total_cents, 4000);
    assert.equal(febRow.total_cents, 5000);
  });

  it('excludes void expenses from totals and counts', () => {
    const summary = service.getExpenseSummary('2026-01-01', '2026-12-31');

    // The voided expense (9999 cents) must not appear in any status bucket.
    // Known exact totals: submitted=3000, approved=4000, paid=5000 (void=9999 excluded).
    assert.equal(summary.total_submitted_cents, 3000, 'submitted total should exclude void');
    assert.equal(summary.total_approved_cents, 4000, 'approved total should exclude void');
    assert.equal(summary.total_paid_cents, 5000, 'paid total should exclude void');

    // by_category only covers approved+paid (no void); verify the grand total
    const categoryTotal = summary.by_category.reduce((acc: number, r: any) => acc + Number(r.total_cents), 0);
    assert.equal(categoryTotal, 9000, 'by_category total should be 4000 (approved) + 5000 (paid)');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 11. Category CRUD
// ═════════════════════════════════════════════════════════════════════════════

describe('ExpenseService — Category CRUD', () => {
  let db: any;
  let service: ExpenseService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const ledger = new LedgerService(db, logger);
    service = new ExpenseService(db, ledger, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('createCategory with valid GL expense account succeeds', () => {
    const cat = service.createCategory({
      name:            'Marketing Costs',
      code:            'MARKETING',
      gl_account_code: '5060', // Vendor Expenses — a valid expense account
      description:     'Marketing and advertising expenses',
    });

    assert.ok(cat.category_id, 'should return a category_id');
    assert.equal(cat.name, 'Marketing Costs');
    assert.equal(cat.code, 'MARKETING');
    assert.equal(cat.gl_account_code, '5060');
    assert.equal(cat.is_active, 1);
  });

  it('throws GL_ACCOUNT_NOT_FOUND for non-expense GL account', () => {
    assert.throws(
      () =>
        service.createCategory({
          name:            'Bad Category',
          code:            'BADCAT',
          gl_account_code: '1000', // asset account — not expense type
        }),
      (err: any) => err.message === 'GL_ACCOUNT_NOT_FOUND',
    );
  });

  it('throws CATEGORY_CODE_EXISTS for duplicate code', () => {
    service.createCategory({
      name:            'First Category',
      code:            'DUPETEST',
      gl_account_code: '5060',
    });

    assert.throws(
      () =>
        service.createCategory({
          name:            'Second Category',
          code:            'DUPETEST', // duplicate
          gl_account_code: '5070',
        }),
      (err: any) => err.message === 'CATEGORY_CODE_EXISTS',
    );
  });

  it('listCategories with activeOnly=true excludes inactive categories', () => {
    const cat = service.createCategory({
      name:            'To Deactivate',
      code:            'DEACTIVE',
      gl_account_code: '5060',
    });

    service.deactivateCategory(cat.category_id);

    const activeCategories = service.listCategories(true);
    const codes = activeCategories.map(c => c.code);
    assert.ok(!codes.includes('DEACTIVE'), 'deactivated category should not appear in active list');

    // Seeded active categories should still appear
    assert.ok(codes.includes('VENDOR'), 'VENDOR seed category should appear');
  });

  it('deactivateCategory sets is_active = 0', () => {
    const cat = service.createCategory({
      name:            'To Be Deactivated',
      code:            'WILLDISABLE',
      gl_account_code: '5060',
    });

    assert.equal(cat.is_active, 1);

    const deactivated = service.deactivateCategory(cat.category_id);
    assert.equal(deactivated.is_active, 0);

    // Verify via a direct DB check
    const row: any = db
      .prepare(`SELECT is_active FROM expense_category WHERE category_id = ?`)
      .get(cat.category_id);
    assert.equal(row.is_active, 0);
  });
});
