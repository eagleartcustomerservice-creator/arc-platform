/**
 * Reconciliation Service Tests (Sprint P12)
 *
 * Tests the daily reconciliation pipeline between Stripe balance
 * and the internal ledger. Uses mock Stripe + LedgerService stubs.
 *
 * 10 tests across 3 describe blocks.
 */
import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { ReconciliationService } from '../../dist-app/services/reconciliation.js';

// ============================================================
// HELPERS — mock Stripe + LedgerService
// ============================================================

let db: any;

function mockStripe(available: number = 50000, pending: number = 10000, reserved: number = 0) {
  return {
    // Matches StripeService.getBalance() interface used by ReconciliationService
    getBalance: async () => ({
      available: [{ amount: available, currency: 'usd' }],
      pending: [{ amount: pending, currency: 'usd' }],
      connect_reserved: reserved ? [{ amount: reserved, currency: 'usd' }] : undefined
    })
  };
}

function mockLedger(balance: number = 60000) {
  return {
    getAccountBalance: (_code: string) => balance,
    postPayoutExecution: () => randomUUID()
  };
}

const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {}
};

function createService(
  opts?: { stripeAvailable?: number; stripePending?: number; stripeReserved?: number; ledgerBalance?: number }
) {
  const stripe = mockStripe(
    opts?.stripeAvailable ?? 50000,
    opts?.stripePending ?? 10000,
    opts?.stripeReserved ?? 0
  );
  const ledger = mockLedger(opts?.ledgerBalance ?? 60000);
  return new ReconciliationService(db, stripe, ledger as any, silentLogger);
}

// ============================================================
// TESTS
// ============================================================

before(() => {
  db = migrate();
});

describe('reconcileDaily', () => {
  it('creates a matched reconciliation when variance is zero', async () => {
    const svc = createService({ stripeAvailable: 50000, stripePending: 10000, ledgerBalance: 60000 });
    const date = `2025-01-${String(Math.floor(Math.random() * 28) + 1).padStart(2, '0')}`;
    const id = await svc.reconcileDaily(date);

    assert.ok(id);
    const row: any = db.prepare('SELECT * FROM reconciliations WHERE reconciliation_id = ?').get(id);
    assert.equal(row.status, 'matched');
    assert.equal(row.variance_cents, 0);
    assert.ok(row.variance_acceptable);
  });

  it('creates a variance reconciliation when balances diverge by > $1', async () => {
    const svc = createService({ stripeAvailable: 50000, stripePending: 10000, ledgerBalance: 62000 });
    const date = `2025-02-${String(Math.floor(Math.random() * 28) + 1).padStart(2, '0')}`;
    const id = await svc.reconcileDaily(date);

    const row: any = db.prepare('SELECT * FROM reconciliations WHERE reconciliation_id = ?').get(id);
    assert.equal(row.status, 'variance');
    assert.equal(row.variance_cents, 2000); // 62000 - 60000
    assert.ok(!row.variance_acceptable);
  });

  it('marks small variance as acceptable (within $1)', async () => {
    // Stripe total = 60000, ledger = 60050 → variance = 50 cents (< 100)
    const svc = createService({ stripeAvailable: 50000, stripePending: 10000, ledgerBalance: 60050 });
    const date = `2025-03-${String(Math.floor(Math.random() * 28) + 1).padStart(2, '0')}`;
    const id = await svc.reconcileDaily(date);

    const row: any = db.prepare('SELECT * FROM reconciliations WHERE reconciliation_id = ?').get(id);
    assert.equal(row.status, 'matched');
    assert.equal(row.variance_cents, 50);
    assert.ok(row.variance_acceptable);
  });

  it('returns existing reconciliation_id on duplicate date', async () => {
    const svc = createService();
    const date = `2025-04-${String(Math.floor(Math.random() * 28) + 1).padStart(2, '0')}`;

    const first = await svc.reconcileDaily(date);
    const second = await svc.reconcileDaily(date);
    assert.equal(first, second);
  });

  it('stores stripe_balance_snapshot as JSON', async () => {
    const svc = createService();
    const date = `2025-05-${String(Math.floor(Math.random() * 28) + 1).padStart(2, '0')}`;
    const id = await svc.reconcileDaily(date);

    const row: any = db.prepare('SELECT stripe_balance_snapshot FROM reconciliations WHERE reconciliation_id = ?').get(id);
    const snapshot = JSON.parse(row.stripe_balance_snapshot);
    assert.ok(snapshot.available);
    assert.ok(snapshot.pending);
  });

  it('includes connect_reserved in total', async () => {
    const svc = createService({ stripeAvailable: 40000, stripePending: 10000, stripeReserved: 5000, ledgerBalance: 55000 });
    const date = `2025-06-${String(Math.floor(Math.random() * 28) + 1).padStart(2, '0')}`;
    const id = await svc.reconcileDaily(date);

    const row: any = db.prepare('SELECT * FROM reconciliations WHERE reconciliation_id = ?').get(id);
    assert.equal(row.stripe_total_balance_cents, 55000); // 40k + 10k + 5k
    assert.equal(row.variance_cents, 0);
  });
});

describe('getReconciliation / getRecentReconciliations', () => {
  it('getReconciliation returns parsed snapshot', async () => {
    const svc = createService();
    const date = `2025-07-${String(Math.floor(Math.random() * 28) + 1).padStart(2, '0')}`;
    const id = await svc.reconcileDaily(date);

    const rec = svc.getReconciliation(id);
    assert.ok(rec);
    assert.ok(typeof rec.stripe_balance_snapshot === 'object', 'snapshot should be parsed JSON');
  });

  it('getReconciliation returns null for unknown id', () => {
    const svc = createService();
    const rec = svc.getReconciliation('nonexistent-id');
    assert.equal(rec, null);
  });
});

describe('resolveReconciliation', () => {
  it('updates status to resolved with notes', async () => {
    // Create a variance reconciliation first
    const svc = createService({ ledgerBalance: 70000 });
    const date = `2025-08-${String(Math.floor(Math.random() * 28) + 1).padStart(2, '0')}`;
    const id = await svc.reconcileDaily(date);

    svc.resolveReconciliation(id, 'admin-1', 'Timing difference');

    const row: any = db.prepare('SELECT * FROM reconciliations WHERE reconciliation_id = ?').get(id);
    assert.equal(row.status, 'resolved');
    assert.equal(row.resolved_by, 'admin-1');
    assert.equal(row.notes, 'Timing difference');
    assert.ok(row.resolved_at);
  });

  it('can resolve an already-matched reconciliation', async () => {
    const svc = createService();
    const date = `2025-09-${String(Math.floor(Math.random() * 28) + 1).padStart(2, '0')}`;
    const id = await svc.reconcileDaily(date);

    // Should not throw
    svc.resolveReconciliation(id, 'admin-2', 'Reviewed and confirmed');
    const row: any = db.prepare('SELECT * FROM reconciliations WHERE reconciliation_id = ?').get(id);
    assert.equal(row.status, 'resolved');
  });
});
