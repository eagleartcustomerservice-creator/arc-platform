/**
 * RevenueSharingService Tests
 *
 * Tests for revenue split calculation, recording, artist agreements,
 * and cost recovery across all seven revenue categories.
 *
 * The service constructor takes a file path and creates its own Database
 * connection, so we create a temporary file DB, run all migrations,
 * seed test data, then hand the path to the service.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { existsSync, unlinkSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import RevenueSharingService from '../../dist-app/services/revenueSharing.js';

const TEST_DB_PATH = '/tmp/arc-test-revenue-sharing.db';

describe('RevenueSharingService', () => {
  let service: RevenueSharingService;

  before(() => {
    process.env.NODE_ENV = 'test';

    // Clean up any leftover test DB
    if (existsSync(TEST_DB_PATH)) unlinkSync(TEST_DB_PATH);

    // Create a file-backed DB and run every migration
    const fileDb = new Database(TEST_DB_PATH);
    fileDb.pragma('foreign_keys = OFF');

    const migrationsDir = join(process.cwd(), 'db', 'migrations');
    const files = readdirSync(migrationsDir)
      .filter((f: string) => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      const sql = readFileSync(join(migrationsDir, file), 'utf-8');
      fileDb.exec(sql);
    }

    fileDb.pragma('foreign_keys = ON');

    // Seed minimal test data: era, artist person, master asset
    const now = new Date().toISOString();

    fileDb
      .prepare(
        "INSERT OR IGNORE INTO eras (era_id, status) VALUES ('rev-era1', 'active')"
      )
      .run();

    fileDb
      .prepare(
        `INSERT OR IGNORE INTO people
           (person_id, identity_type, full_name, created_at, updated_at)
         VALUES ('rev-artist1', 'artist', 'Revenue Test Artist', ?, ?)`
      )
      .run(now, now);

    fileDb
      .prepare(
        `INSERT OR IGNORE INTO master_assets
           (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
            fingerprint_hash, asset_kind, created_at, updated_at)
         VALUES ('rev-master1', 'Revenue Test Art', 'rev-artist1', 'rev-era1',
                 'captured', 'active_circulation', ?, 'master_capture', ?, ?)`
      )
      .run('f'.repeat(64), now, now);

    fileDb.close();

    // Now create the service -- it opens its own connection to the file
    service = new RevenueSharingService(TEST_DB_PATH);
  });

  after(() => {
    service.close();
    if (existsSync(TEST_DB_PATH)) unlinkSync(TEST_DB_PATH);
  });

  // ---------------------------------------------------------------
  // 1. getAllRevenueCategories returns all seeded categories
  // ---------------------------------------------------------------
  it('should return all revenue categories including enterprise licensing', () => {
    const categories = service.getAllRevenueCategories();
    assert.ok(categories.length >= 7, `expected at least 7 revenue categories, got ${categories.length}`);

    // Verify core 7 categories exist
    const codes = categories.map((c: any) => c.category_code);
    for (const expected of [
      'artist_print', 'commercial_license', 'derivative',
      'marketplace_print', 'standard_license', 'token_primary', 'token_secondary'
    ]) {
      assert.ok(codes.includes(expected), `Missing category: ${expected}`);
    }
  });

  // ---------------------------------------------------------------
  // 2. marketplace_print split: artist 40%, platform 60%
  // ---------------------------------------------------------------
  it('should calculate marketplace_print split as 40/60', () => {
    const split = service.calculateRevenueSplit(
      'rev-master1',
      'rev-artist1',
      'marketplace_print',
      10000
    );
    assert.equal(split.artist_pct, 40);
    assert.equal(split.platform_pct, 60);
    assert.equal(split.artist_payout_cents, 4000);
    assert.equal(split.platform_fee_cents, 6000);
  });

  // ---------------------------------------------------------------
  // 3. artist_print split: artist 70%, platform 30%
  // ---------------------------------------------------------------
  it('should calculate artist_print split as 70/30', () => {
    const split = service.calculateRevenueSplit(
      'rev-master1',
      'rev-artist1',
      'artist_print',
      10000
    );
    assert.equal(split.artist_pct, 70);
    assert.equal(split.platform_pct, 30);
    assert.equal(split.artist_payout_cents, 7000);
    assert.equal(split.platform_fee_cents, 3000);
  });

  // ---------------------------------------------------------------
  // 4. standard_license split: artist 50%, platform 50%
  // ---------------------------------------------------------------
  it('should calculate standard_license split as 50/50', () => {
    const split = service.calculateRevenueSplit(
      'rev-master1',
      'rev-artist1',
      'standard_license',
      10000
    );
    assert.equal(split.artist_pct, 50);
    assert.equal(split.platform_pct, 50);
    assert.equal(split.artist_payout_cents, 5000);
    assert.equal(split.platform_fee_cents, 5000);
  });

  // ---------------------------------------------------------------
  // 5. token_secondary split: artist 60%, platform 40%
  // ---------------------------------------------------------------
  it('should calculate token_secondary split as 60/40', () => {
    const split = service.calculateRevenueSplit(
      'rev-master1',
      'rev-artist1',
      'token_secondary',
      10000
    );
    assert.equal(split.artist_pct, 60);
    assert.equal(split.platform_pct, 40);
    assert.equal(split.artist_payout_cents, 6000);
    assert.equal(split.platform_fee_cents, 4000);
  });

  // ---------------------------------------------------------------
  // 6. derivative split: artist 35%, platform 65%
  // ---------------------------------------------------------------
  it('should calculate derivative split as 35/65', () => {
    const split = service.calculateRevenueSplit(
      'rev-master1',
      'rev-artist1',
      'derivative',
      10000
    );
    assert.equal(split.artist_pct, 35);
    assert.equal(split.platform_pct, 65);
    assert.equal(split.artist_payout_cents, 3500);
    assert.equal(split.platform_fee_cents, 6500);
  });

  // ---------------------------------------------------------------
  // 7. Rounding: splits sum to exact cents (no penny lost)
  // ---------------------------------------------------------------
  it('should ensure artist + platform payouts equal net revenue (rounding)', () => {
    // Use an amount that forces fractional cents: 1999 * 40% = 799.6
    const split = service.calculateRevenueSplit(
      'rev-master1',
      'rev-artist1',
      'marketplace_print',
      1999
    );

    // artist = round(1999 * 40 / 100) = round(799.6) = 800
    // platform = 1999 - 800 = 1199
    assert.equal(split.artist_payout_cents, 800);
    assert.equal(split.platform_fee_cents, 1199);
    assert.equal(
      split.artist_payout_cents + split.platform_fee_cents,
      split.net_revenue_cents,
      'artist + platform must equal net revenue exactly'
    );
  });

  // ---------------------------------------------------------------
  // 8. recordRevenue creates a transaction and returns an ID
  // ---------------------------------------------------------------
  it('should record revenue and return a transaction ID', () => {
    const txId = service.recordRevenue({
      master_id: 'rev-master1',
      artist_id: 'rev-artist1',
      category_code: 'standard_license',
      source_type: 'license_fee',
      gross_revenue_cents: 5000,
    });

    assert.ok(txId, 'transaction ID should be truthy');
    assert.ok(
      txId.startsWith('rt_'),
      `transaction ID should start with "rt_", got ${txId}`
    );

    // Verify persisted via unpaid query
    const unpaid = service.getUnpaidArtistTransactions('rev-artist1');
    const found = unpaid.find((t: any) => t.transaction_id === txId);
    assert.ok(found, 'recorded transaction should appear in unpaid list');
    assert.equal(found!.gross_revenue_cents, 5000);
    assert.equal(found!.artist_pct, 50);
    assert.equal(found!.platform_pct, 50);
    assert.equal(found!.artist_payout_cents, 2500);
    assert.equal(found!.platform_fee_cents, 2500);
  });

  // ---------------------------------------------------------------
  // 9. Custom artist agreement overrides default splits
  // ---------------------------------------------------------------
  it('should apply custom artist agreement percentages over defaults', () => {
    // Create an artist agreement giving 80% on marketplace_print (instead of 40%)
    const agreementId = service.createArtistAgreement({
      artist_id: 'rev-artist1',
      agreement_date: new Date().toISOString(),
      effective_date: new Date().toISOString(),
      signed_by: 'test-admin',
      marketplace_print_artist_pct: 80,
    });
    assert.ok(agreementId, 'agreement ID should be truthy');

    const split = service.calculateRevenueSplit(
      'rev-master1',
      'rev-artist1',
      'marketplace_print',
      10000
    );

    assert.equal(split.artist_pct, 80, 'artist pct should be overridden to 80');
    assert.equal(split.platform_pct, 20, 'platform pct should be 20');
    assert.equal(split.artist_payout_cents, 8000);
    assert.equal(split.platform_fee_cents, 2000);

    // Clean up: remove the agreement so other tests are not affected
    // (Use a direct DB connection since the service does not expose a delete method)
    const cleanDb = new Database(TEST_DB_PATH);
    cleanDb.prepare('DELETE FROM artist_revenue_agreements WHERE artist_id = ?').run('rev-artist1');
    cleanDb.close();
  });

  // ---------------------------------------------------------------
  // 10. Invalid category code throws
  // ---------------------------------------------------------------
  it('should throw for an invalid category code', () => {
    assert.throws(
      () =>
        service.calculateRevenueSplit(
          'rev-master1',
          'rev-artist1',
          'nonexistent_category' as any,
          10000
        ),
      { message: 'Revenue category not found: nonexistent_category' }
    );
  });
});
