/**
 * disputeService-enhanced.test.ts
 *
 * Tests for DisputeService.resolveDispute — enhanced dispute loss handling
 * (cancel unpaid items, clawback paid items, payout freeze) and dispute won
 * handling (reserve release to cash).
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { DisputeService } from '../../dist-app/services/disputeService.js';
import LedgerService from '../../dist-app/services/ledger.js';

const logger = { info: () => {}, warn: () => {}, error: () => {}, fatal: () => {} };

// Mock globalThis.fetch for fireAlert webhook calls
const originalFetch = globalThis.fetch;

describe('DisputeService — resolveDispute enhanced', () => {
  let db: InstanceType<typeof Database>;
  let ledger: InstanceType<typeof LedgerService>;
  let disputeService: InstanceType<typeof DisputeService>;

  before(() => {
    globalThis.fetch = (async () => new Response('ok', { status: 200 })) as any;

    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');

    // payment_disputes
    db.exec(`
      CREATE TABLE IF NOT EXISTS payment_disputes (
        dispute_id TEXT PRIMARY KEY,
        stripe_dispute_id TEXT UNIQUE NOT NULL,
        payment_intent_id TEXT,
        charge_id TEXT,
        order_id TEXT,
        amount_cents INTEGER NOT NULL DEFAULT 0,
        currency TEXT DEFAULT 'usd',
        reason TEXT,
        status TEXT DEFAULT 'open',
        evidence_due_by TEXT,
        funds_withdrawn INTEGER DEFAULT 0,
        won INTEGER,
        resolved_at TEXT,
        resolution_reason TEXT,
        stripe_dispute_data TEXT,
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    // orders
    db.exec(`
      CREATE TABLE IF NOT EXISTS orders (
        order_id TEXT PRIMARY KEY,
        session_id TEXT,
        status TEXT DEFAULT 'completed',
        created_at TEXT DEFAULT (datetime('now'))
      )
    `);

    // order_items — includes artist_person_id and artist_royalty_cents used by resolveDispute
    db.exec(`
      CREATE TABLE IF NOT EXISTS order_items (
        order_item_id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        seller_person_id TEXT,
        artist_person_id TEXT,
        artist_royalty_cents INTEGER DEFAULT 0,
        listing_price_usd REAL,
        payout_status TEXT DEFAULT 'escrowed',
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `);

    // checkout_sessions
    db.exec(`
      CREATE TABLE IF NOT EXISTS checkout_sessions (
        session_id TEXT PRIMARY KEY,
        payment_intent_id TEXT,
        person_id TEXT,
        total_usd REAL,
        status TEXT DEFAULT 'completed'
      )
    `);

    // payout_freezes
    db.exec(`
      CREATE TABLE IF NOT EXISTS payout_freezes (
        freeze_id TEXT PRIMARY KEY,
        person_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        trigger_event_id TEXT,
        trigger_order_id TEXT,
        amount_cents INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        lifted_at TEXT,
        lifted_by TEXT,
        notes TEXT
      )
    `);

    // artist_balance_adjustments
    db.exec(`
      CREATE TABLE IF NOT EXISTS artist_balance_adjustments (
        adjustment_id TEXT PRIMARY KEY,
        artist_person_id TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        reason TEXT,
        order_id TEXT,
        stripe_refund_id TEXT,
        stripe_dispute_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    // financial_transactions
    db.exec(`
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
      )
    `);

    // chart_of_accounts
    db.exec(`
      CREATE TABLE IF NOT EXISTS chart_of_accounts (
        account_code TEXT PRIMARY KEY,
        account_name TEXT NOT NULL,
        account_type TEXT NOT NULL,
        normal_balance TEXT NOT NULL
      )
    `);

    // ledger_entries — must match the columns used by LedgerService.postTransaction INSERT
    db.exec(`
      CREATE TABLE IF NOT EXISTS ledger_entries (
        entry_id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL,
        entry_type TEXT NOT NULL,
        account_code TEXT NOT NULL,
        account_name TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        currency TEXT DEFAULT 'USD',
        order_id TEXT,
        order_item_id TEXT,
        payout_id TEXT,
        stripe_payment_intent_id TEXT,
        stripe_charge_id TEXT,
        posted_at TEXT NOT NULL DEFAULT (datetime('now')),
        posted_by TEXT NOT NULL DEFAULT 'system',
        description TEXT,
        metadata TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    // Seed chart_of_accounts
    db.exec(`INSERT INTO chart_of_accounts VALUES ('1000', 'Cash', 'asset', 'debit')`);
    db.exec(`INSERT INTO chart_of_accounts VALUES ('1050', 'Disputes Reserve', 'asset', 'debit')`);
    db.exec(`INSERT INTO chart_of_accounts VALUES ('2000', 'AP-Artists', 'liability', 'credit')`);
    db.exec(`INSERT INTO chart_of_accounts VALUES ('5030', 'Dispute Losses', 'expense', 'debit')`);

    ledger = new LedgerService(db, logger);
    disputeService = new DisputeService(db, ledger, logger);
  });

  after(() => {
    globalThis.fetch = originalFetch;
    db.close();
  });

  beforeEach(() => {
    db.exec('DELETE FROM payment_disputes');
    db.exec('DELETE FROM orders');
    db.exec('DELETE FROM order_items');
    db.exec('DELETE FROM checkout_sessions');
    db.exec('DELETE FROM payout_freezes');
    db.exec('DELETE FROM artist_balance_adjustments');
    db.exec('DELETE FROM financial_transactions');
    db.exec('DELETE FROM ledger_entries');
  });

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  const baseEvent = {
    stripe_dispute_id: 'dp_test_001',
    payment_intent_id: 'pi_test_001',
    charge_id: 'ch_test_001',
    amount_cents: 5000,
    currency: 'usd',
    reason: 'fraudulent',
    status: 'needs_response',
    funds_withdrawn: true,
    stripe_dispute_data: { id: 'dp_test_001' },
  };

  /** Record a dispute and seed associated order + order items */
  function seedDisputeWithOrder(opts?: {
    itemStatuses?: string[];
    royaltyCents?: number[];
  }) {
    const orderId = 'ord_test_001';
    const itemStatuses = opts?.itemStatuses ?? ['escrowed'];
    const royaltyCents = opts?.royaltyCents ?? [2000];

    // Record the dispute so it exists in DB
    disputeService.recordDispute(baseEvent);

    // Manually link the dispute to our order_id
    db.prepare('UPDATE payment_disputes SET order_id = ? WHERE stripe_dispute_id = ?')
      .run(orderId, baseEvent.stripe_dispute_id);

    // Seed order
    db.prepare('INSERT INTO orders (order_id, status) VALUES (?, ?)')
      .run(orderId, 'completed');

    // Seed order items
    for (let i = 0; i < itemStatuses.length; i++) {
      db.prepare(
        `INSERT INTO order_items (order_item_id, order_id, artist_person_id, artist_royalty_cents, payout_status)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(
        `oi_test_${String(i + 1).padStart(3, '0')}`,
        orderId,
        'artist_001',
        royaltyCents[i] ?? 2000,
        itemStatuses[i],
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Dispute LOST tests
  // ---------------------------------------------------------------------------

  describe('dispute lost (status=lost)', () => {
    it('posts ledger entries: debit 5030 Dispute Losses, credit 1050 Disputes Reserve', () => {
      seedDisputeWithOrder();

      disputeService.resolveDispute({ ...baseEvent, status: 'lost' });

      const entries: any[] = db
        .prepare("SELECT * FROM ledger_entries WHERE description LIKE '%Chargeback loss%' OR description LIKE '%Disputes reserve release%' ORDER BY entry_type")
        .all();

      // Should have at least the 5030 debit and 1050 credit pair
      const debit5030 = entries.find(
        (e: any) => e.account_code === '5030' && e.entry_type === 'debit',
      );
      const credit1050 = entries.find(
        (e: any) => e.account_code === '1050' && e.entry_type === 'credit',
      );

      assert.ok(debit5030, 'Expected debit to 5030 Dispute Losses');
      assert.equal(debit5030.amount_cents, 5000);
      assert.ok(credit1050, 'Expected credit to 1050 Disputes Reserve');
      assert.equal(credit1050.amount_cents, 5000);
    });

    it('sets dispute won=0 and resolved_at', () => {
      seedDisputeWithOrder();

      disputeService.resolveDispute({ ...baseEvent, status: 'lost' });

      const dispute: any = db
        .prepare('SELECT won, resolved_at, status FROM payment_disputes WHERE stripe_dispute_id = ?')
        .get(baseEvent.stripe_dispute_id);

      assert.equal(dispute.won, 0);
      assert.ok(dispute.resolved_at, 'resolved_at should be set');
      assert.equal(dispute.status, 'lost');
    });

    it('cancels escrowed order items', () => {
      seedDisputeWithOrder({ itemStatuses: ['escrowed', 'escrowed'] });

      disputeService.resolveDispute({ ...baseEvent, status: 'lost' });

      const items: any[] = db
        .prepare("SELECT payout_status FROM order_items WHERE order_id = 'ord_test_001'")
        .all();

      for (const item of items) {
        assert.equal(item.payout_status, 'cancelled', 'Escrowed items should be cancelled');
      }
    });

    it('cancels pending order items', () => {
      seedDisputeWithOrder({ itemStatuses: ['pending'] });

      disputeService.resolveDispute({ ...baseEvent, status: 'lost' });

      const item: any = db
        .prepare("SELECT payout_status FROM order_items WHERE order_item_id = 'oi_test_001'")
        .get();

      assert.equal(item.payout_status, 'cancelled', 'Pending items should be cancelled');
    });

    it('clawbacks paid order items (creates negative balance adjustment)', () => {
      seedDisputeWithOrder({
        itemStatuses: ['paid'],
        royaltyCents: [3000],
      });

      disputeService.resolveDispute({ ...baseEvent, status: 'lost' });

      const adjustments: any[] = db
        .prepare("SELECT * FROM artist_balance_adjustments WHERE artist_person_id = 'artist_001'")
        .all();

      assert.equal(adjustments.length, 1, 'Should have one balance adjustment');
      assert.equal(adjustments[0].amount_cents, -3000, 'Adjustment should be negative royalty');
      assert.ok(
        adjustments[0].reason.includes('clawback'),
        'Reason should mention clawback',
      );
      assert.ok(
        adjustments[0].stripe_dispute_id,
        'Should reference the stripe dispute id',
      );
    });

    it('triggers payout freeze when paid item clawback makes balance negative', () => {
      seedDisputeWithOrder({
        itemStatuses: ['paid'],
        royaltyCents: [4000],
      });

      // No pending financial_transactions for the artist, so net balance goes negative after clawback
      disputeService.resolveDispute({ ...baseEvent, status: 'lost' });

      const freezes: any[] = db
        .prepare("SELECT * FROM payout_freezes WHERE person_id = 'artist_001' AND status = 'active'")
        .all();

      assert.equal(freezes.length, 1, 'Should create one payout freeze');
      assert.equal(freezes[0].reason, 'dispute_loss');
      assert.ok(freezes[0].amount_cents > 0, 'Freeze amount should be positive');
      assert.ok(
        freezes[0].notes?.includes('negative'),
        'Notes should mention negative balance',
      );
    });

    it('handles missing order gracefully (no crash)', () => {
      // Record dispute without linking to an order — order_id stays 'unknown'
      disputeService.recordDispute(baseEvent);

      // Should not throw
      assert.doesNotThrow(() => {
        disputeService.resolveDispute({ ...baseEvent, status: 'lost' });
      });

      // Dispute should still be marked as lost
      const dispute: any = db
        .prepare('SELECT won, resolved_at FROM payment_disputes WHERE stripe_dispute_id = ?')
        .get(baseEvent.stripe_dispute_id);

      assert.equal(dispute.won, 0);
      assert.ok(dispute.resolved_at);
    });
  });

  // ---------------------------------------------------------------------------
  // Dispute WON tests
  // ---------------------------------------------------------------------------

  describe('dispute won (status=won)', () => {
    it('sets dispute won=1 and resolved_at', () => {
      seedDisputeWithOrder();

      disputeService.resolveDispute({ ...baseEvent, status: 'won' });

      const dispute: any = db
        .prepare('SELECT won, resolved_at, status FROM payment_disputes WHERE stripe_dispute_id = ?')
        .get(baseEvent.stripe_dispute_id);

      assert.equal(dispute.won, 1);
      assert.ok(dispute.resolved_at, 'resolved_at should be set');
      assert.equal(dispute.status, 'won');
    });

    it('posts reserve release to ledger: debit 1050 Disputes Reserve, credit 1000 Cash', () => {
      seedDisputeWithOrder();

      disputeService.resolveDispute({ ...baseEvent, status: 'won' });

      const entries: any[] = db
        .prepare('SELECT * FROM ledger_entries ORDER BY entry_type')
        .all();

      const credit1000 = entries.find(
        (e: any) => e.account_code === '1000' && e.entry_type === 'credit',
      );
      const debit1050 = entries.find(
        (e: any) => e.account_code === '1050' && e.entry_type === 'debit',
      );

      assert.ok(debit1050, 'Expected debit to 1050 Disputes Reserve');
      assert.equal(debit1050.amount_cents, 5000);
      assert.ok(credit1000, 'Expected credit to 1000 Cash');
      assert.equal(credit1000.amount_cents, 5000);
    });

    it('does NOT cancel order items or create clawbacks', () => {
      seedDisputeWithOrder({
        itemStatuses: ['escrowed', 'paid'],
        royaltyCents: [2000, 3000],
      });

      disputeService.resolveDispute({ ...baseEvent, status: 'won' });

      // Order items should remain unchanged
      const items: any[] = db
        .prepare("SELECT payout_status FROM order_items WHERE order_id = 'ord_test_001' ORDER BY order_item_id")
        .all();

      assert.equal(items[0].payout_status, 'escrowed', 'Escrowed item should remain escrowed');
      assert.equal(items[1].payout_status, 'paid', 'Paid item should remain paid');

      // No balance adjustments
      const adjustments: any[] = db
        .prepare('SELECT * FROM artist_balance_adjustments')
        .all();
      assert.equal(adjustments.length, 0, 'No clawback adjustments for won dispute');

      // No payout freezes
      const freezes: any[] = db
        .prepare('SELECT * FROM payout_freezes')
        .all();
      assert.equal(freezes.length, 0, 'No payout freezes for won dispute');
    });
  });
});
