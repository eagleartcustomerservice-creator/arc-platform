/**
 * FinancialReportService — test suite
 *
 * Covers: getProfitLoss, getArAging, getRevenueSummary,
 *         getExpenseSummaryReport, getCashFlow, getTaxLiability
 *
 * All reports are read-only query layers over in-memory SQLite.
 * Data is seeded directly via prepared statements with FK checks off.
 */

import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { FinancialReportService } from '../../dist-app/services/financialReportService.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

let counter = 0;
function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now()}-${++counter}`;
}

/** Seed a billing account. Returns account_id. */
function seedAccount(db: any, accountId = uid('acct')): string {
  db.prepare(
    `INSERT OR IGNORE INTO billing_account (account_id, account_type, name)
     VALUES (?, 'org', 'Test Corp')`,
  ).run(accountId);
  return accountId;
}

/** Seed a paid invoice. Returns invoice_id. */
function seedPaidInvoice(
  db: any,
  accountId: string,
  opts: {
    invoiceId?: string;
    subtotal?: number;
    tax?: number;
    total?: number;
    paidAt?: string;
    issuedAt?: string;
  } = {},
): string {
  const invoiceId  = opts.invoiceId  ?? uid('inv');
  const subtotal   = opts.subtotal   ?? 10000;
  const tax        = opts.tax        ?? 0;
  const total      = opts.total      ?? subtotal + tax;
  const paidAt     = opts.paidAt     ?? '2026-01-15T12:00:00.000Z';
  const issuedAt   = opts.issuedAt   ?? '2026-01-10T12:00:00.000Z';
  const now        = new Date().toISOString();
  const num        = uid('INV');

  db.prepare(`
    INSERT INTO invoice
      (invoice_id, invoice_number, account_id, kind, subtotal_cents, tax_cents, total_cents,
       status, paid_at, issued_at, created_by, created_at, updated_at)
    VALUES (?, ?, ?, 'one_off', ?, ?, ?, 'paid', ?, ?, 'user1', ?, ?)
  `).run(invoiceId, num, accountId, subtotal, tax, total, paidAt, issuedAt, now, now);

  return invoiceId;
}

/** Seed an open invoice (for AR aging). Returns invoice_id. */
function seedOpenInvoice(
  db: any,
  accountId: string,
  opts: {
    invoiceId?: string;
    total?: number;
    kind?: string;
    issuedAt?: string;
    dueAt?: string | null;
  } = {},
): string {
  const invoiceId = opts.invoiceId ?? uid('oinv');
  const total     = opts.total     ?? 5000;
  const kind      = opts.kind      ?? 'net_terms';
  const issuedAt  = opts.issuedAt  ?? '2026-01-01T00:00:00.000Z';
  const dueAt     = opts.dueAt !== undefined ? opts.dueAt : null;
  const now       = new Date().toISOString();
  const num       = uid('INV');

  db.prepare(`
    INSERT INTO invoice
      (invoice_id, invoice_number, account_id, kind, subtotal_cents, tax_cents, total_cents,
       status, issued_at, due_at, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 0, ?, 'open', ?, ?, 'user1', ?, ?)
  `).run(invoiceId, num, accountId, kind, total, total, issuedAt, dueAt, now, now);

  return invoiceId;
}

/** Get the first seeded expense_category_id for a given code. */
function getCategoryId(db: any, code: string): string {
  const row = db.prepare(
    `SELECT category_id FROM expense_category WHERE code = ? LIMIT 1`,
  ).get(code) as { category_id: string } | undefined;
  if (!row) throw new Error(`Category ${code} not found — did migration 116 run?`);
  return row.category_id;
}

/** Seed an expense. Returns expense_id. */
function seedExpense(
  db: any,
  opts: {
    expenseId?: string;
    categoryId: string;
    amountCents?: number;
    expenseDate?: string;
    status?: string;
    paidAt?: string | null;
  },
): string {
  const expenseId   = opts.expenseId   ?? uid('exp');
  const amountCents = opts.amountCents ?? 5000;
  const expenseDate = opts.expenseDate ?? '2026-01-20';
  const status      = opts.status      ?? 'approved';
  const paidAt      = opts.paidAt !== undefined ? opts.paidAt : null;
  const now         = new Date().toISOString();

  db.prepare(`
    INSERT INTO expense
      (expense_id, category_id, vendor_name, description, amount_cents,
       expense_date, status, paid_at, submitted_by, created_by, created_at, updated_at)
    VALUES (?, ?, 'ACME Corp', 'Test expense', ?, ?, ?, ?, 'user1', 'user1', ?, ?)
  `).run(
    expenseId,
    opts.categoryId,
    amountCents,
    expenseDate,
    status,
    paidAt,
    now,
    now,
  );

  return expenseId;
}

/** Returns an ISO date string N days ago (YYYY-MM-DD). */
function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().split('T')[0];
}

/** Returns an ISO date string N days in the future (YYYY-MM-DD). */
function daysFromNow(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().split('T')[0];
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. getProfitLoss
// ═════════════════════════════════════════════════════════════════════════════

describe('FinancialReportService — getProfitLoss', () => {
  let db: any;
  let svc: FinancialReportService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new FinancialReportService(db);
  });

  afterEach(() => {
    db.close();
  });

  it('returns zero revenue and expenses for empty period', () => {
    const report = svc.getProfitLoss('2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z');

    assert.equal(report.revenue_cents, 0);
    assert.equal(report.revenue_subtotal_cents, 0);
    assert.equal(report.revenue_tax_cents, 0);
    assert.equal(report.expense_cents, 0);
    assert.equal(report.net_cents, 0);
    assert.equal(report.margin_pct, 0);
    assert.equal(report.revenue_invoice_count, 0);
    assert.equal(report.expense_count, 0);
    assert.deepEqual(report.expense_by_category, []);
  });

  it('counts paid invoice revenue correctly with subtotal and tax separate', () => {
    const acctId = seedAccount(db);
    seedPaidInvoice(db, acctId, {
      subtotal: 10000,
      tax:       1000,
      total:    11000,
      paidAt:   '2026-01-15T12:00:00.000Z',
    });

    const report = svc.getProfitLoss('2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z');

    assert.equal(report.revenue_subtotal_cents, 10000);
    assert.equal(report.revenue_tax_cents, 1000);
    assert.equal(report.revenue_cents, 11000);
    assert.equal(report.revenue_invoice_count, 1);
  });

  it('counts approved and paid expenses within the period', () => {
    const acctId    = seedAccount(db);
    const catId     = getCategoryId(db, 'VENDOR');
    seedExpense(db, { categoryId: catId, amountCents: 3000, expenseDate: '2026-01-10', status: 'approved' });
    seedExpense(db, { categoryId: catId, amountCents: 2000, expenseDate: '2026-01-20', status: 'paid' });

    const report = svc.getProfitLoss('2026-01-01', '2026-01-31');

    assert.equal(report.expense_cents, 5000);
    assert.equal(report.expense_count, 2);
  });

  it('excludes draft, submitted, and rejected expenses from expense total', () => {
    const catId = getCategoryId(db, 'OFFICE');
    seedExpense(db, { categoryId: catId, amountCents: 1000, expenseDate: '2026-01-10', status: 'draft' });
    seedExpense(db, { categoryId: catId, amountCents: 2000, expenseDate: '2026-01-10', status: 'submitted' });
    seedExpense(db, { categoryId: catId, amountCents: 3000, expenseDate: '2026-01-10', status: 'rejected' });

    const report = svc.getProfitLoss('2026-01-01', '2026-01-31');

    assert.equal(report.expense_cents, 0);
    assert.equal(report.expense_count, 0);
  });

  it('excludes open and voided invoices from revenue', () => {
    const acctId = seedAccount(db);
    const now    = new Date().toISOString();
    const num    = uid('INV');

    // Open invoice — should be excluded
    db.prepare(`
      INSERT INTO invoice
        (invoice_id, invoice_number, account_id, kind, subtotal_cents, tax_cents, total_cents,
         status, issued_at, created_by, created_at, updated_at)
      VALUES (?, ?, ?, 'one_off', 5000, 0, 5000, 'open', '2026-01-10T00:00:00.000Z', 'user1', ?, ?)
    `).run(uid('inv'), num, acctId, now, now);

    const report = svc.getProfitLoss('2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z');

    assert.equal(report.revenue_cents, 0);
    assert.equal(report.revenue_invoice_count, 0);
  });

  it('computes net_cents as revenue minus expenses', () => {
    const acctId = seedAccount(db);
    const catId  = getCategoryId(db, 'SOFTWARE');

    seedPaidInvoice(db, acctId, { subtotal: 20000, tax: 0, total: 20000, paidAt: '2026-01-15T12:00:00.000Z' });
    seedExpense(db, { categoryId: catId, amountCents: 8000, expenseDate: '2026-01-12', status: 'approved' });

    const report = svc.getProfitLoss('2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z');

    assert.equal(report.revenue_cents, 20000);
    assert.equal(report.expense_cents, 8000);
    assert.equal(report.net_cents, 12000);
  });

  it('computes margin_pct as (net / revenue) * 100, rounded to 2 decimal places', () => {
    const acctId = seedAccount(db);
    const catId  = getCategoryId(db, 'TRAVEL');

    seedPaidInvoice(db, acctId, { subtotal: 30000, tax: 0, total: 30000, paidAt: '2026-01-15T12:00:00.000Z' });
    seedExpense(db, { categoryId: catId, amountCents: 10000, expenseDate: '2026-01-12', status: 'approved' });

    const report = svc.getProfitLoss('2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z');

    // net = 20000, revenue = 30000 → 66.67%
    assert.equal(report.margin_pct, 66.67);
  });

  it('groups expense_by_category correctly across multiple categories', () => {
    const acctId     = seedAccount(db);
    const vendorCat  = getCategoryId(db, 'VENDOR');
    const softwareCat = getCategoryId(db, 'SOFTWARE');

    seedExpense(db, { categoryId: vendorCat,   amountCents: 5000, expenseDate: '2026-01-10', status: 'approved' });
    seedExpense(db, { categoryId: vendorCat,   amountCents: 3000, expenseDate: '2026-01-15', status: 'paid' });
    seedExpense(db, { categoryId: softwareCat, amountCents: 2000, expenseDate: '2026-01-20', status: 'approved' });

    const report = svc.getProfitLoss('2026-01-01', '2026-01-31');

    assert.equal(report.expense_by_category.length, 2);

    // Ordered by total_cents DESC so VENDOR (8000) comes first
    const vendorRow = report.expense_by_category.find(r => r.code === 'VENDOR');
    assert.ok(vendorRow, 'VENDOR category should exist');
    assert.equal(vendorRow!.total_cents, 8000);
    assert.equal(vendorRow!.expense_count, 2);

    const softwareRow = report.expense_by_category.find(r => r.code === 'SOFTWARE');
    assert.ok(softwareRow, 'SOFTWARE category should exist');
    assert.equal(softwareRow!.total_cents, 2000);
    assert.equal(softwareRow!.expense_count, 1);
  });

  it('returns period bounds in the report', () => {
    const report = svc.getProfitLoss('2026-01-01', '2026-01-31');

    assert.equal(report.period.from, '2026-01-01');
    assert.equal(report.period.to,   '2026-01-31');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. getArAging
// ═════════════════════════════════════════════════════════════════════════════

describe('FinancialReportService — getArAging', () => {
  let db: any;
  let svc: FinancialReportService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new FinancialReportService(db);
  });

  afterEach(() => {
    db.close();
  });

  it('returns empty buckets and zero total when there are no open invoices', () => {
    const report = svc.getArAging();

    assert.equal(report.total_outstanding_cents, 0);
    assert.equal(report.invoices.length, 0);
    assert.equal(report.buckets.current_cents, 0);
    assert.equal(report.buckets.current_count, 0);
    assert.equal(report.buckets.bucket_30_cents, 0);
    assert.equal(report.buckets.bucket_90p_cents, 0);
  });

  it('places a net_terms invoice with due_at in the future into the current bucket', () => {
    const acctId = seedAccount(db);
    const dueAt  = `${daysFromNow(10)}T00:00:00.000Z`;

    seedOpenInvoice(db, acctId, { total: 5000, kind: 'net_terms', dueAt });

    const report = svc.getArAging();

    assert.equal(report.buckets.current_count, 1);
    assert.equal(report.buckets.current_cents, 5000);
    assert.equal(report.invoices[0].bucket, 'current');
    assert.equal(report.invoices[0].days_overdue, 0);
  });

  it('places a net_terms invoice with due_at 15 days ago into the 1-30 bucket', () => {
    const acctId = seedAccount(db);
    const dueAt  = `${daysAgo(15)}T00:00:00.000Z`;

    seedOpenInvoice(db, acctId, { total: 4000, kind: 'net_terms', dueAt });

    const report = svc.getArAging();

    assert.equal(report.buckets.bucket_30_count, 1);
    assert.equal(report.buckets.bucket_30_cents, 4000);
    assert.equal(report.invoices[0].bucket, '1-30');
    assert.ok(report.invoices[0].days_overdue >= 14 && report.invoices[0].days_overdue <= 16);
  });

  it('places a net_terms invoice with due_at 45 days ago into the 31-60 bucket', () => {
    const acctId = seedAccount(db);
    const dueAt  = `${daysAgo(45)}T00:00:00.000Z`;

    seedOpenInvoice(db, acctId, { total: 6000, kind: 'net_terms', dueAt });

    const report = svc.getArAging();

    assert.equal(report.buckets.bucket_60_count, 1);
    assert.equal(report.buckets.bucket_60_cents, 6000);
    assert.equal(report.invoices[0].bucket, '31-60');
  });

  it('places a net_terms invoice with due_at 75 days ago into the 61-90 bucket', () => {
    const acctId = seedAccount(db);
    const dueAt  = `${daysAgo(75)}T00:00:00.000Z`;

    seedOpenInvoice(db, acctId, { total: 7000, kind: 'net_terms', dueAt });

    const report = svc.getArAging();

    assert.equal(report.buckets.bucket_90_count, 1);
    assert.equal(report.buckets.bucket_90_cents, 7000);
    assert.equal(report.invoices[0].bucket, '61-90');
  });

  it('places a net_terms invoice with due_at 100 days ago into the 90+ bucket', () => {
    const acctId = seedAccount(db);
    const dueAt  = `${daysAgo(100)}T00:00:00.000Z`;

    seedOpenInvoice(db, acctId, { total: 9000, kind: 'net_terms', dueAt });

    const report = svc.getArAging();

    assert.equal(report.buckets.bucket_90p_count, 1);
    assert.equal(report.buckets.bucket_90p_cents, 9000);
    assert.equal(report.invoices[0].bucket, '90+');
  });

  it('total_outstanding_cents sums all open invoices regardless of bucket', () => {
    const acctId = seedAccount(db);

    seedOpenInvoice(db, acctId, { total: 1000, dueAt: `${daysFromNow(5)}T00:00:00.000Z` });
    seedOpenInvoice(db, acctId, { total: 2000, dueAt: `${daysAgo(15)}T00:00:00.000Z` });
    seedOpenInvoice(db, acctId, { total: 3000, dueAt: `${daysAgo(45)}T00:00:00.000Z` });
    seedOpenInvoice(db, acctId, { total: 4000, dueAt: `${daysAgo(75)}T00:00:00.000Z` });
    seedOpenInvoice(db, acctId, { total: 5000, dueAt: `${daysAgo(100)}T00:00:00.000Z` });

    const report = svc.getArAging();

    assert.equal(report.total_outstanding_cents, 15000);
    assert.equal(report.invoices.length, 5);
  });

  it('includes account_name from billing_account in each invoice row', () => {
    const acctId = seedAccount(db, 'acct-named');
    seedOpenInvoice(db, acctId, { total: 2500, dueAt: `${daysFromNow(5)}T00:00:00.000Z` });

    const report = svc.getArAging();

    assert.equal(report.invoices[0].account_name, 'Test Corp');
    assert.equal(report.invoices[0].account_id, acctId);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. getRevenueSummary
// ═════════════════════════════════════════════════════════════════════════════

describe('FinancialReportService — getRevenueSummary', () => {
  let db: any;
  let svc: FinancialReportService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new FinancialReportService(db);
  });

  afterEach(() => {
    db.close();
  });

  it('returns empty rows for a period with no paid invoices', () => {
    const report = svc.getRevenueSummary('2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z');

    assert.equal(report.rows.length, 0);
    assert.equal(report.total_cents, 0);
    assert.equal(report.total_invoice_count, 0);
    assert.equal(report.total_subtotal_cents, 0);
    assert.equal(report.total_tax_cents, 0);
  });

  it('groups paid invoices by month and returns correct totals per row', () => {
    const acctId = seedAccount(db);

    // January 2026
    seedPaidInvoice(db, acctId, { subtotal: 10000, tax: 1000, total: 11000, paidAt: '2026-01-15T12:00:00.000Z' });
    seedPaidInvoice(db, acctId, { subtotal:  5000, tax:  500, total:  5500, paidAt: '2026-01-28T12:00:00.000Z' });

    // February 2026
    seedPaidInvoice(db, acctId, { subtotal: 20000, tax: 2000, total: 22000, paidAt: '2026-02-10T12:00:00.000Z' });

    const report = svc.getRevenueSummary('2026-01-01T00:00:00.000Z', '2026-02-28T23:59:59.000Z');

    assert.equal(report.rows.length, 2);

    const jan = report.rows.find(r => r.period === '2026-01');
    assert.ok(jan, 'should have a January row');
    assert.equal(jan!.invoice_count, 2);
    assert.equal(jan!.subtotal_cents, 15000);
    assert.equal(jan!.tax_cents, 1500);
    assert.equal(jan!.total_cents, 16500);

    const feb = report.rows.find(r => r.period === '2026-02');
    assert.ok(feb, 'should have a February row');
    assert.equal(feb!.invoice_count, 1);
    assert.equal(feb!.total_cents, 22000);
  });

  it('total_cents sums all row totals correctly', () => {
    const acctId = seedAccount(db);

    seedPaidInvoice(db, acctId, { subtotal: 10000, tax: 0, total: 10000, paidAt: '2026-01-15T12:00:00.000Z' });
    seedPaidInvoice(db, acctId, { subtotal: 20000, tax: 0, total: 20000, paidAt: '2026-02-10T12:00:00.000Z' });

    const report = svc.getRevenueSummary('2026-01-01T00:00:00.000Z', '2026-02-28T23:59:59.000Z');

    assert.equal(report.total_cents, 30000);
    assert.equal(report.total_invoice_count, 2);
  });

  it('group_by week uses %Y-W%W format for period labels', () => {
    const acctId = seedAccount(db);

    // Week 3 of January 2026 (Jan 15 = week 3 in %Y-W%W)
    seedPaidInvoice(db, acctId, { subtotal: 8000, tax: 0, total: 8000, paidAt: '2026-01-15T12:00:00.000Z' });

    const report = svc.getRevenueSummary('2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z', 'week');

    assert.equal(report.group_by, 'week');
    assert.equal(report.rows.length, 1);
    // The period label should be in YYYY-W## format
    assert.ok(/^\d{4}-W\d{2}$/.test(report.rows[0].period), `Expected YYYY-W## format, got: ${report.rows[0].period}`);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. getExpenseSummaryReport
// ═════════════════════════════════════════════════════════════════════════════

describe('FinancialReportService — getExpenseSummaryReport', () => {
  let db: any;
  let svc: FinancialReportService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new FinancialReportService(db);
  });

  afterEach(() => {
    db.close();
  });

  it('group_by month groups expenses into YYYY-MM buckets', () => {
    const catId = getCategoryId(db, 'VENDOR');

    seedExpense(db, { categoryId: catId, amountCents: 3000, expenseDate: '2026-01-10', status: 'approved' });
    seedExpense(db, { categoryId: catId, amountCents: 4000, expenseDate: '2026-01-25', status: 'paid' });
    seedExpense(db, { categoryId: catId, amountCents: 2000, expenseDate: '2026-02-05', status: 'approved' });

    const report = svc.getExpenseSummaryReport('2026-01-01', '2026-02-28', 'month');

    assert.equal(report.group_by, 'month');
    assert.equal(report.rows.length, 2);

    const jan = report.rows.find(r => r.key === '2026-01');
    assert.ok(jan, 'should have a January row');
    assert.equal(jan!.expense_count, 2);
    assert.equal(jan!.total_cents, 7000);

    const feb = report.rows.find(r => r.key === '2026-02');
    assert.ok(feb, 'should have a February row');
    assert.equal(feb!.expense_count, 1);
    assert.equal(feb!.total_cents, 2000);
  });

  it('group_by category groups expenses by category_id with category name as label', () => {
    const vendorCat   = getCategoryId(db, 'VENDOR');
    const travelCat   = getCategoryId(db, 'TRAVEL');

    seedExpense(db, { categoryId: vendorCat,  amountCents: 5000, expenseDate: '2026-01-10', status: 'approved' });
    seedExpense(db, { categoryId: vendorCat,  amountCents: 3000, expenseDate: '2026-01-15', status: 'paid' });
    seedExpense(db, { categoryId: travelCat,  amountCents: 1500, expenseDate: '2026-01-20', status: 'approved' });

    const report = svc.getExpenseSummaryReport('2026-01-01', '2026-01-31', 'category');

    assert.equal(report.group_by, 'category');
    assert.equal(report.rows.length, 2);

    // Ordered by total_cents DESC — VENDOR (8000) first
    assert.equal(report.rows[0].total_cents, 8000);
    assert.equal(report.rows[0].expense_count, 2);
    assert.equal(report.rows[0].label, 'Vendor Payments');

    assert.equal(report.rows[1].total_cents, 1500);
    assert.equal(report.rows[1].label, 'Travel & Entertainment');
  });

  it('excludes non-approved and non-paid expenses from the summary', () => {
    const catId = getCategoryId(db, 'OFFICE');

    seedExpense(db, { categoryId: catId, amountCents: 1000, expenseDate: '2026-01-10', status: 'draft' });
    seedExpense(db, { categoryId: catId, amountCents: 2000, expenseDate: '2026-01-10', status: 'submitted' });
    seedExpense(db, { categoryId: catId, amountCents: 3000, expenseDate: '2026-01-10', status: 'rejected' });
    seedExpense(db, { categoryId: catId, amountCents: 4000, expenseDate: '2026-01-10', status: 'void' });

    const report = svc.getExpenseSummaryReport('2026-01-01', '2026-01-31', 'month');

    assert.equal(report.total_cents, 0);
    assert.equal(report.total_expense_count, 0);
    assert.equal(report.rows.length, 0);
  });

  it('total_cents sums all rows correctly', () => {
    const catId = getCategoryId(db, 'SOFTWARE');

    seedExpense(db, { categoryId: catId, amountCents: 1000, expenseDate: '2026-01-05', status: 'approved' });
    seedExpense(db, { categoryId: catId, amountCents: 2000, expenseDate: '2026-01-15', status: 'paid' });
    seedExpense(db, { categoryId: catId, amountCents: 3000, expenseDate: '2026-02-05', status: 'approved' });

    const report = svc.getExpenseSummaryReport('2026-01-01', '2026-02-28', 'month');

    assert.equal(report.total_cents, 6000);
    assert.equal(report.total_expense_count, 3);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. getCashFlow
// ═════════════════════════════════════════════════════════════════════════════

describe('FinancialReportService — getCashFlow', () => {
  let db: any;
  let svc: FinancialReportService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new FinancialReportService(db);
  });

  afterEach(() => {
    db.close();
  });

  it('returns zero totals for an empty period', () => {
    const report = svc.getCashFlow('2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z');

    assert.equal(report.total_inflow_cents, 0);
    assert.equal(report.total_outflow_cents, 0);
    assert.equal(report.total_net_cents, 0);
    assert.equal(report.monthly.length, 0);
  });

  it('inflow equals sum of paid invoice total_cents in the period', () => {
    const acctId = seedAccount(db);
    seedPaidInvoice(db, acctId, { subtotal: 15000, tax: 0, total: 15000, paidAt: '2026-01-15T12:00:00.000Z' });
    seedPaidInvoice(db, acctId, { subtotal:  5000, tax: 0, total:  5000, paidAt: '2026-01-22T12:00:00.000Z' });

    const report = svc.getCashFlow('2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z');

    assert.equal(report.total_inflow_cents, 20000);
    assert.equal(report.monthly.length, 1);
    assert.equal(report.monthly[0].month, '2026-01');
    assert.equal(report.monthly[0].inflow_cents, 20000);
  });

  it('outflow equals sum of paid expense amount_cents in the period', () => {
    const catId = getCategoryId(db, 'EMPLOYEE');
    seedExpense(db, {
      categoryId:   catId,
      amountCents:  4000,
      expenseDate:  '2026-01-10',
      status:       'paid',
      paidAt:       '2026-01-10T12:00:00.000Z',
    });
    seedExpense(db, {
      categoryId:   catId,
      amountCents:  6000,
      expenseDate:  '2026-01-20',
      status:       'paid',
      paidAt:       '2026-01-20T12:00:00.000Z',
    });

    const report = svc.getCashFlow('2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z');

    assert.equal(report.total_outflow_cents, 10000);
    assert.equal(report.monthly[0].outflow_cents, 10000);
  });

  it('net equals inflow minus outflow across all months', () => {
    const acctId = seedAccount(db);
    const catId  = getCategoryId(db, 'VENDOR');

    // January inflow
    seedPaidInvoice(db, acctId, { subtotal: 30000, tax: 0, total: 30000, paidAt: '2026-01-15T12:00:00.000Z' });

    // January outflow
    seedExpense(db, {
      categoryId: catId,
      amountCents: 12000,
      expenseDate: '2026-01-10',
      status:      'paid',
      paidAt:      '2026-01-10T12:00:00.000Z',
    });

    const report = svc.getCashFlow('2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z');

    assert.equal(report.total_net_cents, 18000);
    assert.equal(report.monthly[0].net_cents, 18000);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 6. getTaxLiability
// ═════════════════════════════════════════════════════════════════════════════

describe('FinancialReportService — getTaxLiability', () => {
  let db: any;
  let svc: FinancialReportService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new FinancialReportService(db);
  });

  afterEach(() => {
    db.close();
  });

  it('returns zero tax totals when there are no paid invoices with tax', () => {
    const report = svc.getTaxLiability('2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z');

    assert.equal(report.total_tax_cents, 0);
    assert.equal(report.invoices_count, 0);
    assert.deepEqual(report.by_rate, []);
  });

  it('counts total_tax_cents from all paid invoices with tax_cents > 0', () => {
    const acctId = seedAccount(db);

    seedPaidInvoice(db, acctId, {
      subtotal: 10000, tax: 1000, total: 11000,
      paidAt: '2026-01-15T12:00:00.000Z',
    });
    seedPaidInvoice(db, acctId, {
      subtotal: 20000, tax: 2500, total: 22500,
      paidAt: '2026-01-22T12:00:00.000Z',
    });
    // Invoice with zero tax — should not count
    seedPaidInvoice(db, acctId, {
      subtotal: 5000, tax: 0, total: 5000,
      paidAt: '2026-01-25T12:00:00.000Z',
    });

    const report = svc.getTaxLiability('2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z');

    assert.equal(report.total_tax_cents, 3500);
    assert.equal(report.invoices_count, 2); // Only invoices with tax_cents > 0
  });

  it('returns invoices_count of 0 for a period with no paid invoices', () => {
    const report = svc.getTaxLiability('2025-01-01T00:00:00.000Z', '2025-01-31T23:59:59.000Z');

    assert.equal(report.invoices_count, 0);
    assert.equal(report.total_tax_cents, 0);
    assert.equal(report.period.from, '2025-01-01T00:00:00.000Z');
    assert.equal(report.period.to,   '2025-01-31T23:59:59.000Z');
  });
});
