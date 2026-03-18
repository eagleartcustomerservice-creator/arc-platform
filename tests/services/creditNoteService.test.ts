/**
 * CreditNoteService — test suite
 *
 * Covers: draft creation, line item CRUD, issue lifecycle (draft -> issued),
 *         void lifecycle (issued -> void), queries (get, list, credit balance),
 *         guard clauses, ledger integration, idempotency.
 */

import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { CreditNoteService } from '../../dist-app/services/creditNoteService.js';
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

function seedBillingAccount(db: any, accountId?: string, personId?: string): string {
  const id = accountId ?? uniqueId('acct');
  const pid = personId ?? seedPerson(db);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO billing_account (account_id, account_type, name, default_email, person_id, currency, created_at, updated_at) VALUES (?, 'person', 'Test Account', 'test@example.com', ?, 'usd', ?, ?)`,
  ).run(id, pid, now, now);
  return id;
}

function seedInvoice(db: any, accountId: string, invoiceId?: string): string {
  const id = invoiceId ?? uniqueId('inv');
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO invoice (invoice_id, account_id, kind, currency, subtotal_cents, tax_cents, total_cents, status, created_by, created_at, updated_at) VALUES (?, ?, 'one_off', 'usd', 10000, 0, 10000, 'open', 'test-user', ?, ?)`,
  ).run(id, accountId, now, now);
  return id;
}

function defaultLines() {
  return [
    { description: 'Adjustment for damaged print', quantity: 1, unit_price_cents: 5000 },
    { description: 'Shipping refund', quantity: 2, unit_price_cents: 1500 },
  ];
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. Draft Creation
// ═════════════════════════════════════════════════════════════════════════════

describe('CreditNoteService — Draft Creation', () => {
  let db: any;
  let ledger: LedgerService;
  let svc: CreditNoteService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    svc = new CreditNoteService(db, ledger, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('creates a draft credit note and returns credit_note_id', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Damaged print adjustment',
      created_by: 'test-user',
      lines: [{ description: 'Refund for damage', quantity: 1, unit_price_cents: 5000 }],
    });

    assert.ok(cnId, 'should return a credit_note_id');
    assert.equal(typeof cnId, 'string');

    const cn = svc.getCreditNote(cnId);
    assert.ok(cn);
    assert.equal(cn.status, 'draft');
    assert.equal(cn.account_id, accountId);
    assert.equal(cn.reason, 'Damaged print adjustment');
  });

  it('throws BILLING_ACCOUNT_NOT_FOUND for invalid account_id', () => {
    assert.throws(
      () =>
        svc.createDraftCreditNote({
          account_id: 'nonexistent-account',
          reason: 'Bad account',
          created_by: 'test-user',
          lines: [{ description: 'Test', quantity: 1, unit_price_cents: 1000 }],
        }),
      { message: 'BILLING_ACCOUNT_NOT_FOUND' },
    );
  });

  it('throws INVOICE_NOT_FOUND when invoice_id does not exist', () => {
    const accountId = seedBillingAccount(db);
    assert.throws(
      () =>
        svc.createDraftCreditNote({
          account_id: accountId,
          invoice_id: 'nonexistent-invoice',
          reason: 'Bad invoice ref',
          created_by: 'test-user',
          lines: [{ description: 'Test', quantity: 1, unit_price_cents: 1000 }],
        }),
      { message: 'INVOICE_NOT_FOUND' },
    );
  });

  it('calculates correct totals from lines (quantity * unit_price_cents)', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Multi-line credit',
      created_by: 'test-user',
      lines: defaultLines(), // 1*5000=5000 + 2*1500=3000 = 8000
    });

    const cn = svc.getCreditNote(cnId);
    assert.ok(cn);
    assert.equal(cn.subtotal_cents, 8000);
    assert.equal(cn.tax_cents, 0);
    assert.equal(cn.total_cents, 8000);
    assert.equal(cn.lines.length, 2);
    assert.equal(cn.lines[0].amount_cents, 5000);
    assert.equal(cn.lines[1].amount_cents, 3000);
  });

  it('status is draft after creation', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Draft check',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 1, unit_price_cents: 2000 }],
    });

    const cn = svc.getCreditNote(cnId);
    assert.ok(cn);
    assert.equal(cn.status, 'draft');
    assert.equal(cn.credit_note_number, null);
    assert.equal(cn.issued_at, null);
  });

  it('accepts optional invoice_id when invoice exists', () => {
    const accountId = seedBillingAccount(db);
    const invoiceId = seedInvoice(db, accountId);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      invoice_id: invoiceId,
      reason: 'Linked to invoice',
      created_by: 'test-user',
      lines: [{ description: 'Invoice line refund', quantity: 1, unit_price_cents: 3000 }],
    });

    const cn = svc.getCreditNote(cnId);
    assert.ok(cn);
    assert.equal(cn.invoice_id, invoiceId);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. Line Item CRUD
// ═════════════════════════════════════════════════════════════════════════════

describe('CreditNoteService — Line Item CRUD', () => {
  let db: any;
  let ledger: LedgerService;
  let svc: CreditNoteService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    svc = new CreditNoteService(db, ledger, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('addLineItem adds a line and recalculates totals', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Add line test',
      created_by: 'test-user',
      lines: [{ description: 'Original line', quantity: 1, unit_price_cents: 5000 }],
    });

    const lineId = svc.addLineItem(cnId, {
      description: 'Additional adjustment',
      quantity: 3,
      unit_price_cents: 2000,
    });

    assert.ok(lineId, 'should return a line_id');

    const cn = svc.getCreditNote(cnId);
    assert.ok(cn);
    assert.equal(cn.lines.length, 2);
    // Original: 1*5000=5000, New: 3*2000=6000, Total: 11000
    assert.equal(cn.subtotal_cents, 11000);
    assert.equal(cn.total_cents, 11000);
  });

  it('addLineItem on non-draft throws CREDIT_NOTE_NOT_DRAFT', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Issue then add',
      created_by: 'test-user',
      lines: [{ description: 'Line', quantity: 1, unit_price_cents: 5000 }],
    });

    // Issue the credit note first
    svc.issueCreditNote(cnId);

    assert.throws(
      () =>
        svc.addLineItem(cnId, {
          description: 'Late addition',
          quantity: 1,
          unit_price_cents: 1000,
        }),
      { message: 'CREDIT_NOTE_NOT_DRAFT' },
    );
  });

  it('removeLineItem removes a line and recalculates totals', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Remove line test',
      created_by: 'test-user',
      lines: defaultLines(), // 5000 + 3000 = 8000
    });

    const cn = svc.getCreditNote(cnId)!;
    assert.equal(cn.lines.length, 2);

    // Remove the first line (5000)
    svc.removeLineItem(cn.lines[0].line_id);

    const updated = svc.getCreditNote(cnId)!;
    assert.equal(updated.lines.length, 1);
    assert.equal(updated.subtotal_cents, 3000); // only 2*1500 remains
    assert.equal(updated.total_cents, 3000);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. Issue (DRAFT → ISSUED)
// ═════════════════════════════════════════════════════════════════════════════

describe('CreditNoteService — Issue Lifecycle', () => {
  let db: any;
  let ledger: LedgerService;
  let svc: CreditNoteService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    svc = new CreditNoteService(db, ledger, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('issueCreditNote transitions status to issued', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Issue test',
      created_by: 'test-user',
      lines: [{ description: 'Refund', quantity: 1, unit_price_cents: 5000 }],
    });

    const issued = svc.issueCreditNote(cnId);
    assert.equal(issued.status, 'issued');
  });

  it('assigns credit_note_number with CN-YYYYMM-NNNNN format', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Number test',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 1, unit_price_cents: 3000 }],
    });

    const issued = svc.issueCreditNote(cnId);
    assert.ok(issued.credit_note_number);
    assert.match(issued.credit_note_number!, /^CN-\d{6}-\d{5}$/);
  });

  it('sets issued_at timestamp', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Timestamp test',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 1, unit_price_cents: 2000 }],
    });

    const issued = svc.issueCreditNote(cnId);
    assert.ok(issued.issued_at);
    // Should be a valid ISO timestamp
    assert.ok(!isNaN(Date.parse(issued.issued_at!)));
  });

  it('posts ledger entries: DR 4050 / CR 1060', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Ledger test',
      created_by: 'test-user',
      lines: [{ description: 'Refund', quantity: 2, unit_price_cents: 5000 }], // total=10000
    });

    svc.issueCreditNote(cnId);

    // Verify ledger entries via direct DB query
    const entries = db
      .prepare(
        `SELECT entry_type, account_code, amount_cents FROM ledger_entries WHERE transaction_id = ? ORDER BY entry_type ASC`,
      )
      .all(`credit_note_issue:${cnId}`);

    assert.equal(entries.length, 2);

    const credit = entries.find((e: any) => e.entry_type === 'credit');
    const debit = entries.find((e: any) => e.entry_type === 'debit');

    assert.ok(debit);
    assert.equal(debit.account_code, '4050');
    assert.equal(debit.amount_cents, 10000);

    assert.ok(credit);
    assert.equal(credit.account_code, '1060');
    assert.equal(credit.amount_cents, 10000);
  });

  it('issueCreditNote is idempotent (calling on already issued returns same)', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Idempotent test',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 1, unit_price_cents: 5000 }],
    });

    const first = svc.issueCreditNote(cnId);
    const second = svc.issueCreditNote(cnId);

    assert.equal(first.credit_note_number, second.credit_note_number);
    assert.equal(first.status, 'issued');
    assert.equal(second.status, 'issued');
    assert.equal(first.issued_at, second.issued_at);
  });

  it('rejects zero total with CREDIT_NOTE_ZERO_TOTAL', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Zero total test',
      created_by: 'test-user',
      lines: [{ description: 'Zero item', quantity: 0, unit_price_cents: 5000 }],
    });

    assert.throws(() => svc.issueCreditNote(cnId), { message: 'CREDIT_NOTE_ZERO_TOTAL' });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. Void (ISSUED → VOID)
// ═════════════════════════════════════════════════════════════════════════════

describe('CreditNoteService — Void Lifecycle', () => {
  let db: any;
  let ledger: LedgerService;
  let svc: CreditNoteService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    svc = new CreditNoteService(db, ledger, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('voidCreditNote transitions status to void', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Void test',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 1, unit_price_cents: 5000 }],
    });
    svc.issueCreditNote(cnId);

    const voided = svc.voidCreditNote(cnId, 'admin-user', 'Issued in error');
    assert.equal(voided.status, 'void');
  });

  it('sets voided_at, voided_by, voided_reason', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Void fields test',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 1, unit_price_cents: 5000 }],
    });
    svc.issueCreditNote(cnId);

    const voided = svc.voidCreditNote(cnId, 'admin-user', 'Duplicate credit note');
    assert.ok(voided.voided_at);
    assert.ok(!isNaN(Date.parse(voided.voided_at!)));
    assert.equal(voided.voided_by, 'admin-user');
    assert.equal(voided.voided_reason, 'Duplicate credit note');
  });

  it('posts reverse ledger entries: DR 1060 / CR 4050', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Ledger reverse test',
      created_by: 'test-user',
      lines: [{ description: 'Refund', quantity: 1, unit_price_cents: 7000 }],
    });
    svc.issueCreditNote(cnId);
    svc.voidCreditNote(cnId, 'admin-user', 'Void ledger test');

    // Verify reverse ledger entries
    const entries = db
      .prepare(
        `SELECT entry_type, account_code, amount_cents FROM ledger_entries WHERE transaction_id = ? ORDER BY entry_type ASC`,
      )
      .all(`credit_note_void:${cnId}`);

    assert.equal(entries.length, 2);

    const credit = entries.find((e: any) => e.entry_type === 'credit');
    const debit = entries.find((e: any) => e.entry_type === 'debit');

    assert.ok(debit);
    assert.equal(debit.account_code, '1060');
    assert.equal(debit.amount_cents, 7000);

    assert.ok(credit);
    assert.equal(credit.account_code, '4050');
    assert.equal(credit.amount_cents, 7000);
  });

  it('voidCreditNote is idempotent (calling on already void returns same)', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Idempotent void',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 1, unit_price_cents: 5000 }],
    });
    svc.issueCreditNote(cnId);

    const first = svc.voidCreditNote(cnId, 'admin-user', 'Mistake');
    const second = svc.voidCreditNote(cnId, 'admin-user', 'Mistake');

    assert.equal(first.status, 'void');
    assert.equal(second.status, 'void');
    assert.equal(first.voided_at, second.voided_at);
  });

  it('rejects void from draft status with CREDIT_NOTE_NOT_ISSUED', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Draft void attempt',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 1, unit_price_cents: 5000 }],
    });

    assert.throws(() => svc.voidCreditNote(cnId, 'admin-user', 'Cannot void draft'), {
      message: 'CREDIT_NOTE_NOT_ISSUED',
    });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. Queries
// ═════════════════════════════════════════════════════════════════════════════

describe('CreditNoteService — Queries', () => {
  let db: any;
  let ledger: LedgerService;
  let svc: CreditNoteService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    svc = new CreditNoteService(db, ledger, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('getCreditNote returns full data with lines', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Full data test',
      created_by: 'test-user',
      metadata: { source: 'test' },
      lines: [
        { description: 'Line 1', quantity: 1, unit_price_cents: 3000 },
        { description: 'Line 2', quantity: 2, unit_price_cents: 1000 },
      ],
    });

    const cn = svc.getCreditNote(cnId);
    assert.ok(cn);
    assert.equal(cn.credit_note_id, cnId);
    assert.equal(cn.account_id, accountId);
    assert.equal(cn.reason, 'Full data test');
    assert.equal(cn.currency, 'usd');
    assert.equal(cn.status, 'draft');
    assert.equal(cn.lines.length, 2);
    assert.equal(cn.lines[0].description, 'Line 1');
    assert.equal(cn.lines[0].sort_order, 0);
    assert.equal(cn.lines[1].description, 'Line 2');
    assert.equal(cn.lines[1].sort_order, 1);
  });

  it('getCreditNote returns null for non-existent id', () => {
    const result = svc.getCreditNote('nonexistent-id');
    assert.equal(result, null);
  });

  it('listByAccount returns paginated results', () => {
    const accountId = seedBillingAccount(db);

    // Create 3 credit notes
    for (let i = 0; i < 3; i++) {
      svc.createDraftCreditNote({
        account_id: accountId,
        reason: `Credit note ${i}`,
        created_by: 'test-user',
        lines: [{ description: `Line ${i}`, quantity: 1, unit_price_cents: 1000 * (i + 1) }],
      });
    }

    const all = svc.listByAccount(accountId);
    assert.equal(all.total, 3);
    assert.equal(all.credit_notes.length, 3);

    // Test pagination: limit=2, offset=0
    const page1 = svc.listByAccount(accountId, { limit: 2, offset: 0 });
    assert.equal(page1.total, 3);
    assert.equal(page1.credit_notes.length, 2);

    // Test pagination: limit=2, offset=2
    const page2 = svc.listByAccount(accountId, { limit: 2, offset: 2 });
    assert.equal(page2.total, 3);
    assert.equal(page2.credit_notes.length, 1);
  });

  it('listByInvoice returns filtered credit notes', () => {
    const accountId = seedBillingAccount(db);
    const invoiceId = seedInvoice(db, accountId);

    // Create one linked to invoice, one not linked
    svc.createDraftCreditNote({
      account_id: accountId,
      invoice_id: invoiceId,
      reason: 'Linked to invoice',
      created_by: 'test-user',
      lines: [{ description: 'Linked', quantity: 1, unit_price_cents: 5000 }],
    });

    svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'No invoice link',
      created_by: 'test-user',
      lines: [{ description: 'Unlinked', quantity: 1, unit_price_cents: 3000 }],
    });

    const linked = svc.listByInvoice(invoiceId);
    assert.equal(linked.length, 1);
    assert.equal(linked[0].invoice_id, invoiceId);
  });

  it('getAccountCreditBalance returns sum of issued credit notes', () => {
    const accountId = seedBillingAccount(db);

    // Create and issue two credit notes
    const cn1 = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Credit 1',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 1, unit_price_cents: 5000 }],
    });
    svc.issueCreditNote(cn1);

    const cn2 = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Credit 2',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 2, unit_price_cents: 3000 }],
    });
    svc.issueCreditNote(cn2);

    // Create a draft (should NOT count)
    svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Draft credit',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 1, unit_price_cents: 9999 }],
    });

    const balance = svc.getAccountCreditBalance(accountId);
    // cn1: 5000, cn2: 6000, draft should not count
    assert.equal(balance, 11000);
  });

  it('getAccountCreditBalance returns 0 for account with no issued credit notes', () => {
    const accountId = seedBillingAccount(db);
    const balance = svc.getAccountCreditBalance(accountId);
    assert.equal(balance, 0);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 6. Guard Clauses
// ═════════════════════════════════════════════════════════════════════════════

describe('CreditNoteService — Guard Clauses', () => {
  let db: any;
  let ledger: LedgerService;
  let svc: CreditNoteService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    svc = new CreditNoteService(db, ledger, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('cannot issue from void status', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Guard: issue from void',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 1, unit_price_cents: 5000 }],
    });

    svc.issueCreditNote(cnId);
    svc.voidCreditNote(cnId, 'admin-user', 'Voided');

    // Trying to issue a voided credit note should throw
    assert.throws(() => svc.issueCreditNote(cnId), { message: 'CREDIT_NOTE_NOT_DRAFT' });
  });

  it('cannot void from draft status', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Guard: void from draft',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 1, unit_price_cents: 5000 }],
    });

    assert.throws(() => svc.voidCreditNote(cnId, 'admin-user', 'Cannot void draft'), {
      message: 'CREDIT_NOTE_NOT_ISSUED',
    });
  });

  it('addLineItem on issued credit note throws CREDIT_NOTE_NOT_DRAFT', () => {
    const accountId = seedBillingAccount(db);
    const cnId = svc.createDraftCreditNote({
      account_id: accountId,
      reason: 'Guard: add line to issued',
      created_by: 'test-user',
      lines: [{ description: 'Item', quantity: 1, unit_price_cents: 5000 }],
    });

    svc.issueCreditNote(cnId);

    assert.throws(
      () =>
        svc.addLineItem(cnId, {
          description: 'Late line',
          quantity: 1,
          unit_price_cents: 1000,
        }),
      { message: 'CREDIT_NOTE_NOT_DRAFT' },
    );
  });

  it('removeLineItem on non-existent line throws LINE_NOT_FOUND', () => {
    assert.throws(() => svc.removeLineItem('nonexistent-line-id'), { message: 'LINE_NOT_FOUND' });
  });

  it('addLineItem on non-existent credit note throws CREDIT_NOTE_NOT_FOUND', () => {
    assert.throws(
      () =>
        svc.addLineItem('nonexistent-cn-id', {
          description: 'Ghost line',
          quantity: 1,
          unit_price_cents: 1000,
        }),
      { message: 'CREDIT_NOTE_NOT_FOUND' },
    );
  });
});
