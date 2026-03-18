import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubCollectorIntelligenceService } from '../../dist-app/src/services/hubCollectorIntelligenceService.js';

describe('HubCollectorIntelligenceService', () => {
  let db: any;
  let service: HubCollectorIntelligenceService;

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
      CREATE TABLE IF NOT EXISTS collector_wishlists (
        wishlist_id TEXT PRIMARY KEY DEFAULT (hex(randomblob(16))),
        person_id TEXT NOT NULL,
        token_id TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(person_id, token_id)
      );
    `);
    service = new HubCollectorIntelligenceService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM collector_wishlists');
    db.exec('DELETE FROM domain_events');
    db.exec('DELETE FROM tokens');
    db.exec('DELETE FROM master_assets');
    db.exec('DELETE FROM people');
  });

  it('returns empty portfolio for unknown person', () => {
    const result = service.getPortfolio('unknown');
    assert.equal(result.holdings.length, 0);
    assert.equal(result.total_value_usd, 0);
  });

  it('returns portfolio with holdings and value', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('c1', 'collector', 'Bob', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art1', 'a1', 'h1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m2', 'Art2', 'a1', 'h2');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, status, owner_person_id) VALUES (?, ?, ?, ?, ?, ?)').run('t1', 'm1', 'limited', 500, 'sold', 'c1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, status, owner_person_id) VALUES (?, ?, ?, ?, ?, ?)').run('t2', 'm2', 'open', 200, 'sold', 'c1');
    const result = service.getPortfolio('c1');
    assert.equal(result.holdings.length, 2);
    assert.equal(result.total_value_usd, 700);
    assert.equal(result.token_count, 2);
  });

  it('returns portfolio composition by edition type', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('c1', 'collector', 'Bob', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art1', 'a1', 'h1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, owner_person_id) VALUES (?, ?, ?, ?, ?)').run('t1', 'm1', 'limited', 500, 'c1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, owner_person_id) VALUES (?, ?, ?, ?, ?)').run('t2', 'm1', 'limited', 300, 'c1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, owner_person_id) VALUES (?, ?, ?, ?, ?)').run('t3', 'm1', 'open', 100, 'c1');
    const comp = service.getComposition('c1');
    assert.equal(comp.find((c: any) => c.edition_type === 'limited')?.count, 2);
    assert.equal(comp.find((c: any) => c.edition_type === 'open')?.count, 1);
  });

  it('returns personal activity feed', () => {
    const now = new Date().toISOString();
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, actor_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('ev1', 'order.created', now, 'order', 'o1', 'c1', '{}', now.slice(0, 10));
    const activity = service.getActivity('c1', 10);
    assert.equal(activity.length, 1);
    assert.equal(activity[0].event_type, 'order.created');
  });

  it('returns watchlist items', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('c1', 'collector', 'Bob', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art1', 'a1', 'h1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, status) VALUES (?, ?, ?, ?, ?)').run('t1', 'm1', 'limited', 500, 'minted');
    db.prepare('INSERT INTO collector_wishlists (person_id, token_id) VALUES (?, ?)').run('c1', 't1');
    const wishlist = service.getWatchlist('c1');
    assert.equal(wishlist.length, 1);
    assert.equal(wishlist[0].title, 'Art1');
  });
});
