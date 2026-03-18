/**
 * Payout Service Tests (Sprint P13)
 *
 * Tests the payout lifecycle: cancel, history, execute guards.
 * The service references tables (persons, split_configurations, order_items with
 * artist_id column) that differ from the migration schema, so tests focus on
 * the payout-centric paths that work directly against the payouts table.
 *
 * 10 tests across 3 describe blocks.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { PayoutService } from '../../dist-app/services/payout.js';

// ============================================================
// HELPERS
// ============================================================

let db: any;
let service: PayoutService;

const silentLogger = { info: () => {}, warn: () => {}, error: () => {} };

function mockLedger() {
  return { getAccountBalance: () => 0, postPayoutExecution: () => randomUUID() };
}

function mockStripe() {
  return {
    // Matches StripeService.transferToConnectedAccount() interface used by PayoutService
    transferToConnectedAccount: async (params: any) => ({
      id: `tr_${randomUUID().slice(0, 8)}`,
      amount: params.amount,
      destination: params.destination
    }),
    isEnabled: () => true
  };
}

function seedPerson(personId?: string): string {
  const id = personId || `person-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
     VALUES (?, 'artist', ?, ?, ?, ?)`
  ).run(id, `Artist ${id}`, `${id}@test.com`, now, now);
  return id;
}

/**
 * Directly seed a payout record (bypasses the complex calculatePendingPayout path).
 */
function seedPayout(opts?: {
  payoutId?: string;
  payeeId?: string;
  status?: string;
  grossCents?: number;
  netCents?: number;
  stripeAccountId?: string;
  scheduledFor?: string;
}): string {
  const id = opts?.payoutId || `payout-${randomUUID().slice(0, 8)}`;
  const payee = opts?.payeeId || seedPerson();
  db.prepare(
    `INSERT INTO payouts (
      payout_id, payee_id, payee_type,
      gross_amount_cents, fees_cents, net_amount_cents,
      stripe_connect_account_id, status, scheduled_for,
      item_count, period_start, period_end
    ) VALUES (?, ?, 'artist', ?, 0, ?, ?, ?, ?, 2, datetime('now', '-30 days'), datetime('now'))`
  ).run(
    id,
    payee,
    opts?.grossCents ?? 5000,
    opts?.netCents ?? 5000,
    opts?.stripeAccountId ?? `acct_${randomUUID().slice(0, 8)}`,
    opts?.status ?? 'pending',
    opts?.scheduledFor ?? new Date().toISOString()
  );
  return id;
}

// ============================================================
// TESTS
// ============================================================

before(() => {
  db = migrate();
  service = new PayoutService(db, mockLedger() as any, mockStripe(), silentLogger);
});

describe('cancelPayout', () => {
  it('cancels a pending payout and sets reason', () => {
    const payoutId = seedPayout({ status: 'pending' });

    service.cancelPayout(payoutId, 'Artist requested cancellation');

    const row: any = db.prepare('SELECT * FROM payouts WHERE payout_id = ?').get(payoutId);
    assert.equal(row.status, 'cancelled');
    assert.equal(row.notes, 'Artist requested cancellation');
  });

  it('throws when cancelling a non-pending payout', () => {
    const payoutId = seedPayout({ status: 'paid' });

    assert.throws(
      () => service.cancelPayout(payoutId, 'too late'),
      { message: /Cannot cancel payout in status: paid/ }
    );
  });

  it('throws when payout not found', () => {
    assert.throws(
      () => service.cancelPayout('no-such-payout', 'reason'),
      { message: /not found/ }
    );
  });

  it('cannot cancel a processing payout', () => {
    const payoutId = seedPayout({ status: 'processing' });

    assert.throws(
      () => service.cancelPayout(payoutId, 'changed mind'),
      { message: /Cannot cancel payout in status: processing/ }
    );
  });
});

describe('executePayout', () => {
  it('throws when payout is not found', async () => {
    await assert.rejects(
      () => service.executePayout('nonexistent-payout'),
      { message: /not found/ }
    );
  });

  it('throws when payout is not pending', async () => {
    const payoutId = seedPayout({ status: 'cancelled' });

    await assert.rejects(
      () => service.executePayout(payoutId),
      { message: /not pending/ }
    );
  });

  it('executes a pending payout via mock Stripe transfer', async () => {
    const payeeId = seedPerson();
    const payoutId = seedPayout({ payeeId, status: 'pending', netCents: 3000 });

    await service.executePayout(payoutId);

    const row: any = db.prepare('SELECT * FROM payouts WHERE payout_id = ?').get(payoutId);
    assert.equal(row.status, 'paid');
    assert.ok(row.stripe_transfer_id);
    assert.ok(row.paid_at);
  });
});

describe('getPayoutHistory', () => {
  it('returns payouts for an artist ordered by created_at DESC', () => {
    const artistId = seedPerson();
    seedPayout({ payeeId: artistId, status: 'paid' });
    seedPayout({ payeeId: artistId, status: 'pending' });

    const history = service.getPayoutHistory(artistId);
    assert.ok(history.length >= 2);
    // Most recent first (DESC order)
    const dates = history.map((p: any) => p.created_at);
    for (let i = 1; i < dates.length; i++) {
      assert.ok(dates[i - 1] >= dates[i], 'should be ordered newest first');
    }
  });

  it('returns empty array for artist with no payouts', () => {
    const newArtist = seedPerson();
    const history = service.getPayoutHistory(newArtist);
    assert.equal(history.length, 0);
  });

  it('respects limit parameter', () => {
    const artistId = seedPerson();
    seedPayout({ payeeId: artistId });
    seedPayout({ payeeId: artistId });
    seedPayout({ payeeId: artistId });

    const limited = service.getPayoutHistory(artistId, 2);
    assert.equal(limited.length, 2);
  });
});
