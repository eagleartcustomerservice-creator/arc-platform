import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubMarketIntelligenceService } from '../../dist-app/src/services/hubMarketIntelligenceService.js';

describe('HubMarketIntelligenceService', () => {
  let db: any;
  let service: HubMarketIntelligenceService;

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
    `);
    service = new HubMarketIntelligenceService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM financial_transactions');
    db.exec('DELETE FROM token_listings');
    db.exec('DELETE FROM tokens');
    db.exec('DELETE FROM master_assets');
    db.exec('DELETE FROM domain_events');
    db.exec('DELETE FROM people');
  });

  it('returns zero overview when no data exists', () => {
    const result = service.getOverview();
    assert.equal(result.total_volume_usd, 0);
    assert.equal(result.active_listings, 0);
    assert.equal(result.total_sales, 0);
  });

  it('computes overview with sales and listings', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO token_listings (listing_id, token_id, seller_person_id, price_usd, status, listed_at) VALUES (?, ?, ?, ?, ?, ?)').run('l1', 't1', 'a1', 500, 'active', new Date().toISOString());
    db.prepare('INSERT INTO token_listings (listing_id, token_id, seller_person_id, price_usd, status, listed_at) VALUES (?, ?, ?, ?, ?, ?)').run('l2', 't2', 'a1', 300, 'sold', new Date().toISOString());
    db.prepare('INSERT INTO financial_transactions (transaction_id, transaction_type, amount_usd, status, created_at) VALUES (?, ?, ?, ?, ?)').run('ft1', 'sale', 300, 'completed', new Date().toISOString());
    db.prepare('INSERT INTO financial_transactions (transaction_id, transaction_type, amount_usd, status, created_at) VALUES (?, ?, ?, ?, ?)').run('ft2', 'sale', 700, 'completed', new Date().toISOString());
    const result = service.getOverview();
    assert.equal(result.total_volume_usd, 1000);
    assert.equal(result.active_listings, 1);
    assert.equal(result.total_sales, 2);
  });

  it('returns daily trends for a given period', () => {
    const today = new Date().toISOString().slice(0, 10);
    db.prepare('INSERT INTO financial_transactions (transaction_id, transaction_type, amount_usd, status, created_at) VALUES (?, ?, ?, ?, ?)').run('ft1', 'sale', 500, 'completed', new Date().toISOString());
    db.prepare('INSERT INTO financial_transactions (transaction_id, transaction_type, amount_usd, status, created_at) VALUES (?, ?, ?, ?, ?)').run('ft2', 'sale', 300, 'completed', new Date().toISOString());
    const trends = service.getTrends(7);
    assert.ok(Array.isArray(trends));
    const todayEntry = trends.find((t: any) => t.date === today);
    assert.ok(todayEntry);
    assert.equal(todayEntry.volume_usd, 800);
    assert.equal(todayEntry.sale_count, 2);
  });

  it('returns top artists by volume', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a2', 'artist', 'Bob', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art1', 'a1', 'h1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m2', 'Art2', 'a2', 'h2');
    db.prepare('INSERT INTO tokens (token_id, master_id, price_usd, status) VALUES (?, ?, ?, ?)').run('t1', 'm1', 1000, 'sold');
    db.prepare('INSERT INTO tokens (token_id, master_id, price_usd, status) VALUES (?, ?, ?, ?)').run('t2', 'm1', 500, 'sold');
    db.prepare('INSERT INTO tokens (token_id, master_id, price_usd, status) VALUES (?, ?, ?, ?)').run('t3', 'm2', 200, 'sold');
    const top = service.getTopArtists(10);
    assert.equal(top.length, 2);
    assert.equal(top[0].person_id, 'a1');
    assert.equal(top[0].total_volume_usd, 1500);
  });

  it('returns edition type distribution', () => {
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, status) VALUES (?, ?, ?, ?)').run('t1', 'm1', 'open', 'minted');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, status) VALUES (?, ?, ?, ?)').run('t2', 'm1', 'open', 'minted');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, status) VALUES (?, ?, ?, ?)').run('t3', 'm2', 'limited', 'minted');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, status) VALUES (?, ?, ?, ?)').run('t4', 'm3', 'master', 'minted');
    const dist = service.getEditionDistribution();
    assert.equal(dist.find((d: any) => d.edition_type === 'open')?.count, 2);
    assert.equal(dist.find((d: any) => d.edition_type === 'limited')?.count, 1);
    assert.equal(dist.find((d: any) => d.edition_type === 'master')?.count, 1);
  });
});
