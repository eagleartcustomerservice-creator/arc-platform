import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubAtlasService } from '../../dist-app/src/services/hubAtlasService.js';

describe('HubAtlasService', () => {
  let db: any;
  let service: HubAtlasService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');

    // Core tables
    db.exec(`
      CREATE TABLE people (
        person_id TEXT PRIMARY KEY,
        identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE master_assets (
        master_id TEXT PRIMARY KEY,
        creator_person_id TEXT,
        title TEXT,
        era_id TEXT,
        state TEXT NOT NULL DEFAULT 'captured',
        lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        fingerprint_hash TEXT NOT NULL DEFAULT 'hash',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE domain_event (
        event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        event_version TEXT NOT NULL DEFAULT '1.0',
        occurred_at TEXT NOT NULL,
        ingested_at TEXT NOT NULL,
        aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL,
        actor_id TEXT,
        actor_type TEXT,
        event_data TEXT NOT NULL DEFAULT '{}',
        correlation_id TEXT,
        causation_id TEXT,
        metadata TEXT,
        partition_key TEXT NOT NULL,
        CHECK (json_valid(event_data))
      );
    `);

    // Exchange tables
    db.exec(`
      CREATE TABLE fractional_listings (
        listing_id TEXT PRIMARY KEY,
        master_id TEXT,
        artist_person_id TEXT,
        total_shares INTEGER DEFAULT 100,
        sold_shares INTEGER DEFAULT 0,
        price_per_share_usd REAL DEFAULT 10,
        status TEXT DEFAULT 'draft',
        funding_raised_usd REAL DEFAULT 0,
        funding_progress_pct REAL DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE trade_executions (
        trade_id TEXT PRIMARY KEY,
        listing_id TEXT,
        buyer_person_id TEXT,
        seller_person_id TEXT,
        shares_quantity INTEGER,
        price_per_share_usd REAL,
        total_value_usd REAL,
        settlement_status TEXT DEFAULT 'pending',
        matched_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE share_orders (
        order_id TEXT PRIMARY KEY,
        listing_id TEXT,
        person_id TEXT,
        order_type TEXT,
        order_status TEXT DEFAULT 'open',
        shares_quantity INTEGER,
        price_per_share_usd REAL,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE exchange_circuit_breakers (
        breaker_id TEXT PRIMARY KEY,
        listing_id TEXT,
        status TEXT DEFAULT 'active',
        halt_reason TEXT,
        halted_at TEXT,
        resumes_at TEXT
      );
      CREATE TABLE exchange_settlement_monitor (
        monitor_id TEXT PRIMARY KEY,
        trade_id TEXT,
        listing_id TEXT,
        status TEXT DEFAULT 'pending',
        created_at TEXT DEFAULT (datetime('now'))
      );
    `);

    // Licensing tables
    db.exec(`
      CREATE TABLE licensing_deals (
        deal_id TEXT PRIMARY KEY,
        org_id TEXT,
        stage TEXT DEFAULT 'inquiry',
        total_value_cents INTEGER DEFAULT 0,
        priority INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now')),
        closed_at TEXT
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
      CREATE TABLE licensing_approval_decisions (
        decision_id TEXT PRIMARY KEY,
        workflow_id TEXT,
        step_id TEXT,
        entity_type TEXT,
        entity_id TEXT,
        decision TEXT DEFAULT 'approved',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE licensing_compliance_events (
        event_id TEXT PRIMARY KEY,
        license_id TEXT,
        contract_id TEXT,
        org_id TEXT,
        event_type TEXT,
        severity TEXT DEFAULT 'low',
        created_at TEXT DEFAULT (datetime('now'))
      );
    `);

    // Community tables
    db.exec(`
      CREATE TABLE community_follows (
        follow_id TEXT PRIMARY KEY,
        follower_id TEXT,
        following_id TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE community_reactions (
        reaction_id TEXT PRIMARY KEY,
        person_id TEXT,
        target_type TEXT,
        target_id TEXT,
        reaction_type TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE community_messages (
        message_id TEXT PRIMARY KEY,
        conversation_id TEXT,
        sender_id TEXT,
        body TEXT,
        message_type TEXT DEFAULT 'text',
        edited_at TEXT,
        deleted_at TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE community_events (
        event_id TEXT PRIMARY KEY,
        title TEXT,
        event_type TEXT,
        organizer_id TEXT,
        start_date TEXT,
        end_date TEXT,
        max_attendees INTEGER,
        status TEXT DEFAULT 'draft',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE community_galleries (
        gallery_id TEXT PRIMARY KEY,
        curator_id TEXT,
        title TEXT,
        visibility TEXT DEFAULT 'public',
        artwork_count INTEGER DEFAULT 0,
        status TEXT DEFAULT 'active',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE community_badge_awards (
        award_id TEXT PRIMARY KEY,
        badge_id TEXT,
        person_id TEXT,
        awarded_at TEXT DEFAULT (datetime('now'))
      );
    `);

    // EFOS tables
    db.exec(`
      CREATE TABLE efos_sublimation_jobs (
        sublimation_job_id TEXT PRIMARY KEY,
        print_job_id TEXT,
        device_profile_id TEXT,
        material_id TEXT,
        press_profile_id TEXT,
        production_state TEXT DEFAULT 'queued',
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE efos_sublimation_device_profiles (
        device_profile_id TEXT PRIMARY KEY,
        printer_model TEXT,
        device_type TEXT,
        status TEXT DEFAULT 'active',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE efos_sublimation_materials (
        material_id TEXT PRIMARY KEY,
        material_name TEXT,
        final_substrate TEXT,
        substrate_surface TEXT,
        status TEXT DEFAULT 'active',
        created_at TEXT DEFAULT (datetime('now'))
      );
    `);

    // Trust tables
    db.exec(`
      CREATE TABLE avms_scan_results (
        scan_id TEXT PRIMARY KEY,
        asset_id TEXT,
        uploader_id TEXT,
        nsfw_score REAL DEFAULT 0,
        logo_score REAL DEFAULT 0,
        character_score REAL DEFAULT 0,
        decision TEXT DEFAULT 'pending_scan',
        reviewed_by TEXT,
        reviewed_at TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE ave_authorship_certificates (
        certificate_id TEXT PRIMARY KEY,
        artwork_id TEXT,
        artist_id TEXT,
        fingerprint_hash TEXT,
        signature TEXT,
        status TEXT DEFAULT 'active',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE gar_artwork_registry (
        registry_id TEXT PRIMARY KEY,
        artwork_id TEXT,
        artist_id TEXT,
        certificate_id TEXT,
        current_owner_id TEXT,
        registration_status TEXT DEFAULT 'registered',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE vgs_artist_trust_scores (
        trust_id TEXT PRIMARY KEY,
        artist_id TEXT,
        trust_score REAL DEFAULT 100,
        nsfw_violations INTEGER DEFAULT 0,
        ip_violations INTEGER DEFAULT 0,
        total_violations INTEGER DEFAULT 0,
        scan_aggressiveness TEXT DEFAULT 'standard',
        status TEXT DEFAULT 'active',
        created_at TEXT DEFAULT (datetime('now'))
      );
    `);

    service = new HubAtlasService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const table of [
      'people', 'master_assets', 'domain_event',
      'fractional_listings', 'trade_executions', 'share_orders',
      'exchange_circuit_breakers', 'exchange_settlement_monitor',
      'licensing_deals', 'licensing_licenses', 'licensing_approval_decisions',
      'licensing_compliance_events',
      'community_follows', 'community_reactions', 'community_messages',
      'community_events', 'community_galleries', 'community_badge_awards',
      'efos_sublimation_jobs', 'efos_sublimation_device_profiles', 'efos_sublimation_materials',
      'avms_scan_results', 'ave_authorship_certificates', 'gar_artwork_registry',
      'vgs_artist_trust_scores',
    ]) {
      db.exec(`DELETE FROM ${table}`);
    }
  });

  /* ── Platform Stats ───────────────────────────────────── */

  describe('getPlatformStats', () => {
    it('returns zeros when empty', () => {
      const stats = service.getPlatformStats();
      assert.equal(stats.total_users, 0);
      assert.equal(stats.total_assets, 0);
      assert.equal(stats.events_today, 0);
      assert.equal(stats.events_total, 0);
    });

    it('counts users, assets, and events', () => {
      db.prepare('INSERT INTO people (person_id, identity_type, updated_at) VALUES (?, ?, ?)').run('u1', 'artist', new Date().toISOString());
      db.prepare('INSERT INTO people (person_id, identity_type, updated_at) VALUES (?, ?, ?)').run('u2', 'collector', new Date().toISOString());
      db.prepare('INSERT INTO master_assets (master_id, creator_person_id, title, era_id, fingerprint_hash) VALUES (?, ?, ?, ?, ?)').run('m1', 'u1', 'Art', 'e1', 'h1');
      const today = new Date().toISOString().slice(0, 10);
      const now = new Date().toISOString();
      db.prepare('INSERT INTO domain_event (event_id, event_type, occurred_at, ingested_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('ev1', 'test', now, now, 'test', 't1', '{}', today);
      const stats = service.getPlatformStats();
      assert.equal(stats.total_users, 2);
      assert.equal(stats.total_assets, 1);
      assert.equal(stats.events_today, 1);
      assert.equal(stats.events_total, 1);
    });
  });

  /* ── Exchange Stats ───────────────────────────────────── */

  describe('getExchangeStats', () => {
    it('returns zeros when empty', () => {
      const stats = service.getExchangeStats();
      assert.equal(stats.active_listings, 0);
      assert.equal(stats.total_trades, 0);
      assert.equal(stats.trade_volume_usd, 0);
      assert.equal(stats.open_orders, 0);
    });

    it('aggregates exchange data', () => {
      db.prepare('INSERT INTO fractional_listings (listing_id, status) VALUES (?, ?)').run('l1', 'active');
      db.prepare('INSERT INTO fractional_listings (listing_id, status) VALUES (?, ?)').run('l2', 'closed');
      db.prepare('INSERT INTO trade_executions (trade_id, total_value_usd) VALUES (?, ?)').run('t1', 500);
      db.prepare('INSERT INTO trade_executions (trade_id, total_value_usd) VALUES (?, ?)').run('t2', 750);
      db.prepare('INSERT INTO share_orders (order_id, order_status) VALUES (?, ?)').run('o1', 'open');
      db.prepare('INSERT INTO share_orders (order_id, order_status) VALUES (?, ?)').run('o2', 'filled');
      db.prepare('INSERT INTO exchange_circuit_breakers (breaker_id, status) VALUES (?, ?)').run('cb1', 'halted');
      db.prepare('INSERT INTO exchange_settlement_monitor (monitor_id, status) VALUES (?, ?)').run('sm1', 'pending');
      db.prepare('INSERT INTO exchange_settlement_monitor (monitor_id, status) VALUES (?, ?)').run('sm2', 'completed');

      const stats = service.getExchangeStats();
      assert.equal(stats.active_listings, 1);
      assert.equal(stats.total_trades, 2);
      assert.equal(stats.trade_volume_usd, 1250);
      assert.equal(stats.open_orders, 1);
      assert.equal(stats.active_halts, 1);
      assert.equal(stats.settlement_pending, 1);
    });
  });

  /* ── Licensing Stats ──────────────────────────────────── */

  describe('getLicensingStats', () => {
    it('returns zeros when empty', () => {
      const stats = service.getLicensingStats();
      assert.equal(stats.total_deals, 0);
      assert.equal(stats.active_deals, 0);
    });

    it('aggregates licensing data', () => {
      db.prepare('INSERT INTO licensing_deals (deal_id, stage, total_value_cents) VALUES (?, ?, ?)').run('d1', 'active', 50000);
      db.prepare('INSERT INTO licensing_deals (deal_id, stage, total_value_cents) VALUES (?, ?, ?)').run('d2', 'closed_won', 30000);
      db.prepare('INSERT INTO licensing_deals (deal_id, stage, total_value_cents) VALUES (?, ?, ?)').run('d3', 'negotiation', 20000);
      db.prepare('INSERT INTO licensing_licenses (license_id, status) VALUES (?, ?)').run('lic1', 'active');
      db.prepare('INSERT INTO licensing_licenses (license_id, status) VALUES (?, ?)').run('lic2', 'expired');
      db.prepare('INSERT INTO licensing_compliance_events (event_id, severity) VALUES (?, ?)').run('ce1', 'critical');
      db.prepare('INSERT INTO licensing_compliance_events (event_id, severity) VALUES (?, ?)').run('ce2', 'low');

      const stats = service.getLicensingStats();
      assert.equal(stats.total_deals, 3);
      assert.equal(stats.active_deals, 2); // active + negotiation
      assert.equal(stats.active_licenses, 1);
      assert.equal(stats.total_revenue_cents, 100000);
      assert.equal(stats.compliance_events, 1); // only high/critical
    });
  });

  /* ── Community Stats ──────────────────────────────────── */

  describe('getCommunityStats', () => {
    it('returns zeros when empty', () => {
      const stats = service.getCommunityStats();
      assert.equal(stats.total_follows, 0);
      assert.equal(stats.total_reactions, 0);
    });

    it('aggregates community data', () => {
      db.prepare('INSERT INTO community_follows (follow_id, follower_id, following_id) VALUES (?, ?, ?)').run('f1', 'u1', 'u2');
      db.prepare('INSERT INTO community_follows (follow_id, follower_id, following_id) VALUES (?, ?, ?)').run('f2', 'u2', 'u3');
      db.prepare('INSERT INTO community_reactions (reaction_id, person_id, target_type, target_id, reaction_type) VALUES (?, ?, ?, ?, ?)').run('r1', 'u1', 'thread', 't1', 'fire');
      db.prepare('INSERT INTO community_messages (message_id, conversation_id, sender_id, body) VALUES (?, ?, ?, ?)').run('msg1', 'c1', 'u1', 'hello');
      db.prepare('INSERT INTO community_messages (message_id, conversation_id, sender_id, body, deleted_at) VALUES (?, ?, ?, ?, ?)').run('msg2', 'c1', 'u2', 'deleted', new Date().toISOString());
      db.prepare('INSERT INTO community_events (event_id, title, status) VALUES (?, ?, ?)').run('e1', 'Opening', 'published');
      db.prepare('INSERT INTO community_events (event_id, title, status) VALUES (?, ?, ?)').run('e2', 'Draft', 'draft');
      db.prepare('INSERT INTO community_galleries (gallery_id, visibility, status) VALUES (?, ?, ?)').run('g1', 'public', 'active');
      db.prepare('INSERT INTO community_galleries (gallery_id, visibility, status) VALUES (?, ?, ?)').run('g2', 'private', 'active');
      db.prepare('INSERT INTO community_badge_awards (award_id, badge_id, person_id) VALUES (?, ?, ?)').run('a1', 'b1', 'u1');

      const stats = service.getCommunityStats();
      assert.equal(stats.total_follows, 2);
      assert.equal(stats.total_reactions, 1);
      assert.equal(stats.total_messages, 1); // excludes deleted
      assert.equal(stats.active_events, 1); // only published
      assert.equal(stats.galleries_published, 1); // only public+active
      assert.equal(stats.badges_awarded, 1);
    });
  });

  /* ── Creator Stats ────────────────────────────────────── */

  describe('getCreatorStats', () => {
    it('returns zeros when empty', () => {
      const stats = service.getCreatorStats();
      assert.equal(stats.active_creators, 0);
      assert.equal(stats.works_published, 0);
      assert.deepEqual(stats.works_by_state, {});
    });

    it('aggregates creator data', () => {
      db.prepare('INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, fingerprint_hash) VALUES (?, ?, ?, ?, ?, ?)').run('m1', 'a1', 'Art1', 'e1', 'activated', 'h1');
      db.prepare('INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, fingerprint_hash) VALUES (?, ?, ?, ?, ?, ?)').run('m2', 'a1', 'Art2', 'e1', 'distributed', 'h2');
      db.prepare('INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, fingerprint_hash) VALUES (?, ?, ?, ?, ?, ?)').run('m3', 'a2', 'Art3', 'e2', 'activated', 'h3');
      db.prepare('INSERT INTO fractional_listings (listing_id, funding_raised_usd) VALUES (?, ?)').run('fl1', 5000);
      db.prepare('INSERT INTO fractional_listings (listing_id, funding_raised_usd) VALUES (?, ?)').run('fl2', 3000);

      const stats = service.getCreatorStats();
      assert.equal(stats.active_creators, 2); // a1 has activated+distributed
      assert.equal(stats.works_published, 3);
      assert.equal(stats.works_by_state.activated, 2);
      assert.equal(stats.works_by_state.distributed, 1);
      assert.equal(stats.total_fractional_listings, 2);
      assert.equal(stats.total_funding_usd, 8000);
    });
  });

  /* ── EFOS Stats ───────────────────────────────────────── */

  describe('getEfosStats', () => {
    it('returns zeros when empty', () => {
      const stats = service.getEfosStats();
      assert.equal(stats.total_jobs, 0);
      assert.equal(stats.completed_jobs, 0);
    });

    it('aggregates EFOS data', () => {
      db.prepare('INSERT INTO efos_sublimation_jobs (sublimation_job_id, production_state) VALUES (?, ?)').run('j1', 'completed');
      db.prepare('INSERT INTO efos_sublimation_jobs (sublimation_job_id, production_state) VALUES (?, ?)').run('j2', 'completed');
      db.prepare('INSERT INTO efos_sublimation_jobs (sublimation_job_id, production_state) VALUES (?, ?)').run('j3', 'failed');
      db.prepare('INSERT INTO efos_sublimation_jobs (sublimation_job_id, production_state) VALUES (?, ?)').run('j4', 'queued');
      db.prepare('INSERT INTO efos_sublimation_device_profiles (device_profile_id, status) VALUES (?, ?)').run('d1', 'active');
      db.prepare('INSERT INTO efos_sublimation_device_profiles (device_profile_id, status) VALUES (?, ?)').run('d2', 'deprecated');
      db.prepare('INSERT INTO efos_sublimation_materials (material_id, status) VALUES (?, ?)').run('mat1', 'active');
      db.prepare('INSERT INTO efos_sublimation_materials (material_id, status) VALUES (?, ?)').run('mat2', 'active');

      const stats = service.getEfosStats();
      assert.equal(stats.total_jobs, 4);
      assert.equal(stats.completed_jobs, 2);
      assert.equal(stats.failed_jobs, 1);
      assert.equal(stats.active_devices, 1);
      assert.equal(stats.active_materials, 2);
    });
  });

  /* ── Trust Stats ──────────────────────────────────────── */

  describe('getTrustStats', () => {
    it('returns zeros when empty', () => {
      const stats = service.getTrustStats();
      assert.equal(stats.total_scans, 0);
      assert.equal(stats.approved_scans, 0);
    });

    it('aggregates trust data', () => {
      db.prepare('INSERT INTO avms_scan_results (scan_id, asset_id, decision) VALUES (?, ?, ?)').run('s1', 'a1', 'approved');
      db.prepare('INSERT INTO avms_scan_results (scan_id, asset_id, decision) VALUES (?, ?, ?)').run('s2', 'a2', 'approved');
      db.prepare('INSERT INTO avms_scan_results (scan_id, asset_id, decision) VALUES (?, ?, ?)').run('s3', 'a3', 'blocked');
      db.prepare('INSERT INTO avms_scan_results (scan_id, asset_id, decision) VALUES (?, ?, ?)').run('s4', 'a4', 'pending_review');
      db.prepare('INSERT INTO ave_authorship_certificates (certificate_id, status) VALUES (?, ?)').run('c1', 'active');
      db.prepare('INSERT INTO ave_authorship_certificates (certificate_id, status) VALUES (?, ?)').run('c2', 'revoked');
      db.prepare('INSERT INTO gar_artwork_registry (registry_id, registration_status) VALUES (?, ?)').run('r1', 'verified');
      db.prepare('INSERT INTO gar_artwork_registry (registry_id, registration_status) VALUES (?, ?)').run('r2', 'disputed');
      db.prepare('INSERT INTO vgs_artist_trust_scores (trust_id, status) VALUES (?, ?)').run('ts1', 'suspended');
      db.prepare('INSERT INTO vgs_artist_trust_scores (trust_id, status) VALUES (?, ?)').run('ts2', 'active');

      const stats = service.getTrustStats();
      assert.equal(stats.total_scans, 4);
      assert.equal(stats.approved_scans, 2);
      assert.equal(stats.blocked_scans, 1);
      assert.equal(stats.pending_review, 1);
      assert.equal(stats.active_certificates, 1);
      assert.equal(stats.registered_artworks, 1); // only verified, not disputed
      assert.equal(stats.suspended_artists, 1);
    });
  });

  /* ── Full Overview ────────────────────────────────────── */

  describe('getOverview', () => {
    it('returns all sections with timestamp', () => {
      const overview = service.getOverview();
      assert.ok(overview.timestamp);
      assert.ok(overview.platform);
      assert.ok(overview.exchange);
      assert.ok(overview.licensing);
      assert.ok(overview.community);
      assert.ok(overview.creator);
      assert.ok(overview.efos);
      assert.ok(overview.trust);
    });
  });
});
