import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { ReconciliationService } from '../../dist-app/services/reconciliation.js';
import LedgerService from '../../dist-app/services/ledger.js';

const originalFetch = globalThis.fetch;

const logger = { info: () => {}, warn: () => {}, error: () => {}, fatal: () => {} };

/** Convert JS Date to SQLite-compatible datetime string (space-separated, no Z) */
function toSqliteDatetime(d: Date): string {
  return d.toISOString().replace('T', ' ').replace('Z', '');
}

function createMockStripe(available = 0, pending = 0, reserved = 0) {
  return {
    getBalance: async () => ({
      available: [{ amount: available }],
      pending: [{ amount: pending }],
      connect_reserved: [{ amount: reserved }],
    }),
  };
}

describe('ReconciliationService — enhanced stale payout + variance alerting', () => {
  let db: InstanceType<typeof Database>;
  let ledger: LedgerService;

  before(() => {
    globalThis.fetch = (async () => new Response('ok', { status: 200 })) as any;

    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');

    db.exec(`
      CREATE TABLE IF NOT EXISTS reconciliations (
        reconciliation_id TEXT PRIMARY KEY,
        reconciliation_date TEXT NOT NULL UNIQUE,
        stripe_available_balance_cents INTEGER DEFAULT 0,
        stripe_pending_balance_cents INTEGER DEFAULT 0,
        stripe_connect_reserved_cents INTEGER DEFAULT 0,
        stripe_total_balance_cents INTEGER DEFAULT 0,
        ledger_balance_cents INTEGER DEFAULT 0,
        variance_cents INTEGER DEFAULT 0,
        variance_percentage REAL DEFAULT 0,
        variance_acceptable INTEGER DEFAULT 1,
        status TEXT DEFAULT 'matched',
        stripe_balance_snapshot TEXT,
        resolved_at TEXT,
        resolved_by TEXT,
        notes TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS payouts (
        payout_id TEXT PRIMARY KEY,
        person_id TEXT NOT NULL,
        amount_usd REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        executed_at TEXT,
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
        transaction_ref TEXT NOT NULL,
        account_code TEXT NOT NULL,
        entry_type TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        description TEXT,
        order_id TEXT,
        order_item_id TEXT,
        stripe_charge_id TEXT,
        metadata_json TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO chart_of_accounts VALUES ('1000', 'Cash', 'asset', 'debit');
    `);

    ledger = new LedgerService(db, logger);
  });

  after(() => {
    globalThis.fetch = originalFetch;
    db.close();
  });

  beforeEach(() => {
    db.exec('DELETE FROM reconciliations');
    db.exec('DELETE FROM payouts');
    db.exec('DELETE FROM ledger_entries');
  });

  // ── detectStalePayouts ────────────────────────────────────────────

  describe('detectStalePayouts', () => {
    it('returns empty array when no payouts exist', () => {
      const svc = new ReconciliationService(db, createMockStripe(), ledger, logger);
      const result = svc.detectStalePayouts();
      assert.deepStrictEqual(result, []);
    });

    it('returns empty array when no stale payouts (all recent)', () => {
      const svc = new ReconciliationService(db, createMockStripe(), ledger, logger);
      // Insert a processing payout executed just now (SQLite-compatible format)
      const recentDate = toSqliteDatetime(new Date());
      db.prepare(
        "INSERT INTO payouts (payout_id, person_id, amount_usd, status, executed_at) VALUES (?, ?, ?, 'processing', ?)",
      ).run('pay_recent1', 'person_1', 50, recentDate);

      const result = svc.detectStalePayouts();
      assert.deepStrictEqual(result, []);
    });

    it('returns stale payouts older than 24h threshold', () => {
      const svc = new ReconciliationService(db, createMockStripe(), ledger, logger);
      // Insert a stale payout executed 48 hours ago (SQLite-compatible format)
      const staleDate = toSqliteDatetime(new Date(Date.now() - 48 * 60 * 60 * 1000));
      db.prepare(
        "INSERT INTO payouts (payout_id, person_id, amount_usd, status, executed_at) VALUES (?, ?, ?, 'processing', ?)",
      ).run('pay_stale1', 'person_1', 100, staleDate);

      const result = svc.detectStalePayouts();
      assert.equal(result.length, 1);
      assert.equal(result[0].payout_id, 'pay_stale1');
      assert.equal(result[0].amount_usd, 100);
    });

    it('custom threshold works (1 hour)', () => {
      const svc = new ReconciliationService(db, createMockStripe(), ledger, logger);
      // Insert a payout executed 2 hours ago — stale at 1h threshold (SQLite-compatible format)
      const twoHoursAgo = toSqliteDatetime(new Date(Date.now() - 2 * 60 * 60 * 1000));
      db.prepare(
        "INSERT INTO payouts (payout_id, person_id, amount_usd, status, executed_at) VALUES (?, ?, ?, 'processing', ?)",
      ).run('pay_custom1', 'person_2', 75, twoHoursAgo);

      // With default 24h threshold, not stale
      const defaultResult = svc.detectStalePayouts();
      assert.equal(defaultResult.length, 0);

      // With 1h threshold, it is stale
      const customResult = svc.detectStalePayouts(1);
      assert.equal(customResult.length, 1);
      assert.equal(customResult[0].payout_id, 'pay_custom1');
    });

    it('only returns processing status payouts (not completed or pending)', () => {
      const svc = new ReconciliationService(db, createMockStripe(), ledger, logger);
      const staleDate = toSqliteDatetime(new Date(Date.now() - 48 * 60 * 60 * 1000));

      // Insert payouts with different statuses, all old
      db.prepare(
        "INSERT INTO payouts (payout_id, person_id, amount_usd, status, executed_at) VALUES (?, ?, ?, 'processing', ?)",
      ).run('pay_proc1', 'person_1', 100, staleDate);
      db.prepare(
        "INSERT INTO payouts (payout_id, person_id, amount_usd, status, executed_at) VALUES (?, ?, ?, 'completed', ?)",
      ).run('pay_done1', 'person_2', 200, staleDate);
      db.prepare(
        "INSERT INTO payouts (payout_id, person_id, amount_usd, status, executed_at) VALUES (?, ?, ?, 'pending', ?)",
      ).run('pay_pend1', 'person_3', 300, staleDate);

      const result = svc.detectStalePayouts();
      assert.equal(result.length, 1);
      assert.equal(result[0].payout_id, 'pay_proc1');
      assert.equal(result[0].status, 'processing');
    });
  });

  // ── reconcileDaily variance alerting ──────────────────────────────

  describe('reconcileDaily — variance alerting', () => {
    it('reconciliation with zero variance creates matched record', async () => {
      // Stripe returns 0, ledger has 0 => variance 0
      const svc = new ReconciliationService(db, createMockStripe(0, 0, 0), ledger, logger);
      const id = await svc.reconcileDaily('2026-02-20');
      assert.ok(id);

      const rec = db.prepare('SELECT * FROM reconciliations WHERE reconciliation_id = ?').get(id) as any;
      assert.equal(rec.status, 'matched');
      assert.equal(rec.variance_cents, 0);
      assert.equal(rec.variance_acceptable, 1);
    });

    it('reconciliation with small variance (<$1) creates matched record', async () => {
      // Stripe returns 5000 cents ($50), ledger has 5050 cents => variance 50 cents ($0.50)
      // Seed a ledger entry with 5050 cents debit to account 1000
      db.prepare(
        "INSERT INTO ledger_entries (entry_id, transaction_ref, account_code, entry_type, amount_cents) VALUES (?, ?, '1000', 'debit', 5050)",
      ).run('e1', 'txn_1');

      const svc = new ReconciliationService(db, createMockStripe(5000, 0, 0), ledger, logger);
      const id = await svc.reconcileDaily('2026-02-20');
      assert.ok(id);

      const rec = db.prepare('SELECT * FROM reconciliations WHERE reconciliation_id = ?').get(id) as any;
      assert.equal(rec.status, 'matched');
      assert.equal(rec.variance_cents, 50);
      assert.equal(rec.variance_acceptable, 1);
      assert.equal(rec.ledger_balance_cents, 5050);
      assert.equal(rec.stripe_total_balance_cents, 5000);
    });

    it('reconciliation with moderate variance ($1-$99) creates variance record', async () => {
      // Stripe returns 10000 cents ($100), ledger has 15000 cents => variance 5000 cents ($50)
      db.prepare(
        "INSERT INTO ledger_entries (entry_id, transaction_ref, account_code, entry_type, amount_cents) VALUES (?, ?, '1000', 'debit', 15000)",
      ).run('e2', 'txn_2');

      const svc = new ReconciliationService(db, createMockStripe(10000, 0, 0), ledger, logger);
      const id = await svc.reconcileDaily('2026-02-20');
      assert.ok(id);

      const rec = db.prepare('SELECT * FROM reconciliations WHERE reconciliation_id = ?').get(id) as any;
      assert.equal(rec.status, 'variance');
      assert.equal(rec.variance_cents, 5000);
      assert.equal(rec.variance_acceptable, 0);
    });

    it('reconciliation with large variance (>=$100) creates variance record', async () => {
      // Stripe returns 50000 cents ($500), ledger has 0 => variance -50000 cents (-$500)
      const svc = new ReconciliationService(db, createMockStripe(50000, 0, 0), ledger, logger);
      const id = await svc.reconcileDaily('2026-02-20');
      assert.ok(id);

      const rec = db.prepare('SELECT * FROM reconciliations WHERE reconciliation_id = ?').get(id) as any;
      assert.equal(rec.status, 'variance');
      assert.equal(rec.variance_cents, -50000);
      assert.equal(rec.variance_acceptable, 0);
    });

    it('already reconciled date returns existing reconciliation_id', async () => {
      const svc = new ReconciliationService(db, createMockStripe(0, 0, 0), ledger, logger);
      const id1 = await svc.reconcileDaily('2026-02-19');
      const id2 = await svc.reconcileDaily('2026-02-19');
      assert.equal(id1, id2);
    });
  });
});
