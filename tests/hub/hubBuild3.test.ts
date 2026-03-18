import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubFeedService } from '../../dist-app/src/services/hubFeedService.js';
import { HubDiscoveryService } from '../../dist-app/src/services/hubDiscoveryService.js';

describe('Build 3: Feed + Discovery Integration', () => {
  let db: any;
  let feedService: HubFeedService;
  let discoveryService: HubDiscoveryService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');

    db.exec(`
      CREATE TABLE people (
        person_id TEXT PRIMARY KEY,
        identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE domain_events (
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
      CREATE TABLE master_assets (
        master_id TEXT PRIMARY KEY,
        creator_person_id TEXT,
        title TEXT,
        era_id TEXT,
        state TEXT NOT NULL DEFAULT 'captured',
        lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        quality_score REAL,
        fingerprint_hash TEXT NOT NULL DEFAULT 'hash',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE fractional_listings (
        listing_id TEXT PRIMARY KEY,
        master_id TEXT,
        artist_person_id TEXT,
        total_shares INTEGER DEFAULT 100,
        sold_shares INTEGER DEFAULT 0,
        price_per_share_usd REAL DEFAULT 10,
        status TEXT DEFAULT 'draft',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE licensing_licenses (
        license_id TEXT PRIMARY KEY,
        right_id TEXT,
        asset_id TEXT,
        org_id TEXT,
        deal_id TEXT,
        status TEXT DEFAULT 'draft',
        fee_cents INTEGER DEFAULT 0,
        start_date TEXT,
        end_date TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE licensing_rights (
        right_id TEXT PRIMARY KEY,
        asset_id TEXT,
        right_type TEXT,
        territory TEXT,
        exclusivity TEXT DEFAULT 'non-exclusive',
        available INTEGER DEFAULT 1,
        base_price_cents INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      );
    `);

    feedService = new HubFeedService(db);
    discoveryService = new HubDiscoveryService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const t of ['people', 'domain_events', 'master_assets', 'fractional_listings', 'licensing_licenses', 'licensing_rights']) {
      db.exec(`DELETE FROM ${t}`);
    }
  });

  /* ── Domain Feed Filters ──────────────────────────────── */

  describe('Domain-specific feeds', () => {
    beforeEach(() => {
      const now = new Date().toISOString();
      const pk = now.slice(0, 10);
      db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('e1', 'exchange.order_placed', now, 'exchange_order', 'o1', '{}', pk);
      db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('e2', 'exchange.trade_settled', now, 'exchange_trade', 't1', '{}', pk);
      db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('e3', 'licensing.deal_created', now, 'licensing_deal', 'd1', '{}', pk);
      db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('e4', 'community.post_created', now, 'community_post', 'p1', '{}', pk);
      db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('e5', 'creator.work_published', now, 'master_asset', 'm1', '{}', pk);
      db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('e6', 'efos.sublimation_completed', now, 'efos_job', 'j1', '{}', pk);
      db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('e7', 'trust.scan_approved', now, 'trust_scan', 's1', '{}', pk);
    });

    it('getExchangeFeed returns only exchange events', () => {
      const result = feedService.getExchangeFeed(50, 0);
      assert.equal(result.total, 2);
      assert.ok(result.items.every(i => i.event_type.startsWith('exchange.')));
    });

    it('getLicensingFeed returns only licensing events', () => {
      const result = feedService.getLicensingFeed(50, 0);
      assert.equal(result.total, 1);
      assert.equal(result.items[0].event_type, 'licensing.deal_created');
    });

    it('getCommunityFeed returns only community events', () => {
      const result = feedService.getCommunityFeed(50, 0);
      assert.equal(result.total, 1);
      assert.equal(result.items[0].event_type, 'community.post_created');
    });

    it('getCreatorFeed returns only creator events', () => {
      const result = feedService.getCreatorFeed(50, 0);
      assert.equal(result.total, 1);
      assert.equal(result.items[0].event_type, 'creator.work_published');
    });

    it('getEfosFeed returns only EFOS events', () => {
      const result = feedService.getEfosFeed(50, 0);
      assert.equal(result.total, 1);
      assert.equal(result.items[0].event_type, 'efos.sublimation_completed');
    });

    it('getTrustFeed returns only trust events', () => {
      const result = feedService.getTrustFeed(50, 0);
      assert.equal(result.total, 1);
      assert.equal(result.items[0].event_type, 'trust.scan_approved');
    });

    it('domain feeds support pagination', () => {
      // Add more exchange events
      const now = new Date().toISOString();
      const pk = now.slice(0, 10);
      for (let i = 10; i < 20; i++) {
        db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run(`ex-${i}`, 'exchange.order_placed', new Date(Date.now() - i * 1000).toISOString(), 'exchange_order', `o-${i}`, '{}', pk);
      }
      const page1 = feedService.getExchangeFeed(5, 0);
      assert.equal(page1.items.length, 5);
      assert.equal(page1.total, 12); // 2 original + 10 new
      const page2 = feedService.getExchangeFeed(5, 5);
      assert.equal(page2.items.length, 5);
    });
  });

  /* ── Discovery: Exchange Listed ───────────────────────── */

  describe('Discovery: exchange listed', () => {
    it('returns assets with active exchange listings', () => {
      db.prepare('INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, fingerprint_hash) VALUES (?, ?, ?, ?, ?, ?)').run('m1', 'a1', 'Listed Art', 'e1', 'activated', 'h1');
      db.prepare('INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, fingerprint_hash) VALUES (?, ?, ?, ?, ?, ?)').run('m2', 'a1', 'Unlisted Art', 'e1', 'activated', 'h2');
      db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Alice', new Date().toISOString());
      db.prepare('INSERT INTO fractional_listings (listing_id, master_id, status, sold_shares) VALUES (?, ?, ?, ?)').run('fl1', 'm1', 'active', 50);
      db.prepare('INSERT INTO fractional_listings (listing_id, master_id, status) VALUES (?, ?, ?)').run('fl2', 'm2', 'closed');

      const results = discoveryService.getExchangeListed(20);
      assert.equal(results.length, 1);
      assert.equal(results[0].master_id, 'm1');
      assert.equal(results[0].creator_name, 'Alice');
    });

    it('returns empty array when no active listings', () => {
      const results = discoveryService.getExchangeListed(20);
      assert.equal(results.length, 0);
    });
  });

  /* ── Discovery: Licensing Eligible ────────────────────── */

  describe('Discovery: licensing eligible', () => {
    it('returns activated assets without exclusive licenses', () => {
      db.prepare('INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, fingerprint_hash, quality_score) VALUES (?, ?, ?, ?, ?, ?, ?)').run('m1', 'a1', 'Free Art', 'e1', 'activated', 'h1', 95);
      db.prepare('INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, fingerprint_hash, quality_score) VALUES (?, ?, ?, ?, ?, ?, ?)').run('m2', 'a1', 'Exclusive Art', 'e1', 'distributed', 'h2', 90);
      db.prepare('INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, fingerprint_hash) VALUES (?, ?, ?, ?, ?, ?)').run('m3', 'a1', 'Captured Art', 'e1', 'captured', 'h3');

      // m2 has an exclusive license
      db.prepare('INSERT INTO licensing_rights (right_id, asset_id, exclusivity) VALUES (?, ?, ?)').run('r1', 'm2', 'exclusive');
      db.prepare('INSERT INTO licensing_licenses (license_id, right_id, asset_id, status) VALUES (?, ?, ?, ?)').run('lic1', 'r1', 'm2', 'active');

      const results = discoveryService.getLicensingEligible(20);
      assert.equal(results.length, 1);
      assert.equal(results[0].master_id, 'm1'); // m2 excluded (exclusive), m3 excluded (captured)
    });

    it('includes assets with non-exclusive licenses', () => {
      db.prepare('INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, fingerprint_hash) VALUES (?, ?, ?, ?, ?, ?)').run('m1', 'a1', 'Shared Art', 'e1', 'activated', 'h1');
      db.prepare('INSERT INTO licensing_rights (right_id, asset_id, exclusivity) VALUES (?, ?, ?)').run('r1', 'm1', 'non-exclusive');
      db.prepare('INSERT INTO licensing_licenses (license_id, right_id, asset_id, status) VALUES (?, ?, ?, ?)').run('lic1', 'r1', 'm1', 'active');

      const results = discoveryService.getLicensingEligible(20);
      assert.equal(results.length, 1);
      assert.equal(results[0].master_id, 'm1');
    });
  });
});
