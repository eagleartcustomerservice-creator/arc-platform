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

// Shared seed data IDs
let orgId: string;
let rightId: string;
let assetId: string;
let dealId: string;
let licenseId: string;
let invoiceId: string;

// --- Revenue Service ---
describe('LicensingRevenueService', async () => {
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  const { LicensingRightsCatalogService } = await import('../../../dist-app/src/services/licensing/licensingRightsCatalogService.js');
  const { LicensingLicenseService } = await import('../../../dist-app/src/services/licensing/licensingLicenseService.js');
  const { LicensingDealPipelineService } = await import('../../../dist-app/src/services/licensing/licensingDealPipelineService.js');
  const { LicensingInvoiceService } = await import('../../../dist-app/src/services/licensing/licensingInvoiceService.js');
  const { LicensingRevenueService } = await import('../../../dist-app/src/services/licensing/licensingRevenueService.js');

  let revSvc: any;

  before(() => {
    // Seed chain: org → right → deal → license → invoice
    const orgSvc = new LicensingOrganizationService(db, silent);
    const rightsSvc = new LicensingRightsCatalogService(db, silent);
    const dealSvc = new LicensingDealPipelineService(db, silent);
    const licSvc = new LicensingLicenseService(db, silent);
    const invSvc = new LicensingInvoiceService(db, silent);

    const org = orgSvc.create('Revenue Test Org', 'publisher');
    orgId = org.org_id;

    assetId = randomUUID();
    const right = rightsSvc.createRight(assetId, 'print', 'worldwide', 'exclusive', 'flat', 10000);
    rightId = right.right_id;

    const deal = dealSvc.create(orgId, 'Revenue Deal', { totalValueCents: 50000 });
    dealId = deal.deal_id;

    const license = licSvc.create(rightId, assetId, orgId, {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      feeCents: 25000,
      dealId,
    });
    licenseId = license.license_id;

    // Create an invoice linked to deal
    const inv = invSvc.create({ dealId, licenseId, orgId, amountCents: 25000, dueDate: '2026-04-01' });
    invoiceId = inv.invoice_id;

    // Mark invoice as paid for revenue testing
    invSvc.updateStatus(invoiceId, 'paid');

    revSvc = new LicensingRevenueService(db, silent);
  });

  it('calculateDealRevenue returns fee totals', () => {
    const rev = revSvc.calculateDealRevenue(dealId);
    assert.equal(rev.licenseCount, 1);
    assert.equal(rev.totalFeeCents, 25000);
    assert.equal(rev.totalInvoicedCents, 25000);
    assert.equal(rev.totalPaidCents, 25000);
  });

  it('calculateOrgRevenue returns org totals', () => {
    const rev = revSvc.calculateOrgRevenue(orgId);
    assert.equal(rev.licenseCount >= 1, true);
    assert.equal(rev.totalFeeCents >= 25000, true);
    assert.equal(rev.totalPaidCents >= 0, true, 'totalPaidCents should be a number');
  });

  it('getRoyaltyDistribution splits platform fee + artist royalty', () => {
    const dist = revSvc.getRoyaltyDistribution(licenseId);
    assert.equal(dist.totalFeeCents, 25000);
    // Platform fee is 15% of 25000 = 3750
    assert.equal(dist.platformFeeCents, 3750);
    // Artist gets 85% = 21250
    assert.equal(dist.artistRoyaltyCents, 21250);
    assert.equal(dist.platformFeeCents + dist.artistRoyaltyCents, dist.totalFeeCents);
  });

  it('getRevenueReport returns global summary', () => {
    const report = revSvc.getRevenueReport();
    assert.ok(typeof report.totalInvoicedCents === 'number');
    assert.ok(typeof report.totalPaidCents === 'number');
    assert.ok(typeof report.outstandingCents === 'number');
    assert.ok(Array.isArray(report.byOrg));
    assert.ok(Array.isArray(report.byRightType));
    assert.ok(report.totalInvoicedCents >= 25000, 'should include at least the test invoice');
    assert.ok(report.totalPaidCents >= 25000, 'should include paid invoice');
    // byOrg should have at least one entry for our org
    const orgEntry = report.byOrg.find((o: any) => o.orgId === orgId);
    assert.ok(orgEntry, 'should have revenue entry for test org');
    assert.ok(orgEntry.totalCents >= 25000);
  });
});

// --- Payment Service ---
describe('LicensingPaymentService', async () => {
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  const { LicensingInvoiceService } = await import('../../../dist-app/src/services/licensing/licensingInvoiceService.js');
  const { LicensingPaymentService } = await import('../../../dist-app/src/services/licensing/licensingPaymentService.js');

  let paySvc: any;
  let payOrgId: string;
  let payInvoiceId: string;

  before(() => {
    const orgSvc = new LicensingOrganizationService(db, silent);
    const invSvc = new LicensingInvoiceService(db, silent);

    const org = orgSvc.create('Payment Test Org', 'gallery');
    payOrgId = org.org_id;

    const inv = invSvc.create({ orgId: payOrgId, amountCents: 15000, dueDate: '2026-05-01' });
    payInvoiceId = inv.invoice_id;

    paySvc = new LicensingPaymentService(db, silent);
  });

  it('recordPayment creates record + marks invoice paid', () => {
    const payment = paySvc.recordPayment(payInvoiceId, 15000, 'wire', 'REF-001');
    assert.ok(payment.payment_id);
    assert.equal(payment.invoice_id, payInvoiceId);
    assert.equal(payment.org_id, payOrgId);
    assert.equal(payment.amount_cents, 15000);
    assert.equal(payment.payment_method, 'wire');
    assert.equal(payment.reference, 'REF-001');
    assert.equal(payment.status, 'completed');

    // Verify invoice is now paid
    const inv = db.prepare('SELECT status, paid_at FROM licensing_invoices WHERE invoice_id = ?').get(payInvoiceId);
    assert.equal(inv.status, 'paid');
    assert.ok(inv.paid_at);
  });

  it('getPaymentHistory returns org payments', () => {
    const history = paySvc.getPaymentHistory(payOrgId);
    assert.ok(Array.isArray(history));
    assert.ok(history.length >= 1);
    assert.equal(history[0].org_id, payOrgId);
  });

  it('getOutstandingInvoices returns unpaid', () => {
    // Create another unpaid invoice
    const invSvc = db.prepare(`
      INSERT INTO licensing_invoices (invoice_id, invoice_number, org_id, total_cents, currency, due_date, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'USD', '2026-06-01', 'sent', datetime('now'), datetime('now'))
    `).run(randomUUID(), `INV-OUTSTANDING-${Date.now()}`, payOrgId, 8000);

    const outstanding = paySvc.getOutstandingInvoices(payOrgId);
    assert.ok(Array.isArray(outstanding));
    assert.ok(outstanding.length >= 1, 'should have at least 1 outstanding invoice');
    for (const inv of outstanding) {
      assert.ok(['sent', 'overdue', 'draft'].includes(inv.status));
    }
  });

  it('getPaymentStats returns totals', () => {
    const stats = paySvc.getPaymentStats();
    assert.ok(typeof stats.totalCollectedCents === 'number');
    assert.ok(typeof stats.totalOutstandingCents === 'number');
    assert.ok(typeof stats.totalOverdueCents === 'number');
    assert.ok(typeof stats.avgDaysToPayment === 'number');
    assert.ok(stats.totalCollectedCents >= 15000, 'should include the payment we made');
  });
});

// --- Billing Orchestrator ---
describe('LicensingBillingOrchestrator', async () => {
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  const { LicensingRightsCatalogService } = await import('../../../dist-app/src/services/licensing/licensingRightsCatalogService.js');
  const { LicensingLicenseService } = await import('../../../dist-app/src/services/licensing/licensingLicenseService.js');
  const { LicensingDealPipelineService } = await import('../../../dist-app/src/services/licensing/licensingDealPipelineService.js');
  const { LicensingBillingOrchestrator } = await import('../../../dist-app/src/services/licensing/licensingBillingOrchestrator.js');

  let orchestrator: any;
  let billOrgId: string;
  let billDealId: string;
  let billLicenseId: string;
  // Separate deal for generateInvoicesForDeal to avoid invoice_number collision
  let dealForBatch: string;

  before(() => {
    const orgSvc = new LicensingOrganizationService(db, silent);
    const rightsSvc = new LicensingRightsCatalogService(db, silent);
    const dealSvc = new LicensingDealPipelineService(db, silent);
    const licSvc = new LicensingLicenseService(db, silent);

    const org = orgSvc.create('Billing Orchestrator Org', 'brand');
    billOrgId = org.org_id;

    const billAssetId = randomUUID();
    const right = rightsSvc.createRight(billAssetId, 'web', 'US', 'non-exclusive', 'flat', 20000);

    const deal = dealSvc.create(billOrgId, 'Billing Deal', { totalValueCents: 80000 });
    billDealId = deal.deal_id;

    const lic1 = licSvc.create(right.right_id, billAssetId, billOrgId, {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      feeCents: 30000,
      dealId: billDealId,
    });
    billLicenseId = lic1.license_id;

    // Separate deal with a single license for batch invoice test
    const deal2 = dealSvc.create(billOrgId, 'Batch Deal', { totalValueCents: 50000 });
    dealForBatch = deal2.deal_id;

    licSvc.create(right.right_id, billAssetId, billOrgId, {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      feeCents: 50000,
      dealId: dealForBatch,
    });

    orchestrator = new LicensingBillingOrchestrator(db, silent);
  });

  it('generateInvoiceForLicense creates invoice from license fee', () => {
    const invoice = orchestrator.generateInvoiceForLicense(billLicenseId);
    assert.ok(invoice, 'should return an invoice');
    assert.ok(invoice.invoice_id);
    assert.ok(invoice.invoice_number.startsWith('INV-'));
    assert.equal(invoice.license_id, billLicenseId);
    assert.equal(invoice.org_id, billOrgId);
    assert.equal(invoice.deal_id, billDealId);
    assert.equal(invoice.total_cents, 30000);
    assert.equal(invoice.status, 'draft');
    assert.ok(invoice.due_date, 'should have a due date');
    assert.ok(invoice.line_items_json, 'should have line items');
  });

  it('generateInvoicesForDeal creates invoices for all licenses', async () => {
    // Small delay to avoid invoice_number collision (INV-{Date.now()})
    await new Promise(r => setTimeout(r, 5));
    const invoices = orchestrator.generateInvoicesForDeal(dealForBatch);
    assert.ok(Array.isArray(invoices));
    assert.ok(invoices.length >= 1, `expected at least 1 invoice, got ${invoices.length}`);
    // All invoices should belong to the batch deal
    for (const inv of invoices) {
      assert.equal(inv.deal_id, dealForBatch);
      assert.equal(inv.org_id, billOrgId);
      assert.ok(inv.total_cents > 0);
    }
  });

  it('runBillingCycle marks overdue invoices', () => {
    // Create an invoice with status 'sent' and a past due_date
    const overdueInvId = randomUUID();
    const pastDate = '2025-01-01';
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO licensing_invoices (invoice_id, invoice_number, deal_id, license_id, org_id, total_cents, currency, due_date, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'USD', ?, 'sent', ?, ?)
    `).run(overdueInvId, `INV-OVERDUE-${Date.now()}`, billDealId, billLicenseId, billOrgId, 5000, pastDate, now, now);

    const result = orchestrator.runBillingCycle();
    assert.ok(typeof result.overdueMarked === 'number');
    assert.ok(typeof result.remindersNeeded === 'number');
    assert.ok(typeof result.complianceEvents === 'number');
    assert.ok(result.overdueMarked >= 1, 'should mark at least 1 invoice as overdue');

    // Verify the invoice status changed
    const inv = db.prepare('SELECT status FROM licensing_invoices WHERE invoice_id = ?').get(overdueInvId);
    assert.equal(inv.status, 'overdue');
  });

  it('seed data: licensing_payments table exists', () => {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='licensing_payments'").all();
    assert.equal(tables.length, 1);
    assert.equal(tables[0].name, 'licensing_payments');
  });
});
