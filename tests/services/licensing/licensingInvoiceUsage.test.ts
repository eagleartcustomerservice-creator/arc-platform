import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

// --- Invoice Service ---
describe('LicensingInvoiceService', async () => {
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  const { LicensingInvoiceService } = await import('../../../dist-app/src/services/licensing/licensingInvoiceService.js');

  let orgSvc: any;
  let invoiceSvc: any;
  let orgId: string;

  before(() => {
    orgSvc = new LicensingOrganizationService(db, silent);
    invoiceSvc = new LicensingInvoiceService(db, silent);

    const org = orgSvc.create('Invoice Test Org', 'publisher');
    orgId = org.org_id;
  });

  it('create invoice', () => {
    const inv = invoiceSvc.create({
      orgId,
      amountCents: 25000,
      dueDate: '2026-04-15',
      currency: 'USD',
    });
    assert.ok(inv.invoice_id);
    assert.equal(inv.org_id, orgId);
    assert.equal(inv.total_cents, 25000);
    assert.equal(inv.status, 'draft');
    assert.equal(inv.currency, 'USD');
  });

  it('update status to paid sets paid_at', () => {
    const inv = invoiceSvc.create({
      orgId,
      amountCents: 10000,
    });
    assert.equal(inv.status, 'draft');
    assert.equal(inv.paid_at, null);

    const paid = invoiceSvc.updateStatus(inv.invoice_id, 'paid');
    assert.equal(paid.status, 'paid');
    assert.ok(paid.paid_at, 'paid_at should be set');
  });

  it('revenue summary computes totals', () => {
    // Create a fresh org for isolated totals -- but since we share db, just verify shape and >= expected
    const freshOrg = orgSvc.create('Revenue Org', 'brand');

    // Create a paid invoice
    const inv1 = invoiceSvc.create({ orgId: freshOrg.org_id, amountCents: 5000 });
    invoiceSvc.updateStatus(inv1.invoice_id, 'paid');

    // Create a sent (outstanding) invoice
    const inv2 = invoiceSvc.create({ orgId: freshOrg.org_id, amountCents: 3000 });
    invoiceSvc.updateStatus(inv2.invoice_id, 'sent');

    const summary = invoiceSvc.getRevenueSummary();
    assert.ok(typeof summary.totalInvoicedCents === 'number');
    assert.ok(summary.totalInvoicedCents >= 8000, 'total invoiced should include all');
    assert.ok(summary.totalPaidCents >= 5000, 'paid should include paid invoices');
    assert.ok(summary.outstandingCents >= 3000, 'outstanding should include sent invoices');
  });
});

// --- Usage Report Service ---
describe('LicensingUsageReportService', async () => {
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  const { LicensingRightsCatalogService } = await import('../../../dist-app/src/services/licensing/licensingRightsCatalogService.js');
  const { LicensingLicenseService } = await import('../../../dist-app/src/services/licensing/licensingLicenseService.js');
  const { LicensingUsageReportService } = await import('../../../dist-app/src/services/licensing/licensingUsageReportService.js');

  let orgSvc: any;
  let rightsSvc: any;
  let licenseSvc: any;
  let usageSvc: any;
  let orgId: string;
  let licenseId: string;
  const assetId = randomUUID();

  before(() => {
    orgSvc = new LicensingOrganizationService(db, silent);
    rightsSvc = new LicensingRightsCatalogService(db, silent);
    licenseSvc = new LicensingLicenseService(db, silent);
    usageSvc = new LicensingUsageReportService(db, silent);

    const org = orgSvc.create('Usage Test Org', 'agency');
    orgId = org.org_id;

    const right = rightsSvc.createRight(assetId, 'web');
    const license = licenseSvc.create(right.right_id, assetId, orgId, {
      startDate: '2026-01-01',
      endDate: '2027-01-01',
      maxImpressions: 1000,
      maxUnits: 500,
    });
    licenseId = license.license_id;
  });

  it('submit usage report with hash', () => {
    const report = usageSvc.submit(licenseId, orgId, '2026-01-01', '2026-01-31', {
      impressions: 200,
      unitsUsed: 50,
      revenueCents: 1000,
      evidenceUrl: 'https://evidence.example.com/jan',
    });
    assert.ok(report.report_id);
    assert.equal(report.license_id, licenseId);
    assert.equal(report.org_id, orgId);
    assert.equal(report.impressions, 200);
    assert.equal(report.units_used, 50);
    assert.equal(report.status, 'submitted');
    assert.ok(report.report_hash, 'should have report hash');
  });

  it('list usage by license', () => {
    // Submit another report for a different period
    usageSvc.submit(licenseId, orgId, '2026-02-01', '2026-02-28', {
      impressions: 150,
      unitsUsed: 30,
    });

    const reports = usageSvc.listByLicense(licenseId);
    assert.ok(reports.length >= 2, 'should have at least 2 reports');
    for (const r of reports) {
      assert.equal(r.license_id, licenseId);
    }
  });

  it('validate caps against license limits', () => {
    // Current usage: 200 + 150 = 350 impressions, 50 + 30 = 80 units
    // License max: 1000 impressions, 500 units -- within caps
    const result = usageSvc.validateAgainstCaps(licenseId);
    assert.equal(result.withinCaps, true);
    assert.ok(result.details.impressions);
    assert.ok(result.details.units);
    assert.equal(result.details.impressions.max, 1000);
    assert.equal(result.details.units.max, 500);
    assert.ok(result.details.impressions.used <= 1000, 'should be within impressions cap');
    assert.ok(result.details.units.used <= 500, 'should be within units cap');
  });
});
