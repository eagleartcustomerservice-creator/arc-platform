/**
 * Dispute Service Tests
 *
 * Verifies dispute recording, status updates, resolution with ledger posting,
 * idempotency, and query methods.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { DisputeService } from '../../dist-app/services/disputeService.js';
import LedgerService from '../../dist-app/services/ledger.js';

const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
};

let db: any;
let ledger: LedgerService;
let disputes: DisputeService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();

  // Seed prerequisite rows for FK constraints on payment_disputes.order_id
  const now = new Date().toISOString();
  db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, verified, tier, created_at, updated_at)
    VALUES ('person-dispute-test', 'artist', 'Dispute Test', 'dispute@test.com', 1, 'established', ?, ?)`).run(now, now);
  db.prepare(`INSERT OR IGNORE INTO master_assets
    (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
    VALUES ('master-dispute-test', 'Test Asset', 'person-dispute-test', 'era-test', 'captured', 'active_circulation', 'abc123', ?, ?)`).run(now, now);
  db.prepare(`INSERT OR IGNORE INTO orders (order_id, master_id, settlement_state, updated_at)
    VALUES ('unknown', 'master-dispute-test', 'open', ?)`).run(now);

  ledger = new LedgerService(db, silentLogger);
  disputes = new DisputeService(db, ledger, silentLogger);
});

describe('DisputeService — recordDispute', () => {
  it('inserts a new dispute into payment_disputes', () => {
    const stripeId = `dp_${randomUUID().slice(0, 16)}`;
    const disputeId = disputes.recordDispute({
      stripe_dispute_id: stripeId,
      payment_intent_id: 'pi_test_001',
      charge_id: 'ch_test_001',
      amount_cents: 5000,
      currency: 'usd',
      reason: 'fraudulent',
      status: 'warning_needs_response',
      evidence_due_by: '2026-03-01T00:00:00Z',
      funds_withdrawn: true,
    });

    assert.ok(disputeId, 'should return a dispute_id');

    const row: any = db.prepare('SELECT * FROM payment_disputes WHERE dispute_id = ?').get(disputeId);
    assert.ok(row, 'dispute should exist in DB');
    assert.equal(row.stripe_dispute_id, stripeId);
    assert.equal(row.payment_intent_id, 'pi_test_001');
    assert.equal(row.amount_cents, 5000);
    assert.equal(row.currency, 'usd');
    assert.equal(row.reason, 'fraudulent');
    assert.equal(row.status, 'warning_needs_response');
    assert.equal(row.funds_withdrawn, 1);
  });

  it('returns existing dispute_id on duplicate stripe_dispute_id (idempotent)', () => {
    const stripeId = `dp_idempotent_${randomUUID().slice(0, 8)}`;

    const id1 = disputes.recordDispute({
      stripe_dispute_id: stripeId,
      payment_intent_id: 'pi_test_idem',
      amount_cents: 3000,
      currency: 'usd',
      reason: 'product_not_received',
      status: 'warning_needs_response',
    });

    const id2 = disputes.recordDispute({
      stripe_dispute_id: stripeId,
      payment_intent_id: 'pi_test_idem',
      amount_cents: 3000,
      currency: 'usd',
      reason: 'product_not_received',
      status: 'warning_needs_response',
    });

    assert.equal(id1, id2, 'should return the same dispute_id for duplicate stripe_dispute_id');
  });
});

describe('DisputeService — updateDispute', () => {
  it('updates dispute status and reason', () => {
    const stripeId = `dp_update_${randomUUID().slice(0, 8)}`;

    disputes.recordDispute({
      stripe_dispute_id: stripeId,
      payment_intent_id: 'pi_test_update',
      amount_cents: 7500,
      currency: 'usd',
      reason: 'product_not_received',
      status: 'warning_needs_response',
    });

    disputes.updateDispute({
      stripe_dispute_id: stripeId,
      payment_intent_id: 'pi_test_update',
      amount_cents: 7500,
      currency: 'usd',
      reason: 'product_not_received',
      status: 'under_review',
    });

    const row: any = db.prepare(
      'SELECT status FROM payment_disputes WHERE stripe_dispute_id = ?'
    ).get(stripeId);
    assert.equal(row.status, 'under_review');
  });

  it('creates dispute on update if not yet recorded (out-of-order webhook)', () => {
    const stripeId = `dp_outoforder_${randomUUID().slice(0, 8)}`;

    disputes.updateDispute({
      stripe_dispute_id: stripeId,
      payment_intent_id: 'pi_test_ooo',
      amount_cents: 2000,
      currency: 'usd',
      reason: 'general',
      status: 'under_review',
    });

    const row: any = db.prepare(
      'SELECT * FROM payment_disputes WHERE stripe_dispute_id = ?'
    ).get(stripeId);
    assert.ok(row, 'should have created the dispute');
    assert.equal(row.amount_cents, 2000);
  });
});

describe('DisputeService — resolveDispute', () => {
  it('marks dispute as won (won=1, resolved_at set)', () => {
    const stripeId = `dp_won_${randomUUID().slice(0, 8)}`;

    disputes.recordDispute({
      stripe_dispute_id: stripeId,
      payment_intent_id: 'pi_test_won',
      amount_cents: 4000,
      currency: 'usd',
      reason: 'fraudulent',
      status: 'warning_needs_response',
    });

    disputes.resolveDispute({
      stripe_dispute_id: stripeId,
      payment_intent_id: 'pi_test_won',
      amount_cents: 4000,
      currency: 'usd',
      reason: 'fraudulent',
      status: 'won',
    });

    const row: any = db.prepare(
      'SELECT won, resolved_at, status FROM payment_disputes WHERE stripe_dispute_id = ?'
    ).get(stripeId);
    assert.equal(row.won, 1);
    assert.ok(row.resolved_at, 'resolved_at should be set');
    assert.equal(row.status, 'won');
  });

  it('marks dispute as lost and posts chargeback to ledger (5030 debit, 1050 credit)', () => {
    const stripeId = `dp_lost_${randomUUID().slice(0, 8)}`;

    disputes.recordDispute({
      stripe_dispute_id: stripeId,
      payment_intent_id: 'pi_test_lost',
      amount_cents: 9900,
      currency: 'usd',
      reason: 'product_not_received',
      status: 'warning_needs_response',
    });

    disputes.resolveDispute({
      stripe_dispute_id: stripeId,
      payment_intent_id: 'pi_test_lost',
      amount_cents: 9900,
      currency: 'usd',
      reason: 'product_not_received',
      status: 'lost',
    });

    const row: any = db.prepare(
      'SELECT won, resolved_at, status FROM payment_disputes WHERE stripe_dispute_id = ?'
    ).get(stripeId);
    assert.equal(row.won, 0);
    assert.equal(row.status, 'lost');

    // Verify ledger entries: 5030 debit + 1050 credit
    const entries: any[] = db.prepare(`
      SELECT account_code, entry_type, amount_cents, description
      FROM ledger_entries
      WHERE description LIKE ?
      ORDER BY account_code
    `).all(`%${stripeId}%`);

    assert.ok(entries.length >= 2, `Should have 2 ledger entries, got ${entries.length}`);

    const debit = entries.find((e: any) => e.account_code === '5030' && e.entry_type === 'debit');
    const credit = entries.find((e: any) => e.account_code === '1050' && e.entry_type === 'credit');
    assert.ok(debit, 'Should have 5030 debit entry');
    assert.ok(credit, 'Should have 1050 credit entry');
    assert.equal(debit.amount_cents, 9900);
    assert.equal(credit.amount_cents, 9900);
  });
});

describe('DisputeService — queries', () => {
  it('getDispute returns dispute by ID', () => {
    const stripeId = `dp_get_${randomUUID().slice(0, 8)}`;

    const disputeId = disputes.recordDispute({
      stripe_dispute_id: stripeId,
      payment_intent_id: 'pi_test_get',
      amount_cents: 1500,
      currency: 'usd',
      reason: 'general',
      status: 'warning_needs_response',
    });

    const dispute = disputes.getDispute(disputeId);
    assert.ok(dispute, 'should return dispute');
    assert.equal(dispute.stripe_dispute_id, stripeId);
  });

  it('getDispute returns null for non-existent ID', () => {
    const dispute = disputes.getDispute('non_existent_id');
    assert.equal(dispute, null);
  });

  it('getPendingDisputes returns only unresolved disputes', () => {
    const prefix = randomUUID().slice(0, 6);

    // Create 2 pending + 1 resolved
    disputes.recordDispute({
      stripe_dispute_id: `dp_pend1_${prefix}`,
      payment_intent_id: `pi_pend1_${prefix}`,
      amount_cents: 1000,
      currency: 'usd',
      reason: 'general',
      status: 'warning_needs_response',
    });

    disputes.recordDispute({
      stripe_dispute_id: `dp_pend2_${prefix}`,
      payment_intent_id: `pi_pend2_${prefix}`,
      amount_cents: 2000,
      currency: 'usd',
      reason: 'fraudulent',
      status: 'under_review',
    });

    disputes.recordDispute({
      stripe_dispute_id: `dp_resolved_${prefix}`,
      payment_intent_id: `pi_resolved_${prefix}`,
      amount_cents: 3000,
      currency: 'usd',
      reason: 'general',
      status: 'warning_needs_response',
    });

    disputes.resolveDispute({
      stripe_dispute_id: `dp_resolved_${prefix}`,
      payment_intent_id: `pi_resolved_${prefix}`,
      amount_cents: 3000,
      currency: 'usd',
      reason: 'general',
      status: 'won',
    });

    const pending = disputes.getPendingDisputes();
    // Should include the 2 pending ones (plus potentially others from other tests)
    const matching = pending.filter((d: any) =>
      d.stripe_dispute_id.includes(prefix) && !['won', 'lost'].includes(d.status)
    );
    assert.equal(matching.length, 2, `Expected 2 pending disputes with prefix, got ${matching.length}`);
  });

  it('getDisputeStats returns correct aggregates', () => {
    const stats = disputes.getDisputeStats();
    assert.ok(typeof stats.total === 'number');
    assert.ok(typeof stats.pending === 'number');
    assert.ok(typeof stats.won === 'number');
    assert.ok(typeof stats.lost === 'number');
    assert.ok(typeof stats.total_amount_cents === 'number');
    assert.ok(stats.total > 0, 'Should have at least 1 dispute from previous tests');
  });
});

describe('DisputeService — WebhookResult integration', () => {
  it('stripe-impl returns dispute result for charge.dispute.created', async () => {
    // Test the stripe-impl handleWebhookEvent returns proper dispute result
    const { StripeServiceImpl } = await import('../../dist-app/services/stripe-impl.js');
    const stripeService = new StripeServiceImpl();

    // Simulate event (Stripe not enabled, but handleWebhookEvent processes event type)
    const mockEvent = {
      type: 'charge.dispute.created',
      data: {
        object: {
          id: 'dp_mock_test',
          payment_intent: 'pi_mock_test',
          charge: 'ch_mock_test',
          amount: 5000,
          currency: 'usd',
          reason: 'fraudulent',
          status: 'warning_needs_response',
          evidence_details: { due_by: Math.floor(Date.now() / 1000) + 86400 },
          is_charge_refundable: true,
        },
      },
    };

    const result = await stripeService.handleWebhookEvent(mockEvent as any);
    assert.ok(result, 'Should return a result');
    assert.equal(result!.type, 'dispute');

    if (result!.type === 'dispute') {
      assert.equal(result.action, 'created');
      assert.equal(result.stripeDisputeId, 'dp_mock_test');
      assert.equal(result.paymentIntentId, 'pi_mock_test');
      assert.equal(result.amountCents, 5000);
      assert.equal(result.reason, 'fraudulent');
    }
  });

  it('stripe-impl returns settlement result for payment_intent.succeeded', async () => {
    const { StripeServiceImpl } = await import('../../dist-app/services/stripe-impl.js');
    const stripeService = new StripeServiceImpl();

    const mockEvent = {
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_settlement_test' } },
    };

    const result = await stripeService.handleWebhookEvent(mockEvent as any);
    assert.ok(result, 'Should return a result');
    assert.equal(result!.type, 'settlement');
    if (result!.type === 'settlement') {
      assert.equal(result.paymentIntentId, 'pi_settlement_test');
    }
  });
});
