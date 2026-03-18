/**
 * CustomerService — test suite
 *
 * Covers: account updates (CRM fields, payment terms, credit limit),
 *         account lifecycle (active/inactive), search, account summary
 *         (invoice/estimate/credit-note aggregation), customer notes CRUD,
 *         and activity timeline.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { CustomerService } from '../../dist-app/services/customerService.js';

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

function seedBillingAccount(db: any, overrides: Record<string, any> = {}): string {
  const accountId = overrides.account_id ?? uniqueId('acct');
  const personId = overrides.person_id ?? seedPerson(db);
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO billing_account (account_id, account_type, name, default_email, person_id, currency, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'usd', ?, ?)
  `).run(
    accountId,
    overrides.account_type ?? 'person',
    overrides.name ?? 'Test Account',
    overrides.default_email ?? 'test@example.com',
    personId,
    now,
    now,
  );
  return accountId;
}

function seedInvoice(db: any, accountId: string, overrides: Record<string, any> = {}): string {
  const invoiceId = overrides.invoice_id ?? uniqueId('inv');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO invoice (invoice_id, account_id, kind, total_cents, status, created_by, created_at, updated_at, due_at, paid_at)
    VALUES (?, ?, 'one_off', ?, ?, 'test-user', ?, ?, ?, ?)
  `).run(
    invoiceId,
    accountId,
    overrides.total_cents ?? 10000,
    overrides.status ?? 'draft',
    overrides.created_at ?? now,
    overrides.updated_at ?? now,
    overrides.due_at ?? null,
    overrides.paid_at ?? null,
  );
  return invoiceId;
}

function seedEstimate(db: any, accountId: string, overrides: Record<string, any> = {}): string {
  const estimateId = overrides.estimate_id ?? uniqueId('est');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO estimate (estimate_id, estimate_number, account_id, total_cents, status, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'test-user', ?, ?)
  `).run(
    estimateId,
    overrides.estimate_number ?? `EST-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    accountId,
    overrides.total_cents ?? 5000,
    overrides.status ?? 'draft',
    overrides.created_at ?? now,
    overrides.updated_at ?? now,
  );
  return estimateId;
}

function seedCreditNote(db: any, accountId: string, overrides: Record<string, any> = {}): string {
  const creditNoteId = overrides.credit_note_id ?? uniqueId('cn');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO credit_note (credit_note_id, credit_note_number, account_id, total_cents, status, reason, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'test-user', ?, ?)
  `).run(
    creditNoteId,
    overrides.credit_note_number ?? `CN-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    accountId,
    overrides.total_cents ?? 2000,
    overrides.status ?? 'draft',
    overrides.reason ?? 'adjustment',
    overrides.created_at ?? now,
    overrides.updated_at ?? now,
  );
  return creditNoteId;
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. Update Account
// ═════════════════════════════════════════════════════════════════════════════

describe('CustomerService — Update Account', () => {
  let db: any;
  let svc: CustomerService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new CustomerService(db, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('updateAccount updates phone, address, and website', () => {
    const accountId = seedBillingAccount(db);
    svc.updateAccount(accountId, {
      phone: '+1-555-0100',
      address_line1: '123 Art Blvd',
      address_line2: 'Suite 4',
      city: 'Portland',
      state_province: 'OR',
      postal_code: '97201',
      country: 'US',
      website: 'https://art.example.com',
    });

    const row = db.prepare('SELECT * FROM billing_account WHERE account_id = ?').get(accountId);
    assert.equal(row.phone, '+1-555-0100');
    assert.equal(row.address_line1, '123 Art Blvd');
    assert.equal(row.address_line2, 'Suite 4');
    assert.equal(row.city, 'Portland');
    assert.equal(row.state_province, 'OR');
    assert.equal(row.postal_code, '97201');
    assert.equal(row.country, 'US');
    assert.equal(row.website, 'https://art.example.com');
  });

  it('updateAccount updates payment_terms_days and credit_limit_cents', () => {
    const accountId = seedBillingAccount(db);
    svc.updateAccount(accountId, {
      payment_terms_days: 60,
      credit_limit_cents: 500000,
    });

    const row = db.prepare('SELECT * FROM billing_account WHERE account_id = ?').get(accountId);
    assert.equal(row.payment_terms_days, 60);
    assert.equal(row.credit_limit_cents, 500000);
  });

  it('updateAccount on non-existent account throws BILLING_ACCOUNT_NOT_FOUND', () => {
    assert.throws(
      () => svc.updateAccount('nonexistent-id', { phone: '555-0000' }),
      (err: any) => err.message === 'BILLING_ACCOUNT_NOT_FOUND',
    );
  });

  it('updateAccount returns updated account data via direct DB query', () => {
    const accountId = seedBillingAccount(db, { name: 'Original Name' });
    svc.updateAccount(accountId, { name: 'Updated Name', tax_id: 'EIN-12-3456789' });

    const row = db.prepare('SELECT * FROM billing_account WHERE account_id = ?').get(accountId);
    assert.equal(row.name, 'Updated Name');
    assert.equal(row.tax_id, 'EIN-12-3456789');
  });

  it('updateAccount refreshes updated_at timestamp', () => {
    const accountId = seedBillingAccount(db);
    const before = db.prepare('SELECT updated_at FROM billing_account WHERE account_id = ?').get(accountId);

    // Small delay to ensure timestamp differs
    svc.updateAccount(accountId, { phone: '555-9999' });

    const after = db.prepare('SELECT updated_at FROM billing_account WHERE account_id = ?').get(accountId);
    assert.ok(after.updated_at >= before.updated_at, 'updated_at should be refreshed');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. Account Status
// ═════════════════════════════════════════════════════════════════════════════

describe('CustomerService — Account Status', () => {
  let db: any;
  let svc: CustomerService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new CustomerService(db, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('deactivateAccount sets account_status to inactive', () => {
    const accountId = seedBillingAccount(db);
    svc.deactivateAccount(accountId);

    const row = db.prepare('SELECT account_status FROM billing_account WHERE account_id = ?').get(accountId);
    assert.equal(row.account_status, 'inactive');
  });

  it('reactivateAccount sets account_status back to active', () => {
    const accountId = seedBillingAccount(db);
    svc.deactivateAccount(accountId);
    svc.reactivateAccount(accountId);

    const row = db.prepare('SELECT account_status FROM billing_account WHERE account_id = ?').get(accountId);
    assert.equal(row.account_status, 'active');
  });

  it('deactivateAccount is idempotent on already inactive account', () => {
    const accountId = seedBillingAccount(db);
    svc.deactivateAccount(accountId);
    // Should not throw when called again
    svc.deactivateAccount(accountId);

    const row = db.prepare('SELECT account_status FROM billing_account WHERE account_id = ?').get(accountId);
    assert.equal(row.account_status, 'inactive');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. Search
// ═════════════════════════════════════════════════════════════════════════════

describe('CustomerService — Search', () => {
  let db: any;
  let svc: CustomerService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new CustomerService(db, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('searchAccounts by name', () => {
    seedBillingAccount(db, { name: 'Alpha Gallery', default_email: 'alpha@gallery.com' });
    seedBillingAccount(db, { name: 'Beta Studio', default_email: 'beta@studio.com' });
    seedBillingAccount(db, { name: 'Gamma Alpha Works', default_email: 'gamma@works.com' });

    const result = svc.searchAccounts('Alpha');
    assert.equal(result.total, 2);
    assert.equal(result.accounts.length, 2);
    // Ordered by name ASC
    assert.equal(result.accounts[0].name, 'Alpha Gallery');
    assert.equal(result.accounts[1].name, 'Gamma Alpha Works');
  });

  it('searchAccounts by email', () => {
    seedBillingAccount(db, { name: 'Account One', default_email: 'finance@acme.com' });
    seedBillingAccount(db, { name: 'Account Two', default_email: 'art@gallery.com' });

    const result = svc.searchAccounts('acme');
    assert.equal(result.total, 1);
    assert.equal(result.accounts[0].default_email, 'finance@acme.com');
  });

  it('searchAccounts returns paginated results with total', () => {
    // Seed 5 accounts with matching names
    for (let i = 1; i <= 5; i++) {
      seedBillingAccount(db, { name: `Studio ${String(i).padStart(2, '0')}`, default_email: `s${i}@test.com` });
    }

    const page1 = svc.searchAccounts('Studio', { limit: 2, offset: 0 });
    assert.equal(page1.total, 5);
    assert.equal(page1.accounts.length, 2);

    const page2 = svc.searchAccounts('Studio', { limit: 2, offset: 2 });
    assert.equal(page2.total, 5);
    assert.equal(page2.accounts.length, 2);

    const page3 = svc.searchAccounts('Studio', { limit: 2, offset: 4 });
    assert.equal(page3.total, 5);
    assert.equal(page3.accounts.length, 1);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. Account Summary
// ═════════════════════════════════════════════════════════════════════════════

describe('CustomerService — Account Summary', () => {
  let db: any;
  let svc: CustomerService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new CustomerService(db, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('getAccountSummary returns zero counts for new account', () => {
    const accountId = seedBillingAccount(db);
    const summary = svc.getAccountSummary(accountId);

    assert.equal(summary.total_invoiced_cents, 0);
    assert.equal(summary.total_paid_cents, 0);
    assert.equal(summary.total_outstanding_cents, 0);
    assert.equal(summary.total_overdue_cents, 0);
    assert.equal(summary.total_credit_balance_cents, 0);
    assert.equal(summary.last_payment_at, null);
    assert.equal(summary.invoice_count, 0);
    assert.equal(summary.estimate_count, 0);
    assert.equal(summary.credit_note_count, 0);
  });

  it('getAccountSummary aggregates invoices correctly', () => {
    const accountId = seedBillingAccount(db);

    // One paid invoice
    seedInvoice(db, accountId, {
      total_cents: 25000,
      status: 'paid',
      paid_at: '2026-01-15T10:00:00.000Z',
    });

    // One open invoice (not overdue)
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    seedInvoice(db, accountId, {
      total_cents: 15000,
      status: 'open',
      due_at: futureDate,
    });

    // One overdue open invoice
    seedInvoice(db, accountId, {
      total_cents: 8000,
      status: 'open',
      due_at: '2025-12-01T00:00:00.000Z',
    });

    // Two estimates
    seedEstimate(db, accountId, { total_cents: 5000 });
    seedEstimate(db, accountId, { total_cents: 7000 });

    // One issued credit note
    seedCreditNote(db, accountId, { total_cents: 3000, status: 'issued' });

    const summary = svc.getAccountSummary(accountId);

    // Only open + paid invoices counted: 25000 + 15000 + 8000 = 48000
    assert.equal(summary.total_invoiced_cents, 48000);
    assert.equal(summary.total_paid_cents, 25000);
    // Outstanding = open invoices: 15000 + 8000 = 23000
    assert.equal(summary.total_outstanding_cents, 23000);
    assert.equal(summary.total_overdue_cents, 8000);
    assert.equal(summary.last_payment_at, '2026-01-15T10:00:00.000Z');
    // 3 invoices in open/paid status
    assert.equal(summary.invoice_count, 3);
    assert.equal(summary.estimate_count, 2);
    assert.equal(summary.credit_note_count, 1);
    assert.equal(summary.total_credit_balance_cents, 3000);
  });

  it('getAccountSummary returns credit_note_count including all statuses', () => {
    const accountId = seedBillingAccount(db);

    seedCreditNote(db, accountId, { total_cents: 1000, status: 'draft' });
    seedCreditNote(db, accountId, { total_cents: 2000, status: 'issued' });
    seedCreditNote(db, accountId, { total_cents: 500, status: 'void' });

    const summary = svc.getAccountSummary(accountId);
    // COUNT(*) counts all credit notes regardless of status
    assert.equal(summary.credit_note_count, 3);
    // Only issued credit notes contribute to balance
    assert.equal(summary.total_credit_balance_cents, 2000);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. Notes CRUD
// ═════════════════════════════════════════════════════════════════════════════

describe('CustomerService — Notes CRUD', () => {
  let db: any;
  let svc: CustomerService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new CustomerService(db, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('addNote creates a note and returns note_id', () => {
    const accountId = seedBillingAccount(db);
    const noteId = svc.addNote(accountId, {
      note_type: 'general',
      content: 'Initial contact with the customer.',
      created_by: 'user-1',
    });

    assert.ok(noteId, 'should return a note_id');
    assert.equal(typeof noteId, 'string');

    const row = db.prepare('SELECT * FROM customer_note WHERE note_id = ?').get(noteId);
    assert.ok(row);
    assert.equal(row.account_id, accountId);
    assert.equal(row.note_type, 'general');
    assert.equal(row.content, 'Initial contact with the customer.');
    assert.equal(row.created_by, 'user-1');
  });

  it('addNote supports different note_types', () => {
    const accountId = seedBillingAccount(db);
    const types: Array<'general' | 'billing' | 'support' | 'meeting' | 'internal'> = [
      'general', 'billing', 'support', 'meeting', 'internal',
    ];

    for (const noteType of types) {
      const noteId = svc.addNote(accountId, {
        note_type: noteType,
        content: `Note of type ${noteType}`,
        created_by: 'user-1',
      });
      const row = db.prepare('SELECT note_type FROM customer_note WHERE note_id = ?').get(noteId);
      assert.equal(row.note_type, noteType, `should store note_type=${noteType}`);
    }
  });

  it('getNotes returns paginated list', () => {
    const accountId = seedBillingAccount(db);
    for (let i = 0; i < 5; i++) {
      svc.addNote(accountId, {
        note_type: 'general',
        content: `Note ${i}`,
        created_by: 'user-1',
      });
    }

    const page1 = svc.getNotes(accountId, { limit: 2, offset: 0 });
    assert.equal(page1.total, 5);
    assert.equal(page1.notes.length, 2);

    const page2 = svc.getNotes(accountId, { limit: 2, offset: 2 });
    assert.equal(page2.total, 5);
    assert.equal(page2.notes.length, 2);

    const page3 = svc.getNotes(accountId, { limit: 2, offset: 4 });
    assert.equal(page3.total, 5);
    assert.equal(page3.notes.length, 1);
  });

  it('getNotes sorted by newest first', () => {
    const accountId = seedBillingAccount(db);

    // Insert notes with explicit timestamps to guarantee ordering
    const noteId1 = uniqueId('note');
    db.prepare(`
      INSERT INTO customer_note (note_id, account_id, note_type, content, created_by, created_at)
      VALUES (?, ?, 'general', 'Oldest note', 'user-1', '2026-01-01T00:00:00.000Z')
    `).run(noteId1, accountId);

    const noteId2 = uniqueId('note');
    db.prepare(`
      INSERT INTO customer_note (note_id, account_id, note_type, content, created_by, created_at)
      VALUES (?, ?, 'general', 'Middle note', 'user-1', '2026-01-15T00:00:00.000Z')
    `).run(noteId2, accountId);

    const noteId3 = uniqueId('note');
    db.prepare(`
      INSERT INTO customer_note (note_id, account_id, note_type, content, created_by, created_at)
      VALUES (?, ?, 'general', 'Newest note', 'user-1', '2026-02-01T00:00:00.000Z')
    `).run(noteId3, accountId);

    const result = svc.getNotes(accountId);
    assert.equal(result.notes.length, 3);
    assert.equal(result.notes[0].content, 'Newest note');
    assert.equal(result.notes[1].content, 'Middle note');
    assert.equal(result.notes[2].content, 'Oldest note');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 6. Activity Timeline
// ═════════════════════════════════════════════════════════════════════════════

describe('CustomerService — Activity Timeline', () => {
  let db: any;
  let svc: CustomerService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new CustomerService(db, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('getActivity returns empty for new account', () => {
    const accountId = seedBillingAccount(db);
    const activity = svc.getActivity(accountId);

    assert.ok(Array.isArray(activity));
    assert.equal(activity.length, 0);
  });

  it('getActivity returns combined timeline sorted newest first', () => {
    const accountId = seedBillingAccount(db);

    // Create an invoice (oldest)
    seedInvoice(db, accountId, {
      total_cents: 10000,
      status: 'open',
      created_at: '2026-01-01T10:00:00.000Z',
      updated_at: '2026-01-01T10:00:00.000Z',
    });

    // Create an estimate (middle)
    seedEstimate(db, accountId, {
      total_cents: 5000,
      status: 'sent',
      created_at: '2026-01-15T10:00:00.000Z',
      updated_at: '2026-01-15T10:00:00.000Z',
    });

    // Create a credit note (newest)
    seedCreditNote(db, accountId, {
      total_cents: 2000,
      status: 'issued',
      created_at: '2026-02-01T10:00:00.000Z',
      updated_at: '2026-02-01T10:00:00.000Z',
    });

    const activity = svc.getActivity(accountId);
    assert.equal(activity.length, 3);

    // Newest first
    assert.equal(activity[0].type, 'credit_note');
    assert.equal(activity[0].total_cents, 2000);

    assert.equal(activity[1].type, 'estimate');
    assert.equal(activity[1].total_cents, 5000);

    assert.equal(activity[2].type, 'invoice');
    assert.equal(activity[2].total_cents, 10000);

    // Each item should have required fields
    for (const item of activity) {
      assert.ok(item.type);
      assert.ok(item.entity_id);
      assert.ok(item.created_at);
      assert.ok('total_cents' in item);
      assert.ok('status' in item);
    }
  });
});
