/**
 * EstimateService — test suite
 *
 * Covers: draft creation, line item CRUD, update, send (DRAFT→SENT),
 *         accept (SENT→ACCEPTED), decline (SENT→DECLINED), expire (SENT→EXPIRED),
 *         convert to invoice (ACCEPTED→INVOICED), query methods.
 */

import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { EstimateService } from '../../dist-app/services/estimateService.js';
import { BillingService } from '../../dist-app/services/billingService.js';
import { LedgerService } from '../../dist-app/services/ledger.js';

// ─── Shared fixtures ─────────────────────────────────────────────────────────

const logger = { info: () => {}, warn: () => {}, error: () => {}, fatal: () => {} };

let counter = 0;
function uniqueId(prefix = 'test') {
  return `${prefix}-${Date.now()}-${++counter}`;
}

function seedPerson(db: any, personId?: string): string {
  const id = personId ?? uniqueId('person');
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Test User', ?, ?)`,
  ).run(id, now, now);
  return id;
}

function createAccountHelper(billing: BillingService, db: any, overrides: Record<string, any> = {}): string {
  const personId = overrides.person_id ?? seedPerson(db);
  return billing.createAccount({
    account_type: 'person',
    name: 'Test Account',
    default_email: 'test@example.com',
    person_id: personId,
    ...overrides,
  });
}

function createDraftEstimateHelper(
  svc: EstimateService,
  accountId: string,
  overrides: Record<string, any> = {},
): string {
  return svc.createDraftEstimate({
    account_id: accountId,
    created_by: 'test-user',
    lines: [
      { description: 'Archival print 24x36', quantity: 2, unit_price_cents: 7500 },
    ],
    ...overrides,
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. Draft Creation
// ═════════════════════════════════════════════════════════════════════════════

describe('EstimateService — Draft Creation', () => {
  let db: any;
  let ledger: LedgerService;
  let billing: BillingService;
  let svc: EstimateService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    billing = new BillingService(db, ledger, logger);
    svc = new EstimateService(db, billing, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('creates a draft estimate with lines and returns estimate_id', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    assert.ok(estimateId, 'should return a non-empty estimate_id');
    assert.equal(typeof estimateId, 'string');

    const est = svc.getEstimate(estimateId);
    assert.ok(est);
    assert.equal(est.lines.length, 1);
    assert.equal(est.lines[0].description, 'Archival print 24x36');
    assert.equal(est.lines[0].quantity, 2);
    assert.equal(est.lines[0].unit_price_cents, 7500);
  });

  it('throws BILLING_ACCOUNT_NOT_FOUND for invalid account', () => {
    assert.throws(
      () => svc.createDraftEstimate({
        account_id: 'nonexistent-account',
        created_by: 'test-user',
        lines: [{ description: 'Item', quantity: 1, unit_price_cents: 1000 }],
      }),
      (err: any) => err.message === 'BILLING_ACCOUNT_NOT_FOUND',
    );
  });

  it('defaults currency to usd when not provided', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    const est = svc.getEstimate(estimateId);
    assert.ok(est);
    assert.equal(est.currency, 'usd');
  });

  it('calculates correct subtotal_cents and total_cents', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = svc.createDraftEstimate({
      account_id: accountId,
      created_by: 'test-user',
      lines: [
        { description: 'Item A', quantity: 3, unit_price_cents: 2000 },
        { description: 'Item B', quantity: 1, unit_price_cents: 5000 },
      ],
    });

    const est = svc.getEstimate(estimateId);
    assert.ok(est);
    // 3 * 2000 + 1 * 5000 = 11000
    assert.equal(est.subtotal_cents, 11000);
    assert.equal(est.tax_cents, 0);
    assert.equal(est.total_cents, 11000);
  });

  it('status is draft after creation', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    const est = svc.getEstimate(estimateId);
    assert.ok(est);
    assert.equal(est.status, 'draft');
    assert.equal(est.estimate_number, null);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. Line Item CRUD
// ═════════════════════════════════════════════════════════════════════════════

describe('EstimateService — Line Item CRUD', () => {
  let db: any;
  let ledger: LedgerService;
  let billing: BillingService;
  let svc: EstimateService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    billing = new BillingService(db, ledger, logger);
    svc = new EstimateService(db, billing, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('addLineItem adds a line and recalculates totals', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId); // 2 * 7500 = 15000

    const lineId = svc.addLineItem(estimateId, {
      description: 'Framing service',
      quantity: 1,
      unit_price_cents: 3000,
    });
    assert.ok(lineId);

    const est = svc.getEstimate(estimateId);
    assert.ok(est);
    assert.equal(est.lines.length, 2);
    assert.equal(est.subtotal_cents, 18000); // 15000 + 3000
    assert.equal(est.total_cents, 18000);
  });

  it('addLineItem on non-draft throws ESTIMATE_NOT_DRAFT', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId); // DRAFT → SENT

    assert.throws(
      () => svc.addLineItem(estimateId, {
        description: 'Extra item',
        quantity: 1,
        unit_price_cents: 500,
      }),
      (err: any) => err.message === 'ESTIMATE_NOT_DRAFT',
    );
  });

  it('removeLineItem removes and recalculates totals', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = svc.createDraftEstimate({
      account_id: accountId,
      created_by: 'test-user',
      lines: [
        { description: 'Item A', quantity: 1, unit_price_cents: 4000 },
        { description: 'Item B', quantity: 2, unit_price_cents: 3000 },
      ],
    });

    let est = svc.getEstimate(estimateId)!;
    assert.equal(est.lines.length, 2);
    assert.equal(est.total_cents, 10000); // 4000 + 6000

    const lineToRemove = est.lines.find(l => l.description === 'Item A')!;
    svc.removeLineItem(lineToRemove.line_id);

    est = svc.getEstimate(estimateId)!;
    assert.equal(est.lines.length, 1);
    assert.equal(est.total_cents, 6000); // only Item B remains
  });

  it('removeLineItem with invalid ID throws LINE_NOT_FOUND', () => {
    assert.throws(
      () => svc.removeLineItem('nonexistent-line-id'),
      (err: any) => err.message === 'LINE_NOT_FOUND',
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. Update
// ═════════════════════════════════════════════════════════════════════════════

describe('EstimateService — Update', () => {
  let db: any;
  let ledger: LedgerService;
  let billing: BillingService;
  let svc: EstimateService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    billing = new BillingService(db, ledger, logger);
    svc = new EstimateService(db, billing, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('updateEstimate updates notes and terms_text', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);

    svc.updateEstimate(estimateId, {
      notes: 'Custom framing included',
      terms_text: 'Net 30 payment terms',
    });

    const est = svc.getEstimate(estimateId);
    assert.ok(est);
    assert.equal(est.notes, 'Custom framing included');
    assert.equal(est.terms_text, 'Net 30 payment terms');
  });

  it('updateEstimate on non-draft throws ESTIMATE_NOT_DRAFT', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);

    assert.throws(
      () => svc.updateEstimate(estimateId, { notes: 'Too late' }),
      (err: any) => err.message === 'ESTIMATE_NOT_DRAFT',
    );
  });

  it('updateEstimate sets valid_until on draft', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    const futureDate = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();

    svc.updateEstimate(estimateId, { valid_until: futureDate });

    const est = svc.getEstimate(estimateId);
    assert.ok(est);
    assert.equal(est.valid_until, futureDate);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. Send (DRAFT → SENT)
// ═════════════════════════════════════════════════════════════════════════════

describe('EstimateService — Send (DRAFT → SENT)', () => {
  let db: any;
  let ledger: LedgerService;
  let billing: BillingService;
  let svc: EstimateService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    billing = new BillingService(db, ledger, logger);
    svc = new EstimateService(db, billing, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('sendEstimate transitions status to sent', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);

    const result = svc.sendEstimate(estimateId);
    assert.equal(result.status, 'sent');
  });

  it('assigns estimate_number in EST-YYYYMM-NNNNN format', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);

    const result = svc.sendEstimate(estimateId);
    assert.ok(result.estimate_number);
    assert.match(result.estimate_number, /^EST-\d{6}-\d{5}$/);
  });

  it('sets valid_until to ~30 days from now if not already set', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);

    const beforeSend = Date.now();
    const result = svc.sendEstimate(estimateId);
    assert.ok(result.valid_until);

    const validUntilMs = new Date(result.valid_until).getTime();
    const expectedMs = beforeSend + 30 * 24 * 60 * 60 * 1000;
    // Allow 5 second tolerance
    assert.ok(
      Math.abs(validUntilMs - expectedMs) < 5000,
      `valid_until should be ~30 days from now (diff: ${Math.abs(validUntilMs - expectedMs)}ms)`,
    );
  });

  it('is idempotent — calling twice on sent returns same result', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);

    const first = svc.sendEstimate(estimateId);
    const second = svc.sendEstimate(estimateId);

    assert.equal(first.estimate_number, second.estimate_number);
    assert.equal(first.status, 'sent');
    assert.equal(second.status, 'sent');
  });

  it('rejects sending from wrong status (accepted)', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);
    svc.acceptEstimate(estimateId);

    assert.throws(
      () => svc.sendEstimate(estimateId),
      (err: any) => err.message === 'ESTIMATE_NOT_DRAFT',
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. Accept (SENT → ACCEPTED)
// ═════════════════════════════════════════════════════════════════════════════

describe('EstimateService — Accept (SENT → ACCEPTED)', () => {
  let db: any;
  let ledger: LedgerService;
  let billing: BillingService;
  let svc: EstimateService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    billing = new BillingService(db, ledger, logger);
    svc = new EstimateService(db, billing, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('acceptEstimate transitions to accepted', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);

    const result = svc.acceptEstimate(estimateId);
    assert.equal(result.status, 'accepted');
  });

  it('sets accepted_at timestamp', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);

    const beforeAccept = new Date().toISOString();
    const result = svc.acceptEstimate(estimateId);
    assert.ok(result.accepted_at);
    assert.ok(result.accepted_at >= beforeAccept, 'accepted_at should be >= now');
  });

  it('rejects accept from wrong status (draft)', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);

    assert.throws(
      () => svc.acceptEstimate(estimateId),
      (err: any) => err.message === 'ESTIMATE_NOT_SENT',
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 6. Decline (SENT → DECLINED)
// ═════════════════════════════════════════════════════════════════════════════

describe('EstimateService — Decline (SENT → DECLINED)', () => {
  let db: any;
  let ledger: LedgerService;
  let billing: BillingService;
  let svc: EstimateService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    billing = new BillingService(db, ledger, logger);
    svc = new EstimateService(db, billing, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('declineEstimate transitions to declined', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);

    const result = svc.declineEstimate(estimateId, 'Too expensive');
    assert.equal(result.status, 'declined');
  });

  it('stores decline reason', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);

    const result = svc.declineEstimate(estimateId, 'Budget constraints');
    assert.equal(result.declined_reason, 'Budget constraints');
    assert.ok(result.declined_at);
  });

  it('rejects decline from wrong status (draft)', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);

    assert.throws(
      () => svc.declineEstimate(estimateId),
      (err: any) => err.message === 'ESTIMATE_NOT_SENT',
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 7. Expire (SENT → EXPIRED)
// ═════════════════════════════════════════════════════════════════════════════

describe('EstimateService — Expire (SENT → EXPIRED)', () => {
  let db: any;
  let ledger: LedgerService;
  let billing: BillingService;
  let svc: EstimateService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    billing = new BillingService(db, ledger, logger);
    svc = new EstimateService(db, billing, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('expireEstimate transitions to expired', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);

    svc.expireEstimate(estimateId);

    const est = svc.getEstimate(estimateId);
    assert.ok(est);
    assert.equal(est.status, 'expired');
    assert.ok(est.expired_at);
  });

  it('rejects expire from wrong status (draft)', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);

    assert.throws(
      () => svc.expireEstimate(estimateId),
      (err: any) => err.message === 'ESTIMATE_NOT_SENT',
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 8. Convert to Invoice (ACCEPTED → INVOICED)
// ═════════════════════════════════════════════════════════════════════════════

describe('EstimateService — Convert to Invoice (ACCEPTED → INVOICED)', () => {
  let db: any;
  let ledger: LedgerService;
  let billing: BillingService;
  let svc: EstimateService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    billing = new BillingService(db, ledger, logger);
    svc = new EstimateService(db, billing, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('convertToInvoice creates a draft invoice and returns invoice_id', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);
    svc.acceptEstimate(estimateId);

    const invoiceId = svc.convertToInvoice(estimateId, 'admin-user');
    assert.ok(invoiceId);
    assert.equal(typeof invoiceId, 'string');
  });

  it('copies line items to the invoice correctly', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = svc.createDraftEstimate({
      account_id: accountId,
      created_by: 'test-user',
      lines: [
        { description: 'Canvas print', quantity: 3, unit_price_cents: 5000 },
        { description: 'Shipping', quantity: 1, unit_price_cents: 1500 },
      ],
    });
    svc.sendEstimate(estimateId);
    svc.acceptEstimate(estimateId);

    const invoiceId = svc.convertToInvoice(estimateId, 'admin-user');
    const invoice = billing.getInvoice(invoiceId);
    assert.ok(invoice);
    assert.equal(invoice.lines.length, 2);
    assert.equal(invoice.lines[0].description, 'Canvas print');
    assert.equal(invoice.lines[0].quantity, 3);
    assert.equal(invoice.lines[0].unit_price_cents, 5000);
    assert.equal(invoice.lines[1].description, 'Shipping');
    assert.equal(invoice.lines[1].quantity, 1);
    assert.equal(invoice.lines[1].unit_price_cents, 1500);
  });

  it('sets converted_invoice_id on the estimate', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);
    svc.acceptEstimate(estimateId);

    const invoiceId = svc.convertToInvoice(estimateId, 'admin-user');
    const est = svc.getEstimate(estimateId);
    assert.ok(est);
    assert.equal(est.converted_invoice_id, invoiceId);
  });

  it('status becomes invoiced after conversion', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);
    svc.acceptEstimate(estimateId);

    svc.convertToInvoice(estimateId, 'admin-user');
    const est = svc.getEstimate(estimateId);
    assert.ok(est);
    assert.equal(est.status, 'invoiced');
  });

  it('rejects conversion from wrong status (sent)', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);

    assert.throws(
      () => svc.convertToInvoice(estimateId, 'admin-user'),
      (err: any) => err.message === 'ESTIMATE_NOT_ACCEPTED',
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 9. Queries
// ═════════════════════════════════════════════════════════════════════════════

describe('EstimateService — Queries', () => {
  let db: any;
  let ledger: LedgerService;
  let billing: BillingService;
  let svc: EstimateService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    billing = new BillingService(db, ledger, logger);
    svc = new EstimateService(db, billing, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('getEstimate returns full data with lines', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = svc.createDraftEstimate({
      account_id: accountId,
      created_by: 'test-user',
      notes: 'Rush order',
      lines: [
        { description: 'Print A', quantity: 1, unit_price_cents: 2000 },
        { description: 'Print B', quantity: 2, unit_price_cents: 3000 },
      ],
    });

    const est = svc.getEstimate(estimateId);
    assert.ok(est);
    assert.equal(est.estimate_id, estimateId);
    assert.equal(est.account_id, accountId);
    assert.equal(est.notes, 'Rush order');
    assert.equal(est.status, 'draft');
    assert.equal(est.lines.length, 2);
    assert.equal(est.subtotal_cents, 8000); // 2000 + 6000
    assert.equal(est.total_cents, 8000);
  });

  it('getEstimate returns null for non-existent estimate', () => {
    const result = svc.getEstimate('does-not-exist');
    assert.equal(result, null);
  });

  it('getEstimateByNumber returns by estimate_number', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    const sent = svc.sendEstimate(estimateId);

    const result = svc.getEstimateByNumber(sent.estimate_number!);
    assert.ok(result);
    assert.equal(result.estimate_id, estimateId);
    assert.equal(result.estimate_number, sent.estimate_number);
  });

  it('listEstimatesByAccount returns paginated results', () => {
    const accountId = createAccountHelper(billing, db);
    // Create 3 estimates for same account
    createDraftEstimateHelper(svc, accountId);
    createDraftEstimateHelper(svc, accountId);
    createDraftEstimateHelper(svc, accountId);

    const page1 = svc.listEstimatesByAccount(accountId, { limit: 2, offset: 0 });
    assert.equal(page1.total, 3);
    assert.equal(page1.estimates.length, 2);

    const page2 = svc.listEstimatesByAccount(accountId, { limit: 2, offset: 2 });
    assert.equal(page2.total, 3);
    assert.equal(page2.estimates.length, 1);
  });

  it('listAllEstimates with status filter', () => {
    const accountId = createAccountHelper(billing, db);
    const est1 = createDraftEstimateHelper(svc, accountId);
    const est2 = createDraftEstimateHelper(svc, accountId);
    createDraftEstimateHelper(svc, accountId);

    // Send two of them
    svc.sendEstimate(est1);
    svc.sendEstimate(est2);

    const allDrafts = svc.listAllEstimates({ status: 'draft' });
    assert.equal(allDrafts.total, 1);
    assert.equal(allDrafts.estimates.length, 1);
    assert.equal(allDrafts.estimates[0].status, 'draft');

    const allSent = svc.listAllEstimates({ status: 'sent' });
    assert.equal(allSent.total, 2);
    assert.equal(allSent.estimates.length, 2);
    allSent.estimates.forEach(e => assert.equal(e.status, 'sent'));

    const all = svc.listAllEstimates();
    assert.equal(all.total, 3);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 10. Idempotency & Edge Cases
// ═════════════════════════════════════════════════════════════════════════════

describe('EstimateService — Idempotency & Edge Cases', () => {
  let db: any;
  let ledger: LedgerService;
  let billing: BillingService;
  let svc: EstimateService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    billing = new BillingService(db, ledger, logger);
    svc = new EstimateService(db, billing, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('accept is idempotent — calling twice returns same result', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);

    const first = svc.acceptEstimate(estimateId);
    const second = svc.acceptEstimate(estimateId);
    assert.equal(first.status, 'accepted');
    assert.equal(second.status, 'accepted');
    assert.equal(first.accepted_at, second.accepted_at);
  });

  it('decline is idempotent — calling twice returns same result', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);

    const first = svc.declineEstimate(estimateId, 'Not interested');
    const second = svc.declineEstimate(estimateId);
    assert.equal(first.status, 'declined');
    assert.equal(second.status, 'declined');
  });

  it('expire is idempotent — calling twice does not throw', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);

    svc.expireEstimate(estimateId);
    svc.expireEstimate(estimateId); // should not throw
    const est = svc.getEstimate(estimateId);
    assert.ok(est);
    assert.equal(est.status, 'expired');
  });

  it('convertToInvoice is idempotent — returns same invoice_id', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);
    svc.sendEstimate(estimateId);
    svc.acceptEstimate(estimateId);

    const first = svc.convertToInvoice(estimateId, 'admin');
    const second = svc.convertToInvoice(estimateId, 'admin');
    assert.equal(first, second);
  });

  it('getExpiringEstimates returns sent estimates past valid_until', () => {
    const accountId = createAccountHelper(billing, db);
    const estimateId = createDraftEstimateHelper(svc, accountId);

    // Set valid_until to the past via updateEstimate before sending
    const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    svc.updateEstimate(estimateId, { valid_until: pastDate });
    svc.sendEstimate(estimateId);

    const expiring = svc.getExpiringEstimates();
    assert.ok(expiring.length >= 1);
    assert.ok(expiring.some(e => e.estimate_id === estimateId));
  });

  it('getEstimateByNumber returns null for unknown number', () => {
    const result = svc.getEstimateByNumber('EST-999999-00000');
    assert.equal(result, null);
  });
});
