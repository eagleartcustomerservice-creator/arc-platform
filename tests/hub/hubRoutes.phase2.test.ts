import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubMarketIntelligenceService } from '../../dist-app/src/services/hubMarketIntelligenceService.js';
import { HubDiscoveryService } from '../../dist-app/src/services/hubDiscoveryService.js';
import { HubAssetIntelligenceService } from '../../dist-app/src/services/hubAssetIntelligenceService.js';
import { HubCollectorIntelligenceService } from '../../dist-app/src/services/hubCollectorIntelligenceService.js';

describe('Hub Phase 2 — Service Integration', () => {
  let db: any;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        person_id TEXT PRIMARY KEY,
        identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS master_assets (
        master_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        creator_person_id TEXT NOT NULL,
        era_id TEXT NOT NULL DEFAULT 'modern',
        state TEXT NOT NULL DEFAULT 'captured',
        lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        fingerprint_hash TEXT NOT NULL DEFAULT 'hash',
        quality_score REAL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS tokens (
        token_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        edition_type TEXT DEFAULT 'open',
        edition_number INTEGER,
        price_usd REAL,
        status TEXT DEFAULT 'minted',
        owner_person_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS token_listings (
        listing_id TEXT PRIMARY KEY,
        token_id TEXT NOT NULL,
        seller_person_id TEXT NOT NULL,
        price_usd REAL,
        status TEXT DEFAULT 'active',
        listed_at TEXT NOT NULL DEFAULT (datetime('now')),
        sold_at TEXT
      );
      CREATE TABLE IF NOT EXISTS financial_transactions (
        transaction_id TEXT PRIMARY KEY,
        transaction_type TEXT NOT NULL DEFAULT 'sale',
        related_order_id TEXT,
        from_person_id TEXT,
        to_person_id TEXT,
        amount_usd REAL NOT NULL,
        status TEXT DEFAULT 'completed',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS domain_events (
        event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        event_version TEXT NOT NULL DEFAULT '1.0',
        occurred_at TEXT NOT NULL,
        aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL,
        actor_id TEXT,
        actor_type TEXT DEFAULT 'person',
        event_data TEXT NOT NULL DEFAULT '{}',
        partition_key TEXT NOT NULL,
        correlation_id TEXT,
        causation_id TEXT,
        metadata TEXT
      );
      CREATE TABLE IF NOT EXISTS quality_score_history (
        score_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        quality_score REAL NOT NULL,
        sharpness REAL,
        glare_severity REAL,
        dynamic_range REAL,
        calibration_delta_e REAL,
        calculated_at TEXT NOT NULL,
        calculated_by TEXT NOT NULL DEFAULT 'system'
      );
      CREATE TABLE IF NOT EXISTS exhibition_loans (
        loan_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        borrower_institution TEXT,
        exhibition_name TEXT,
        loan_status TEXT DEFAULT 'pending_approval',
        exhibition_start_date TEXT,
        exhibition_end_date TEXT,
        exhibition_fee_usd REAL,
        requested_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS fraud_detection_scans (
        scan_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        scan_type TEXT DEFAULT 'full',
        risk_score REAL DEFAULT 0,
        confidence REAL DEFAULT 0,
        status TEXT DEFAULT 'completed',
        scanned_at TEXT NOT NULL DEFAULT (datetime('now')),
        completed_at TEXT
      );
      CREATE TABLE IF NOT EXISTS collector_wishlists (
        wishlist_id TEXT PRIMARY KEY DEFAULT (hex(randomblob(16))),
        person_id TEXT NOT NULL,
        token_id TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(person_id, token_id)
      );
    `);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const t of ['collector_wishlists', 'fraud_detection_scans', 'exhibition_loans', 'quality_score_history', 'domain_events', 'financial_transactions', 'token_listings', 'tokens', 'master_assets', 'people']) {
      db.exec(`DELETE FROM ${t}`);
    }
  });

  it('full pipeline: seed data → market → discovery → asset → collector', () => {
    const now = new Date().toISOString();

    // Seed people
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('artist1', 'artist', 'Alice Artist', now);
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('collect1', 'collector', 'Bob Collector', now);

    // Seed assets
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, state, fingerprint_hash, quality_score, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('m1', 'Golden Sunset', 'artist1', 'mastered', 'fp1', 0.91, now);

    // Seed tokens
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, status, owner_person_id) VALUES (?, ?, ?, ?, ?, ?)').run('t1', 'm1', 'limited', 1500, 'sold', 'collect1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, status, owner_person_id) VALUES (?, ?, ?, ?, ?, ?)').run('t2', 'm1', 'open', 300, 'minted', null);

    // Seed transactions
    db.prepare('INSERT INTO financial_transactions (transaction_id, transaction_type, amount_usd, status, created_at) VALUES (?, ?, ?, ?, ?)').run('ft1', 'sale', 1500, 'completed', now);

    // Seed listings
    db.prepare('INSERT INTO token_listings (listing_id, token_id, seller_person_id, price_usd, status, listed_at) VALUES (?, ?, ?, ?, ?, ?)').run('l1', 't2', 'artist1', 300, 'active', now);

    // Seed events
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, actor_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('ev1', 'asset.mastered', now, 'asset', 'm1', 'artist1', '{}', now.slice(0, 10));
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, actor_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('ev2', 'token.minted', now, 'token', 't1', 'artist1', '{}', now.slice(0, 10));

    // Seed quality
    db.prepare('INSERT INTO quality_score_history (score_id, master_id, quality_score, sharpness, calculated_at, calculated_by) VALUES (?, ?, ?, ?, ?, ?)').run('qs1', 'm1', 0.91, 0.95, now, 'system');

    // Seed exhibition
    db.prepare('INSERT INTO exhibition_loans (loan_id, master_id, borrower_institution, exhibition_name, loan_status) VALUES (?, ?, ?, ?, ?)').run('ex1', 'm1', 'MoMA', 'Modern Masters', 'on_display');

    // Seed fraud scan
    db.prepare('INSERT INTO fraud_detection_scans (scan_id, master_id, risk_score, confidence, status) VALUES (?, ?, ?, ?, ?)').run('fs1', 'm1', 0.02, 0.99, 'completed');

    // Seed watchlist
    db.prepare('INSERT INTO collector_wishlists (person_id, token_id) VALUES (?, ?)').run('collect1', 't2');

    // ── Market Intelligence ──
    const marketService = new HubMarketIntelligenceService(db);
    const overview = marketService.getOverview();
    assert.equal(overview.total_volume_usd, 1500);
    assert.equal(overview.active_listings, 1);
    assert.equal(overview.total_sales, 1);

    const topArtists = marketService.getTopArtists(5);
    assert.ok(topArtists.length >= 1);
    assert.equal(topArtists[0].full_name, 'Alice Artist');

    // ── Discovery ──
    const discoveryService = new HubDiscoveryService(db);
    const trending = discoveryService.getTrending(10);
    assert.ok(trending.length >= 1);

    const certified = discoveryService.getRecentlyCertified(10);
    assert.equal(certified.length, 1);
    assert.equal(certified[0].title, 'Golden Sunset');

    // ── Asset Intelligence ──
    const assetService = new HubAssetIntelligenceService(db);
    const profile = assetService.getAssetProfile('m1');
    assert.ok(profile);
    assert.equal(profile.title, 'Golden Sunset');
    assert.equal(profile.edition_count, 2);

    const quality = assetService.getQualityHistory('m1');
    assert.equal(quality.length, 1);
    assert.equal(quality[0].quality_score, 0.91);

    const exhibitions = assetService.getExhibitionHistory('m1');
    assert.equal(exhibitions.length, 1);

    const auth = assetService.getAuthenticityStatus('m1');
    assert.ok(auth);
    assert.equal(auth.risk_score, 0.02);

    // ── Collector Intelligence ──
    const collectorService = new HubCollectorIntelligenceService(db);
    const portfolio = collectorService.getPortfolio('collect1');
    assert.equal(portfolio.token_count, 1);
    assert.equal(portfolio.total_value_usd, 1500);

    const composition = collectorService.getComposition('collect1');
    assert.equal(composition.length, 1);
    assert.equal(composition[0].edition_type, 'limited');

    const watchlist = collectorService.getWatchlist('collect1');
    assert.equal(watchlist.length, 1);
    assert.equal(watchlist[0].title, 'Golden Sunset');
  });
});
