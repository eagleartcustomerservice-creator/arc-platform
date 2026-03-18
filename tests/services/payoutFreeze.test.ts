/**
 * PayoutFreezeService + handleRefundClawback — test suite
 *
 * Covers: freezePayouts, liftFreeze, hasActiveFreeze, getActiveFreezes,
 *         getAdjustedBalance, handleRefundClawback (ledger posting,
 *         balance adjustments, freeze-on-negative-balance logic).
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { PayoutFreezeService, handleRefundClawback } from '../../dist-app/services/payoutFreeze.js';
import LedgerService from '../../dist-app/services/ledger.js';

// ─── Shared fixtures ────────────────────────────────────────────────────────

const logger = { info: () => {}, warn: () => {}, error: () => {}, fatal: () => {} };

function createDb(): any {
  const db = new Database(':memory:');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = OFF');

  db.exec(`
    CREATE TABLE IF NOT EXISTS payout_freezes (
      freeze_id TEXT PRIMARY KEY,
      person_id TEXT NOT NULL,
      reason TEXT NOT NULL CHECK(reason IN ('refund_clawback','dispute_loss','compliance_hold','manual')),
      trigger_event_id TEXT,
      trigger_order_id TEXT,
      amount_cents INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','lifted')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      lifted_at TEXT,
      lifted_by TEXT,
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS artist_balance_adjustments (
      adjustment_id TEXT PRIMARY KEY,
      artist_person_id TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      reason TEXT,
      order_id TEXT,
      stripe_refund_id TEXT,
      stripe_dispute_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS financial_transactions (
      transaction_id TEXT PRIMARY KEY,
      transaction_type TEXT NOT NULL,
      from_person_id TEXT,
      to_person_id TEXT,
      amount_usd REAL,
      status TEXT NOT NULL DEFAULT 'pending',
      stripe_payment_intent_id TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chart_of_accounts (
      account_code TEXT PRIMARY KEY,
      account_name TEXT NOT NULL,
      account_type TEXT NOT NULL,
      normal_balance TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ledger_entries (
      entry_id TEXT PRIMARY KEY,
      transaction_id TEXT NOT NULL,
      entry_type TEXT NOT NULL,
      account_code TEXT NOT NULL,
      account_name TEXT,
      amount_cents INTEGER NOT NULL,
      currency TEXT DEFAULT 'USD',
      order_id TEXT,
      order_item_id TEXT,
      payout_id TEXT,
      stripe_payment_intent_id TEXT,
      stripe_charge_id TEXT,
      posted_at TEXT DEFAULT (datetime('now')),
      posted_by TEXT,
      description TEXT,
      metadata TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    INSERT INTO chart_of_accounts VALUES ('1000', 'Cash', 'asset', 'debit');
    INSERT INTO chart_of_accounts VALUES ('2000', 'AP-Artists', 'liability', 'credit');
  `);

  return db;
}

function cleanTables(db: any): void {
  db.exec(`
    DELETE FROM payout_freezes;
    DELETE FROM artist_balance_adjustments;
    DELETE FROM financial_transactions;
    DELETE FROM ledger_entries;
  `);
}

// ─── PayoutFreezeService — freezePayouts() ──────────────────────────────────

describe('PayoutFreezeService — freezePayouts()', () => {
  let db: any;
  let svc: InstanceType<typeof PayoutFreezeService>;

  before(() => {
    db = createDb();
    svc = new PayoutFreezeService(db, logger);
  });

  beforeEach(() => {
    cleanTables(db);
  });

  after(() => {
    db.close();
  });

  it('creates an active freeze row', () => {
    const freezeId = svc.freezePayouts({
      personId: 'artist-1',
      reason: 'refund_clawback',
      amountCents: 5000,
      triggerEventId: 'evt-abc',
    });

    const row: any = db
      .prepare('SELECT * FROM payout_freezes WHERE freeze_id = ?')
      .get(freezeId);

    assert.ok(row, 'freeze row should exist');
    assert.equal(row.status, 'active');
  });

  it('returns a freeze_id starting with frz_', () => {
    const freezeId = svc.freezePayouts({
      personId: 'artist-2',
      reason: 'manual',
      amountCents: 1000,
      triggerEventId: 'evt-123',
    });

    assert.ok(freezeId.startsWith('frz_'), `Expected frz_ prefix, got: ${freezeId}`);
  });

  it('stores correct amount_cents', () => {
    const freezeId = svc.freezePayouts({
      personId: 'artist-3',
      reason: 'compliance_hold',
      amountCents: 12345,
      triggerEventId: 'evt-amt',
    });

    const row: any = db
      .prepare('SELECT amount_cents FROM payout_freezes WHERE freeze_id = ?')
      .get(freezeId);

    assert.equal(row.amount_cents, 12345);
  });

  it('stores correct reason', () => {
    const freezeId = svc.freezePayouts({
      personId: 'artist-4',
      reason: 'dispute_loss',
      amountCents: 500,
      triggerEventId: 'evt-reason',
    });

    const row: any = db
      .prepare('SELECT reason FROM payout_freezes WHERE freeze_id = ?')
      .get(freezeId);

    assert.equal(row.reason, 'dispute_loss');
  });

  it('stores correct trigger_event_id and trigger_order_id', () => {
    const freezeId = svc.freezePayouts({
      personId: 'artist-5',
      reason: 'refund_clawback',
      amountCents: 2000,
      triggerEventId: 'evt-trigger',
      triggerOrderId: 'ord-trigger',
    });

    const row: any = db
      .prepare('SELECT trigger_event_id, trigger_order_id FROM payout_freezes WHERE freeze_id = ?')
      .get(freezeId);

    assert.equal(row.trigger_event_id, 'evt-trigger');
    assert.equal(row.trigger_order_id, 'ord-trigger');
  });
});

// ─── PayoutFreezeService — liftFreeze() ─────────────────────────────────────

describe('PayoutFreezeService — liftFreeze()', () => {
  let db: any;
  let svc: InstanceType<typeof PayoutFreezeService>;

  before(() => {
    db = createDb();
    svc = new PayoutFreezeService(db, logger);
  });

  beforeEach(() => {
    cleanTables(db);
  });

  after(() => {
    db.close();
  });

  it('sets status to lifted and records lifted_by', () => {
    const freezeId = svc.freezePayouts({
      personId: 'artist-lift-1',
      reason: 'manual',
      amountCents: 1000,
      triggerEventId: 'evt-lift-1',
    });

    svc.liftFreeze(freezeId, 'admin-user');

    const row: any = db
      .prepare('SELECT status, lifted_by, lifted_at FROM payout_freezes WHERE freeze_id = ?')
      .get(freezeId);

    assert.equal(row.status, 'lifted');
    assert.equal(row.lifted_by, 'admin-user');
    assert.ok(row.lifted_at, 'lifted_at should be set');
  });

  it('returns true for active freeze', () => {
    const freezeId = svc.freezePayouts({
      personId: 'artist-lift-2',
      reason: 'compliance_hold',
      amountCents: 500,
      triggerEventId: 'evt-lift-2',
    });

    const result = svc.liftFreeze(freezeId, 'admin-user');
    assert.equal(result, true);
  });

  it('returns false for already-lifted freeze', () => {
    const freezeId = svc.freezePayouts({
      personId: 'artist-lift-3',
      reason: 'manual',
      amountCents: 700,
      triggerEventId: 'evt-lift-3',
    });

    svc.liftFreeze(freezeId, 'admin-1');
    const result = svc.liftFreeze(freezeId, 'admin-2');
    assert.equal(result, false);
  });

  it('returns false for non-existent freeze_id', () => {
    const result = svc.liftFreeze('frz_nonexistent', 'admin-user');
    assert.equal(result, false);
  });

  it('records notes when provided', () => {
    const freezeId = svc.freezePayouts({
      personId: 'artist-lift-4',
      reason: 'refund_clawback',
      amountCents: 900,
      triggerEventId: 'evt-lift-4',
    });

    svc.liftFreeze(freezeId, 'admin-user', 'Balance recovered after re-charge');

    const row: any = db
      .prepare('SELECT notes FROM payout_freezes WHERE freeze_id = ?')
      .get(freezeId);

    assert.equal(row.notes, 'Balance recovered after re-charge');
  });
});

// ─── PayoutFreezeService — hasActiveFreeze() ────────────────────────────────

describe('PayoutFreezeService — hasActiveFreeze()', () => {
  let db: any;
  let svc: InstanceType<typeof PayoutFreezeService>;

  before(() => {
    db = createDb();
    svc = new PayoutFreezeService(db, logger);
  });

  beforeEach(() => {
    cleanTables(db);
  });

  after(() => {
    db.close();
  });

  it('returns true when active freeze exists', () => {
    svc.freezePayouts({
      personId: 'artist-has-1',
      reason: 'manual',
      amountCents: 1000,
      triggerEventId: 'evt-has-1',
    });

    assert.equal(svc.hasActiveFreeze('artist-has-1'), true);
  });

  it('returns false when no freeze exists', () => {
    assert.equal(svc.hasActiveFreeze('artist-no-freeze'), false);
  });

  it('returns false when all freezes are lifted', () => {
    const freezeId = svc.freezePayouts({
      personId: 'artist-has-2',
      reason: 'compliance_hold',
      amountCents: 300,
      triggerEventId: 'evt-has-2',
    });

    svc.liftFreeze(freezeId, 'admin-user');

    assert.equal(svc.hasActiveFreeze('artist-has-2'), false);
  });
});

// ─── PayoutFreezeService — getActiveFreezes() ───────────────────────────────

describe('PayoutFreezeService — getActiveFreezes()', () => {
  let db: any;
  let svc: InstanceType<typeof PayoutFreezeService>;

  before(() => {
    db = createDb();
    svc = new PayoutFreezeService(db, logger);
  });

  beforeEach(() => {
    cleanTables(db);
  });

  after(() => {
    db.close();
  });

  it('returns all active freezes for a person', () => {
    svc.freezePayouts({
      personId: 'artist-active-1',
      reason: 'refund_clawback',
      amountCents: 1000,
      triggerEventId: 'evt-a-1',
    });
    svc.freezePayouts({
      personId: 'artist-active-1',
      reason: 'compliance_hold',
      amountCents: 2000,
      triggerEventId: 'evt-a-2',
    });

    const freezes = svc.getActiveFreezes('artist-active-1');
    assert.equal(freezes.length, 2);
    assert.ok(freezes.every(f => f.person_id === 'artist-active-1'));
    assert.ok(freezes.every(f => f.status === 'active'));
  });

  it('returns empty array when no active freezes', () => {
    const freezes = svc.getActiveFreezes('artist-none');
    assert.deepEqual(freezes, []);
  });

  it('only returns active freezes (not lifted)', () => {
    const freezeId1 = svc.freezePayouts({
      personId: 'artist-active-2',
      reason: 'manual',
      amountCents: 500,
      triggerEventId: 'evt-a-3',
    });
    svc.freezePayouts({
      personId: 'artist-active-2',
      reason: 'dispute_loss',
      amountCents: 800,
      triggerEventId: 'evt-a-4',
    });

    svc.liftFreeze(freezeId1, 'admin-user');

    const freezes = svc.getActiveFreezes('artist-active-2');
    assert.equal(freezes.length, 1);
    assert.equal(freezes[0].reason, 'dispute_loss');
  });
});

// ─── PayoutFreezeService — getAdjustedBalance() ─────────────────────────────

describe('PayoutFreezeService — getAdjustedBalance()', () => {
  let db: any;
  let svc: InstanceType<typeof PayoutFreezeService>;

  before(() => {
    db = createDb();
    svc = new PayoutFreezeService(db, logger);
  });

  beforeEach(() => {
    cleanTables(db);
  });

  after(() => {
    db.close();
  });

  it('returns 0 for person with no adjustments', () => {
    const balance = svc.getAdjustedBalance('artist-no-adj');
    assert.equal(balance, 0);
  });

  it('returns correct negative sum', () => {
    db.prepare(
      `INSERT INTO artist_balance_adjustments (adjustment_id, artist_person_id, amount_cents, reason)
       VALUES (?, ?, ?, ?)`,
    ).run('adj-neg-1', 'artist-neg', -5000, 'Clawback');

    const balance = svc.getAdjustedBalance('artist-neg');
    assert.equal(balance, -5000);
  });

  it('returns correct total across multiple adjustments', () => {
    db.prepare(
      `INSERT INTO artist_balance_adjustments (adjustment_id, artist_person_id, amount_cents, reason)
       VALUES (?, ?, ?, ?)`,
    ).run('adj-multi-1', 'artist-multi', -3000, 'Clawback 1');

    db.prepare(
      `INSERT INTO artist_balance_adjustments (adjustment_id, artist_person_id, amount_cents, reason)
       VALUES (?, ?, ?, ?)`,
    ).run('adj-multi-2', 'artist-multi', -2000, 'Clawback 2');

    db.prepare(
      `INSERT INTO artist_balance_adjustments (adjustment_id, artist_person_id, amount_cents, reason)
       VALUES (?, ?, ?, ?)`,
    ).run('adj-multi-3', 'artist-multi', 1000, 'Recovery');

    const balance = svc.getAdjustedBalance('artist-multi');
    assert.equal(balance, -4000); // -3000 + -2000 + 1000
  });
});

// ─── handleRefundClawback() ─────────────────────────────────────────────────

describe('handleRefundClawback()', () => {
  let db: any;
  let ledger: InstanceType<typeof LedgerService>;

  before(() => {
    db = createDb();
    ledger = new LedgerService(db, logger);
  });

  beforeEach(() => {
    cleanTables(db);
  });

  after(() => {
    db.close();
  });

  it('posts clawback to ledger (creates ledger_entries)', () => {
    handleRefundClawback(
      db,
      ledger,
      {
        order_item_id: 'oi-ledger-1',
        artist_person_id: 'artist-ledger-1',
        artist_royalty_cents: 5000,
      },
      'ord-ledger-1',
      're_refund123',
      'refund',
      logger,
    );

    const entries: any[] = db
      .prepare('SELECT * FROM ledger_entries WHERE order_id = ?')
      .all('ord-ledger-1');

    assert.ok(entries.length >= 2, `Expected at least 2 ledger entries, got ${entries.length}`);

    const debit = entries.find(e => e.entry_type === 'debit' && e.account_code === '2000');
    const credit = entries.find(e => e.entry_type === 'credit' && e.account_code === '1000');

    assert.ok(debit, 'Should have a debit entry on AP-Artists (2000)');
    assert.ok(credit, 'Should have a credit entry on Cash (1000)');
    assert.equal(debit.amount_cents, 5000);
    assert.equal(credit.amount_cents, 5000);
  });

  it('creates negative balance adjustment', () => {
    handleRefundClawback(
      db,
      ledger,
      {
        order_item_id: 'oi-adj-1',
        artist_person_id: 'artist-adj-1',
        artist_royalty_cents: 3000,
      },
      'ord-adj-1',
      're_refund456',
      'refund',
      logger,
    );

    const adj: any = db
      .prepare('SELECT * FROM artist_balance_adjustments WHERE artist_person_id = ?')
      .get('artist-adj-1');

    assert.ok(adj, 'Balance adjustment row should exist');
    assert.equal(adj.amount_cents, -3000);
    assert.ok(adj.adjustment_id.startsWith('adj_'), `Expected adj_ prefix, got: ${adj.adjustment_id}`);
    assert.equal(adj.order_id, 'ord-adj-1');
    assert.equal(adj.stripe_refund_id, 're_refund456');
  });

  it('does nothing when artist_royalty_cents is 0', () => {
    handleRefundClawback(
      db,
      ledger,
      {
        order_item_id: 'oi-zero',
        artist_person_id: 'artist-zero',
        artist_royalty_cents: 0,
      },
      'ord-zero',
      're_zero',
      'refund',
      logger,
    );

    const entries: any[] = db.prepare('SELECT * FROM ledger_entries').all();
    const adjs: any[] = db.prepare('SELECT * FROM artist_balance_adjustments').all();

    assert.equal(entries.length, 0, 'No ledger entries should be created');
    assert.equal(adjs.length, 0, 'No balance adjustments should be created');
  });

  it('does nothing when artist_royalty_cents is negative', () => {
    handleRefundClawback(
      db,
      ledger,
      {
        order_item_id: 'oi-neg',
        artist_person_id: 'artist-neg',
        artist_royalty_cents: -100,
      },
      'ord-neg',
      're_neg',
      'refund',
      logger,
    );

    const entries: any[] = db.prepare('SELECT * FROM ledger_entries').all();
    const adjs: any[] = db.prepare('SELECT * FROM artist_balance_adjustments').all();

    assert.equal(entries.length, 0, 'No ledger entries should be created');
    assert.equal(adjs.length, 0, 'No balance adjustments should be created');
  });

  it('freezes payouts when net balance goes negative', () => {
    const artistId = 'artist-freeze-neg';

    // Seed a pending financial transaction worth $50.00 (5000 cents)
    db.prepare(
      `INSERT INTO financial_transactions
         (transaction_id, transaction_type, to_person_id, amount_usd, status)
       VALUES (?, ?, ?, ?, ?)`,
    ).run('txn-pending-1', 'royalty', artistId, 50.0, 'pending');

    // Now clawback $80.00 (8000 cents) — net = 5000 + (-8000) = -3000
    handleRefundClawback(
      db,
      ledger,
      {
        order_item_id: 'oi-freeze-neg',
        artist_person_id: artistId,
        artist_royalty_cents: 8000,
      },
      'ord-freeze-neg',
      're_freeze_neg',
      'refund',
      logger,
    );

    const freezes: any[] = db
      .prepare("SELECT * FROM payout_freezes WHERE person_id = ? AND status = 'active'")
      .all(artistId);

    assert.ok(freezes.length >= 1, `Expected at least 1 active freeze, got ${freezes.length}`);
    assert.equal(freezes[0].reason, 'refund_clawback');
    assert.equal(freezes[0].amount_cents, 3000); // abs(-3000)
  });

  it('does not freeze payouts when net balance stays positive', () => {
    const artistId = 'artist-no-freeze';

    // Seed a pending financial transaction worth $100.00 (10000 cents)
    db.prepare(
      `INSERT INTO financial_transactions
         (transaction_id, transaction_type, to_person_id, amount_usd, status)
       VALUES (?, ?, ?, ?, ?)`,
    ).run('txn-pending-2', 'sale', artistId, 100.0, 'pending');

    // Clawback $30.00 (3000 cents) — net = 10000 + (-3000) = 7000 (positive)
    handleRefundClawback(
      db,
      ledger,
      {
        order_item_id: 'oi-no-freeze',
        artist_person_id: artistId,
        artist_royalty_cents: 3000,
      },
      'ord-no-freeze',
      're_no_freeze',
      'refund',
      logger,
    );

    const freezes: any[] = db
      .prepare("SELECT * FROM payout_freezes WHERE person_id = ? AND status = 'active'")
      .all(artistId);

    assert.equal(freezes.length, 0, 'No freeze should be created when balance is positive');
  });
});
