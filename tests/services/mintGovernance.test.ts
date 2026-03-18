/**
 * Mint Governance Tests
 *
 * Verifies rate limiting, cost tracking, gas estimation, stats aggregation,
 * and daily reporting for blockchain mint operations.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  checkMintAllowed,
  recordMintAttempt,
  recordMintResult,
  estimateGasCostUSD,
  getMintStats,
  getDailyMintReport,
  MINT_DAILY_CAP,
} from '../../dist-app/services/mintGovernance.js';

let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
});

// ============================================================================
// checkMintAllowed
// ============================================================================

describe('Mint Governance — checkMintAllowed', () => {
  it('returns true when user is under the daily cap', () => {
    const personId = `person-mint-${randomUUID().slice(0, 8)}`;

    const result = checkMintAllowed(db, personId);

    assert.equal(result.allowed, true, 'should be allowed');
    assert.equal(result.remaining, MINT_DAILY_CAP, 'remaining should equal full cap');
    assert.equal(result.daily_count, 0, 'daily_count should be 0');
    assert.equal(result.daily_cap, MINT_DAILY_CAP, 'daily_cap should match constant');
    assert.equal(result.reason, undefined, 'no reason when allowed');
  });

  it('returns false when daily cap is reached', () => {
    const personId = `person-capped-${randomUUID().slice(0, 8)}`;
    const today = new Date().toISOString().split('T')[0];

    // Seed a rate limit row at the cap
    db.prepare(
      'INSERT INTO mint_rate_limits (person_id, daily_mint_count, daily_reset_at, lifetime_mint_count) VALUES (?, ?, ?, ?)'
    ).run(personId, MINT_DAILY_CAP, today, MINT_DAILY_CAP);

    const result = checkMintAllowed(db, personId);

    assert.equal(result.allowed, false, 'should be denied');
    assert.equal(result.remaining, 0, 'remaining should be 0');
    assert.equal(result.daily_count, MINT_DAILY_CAP, 'daily_count should equal cap');
    assert.ok(result.reason, 'should include a reason');
    assert.ok(result.reason!.includes(String(MINT_DAILY_CAP)), 'reason should mention the cap');
  });

  it('resets daily counter after midnight (stale daily_reset_at)', () => {
    const personId = `person-reset-${randomUUID().slice(0, 8)}`;

    // Seed a row with yesterday's date and a maxed-out count
    db.prepare(
      'INSERT INTO mint_rate_limits (person_id, daily_mint_count, daily_reset_at, lifetime_mint_count) VALUES (?, ?, ?, ?)'
    ).run(personId, MINT_DAILY_CAP, '2020-01-01', MINT_DAILY_CAP);

    const result = checkMintAllowed(db, personId);

    assert.equal(result.allowed, true, 'should be allowed after reset');
    assert.equal(result.daily_count, 0, 'daily_count should be reset to 0');
    assert.equal(result.remaining, MINT_DAILY_CAP, 'remaining should equal full cap');

    // Verify the DB was updated
    const row: any = db.prepare(
      'SELECT daily_mint_count, daily_reset_at FROM mint_rate_limits WHERE person_id = ?'
    ).get(personId);
    assert.equal(row.daily_mint_count, 0, 'DB count should be reset');
    assert.notEqual(row.daily_reset_at, '2020-01-01', 'daily_reset_at should be updated');
  });
});

// ============================================================================
// recordMintAttempt
// ============================================================================

describe('Mint Governance — recordMintAttempt', () => {
  it('creates a pending mint_operations record and increments counter', () => {
    const personId = `person-attempt-${randomUUID().slice(0, 8)}`;
    const tokenId = `tok-${randomUUID().slice(0, 8)}`;
    const masterId = `master-${randomUUID().slice(0, 8)}`;

    const mintId = recordMintAttempt(db, {
      tokenId,
      masterId,
      requestedBy: personId,
    });

    assert.ok(mintId, 'should return a mintId');
    assert.ok(mintId.startsWith('mint_'), `mintId should start with "mint_", got: ${mintId}`);

    // Verify mint_operations row
    const op: any = db.prepare('SELECT * FROM mint_operations WHERE mint_id = ?').get(mintId);
    assert.ok(op, 'mint_operations row should exist');
    assert.equal(op.token_id, tokenId);
    assert.equal(op.master_id, masterId);
    assert.equal(op.requested_by, personId);
    assert.equal(op.status, 'pending');
    assert.ok(op.created_at, 'created_at should be set');

    // Verify rate limit counter incremented
    const rl: any = db.prepare('SELECT * FROM mint_rate_limits WHERE person_id = ?').get(personId);
    assert.ok(rl, 'mint_rate_limits row should exist');
    assert.equal(rl.daily_mint_count, 1, 'daily_mint_count should be 1');
    assert.equal(rl.lifetime_mint_count, 1, 'lifetime_mint_count should be 1');
  });
});

// ============================================================================
// recordMintResult
// ============================================================================

describe('Mint Governance — recordMintResult', () => {
  it('updates a pending mint with confirmed status and gas data', () => {
    const personId = `person-confirm-${randomUUID().slice(0, 8)}`;

    const mintId = recordMintAttempt(db, { requestedBy: personId });

    recordMintResult(db, mintId, {
      txHash: '0xabc123def456',
      gasUsedWei: '21000',
      gasPriceGwei: '30',
      estimatedCostUsd: 1.26,
      status: 'confirmed',
    });

    const op: any = db.prepare('SELECT * FROM mint_operations WHERE mint_id = ?').get(mintId);
    assert.equal(op.status, 'confirmed');
    assert.equal(op.tx_hash, '0xabc123def456');
    assert.equal(op.gas_used_wei, '21000');
    assert.equal(op.gas_price_gwei, '30');
    assert.equal(op.estimated_cost_usd, 1.26);
    assert.ok(op.confirmed_at, 'confirmed_at should be set for confirmed status');
    assert.equal(op.error_message, null, 'error_message should be null on success');
  });

  it('updates a pending mint with failed status and error message', () => {
    const personId = `person-fail-${randomUUID().slice(0, 8)}`;

    const mintId = recordMintAttempt(db, { requestedBy: personId });

    recordMintResult(db, mintId, {
      status: 'failed',
      errorMessage: 'Insufficient gas',
    });

    const op: any = db.prepare('SELECT * FROM mint_operations WHERE mint_id = ?').get(mintId);
    assert.equal(op.status, 'failed');
    assert.equal(op.error_message, 'Insufficient gas');
    assert.equal(op.confirmed_at, null, 'confirmed_at should be null for failed status');
  });
});

// ============================================================================
// estimateGasCostUSD
// ============================================================================

describe('Mint Governance — estimateGasCostUSD', () => {
  it('calculates gas cost in USD correctly', () => {
    // gasUsed=21000, gasPriceGwei=30, ethPriceUSD=2000
    // Expected: 21000 * 30 / 1e9 * 2000 = 1.26
    const result = estimateGasCostUSD(21000, 30, 2000);
    assert.equal(result, 1.26, 'should equal 1.26 USD');
  });

  it('returns 0 when gas used is 0', () => {
    const result = estimateGasCostUSD(0, 30, 2000);
    assert.equal(result, 0, 'should be 0 when no gas used');
  });

  it('handles high gas scenarios', () => {
    // gasUsed=500000, gasPriceGwei=100, ethPriceUSD=3000
    // Expected: 500000 * 100 / 1e9 * 3000 = 0.15
    const result = estimateGasCostUSD(500000, 100, 3000);
    assert.equal(result, 150, 'should equal 150 USD');
  });
});

// ============================================================================
// getMintStats
// ============================================================================

describe('Mint Governance — getMintStats', () => {
  it('returns correct aggregate stats', () => {
    // Create a fresh DB for isolated stats
    const freshDb = migrate();
    const personId = `person-stats-${randomUUID().slice(0, 8)}`;

    // Insert several mint operations with different statuses and costs
    const mint1 = recordMintAttempt(freshDb, { requestedBy: personId });
    recordMintResult(freshDb, mint1, {
      status: 'confirmed',
      estimatedCostUsd: 1.50,
    });

    const mint2 = recordMintAttempt(freshDb, { requestedBy: personId });
    recordMintResult(freshDb, mint2, {
      status: 'confirmed',
      estimatedCostUsd: 2.00,
    });

    const mint3 = recordMintAttempt(freshDb, { requestedBy: personId });
    recordMintResult(freshDb, mint3, {
      status: 'failed',
      errorMessage: 'Reverted',
    });

    const stats = getMintStats(freshDb, 30);

    assert.equal(stats.period_days, 30, 'period should be 30 days');
    assert.equal(stats.total_mints, 3, 'should have 3 total mints');
    assert.equal(stats.failed_count, 1, 'should have 1 failure');
    assert.equal(stats.total_gas_usd, 3.5, 'total gas USD should be 1.50 + 2.00 = 3.50');
    assert.ok(stats.avg_gas_per_mint > 0, 'avg gas per mint should be positive');
  });
});

// ============================================================================
// getDailyMintReport
// ============================================================================

describe('Mint Governance — getDailyMintReport', () => {
  it('returns per-user daily mint counts', () => {
    const freshDb = migrate();
    const today = new Date().toISOString().split('T')[0];

    // Seed multiple users with different counts
    freshDb.prepare(
      'INSERT INTO mint_rate_limits (person_id, daily_mint_count, daily_reset_at, lifetime_mint_count) VALUES (?, ?, ?, ?)'
    ).run('user-report-a', 10, today, 100);
    freshDb.prepare(
      'INSERT INTO mint_rate_limits (person_id, daily_mint_count, daily_reset_at, lifetime_mint_count) VALUES (?, ?, ?, ?)'
    ).run('user-report-b', 5, today, 50);
    freshDb.prepare(
      'INSERT INTO mint_rate_limits (person_id, daily_mint_count, daily_reset_at, lifetime_mint_count) VALUES (?, ?, ?, ?)'
    ).run('user-report-c', 0, today, 20);

    const report = getDailyMintReport(freshDb);

    assert.ok(Array.isArray(report), 'should return an array');
    // Only users with daily_mint_count > 0 should appear
    assert.equal(report.length, 2, 'should have 2 users with count > 0');

    // Ordered by daily_mint_count DESC
    assert.equal(report[0].person_id, 'user-report-a');
    assert.equal(report[0].daily_mint_count, 10);
    assert.equal(report[0].lifetime_mint_count, 100);
    assert.equal(report[1].person_id, 'user-report-b');
    assert.equal(report[1].daily_mint_count, 5);
  });
});

// ============================================================================
// Integration: checkMintAllowed + recordMintAttempt reaching the cap
// ============================================================================

describe('Mint Governance — integration: cap enforcement', () => {
  it('denies minting after daily cap is exhausted', () => {
    const freshDb = migrate();
    const personId = `person-cap-int-${randomUUID().slice(0, 8)}`;
    const today = new Date().toISOString().split('T')[0];

    // Seed counter at one below the cap
    freshDb.prepare(
      'INSERT INTO mint_rate_limits (person_id, daily_mint_count, daily_reset_at, lifetime_mint_count) VALUES (?, ?, ?, ?)'
    ).run(personId, MINT_DAILY_CAP - 1, today, MINT_DAILY_CAP - 1);

    // Should still be allowed (one remaining)
    const before = checkMintAllowed(freshDb, personId);
    assert.equal(before.allowed, true, 'should be allowed with 1 remaining');
    assert.equal(before.remaining, 1, 'remaining should be 1');

    // Record the last allowed mint
    recordMintAttempt(freshDb, { requestedBy: personId });

    // Now the cap is reached
    const after = checkMintAllowed(freshDb, personId);
    assert.equal(after.allowed, false, 'should be denied after cap reached');
    assert.equal(after.remaining, 0, 'remaining should be 0');
    assert.equal(after.daily_count, MINT_DAILY_CAP, 'daily_count should equal cap');
    assert.ok(after.reason, 'should include denial reason');
  });
});
