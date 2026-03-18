import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import Database from 'better-sqlite3';
import { LedgerService } from '../../dist-app/services/ledger.js';

/**
 * Ledger Service Tests
 *
 * Critical tests for double-entry bookkeeping system:
 * 1. Double-entry invariant (debits = credits)
 * 2. Account balance calculations
 * 3. Idempotent transaction posting
 * 4. Payment flow accuracy
 * 5. Transaction retrieval + metadata parsing
 * 6. Unbalanced transaction detection
 * 7. All-balances view
 */

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

describe('LedgerService', () => {
  let db: Database.Database;
  let ledger: LedgerService;

  beforeEach(() => {
    // Create in-memory database for testing
    db = new Database(':memory:');

    // Create schema matching actual implementation
    db.exec(`
      CREATE TABLE chart_of_accounts (
        account_code TEXT PRIMARY KEY,
        account_name TEXT NOT NULL,
        account_type TEXT NOT NULL
      );

      CREATE TABLE ledger_entries (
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
        posted_by TEXT DEFAULT 'system',
        description TEXT,
        metadata TEXT
      );

      -- Views required by getAllBalances and getUnbalancedTransactions
      CREATE VIEW v_account_balances AS
      SELECT
        coa.account_code,
        coa.account_name,
        COALESCE(
          SUM(CASE WHEN le.entry_type = 'debit' THEN le.amount_cents ELSE -le.amount_cents END),
          0
        ) AS balance_cents
      FROM chart_of_accounts coa
      LEFT JOIN ledger_entries le ON coa.account_code = le.account_code
      GROUP BY coa.account_code, coa.account_name;

      CREATE VIEW v_unbalanced_transactions AS
      SELECT
        transaction_id,
        SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE 0 END) AS total_debits,
        SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE 0 END) AS total_credits
      FROM ledger_entries
      GROUP BY transaction_id
      HAVING total_debits != total_credits;

      -- Seed chart of accounts (using TEXT codes like actual implementation)
      INSERT INTO chart_of_accounts VALUES
        ('1000', 'Cash', 'asset'),
        ('1030', 'Artist Royalty Escrow', 'asset'),
        ('1040', 'Platform Fee Escrow', 'asset'),
        ('2000', 'Artist Payables', 'liability'),
        ('2010', 'Fulfillment Payables', 'liability'),
        ('4000', 'Sales Revenue', 'revenue'),
        ('4010', 'Platform Fee Revenue', 'revenue'),
        ('5000', 'Stripe Fees', 'expense'),
        ('5010', 'Fulfillment Costs', 'expense'),
        ('5020', 'Refund Expense', 'expense');
    `);

    ledger = new LedgerService(db, silentLogger);
  });

  afterEach(() => {
    db.close();
  });

  describe('Double-Entry Invariant', () => {
    it('should maintain debits = credits for every transaction', () => {
      const txnId = ledger.postTransaction([
        { account_code: '1000', entry_type: 'debit', amount_cents: 10000, description: 'Cash in' },
        { account_code: '4000', entry_type: 'credit', amount_cents: 10000, description: 'Revenue' }
      ], {}, {});

      const totals: any = db.prepare(`
        SELECT
          SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE 0 END) as total_debits,
          SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE 0 END) as total_credits
        FROM ledger_entries
        WHERE transaction_id = ?
      `).get(txnId);

      assert.strictEqual(totals.total_debits, totals.total_credits, 'Debits must equal credits');
    });

    it('should maintain invariant across multiple transactions', () => {
      ledger.postTransaction([
        { account_code: '1000', entry_type: 'debit', amount_cents: 10000 },
        { account_code: '4000', entry_type: 'credit', amount_cents: 10000 }
      ], {}, {});

      ledger.postTransaction([
        { account_code: '5000', entry_type: 'debit', amount_cents: 500 },
        { account_code: '1000', entry_type: 'credit', amount_cents: 500 }
      ], {}, {});

      const totals: any = db.prepare(`
        SELECT
          SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE 0 END) as total_debits,
          SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE 0 END) as total_credits
        FROM ledger_entries
      `).get();

      assert.strictEqual(totals.total_debits, totals.total_credits, 'Total debits must equal total credits');
    });

    it('should throw when entries are not balanced', () => {
      assert.throws(
        () => ledger.postTransaction([
          { account_code: '1000', entry_type: 'debit', amount_cents: 10000 },
          { account_code: '4000', entry_type: 'credit', amount_cents: 5000 }
        ], {}, {}),
        /Transaction not balanced/,
      );
    });

    it('should throw when entries list is empty', () => {
      assert.throws(
        () => ledger.postTransaction([], {}, {}),
        /Transaction must have at least one entry/,
      );
    });
  });

  describe('Account Balance Calculations', () => {
    it('should calculate asset account balance correctly (debits - credits)', () => {
      ledger.postTransaction([
        { account_code: '1000', entry_type: 'debit', amount_cents: 10000 },
        { account_code: '4000', entry_type: 'credit', amount_cents: 10000 }
      ], {}, {});

      ledger.postTransaction([
        { account_code: '5000', entry_type: 'debit', amount_cents: 500 },
        { account_code: '1000', entry_type: 'credit', amount_cents: 500 }
      ], {}, {});

      const balance = ledger.getAccountBalance('1000');
      assert.strictEqual(balance, 9500, 'Cash balance should be $95.00');
    });

    it('should calculate revenue account balance correctly', () => {
      ledger.postTransaction([
        { account_code: '1000', entry_type: 'debit', amount_cents: 10000 },
        { account_code: '4000', entry_type: 'credit', amount_cents: 10000 }
      ], {}, {});

      ledger.postTransaction([
        { account_code: '1000', entry_type: 'debit', amount_cents: 5000 },
        { account_code: '4000', entry_type: 'credit', amount_cents: 5000 }
      ], {}, {});

      const balance = ledger.getAccountBalance('4000');
      assert.strictEqual(balance, -15000, 'Revenue balance should be -$150.00 (150 revenue)');
    });
  });

  describe('Idempotent Transaction Posting', () => {
    it('should not post duplicate transactions with same transaction_id', () => {
      const transactionId = 'txn_123';

      ledger.postTransaction([
        { account_code: '1000', entry_type: 'debit', amount_cents: 10000 },
        { account_code: '4000', entry_type: 'credit', amount_cents: 10000 }
      ], {}, { transaction_id: transactionId });

      ledger.postTransaction([
        { account_code: '1000', entry_type: 'debit', amount_cents: 10000 },
        { account_code: '4000', entry_type: 'credit', amount_cents: 10000 }
      ], {}, { transaction_id: transactionId });

      const count: any = db.prepare(`
        SELECT COUNT(*) as count
        FROM ledger_entries
        WHERE transaction_id = ?
      `).get(transactionId);

      assert.strictEqual(count.count, 2, 'Should not create duplicate entries');
    });
  });

  describe('Payment Flow Accuracy', () => {
    it('should accurately record payment received', () => {
      const orderId = 'order_123';
      const paymentIntentId = 'pi_123';
      const amountCents = 11500;

      ledger.postPaymentReceived(orderId, paymentIntentId, amountCents);

      const cashBalance = ledger.getAccountBalance('1000');
      assert.strictEqual(cashBalance, amountCents);

      const revenueBalance = ledger.getAccountBalance('4000');
      assert.strictEqual(revenueBalance, -amountCents);
    });

    it('should accurately record Stripe fees', () => {
      const feeCents = 364;

      ledger.postStripeFees('order_123', 'ch_123', feeCents);

      const expense = ledger.getAccountBalance('5000');
      assert.strictEqual(expense, feeCents);

      const cash = ledger.getAccountBalance('1000');
      assert.strictEqual(cash, -feeCents);
    });

    it('should accurately record platform fee', () => {
      const feeCents = 1150;

      ledger.postPlatformFee('order_123', feeCents);

      const escrow = ledger.getAccountBalance('1040');
      assert.strictEqual(escrow, feeCents);

      const revenue = ledger.getAccountBalance('4010');
      assert.strictEqual(revenue, -feeCents);
    });

    it('should accurately record artist royalty', () => {
      const royaltyCents = 1150;

      ledger.postArtistRoyalty('order_123', 'item_123', royaltyCents);

      const escrow = ledger.getAccountBalance('1030');
      assert.strictEqual(escrow, royaltyCents);

      const payable = ledger.getAccountBalance('2000');
      assert.strictEqual(payable, -royaltyCents);
    });
  });

  describe('Refund Flow', () => {
    it('should record refund correctly', () => {
      const orderId = 'order_refund';
      const refundAmount = 11500;

      ledger.postRefund(orderId, refundAmount, 'refund_123');

      const cash = ledger.getAccountBalance('1000');
      assert.strictEqual(cash, -refundAmount * 2);

      const revenue = ledger.getAccountBalance('4000');
      assert.strictEqual(revenue, refundAmount);

      const expense = ledger.getAccountBalance('5020');
      assert.strictEqual(expense, refundAmount);
    });
  });

  describe('Payout Flow', () => {
    it('should record payout execution correctly', () => {
      const payoutId = 'payout_123';
      const artistId = 'artist_123';
      const amountCents = 5000;

      ledger.postArtistRoyalty('order_123', 'item_123', amountCents);
      ledger.postPayoutExecution(payoutId, artistId, amountCents);

      const cash = ledger.getAccountBalance('1000');
      assert.strictEqual(cash, -amountCents);

      const payable = ledger.getAccountBalance('2000');
      assert.strictEqual(payable, 0);
    });
  });

  describe('Balance Sheet Integrity', () => {
    it('should maintain all entries balanced after complex flow', () => {
      ledger.postPaymentReceived('order_123', 'pi_123', 11500);
      ledger.postStripeFees('order_123', 'ch_123', 364);
      ledger.postPlatformFee('order_123', 1150);
      ledger.postArtistRoyalty('order_123', 'item_123', 1150);

      const totals: any = db.prepare(`
        SELECT
          SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE 0 END) as total_debits,
          SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE 0 END) as total_credits
        FROM ledger_entries
      `).get();

      assert.strictEqual(totals.total_debits, totals.total_credits, 'All entries must remain balanced');
    });
  });

  // ─── NEW: getTransaction ──────────────────────────────────────────

  describe('getTransaction', () => {
    it('should retrieve all entries for a transaction_id', () => {
      const txnId = ledger.postTransaction([
        { account_code: '1000', entry_type: 'debit', amount_cents: 7500, description: 'Cash in' },
        { account_code: '4000', entry_type: 'credit', amount_cents: 7500, description: 'Revenue' }
      ], { order_id: 'ord-gt-1' }, {});

      const entries = ledger.getTransaction(txnId);
      assert.strictEqual(entries.length, 2, 'should have 2 entries');

      const debit = entries.find((e: any) => e.entry_type === 'debit');
      const credit = entries.find((e: any) => e.entry_type === 'credit');
      assert.ok(debit, 'should have debit entry');
      assert.ok(credit, 'should have credit entry');
      assert.strictEqual(debit!.account_code, '1000');
      assert.strictEqual(credit!.account_code, '4000');
      assert.strictEqual(debit!.amount_cents, 7500);
    });

    it('should parse metadata JSON in returned entries', () => {
      const txnId = ledger.postTransaction([
        { account_code: '1000', entry_type: 'debit', amount_cents: 1000 },
        { account_code: '4000', entry_type: 'credit', amount_cents: 1000 }
      ], {}, { metadata: { event_type: 'order.paid', source: 'stripe' } });

      const entries = ledger.getTransaction(txnId);
      assert.ok(entries.length > 0);
      assert.strictEqual(entries[0].metadata.event_type, 'order.paid');
      assert.strictEqual(entries[0].metadata.source, 'stripe');
    });

    it('should return empty array for non-existent transaction_id', () => {
      const entries = ledger.getTransaction('txn_nonexistent_999');
      assert.strictEqual(entries.length, 0);
    });

    it('should preserve order_id and stripe refs in entries', () => {
      const txnId = ledger.postPaymentReceived('ord-ref-1', 'pi_ref_1', 5000);
      const entries = ledger.getTransaction(txnId);

      assert.ok(entries.length > 0);
      assert.strictEqual(entries[0].order_id, 'ord-ref-1');
      assert.strictEqual(entries[0].stripe_payment_intent_id, 'pi_ref_1');
    });
  });

  // ─── NEW: getAllBalances ───────────────────────────────────────────

  describe('getAllBalances', () => {
    it('should return balances for all accounts with zero initial', () => {
      const balances = ledger.getAllBalances();

      assert.ok(balances.length > 0, 'should have balances');
      // All balances should be 0 before any transactions
      for (const b of balances) {
        assert.strictEqual(b.balance_cents, 0,
          `${b.account_code} should be 0 initially, got ${b.balance_cents}`);
      }
    });

    it('should reflect posted transactions in all balances', () => {
      ledger.postPaymentReceived('ord-ab-1', 'pi-ab-1', 10000);
      ledger.postStripeFees('ord-ab-1', 'ch-ab-1', 300);

      const balances = ledger.getAllBalances();

      const cash = balances.find((b: any) => b.account_code === '1000');
      assert.ok(cash, 'should have Cash balance');
      assert.strictEqual(cash!.balance_cents, 9700, 'Cash = 10000 - 300');

      const revenue = balances.find((b: any) => b.account_code === '4000');
      assert.ok(revenue, 'should have Revenue balance');
      assert.strictEqual(revenue!.balance_cents, -10000, 'Revenue = -10000');

      const stripeFees = balances.find((b: any) => b.account_code === '5000');
      assert.ok(stripeFees, 'should have Stripe Fees balance');
      assert.strictEqual(stripeFees!.balance_cents, 300, 'Stripe Fees = 300');
    });

    it('should return balances sorted by account_code', () => {
      const balances = ledger.getAllBalances();
      for (let i = 1; i < balances.length; i++) {
        assert.ok(balances[i].account_code >= balances[i - 1].account_code,
          'balances should be sorted by account_code');
      }
    });
  });

  // ─── NEW: getUnbalancedTransactions ───────────────────────────────

  describe('getUnbalancedTransactions', () => {
    it('should return empty when all transactions are balanced', () => {
      ledger.postPaymentReceived('ord-ub-1', 'pi-ub-1', 5000);
      ledger.postStripeFees('ord-ub-1', 'ch-ub-1', 150);
      ledger.postPlatformFee('ord-ub-1', 500);

      const unbalanced = ledger.getUnbalancedTransactions();
      assert.strictEqual(unbalanced.length, 0, 'should have no unbalanced transactions');
    });

    it('should detect manually inserted unbalanced entries', () => {
      // Directly insert an unbalanced transaction (bypassing service validation)
      db.prepare(`
        INSERT INTO ledger_entries (entry_id, transaction_id, entry_type, account_code, account_name, amount_cents)
        VALUES ('e1', 'txn_bad', 'debit', '1000', 'Cash', 1000)
      `).run();
      db.prepare(`
        INSERT INTO ledger_entries (entry_id, transaction_id, entry_type, account_code, account_name, amount_cents)
        VALUES ('e2', 'txn_bad', 'credit', '4000', 'Sales Revenue', 500)
      `).run();

      const unbalanced = ledger.getUnbalancedTransactions();
      assert.ok(unbalanced.length > 0, 'should detect the unbalanced transaction');
      const bad = unbalanced.find((u: any) => u.transaction_id === 'txn_bad');
      assert.ok(bad, 'should find txn_bad');
      assert.strictEqual(bad.total_debits, 1000);
      assert.strictEqual(bad.total_credits, 500);
    });
  });

  // ─── NEW: Edge cases and validation ───────────────────────────────

  describe('Validation Edge Cases', () => {
    it('should throw for invalid account code', () => {
      assert.throws(
        () => ledger.postTransaction([
          { account_code: '9999', entry_type: 'debit', amount_cents: 1000 },
          { account_code: '4000', entry_type: 'credit', amount_cents: 1000 }
        ], {}, {}),
        /Invalid account code: 9999/,
      );
    });

    it('should allow custom posted_by', () => {
      const txnId = ledger.postTransaction([
        { account_code: '1000', entry_type: 'debit', amount_cents: 1000 },
        { account_code: '4000', entry_type: 'credit', amount_cents: 1000 }
      ], {}, { posted_by: 'admin_user' });

      const entries: any[] = db.prepare('SELECT posted_by FROM ledger_entries WHERE transaction_id = ?').all(txnId);
      for (const e of entries) {
        assert.strictEqual(e.posted_by, 'admin_user');
      }
    });
  });
});
