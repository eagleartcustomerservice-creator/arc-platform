/**
 * Payout Monitoring Service Tests
 *
 * Tests payout health monitoring, ledger reconciliation, and financial metrics:
 * - Payout job health tracking
 * - Failed payout detection
 * - Ledger balance verification
 * - Escrowed funds calculation
 * - Payout velocity metrics
 * - Anomaly detection
 */

import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert';
import Database from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import PayoutMonitoringService from '../../dist-app/services/payoutMonitoring.js';

describe('PayoutMonitoringService', () => {
  let db: Database.Database;
  let monitoringService: PayoutMonitoringService;
  let testPersonId: string;
  let testArtistId: string;
  let testEraId: string;
  let testMasterId: string;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    monitoringService = new PayoutMonitoringService(db);

    // Create test person and artist
    testPersonId = 'test-person-' + Date.now();
    testArtistId = 'test-artist-' + Date.now();

    db.prepare(`
      INSERT INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
      VALUES (?, 'collector', ?, ?, datetime('now'), datetime('now'))
    `).run(testPersonId, 'Test Person', 'test@example.com');

    db.prepare(`
      INSERT INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
      VALUES (?, 'artist', ?, ?, datetime('now'), datetime('now'))
    `).run(testArtistId, 'Test Artist', 'artist@example.com');

    // Create test master asset and era for token creation
    testEraId = 'test-era-' + Date.now();
    db.prepare(`
      INSERT INTO eras (era_id, status)
      VALUES (?, 'active')
    `).run(testEraId);

    testMasterId = 'test-master-' + Date.now();
    db.prepare(`
      INSERT INTO master_assets
      (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `).run(testMasterId, 'Test Master', testArtistId, testEraId, 'activated', 'active_circulation', 'hash-' + Date.now());

    // Create cart and checkout session (required FKs for marketplace_orders)
    db.prepare(`
      INSERT INTO carts (cart_id, person_id, created_at, updated_at, expires_at)
      VALUES ('test-cart', ?, datetime('now'), datetime('now'), datetime('now', '+1 day'))
    `).run(testPersonId);

    db.prepare(`
      INSERT INTO checkout_sessions (session_id, cart_id, person_id, status, total_usd, created_at)
      VALUES ('session-1', 'test-cart', ?, 'completed', 100, datetime('now'))
    `).run(testPersonId);
  });

  beforeEach(() => {
    // Clean up test data (respect FK order)
    db.exec('DELETE FROM payout_order_items');
    db.exec('DELETE FROM order_items');
    db.exec('DELETE FROM marketplace_orders');
    db.exec('DELETE FROM tokens');
    db.exec('DELETE FROM payout_jobs');
    db.exec('DELETE FROM ledger_entries');
  });

  describe('Payout Health Metrics', () => {
    it('should return zero metrics when no payouts exist', () => {
      const health = monitoringService.getPayoutHealth();

      assert.strictEqual(health.total_jobs, 0);
      assert.strictEqual(health.pending_jobs, 0);
      assert.strictEqual(health.completed_jobs, 0);
      assert.strictEqual(health.failed_jobs, 0);
      assert.strictEqual(health.total_pending_amount_usd, 0);
      assert.strictEqual(health.failure_rate_percent, 0);
    });

    it('should calculate payout health metrics', () => {
      // Create test payout jobs
      db.prepare(`
        INSERT INTO payout_jobs
        (payout_id, payee_person_id, payee_type, gross_amount_cents, fee_cents, net_amount_cents,
         period_start, period_end, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).run('payout-1', testArtistId, 'artist', 1000, 10, 990, '2026-01-01', '2026-01-31', 'pending');

      db.prepare(`
        INSERT INTO payout_jobs
        (payout_id, payee_person_id, payee_type, gross_amount_cents, fee_cents, net_amount_cents,
         period_start, period_end, status, created_at, processed_at, completed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '-1 day'), datetime('now', '-1 day'), datetime('now', '-1 day'))
      `).run('payout-2', testArtistId, 'artist', 2000, 20, 1980, '2026-01-01', '2026-01-31', 'completed');

      db.prepare(`
        INSERT INTO payout_jobs
        (payout_id, payee_person_id, payee_type, gross_amount_cents, fee_cents, net_amount_cents,
         period_start, period_end, status, failure_reason, created_at, processed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '-2 days'), datetime('now', '-2 days'))
      `).run('payout-3', testArtistId, 'artist', 1500, 15, 1485, '2026-01-01', '2026-01-31', 'failed', 'Insufficient funds');

      const health = monitoringService.getPayoutHealth();

      assert.strictEqual(health.total_jobs, 3);
      assert.strictEqual(health.pending_jobs, 1);
      assert.strictEqual(health.completed_jobs, 1);
      assert.strictEqual(health.failed_jobs, 1);
      assert.strictEqual(health.total_pending_amount_usd, 9.90);
      assert.strictEqual(health.total_completed_amount_usd, 19.80);
      assert.strictEqual(health.total_failed_amount_usd, 14.85);
      assert.strictEqual(Math.round(health.failure_rate_percent), 33);
    });
  });

  describe('Failed Payout Detection', () => {
    it('should return failed payouts requiring attention', () => {
      db.prepare(`
        INSERT INTO payout_jobs
        (payout_id, payee_person_id, payee_type, gross_amount_cents, fee_cents, net_amount_cents,
         period_start, period_end, status, failure_reason, failure_code, retry_count,
         created_at, processed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '-1 hour'), datetime('now', '-1 hour'))
      `).run('failed-1', testArtistId, 'artist', 1000, 10, 990, '2026-01-01', '2026-01-31',
        'failed', 'Insufficient funds', 'insufficient_funds', 1);

      const failedPayouts = monitoringService.getFailedPayouts(3);

      assert.strictEqual(failedPayouts.length, 1);
      assert.strictEqual(failedPayouts[0].payout_id, 'failed-1');
      assert.strictEqual(failedPayouts[0].payee_name, 'Test Artist');
      assert.strictEqual(failedPayouts[0].net_amount_usd, 9.90);
      assert.strictEqual(failedPayouts[0].failure_reason, 'Insufficient funds');
      assert.strictEqual(failedPayouts[0].retry_count, 1);
    });

    it('should exclude failed payouts exceeding max retries', () => {
      db.prepare(`
        INSERT INTO payout_jobs
        (payout_id, payee_person_id, payee_type, gross_amount_cents, fee_cents, net_amount_cents,
         period_start, period_end, status, retry_count, created_at, processed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `).run('failed-2', testArtistId, 'artist', 1000, 10, 990, '2026-01-01', '2026-01-31',
        'failed', 5);

      const failedPayouts = monitoringService.getFailedPayouts(3);

      assert.strictEqual(failedPayouts.length, 0);
    });
  });

  describe('Ledger Reconciliation', () => {
    it('should verify balanced ledger', () => {
      // Create balanced ledger entries
      const txId = 'tx-' + Date.now();

      db.prepare(`
        INSERT INTO ledger_entries
        (entry_id, transaction_id, account_code, account_name, entry_type, amount_cents, posted_at, description)
        VALUES (?, ?, ?, (SELECT account_name FROM chart_of_accounts WHERE account_code = ?), ?, ?, datetime('now'), ?)
      `).run('entry-1', txId, '1010', '1010', 'debit', 1000, 'Test debit');

      db.prepare(`
        INSERT INTO ledger_entries
        (entry_id, transaction_id, account_code, account_name, entry_type, amount_cents, posted_at, description)
        VALUES (?, ?, ?, (SELECT account_name FROM chart_of_accounts WHERE account_code = ?), ?, ?, datetime('now'), ?)
      `).run('entry-2', txId, '2010', '2010', 'credit', 1000, 'Test credit');

      const reconciliation = monitoringService.getLedgerReconciliation();

      assert.strictEqual(reconciliation.total_debits_usd, 10);
      assert.strictEqual(reconciliation.total_credits_usd, 10);
      assert.strictEqual(reconciliation.balance_usd, 0);
      assert.strictEqual(reconciliation.is_balanced, true);
      assert.strictEqual(reconciliation.entry_count, 2);
    });

    it('should detect imbalanced ledger', () => {
      // Create imbalanced ledger
      db.prepare(`
        INSERT INTO ledger_entries
        (entry_id, transaction_id, account_code, account_name, entry_type, amount_cents, posted_at, description)
        VALUES (?, ?, ?, (SELECT account_name FROM chart_of_accounts WHERE account_code = ?), ?, ?, datetime('now'), ?)
      `).run('entry-3', 'tx-2', '1010', '1010', 'debit', 1000, 'Test debit');

      db.prepare(`
        INSERT INTO ledger_entries
        (entry_id, transaction_id, account_code, account_name, entry_type, amount_cents, posted_at, description)
        VALUES (?, ?, ?, (SELECT account_name FROM chart_of_accounts WHERE account_code = ?), ?, ?, datetime('now'), ?)
      `).run('entry-4', 'tx-2', '2010', '2010', 'credit', 800, 'Test credit');

      const reconciliation = monitoringService.getLedgerReconciliation();

      assert.strictEqual(reconciliation.balance_usd, 2); // $2 imbalance
      assert.strictEqual(reconciliation.is_balanced, false);
    });
  });

  describe('Escrowed Funds Tracking', () => {
    it('should calculate escrowed funds by artist', () => {
      // Create test order and order items
      const orderId = 'order-' + Date.now();
      const tokenId = 'token-' + Date.now();

      db.prepare(`
        INSERT INTO marketplace_orders
        (order_id, checkout_session_id, buyer_person_id, order_number, status, total_usd, items_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(orderId, 'session-1', testPersonId, 'ORDER-001', 'confirmed', 100, '[]');

      db.prepare(`
        INSERT INTO tokens (token_id, master_id, edition_type, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
      `).run(tokenId, testMasterId, 'limited', 'minted');

      db.prepare(`
        INSERT INTO order_items
        (order_item_id, order_id, token_id, artist_person_id, price_cents,
         platform_fee_cents, artist_royalty_cents, payout_status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '-5 days'), datetime('now'))
      `).run('item-1', orderId, tokenId, testArtistId, 10000, 1000, 1500, 'escrowed');

      const escrowedFunds = monitoringService.getEscrowedFunds();

      assert.strictEqual(escrowedFunds.length, 1);
      assert.strictEqual(escrowedFunds[0].artist_name, 'Test Artist');
      assert.strictEqual(escrowedFunds[0].escrowed_amount_usd, 15);
      assert.strictEqual(escrowedFunds[0].pending_item_count, 1);
    });
  });

  describe('Payout Eligibility', () => {
    it('should identify eligible artists', () => {
      const orderId = 'order-' + Date.now();
      const tokenId = 'token-' + Date.now();

      db.prepare(`
        INSERT INTO marketplace_orders
        (order_id, checkout_session_id, buyer_person_id, order_number, status, total_usd, items_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(orderId, 'session-1', testPersonId, 'ORDER-001', 'confirmed', 100, '[]');

      db.prepare(`
        INSERT INTO tokens (token_id, master_id, edition_type, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
      `).run(tokenId, testMasterId, 'limited', 'minted');

      db.prepare(`
        INSERT INTO order_items
        (order_item_id, order_id, token_id, artist_person_id, price_cents,
         platform_fee_cents, artist_royalty_cents, payout_status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `).run('item-1', orderId, tokenId, testArtistId, 10000, 1000, 1500, 'escrowed');

      const eligibility = monitoringService.getPayoutEligibility(10);

      assert.ok(eligibility.length > 0);
      assert.strictEqual(eligibility[0].artist_name, 'Test Artist');
      assert.strictEqual(eligibility[0].pending_royalties_usd, 15);
      assert.strictEqual(eligibility[0].is_eligible, true);
    });

    it('should exclude ineligible artists below threshold', () => {
      const orderId = 'order-' + Date.now();
      const tokenId = 'token-' + Date.now();

      db.prepare(`
        INSERT INTO marketplace_orders
        (order_id, checkout_session_id, buyer_person_id, order_number, status, total_usd, items_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(orderId, 'session-1', testPersonId, 'ORDER-001', 'confirmed', 100, '[]');

      db.prepare(`
        INSERT INTO tokens (token_id, master_id, edition_type, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
      `).run(tokenId, testMasterId, 'limited', 'minted');

      db.prepare(`
        INSERT INTO order_items
        (order_item_id, order_id, token_id, artist_person_id, price_cents,
         platform_fee_cents, artist_royalty_cents, payout_status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `).run('item-1', orderId, tokenId, testArtistId, 10000, 1000, 500, 'escrowed');

      const eligibility = monitoringService.getPayoutEligibility(10);

      assert.ok(eligibility.length > 0);
      assert.strictEqual(eligibility[0].pending_royalties_usd, 5);
      assert.strictEqual(eligibility[0].is_eligible, false);
    });
  });

  describe('Financial Health Summary', () => {
    it('should provide comprehensive financial health', () => {
      const summary = monitoringService.getFinancialHealthSummary();

      assert.ok('ledger_balanced' in summary);
      assert.ok('total_escrowed_usd' in summary);
      assert.ok('artists_awaiting_payout' in summary);
      assert.ok('failed_payouts_requiring_attention' in summary);
      assert.ok('payout_failure_rate_percent' in summary);
    });
  });

  describe('Anomaly Detection', () => {
    it('should detect high failure rate anomaly', () => {
      // Create multiple failed payouts
      for (let i = 0; i < 5; i++) {
        db.prepare(`
          INSERT INTO payout_jobs
          (payout_id, payee_person_id, payee_type, gross_amount_cents, fee_cents, net_amount_cents,
           period_start, period_end, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `).run(`payout-fail-${i}`, testArtistId, 'artist', 1000, 10, 990,
          '2026-01-01', '2026-01-31', 'failed');
      }

      // Create one successful payout
      db.prepare(`
        INSERT INTO payout_jobs
        (payout_id, payee_person_id, payee_type, gross_amount_cents, fee_cents, net_amount_cents,
         period_start, period_end, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).run('payout-success', testArtistId, 'artist', 1000, 10, 990,
        '2026-01-01', '2026-01-31', 'completed');

      const anomalies = monitoringService.getPayoutAnomalies();

      const highFailureRate = anomalies.find(a => a.type === 'high_failure_rate');
      assert.ok(highFailureRate);
      assert.strictEqual(highFailureRate.severity, 'critical');
    });

    it('should detect ledger imbalance anomaly', () => {
      // Create imbalanced ledger
      db.prepare(`
        INSERT INTO ledger_entries
        (entry_id, transaction_id, account_code, account_name, entry_type, amount_cents, posted_at, description)
        VALUES (?, ?, ?, (SELECT account_name FROM chart_of_accounts WHERE account_code = ?), ?, ?, datetime('now'), ?)
      `).run('entry-1', 'tx-1', '1010', '1010', 'debit', 1000, 'Test debit');

      db.prepare(`
        INSERT INTO ledger_entries
        (entry_id, transaction_id, account_code, account_name, entry_type, amount_cents, posted_at, description)
        VALUES (?, ?, ?, (SELECT account_name FROM chart_of_accounts WHERE account_code = ?), ?, ?, datetime('now'), ?)
      `).run('entry-2', 'tx-1', '2010', '2010', 'credit', 500, 'Test credit');

      const anomalies = monitoringService.getPayoutAnomalies();

      const ledgerImbalance = anomalies.find(a => a.type === 'ledger_imbalance');
      assert.ok(ledgerImbalance);
      assert.strictEqual(ledgerImbalance.severity, 'critical');
    });

    it('should return no anomalies when healthy', () => {
      // Create balanced ledger
      db.prepare(`
        INSERT INTO ledger_entries
        (entry_id, transaction_id, account_code, account_name, entry_type, amount_cents, posted_at, description)
        VALUES (?, ?, ?, (SELECT account_name FROM chart_of_accounts WHERE account_code = ?), ?, ?, datetime('now'), ?)
      `).run('entry-1', 'tx-1', '1010', '1010', 'debit', 1000, 'Test debit');

      db.prepare(`
        INSERT INTO ledger_entries
        (entry_id, transaction_id, account_code, account_name, entry_type, amount_cents, posted_at, description)
        VALUES (?, ?, ?, (SELECT account_name FROM chart_of_accounts WHERE account_code = ?), ?, ?, datetime('now'), ?)
      `).run('entry-2', 'tx-1', '2010', '2010', 'credit', 1000, 'Test credit');

      // Create successful payout
      db.prepare(`
        INSERT INTO payout_jobs
        (payout_id, payee_person_id, payee_type, gross_amount_cents, fee_cents, net_amount_cents,
         period_start, period_end, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).run('payout-1', testArtistId, 'artist', 1000, 10, 990,
        '2026-01-01', '2026-01-31', 'completed');

      const anomalies = monitoringService.getPayoutAnomalies();

      assert.strictEqual(anomalies.length, 0);
    });
  });
});
