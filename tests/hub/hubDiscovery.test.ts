import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubDiscoveryService } from '../../dist-app/src/services/hubDiscoveryService.js';

describe('HubDiscoveryService', () => {
  let db: any;
  let service: HubDiscoveryService;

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
      CREATE TABLE IF NOT EXISTS tokens (
        token_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        edition_type TEXT DEFAULT 'open',
        price_usd REAL,
        status TEXT DEFAULT 'minted',
        owner_person_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    service = new HubDiscoveryService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM domain_events');
    db.exec('DELETE FROM tokens');
    db.exec('DELETE FROM master_assets');
    db.exec('DELETE FROM people');
  });

  it('returns empty trending when no events', () => {
    const result = service.getTrending(10);
    assert.equal(result.length, 0);
  });

  it('ranks trending assets by event count', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Hot Art', 'a1', 'h1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m2', 'Cold Art', 'a1', 'h2');
    const now = new Date().toISOString();
    for (let i = 0; i < 5; i++) {
      db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run(`e-m1-${i}`, 'listing.created', now, 'asset', 'm1', '{}', now.slice(0, 10));
    }
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('e-m2-0', 'listing.created', now, 'asset', 'm2', '{}', now.slice(0, 10));

    const trending = service.getTrending(10);
    assert.ok(trending.length >= 2);
    assert.equal(trending[0].master_id, 'm1');
    assert.ok(trending[0].event_count! >= 5);
  });

  it('returns newly minted tokens', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'New Art', 'a1', 'h1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, status, created_at) VALUES (?, ?, ?, ?, ?)').run('t1', 'm1', 'limited', 'minted', new Date().toISOString());
    const result = service.getNewlyMinted(10);
    assert.equal(result.length, 1);
    assert.equal(result[0].title, 'New Art');
  });

  it('returns recently certified assets', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, state, fingerprint_hash, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run('m1', 'Cert Art', 'a1', 'mastered', 'h1', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, state, fingerprint_hash, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run('m2', 'Draft Art', 'a1', 'captured', 'h2', new Date().toISOString());
    const result = service.getRecentlyCertified(10);
    assert.equal(result.length, 1);
    assert.equal(result[0].title, 'Cert Art');
  });

  it('filters assets by era', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, era_id, fingerprint_hash) VALUES (?, ?, ?, ?, ?)').run('m1', 'Modern Art', 'a1', 'modern', 'h1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, era_id, fingerprint_hash) VALUES (?, ?, ?, ?, ?)').run('m2', 'Classic Art', 'a1', 'classical', 'h2');
    const result = service.getByEra('modern', 10);
    assert.equal(result.length, 1);
    assert.equal(result[0].title, 'Modern Art');
  });
});
