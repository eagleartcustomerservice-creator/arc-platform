import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubFeedService } from '../../dist-app/src/services/hubFeedService.js';

describe('HubFeedService', () => {
  let db: any;
  let service: HubFeedService;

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
    service = new HubFeedService(db);
  });

  after(() => db.close());
  beforeEach(() => { db.exec('DELETE FROM domain_events'); db.exec('DELETE FROM people'); });

  it('returns empty feed when no events exist', () => {
    const result = service.getFeed({ limit: 20, offset: 0 });
    assert.equal(result.items.length, 0);
    assert.equal(result.total, 0);
  });

  it('returns feed items with actor enrichment', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('artist1', 'artist', 'Jane Doe', new Date().toISOString());
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, actor_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('evt-1', 'token.minted', new Date().toISOString(), 'token', 'tok-1', 'artist1', '{"amount":1}', '2026-03-10');
    const result = service.getFeed({ limit: 20, offset: 0 });
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].actor_name, 'Jane Doe');
    assert.equal(result.items[0].event_type, 'token.minted');
  });

  it('respects limit and offset', () => {
    for (let i = 0; i < 30; i++) {
      db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run(`evt-${i}`, 'order.created', new Date(Date.now() - i * 1000).toISOString(), 'order', `ord-${i}`, '{}', '2026-03-10');
    }
    const page1 = service.getFeed({ limit: 10, offset: 0 });
    assert.equal(page1.items.length, 10);
    assert.equal(page1.total, 30);
    const page2 = service.getFeed({ limit: 10, offset: 10 });
    assert.equal(page2.items.length, 10);
  });

  it('filters by event type', () => {
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('evt-a', 'token.minted', new Date().toISOString(), 'token', 't1', '{}', '2026-03-10');
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('evt-b', 'order.created', new Date().toISOString(), 'order', 'o1', '{}', '2026-03-10');
    const result = service.getFeed({ limit: 20, offset: 0, eventType: 'token.minted' });
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].event_type, 'token.minted');
  });

  it('filters by time range (since)', () => {
    const old = new Date(Date.now() - 86400000 * 2).toISOString();
    const recent = new Date().toISOString();
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('evt-old', 'order.created', old, 'order', 'o1', '{}', '2026-03-08');
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('evt-new', 'order.created', recent, 'order', 'o2', '{}', '2026-03-10');
    const since = new Date(Date.now() - 86400000).toISOString();
    const result = service.getFeed({ limit: 20, offset: 0, since });
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].event_id, 'evt-new');
  });
});
