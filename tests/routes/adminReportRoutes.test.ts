/**
 * Admin Report Route Tests
 *
 * Covers admin financial report routes (src/routes/adminReports.ts):
 *   GET /admin/reports/profit-loss    ?from=&to=
 *   GET /admin/reports/ar-aging       ?as_of=
 *   GET /admin/reports/revenue        ?from=&to=&group_by=month|week
 *   GET /admin/reports/expenses       ?from=&to=&group_by=month|category
 *   GET /admin/reports/cash-flow      ?from=&to=
 *   GET /admin/reports/tax-liability  ?from=&to=
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import adminReportRoutes from '../../dist-app/routes/adminReports.js';
import { errorHandler } from '../../dist-app/utils/response.js';

describe('Admin Report Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorateRequest('actor', undefined);

    app.setErrorHandler(errorHandler);
    await app.register(adminReportRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ── Helpers ────────────────────────────────────────────────────────────────

  function seedPaidInvoice() {
    db.prepare(
      `INSERT OR IGNORE INTO billing_account (account_id, account_type, name)
       VALUES ('acct1', 'org', 'Test Corp')`,
    ).run();
    db.prepare(`
      INSERT OR IGNORE INTO invoice
        (invoice_id, invoice_number, account_id, kind,
         subtotal_cents, tax_cents, total_cents,
         status, paid_at, issued_at, created_by, created_at, updated_at)
      VALUES
        ('inv1', 'INV-202601-00001', 'acct1', 'one_off',
         10000, 0, 10000,
         'paid', '2026-01-15T12:00:00.000Z', '2026-01-10T12:00:00.000Z',
         'user1', '2026-01-10T12:00:00.000Z', '2026-01-15T12:00:00.000Z')
    `).run();
  }

  // ── GET /admin/reports/profit-loss ─────────────────────────────────────────

  describe('GET /admin/reports/profit-loss', () => {
    it('returns 200 with ok and report fields on empty DB', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/profit-loss?from=2026-01-01&to=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.report, 'report key must exist');
    });

    it('report has revenue_cents, expense_cents, net_cents, margin_pct fields', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/profit-loss?from=2026-01-01&to=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const { report } = res.json().data;
      assert.ok('revenue_cents' in report, 'revenue_cents must be present');
      assert.ok('expense_cents' in report, 'expense_cents must be present');
      assert.ok('net_cents' in report, 'net_cents must be present');
      assert.ok('margin_pct' in report, 'margin_pct must be present');
    });

    it('uses default period when no from/to params are supplied', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/profit-loss',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      const { report } = body.data;
      assert.ok(report.period, 'period must be present');
      assert.ok(report.period.from, 'period.from must be present');
      assert.ok(report.period.to, 'period.to must be present');
    });
  });

  // ── GET /admin/reports/ar-aging ────────────────────────────────────────────

  describe('GET /admin/reports/ar-aging', () => {
    it('returns 200 with ok and report on empty DB', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/ar-aging',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.report, 'report key must exist');
    });

    it('report has buckets, invoices, total_outstanding_cents, as_of fields', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/ar-aging?as_of=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const { report } = res.json().data;
      assert.ok('buckets' in report, 'buckets must be present');
      assert.ok(Array.isArray(report.invoices), 'invoices must be an array');
      assert.ok('total_outstanding_cents' in report, 'total_outstanding_cents must be present');
      assert.ok('as_of' in report, 'as_of must be present');
      assert.equal(report.as_of, '2026-01-31');
    });
  });

  // ── GET /admin/reports/revenue ─────────────────────────────────────────────

  describe('GET /admin/reports/revenue', () => {
    it('returns 200 with rows array on empty DB', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/revenue?from=2026-01-01&to=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.report.rows), 'rows must be an array');
    });

    it('group_by=month is the default grouping', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/revenue?from=2026-01-01&to=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const { report } = res.json().data;
      assert.equal(report.group_by, 'month');
    });

    it('group_by=week is accepted as a query param', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/revenue?from=2026-01-01&to=2026-01-31&group_by=week',
      });

      assert.equal(res.statusCode, 200);
      const { report } = res.json().data;
      assert.equal(report.group_by, 'week');
    });
  });

  // ── GET /admin/reports/expenses ────────────────────────────────────────────

  describe('GET /admin/reports/expenses', () => {
    it('returns 200 with empty rows on empty DB (no approved/paid expenses)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/expenses?from=2026-01-01&to=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.report.rows), 'rows must be an array');
      assert.equal(body.data.report.rows.length, 0);
    });

    it('group_by=month is the default grouping', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/expenses?from=2026-01-01&to=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const { report } = res.json().data;
      assert.equal(report.group_by, 'month');
    });

    it('group_by=category returns category as the grouping key', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/expenses?from=2026-01-01&to=2026-01-31&group_by=category',
      });

      assert.equal(res.statusCode, 200);
      const { report } = res.json().data;
      assert.equal(report.group_by, 'category');
    });
  });

  // ── GET /admin/reports/cash-flow ───────────────────────────────────────────

  describe('GET /admin/reports/cash-flow', () => {
    it('returns 200 with correct structure on empty DB', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/cash-flow?from=2026-01-01&to=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.report, 'report key must exist');
    });

    it('report has total_inflow_cents, total_outflow_cents, total_net_cents, monthly fields', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/cash-flow?from=2026-01-01&to=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const { report } = res.json().data;
      assert.ok('total_inflow_cents' in report, 'total_inflow_cents must be present');
      assert.ok('total_outflow_cents' in report, 'total_outflow_cents must be present');
      assert.ok('total_net_cents' in report, 'total_net_cents must be present');
      assert.ok(Array.isArray(report.monthly), 'monthly must be an array');
    });

    it('returns 0 totals and empty monthly array with empty DB', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/cash-flow?from=2026-01-01&to=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const { report } = res.json().data;
      assert.equal(report.total_inflow_cents, 0);
      assert.equal(report.total_outflow_cents, 0);
      assert.equal(report.total_net_cents, 0);
      assert.equal(report.monthly.length, 0);
    });
  });

  // ── GET /admin/reports/tax-liability ──────────────────────────────────────

  describe('GET /admin/reports/tax-liability', () => {
    it('returns 200 with correct structure on empty DB', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/tax-liability?from=2026-01-01&to=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.report, 'report key must exist');
    });

    it('report has total_tax_cents, invoices_count, by_rate fields', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/tax-liability?from=2026-01-01&to=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const { report } = res.json().data;
      assert.ok('total_tax_cents' in report, 'total_tax_cents must be present');
      assert.ok('invoices_count' in report, 'invoices_count must be present');
      assert.ok(Array.isArray(report.by_rate), 'by_rate must be an array');
    });

    it('returns 0 totals with empty DB', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/tax-liability?from=2026-01-01&to=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const { report } = res.json().data;
      assert.equal(report.total_tax_cents ?? 0, 0);
      assert.equal(report.invoices_count ?? 0, 0);
      assert.equal(report.by_rate.length, 0);
    });
  });

  // ── Revenue with seeded paid invoice ──────────────────────────────────────

  describe('GET /admin/reports/revenue (with seeded data)', () => {
    before(() => {
      seedPaidInvoice();
    });

    it('reports correct total_cents after seeding one paid invoice', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/reports/revenue?from=2026-01-01&to=2026-01-31',
      });

      assert.equal(res.statusCode, 200);
      const { report } = res.json().data;
      assert.equal(report.total_cents, 10000);
      assert.equal(report.total_invoice_count, 1);
      assert.equal(report.rows.length, 1);
      assert.equal(report.rows[0].period, '2026-01');
    });
  });
});
