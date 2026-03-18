import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubSearchService } from '../../dist-app/src/services/hubSearchService.js';

describe('HubSearchService', () => {
  let db: any;
  let service: HubSearchService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        person_id TEXT PRIMARY KEY, identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT, email TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS master_assets (
        master_id TEXT PRIMARY KEY, creator_person_id TEXT NOT NULL, title TEXT NOT NULL,
        era_id TEXT, state TEXT NOT NULL DEFAULT 'captured',
        lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        fingerprint_hash TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    service = new HubSearchService(db);
  });

  after(() => db.close());
  beforeEach(() => { db.exec('DELETE FROM people'); db.exec('DELETE FROM master_assets'); });

  it('returns empty results for no matches', () => {
    const result = service.search('nonexistent', 10);
    assert.equal(result.length, 0);
  });

  it('finds people by name', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Claude Monet', new Date().toISOString());
    const result = service.search('Monet', 10);
    assert.equal(result.length, 1);
    assert.equal(result[0].type, 'person');
    assert.equal(result[0].title, 'Claude Monet');
  });

  it('finds assets by title', () => {
    db.prepare('INSERT INTO master_assets (master_id, creator_person_id, title, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('m1', 'p1', 'Water Lilies', 'mastered', 'active_circulation', 'abc123', new Date().toISOString(), new Date().toISOString());
    const result = service.search('Water', 10);
    assert.equal(result.length, 1);
    assert.equal(result[0].type, 'asset');
    assert.equal(result[0].title, 'Water Lilies');
  });

  it('returns combined results across tables', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Art Walker', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, creator_person_id, title, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('m1', 'p1', 'Art Deco Study', 'captured', 'active_circulation', 'hash1', new Date().toISOString(), new Date().toISOString());
    const result = service.search('Art', 10);
    assert.equal(result.length, 2);
    const types = result.map((r: any) => r.type).sort();
    assert.deepEqual(types, ['asset', 'person']);
  });

  it('respects result limit', () => {
    for (let i = 0; i < 20; i++) {
      db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run(`p${i}`, 'artist', `Artist Test ${i}`, new Date().toISOString());
    }
    const result = service.search('Artist', 5);
    assert.equal(result.length, 5);
  });
});
