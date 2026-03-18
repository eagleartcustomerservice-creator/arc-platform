import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { IpBlocklistService } from '../../dist-app/services/ipBlocklist.js';

/**
 * IP Blocklist Middleware Integration Tests
 *
 * Validates that the IpBlocklistService correctly:
 * 1. Blocks IPs via isBlocked() hot-path
 * 2. Records abuse events
 * 3. Auto-bans after threshold exceeded
 * 4. Sweeps expired entries
 * 5. Refreshes in-memory cache
 */

function createTestDb(): InstanceType<typeof Database> {
  const db = new Database(':memory:');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // Create the ip_blocklist table (from migration 060)
  db.exec(`
    CREATE TABLE IF NOT EXISTS ip_blocklist (
      entry_id TEXT PRIMARY KEY,
      ip_address TEXT NOT NULL UNIQUE,
      reason TEXT NOT NULL CHECK(reason IN ('manual', 'rate_limit', 'abuse', 'geographic')),
      blocked_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT,
      blocked_by TEXT NOT NULL DEFAULT 'system',
      note TEXT,
      hit_count INTEGER NOT NULL DEFAULT 0,
      last_hit_at TEXT
    );

    CREATE TABLE IF NOT EXISTS abuse_events (
      event_id TEXT PRIMARY KEY,
      ip_address TEXT NOT NULL,
      event_type TEXT NOT NULL CHECK(event_type IN ('rate_limit_exceeded', 'auth_failure', 'suspicious_pattern', 'blocked_request')),
      occurred_at TEXT NOT NULL DEFAULT (datetime('now')),
      endpoint TEXT,
      metadata TEXT
    );
  `);

  return db;
}

describe('IpBlocklistService — isBlocked', () => {
  let db: InstanceType<typeof Database>;
  let service: IpBlocklistService;

  beforeEach(() => {
    db = createTestDb();
    service = new IpBlocklistService(db);
  });

  it('returns false for unknown IP', () => {
    assert.equal(service.isBlocked('192.168.1.1'), false);
  });

  it('returns true after blocking an IP', () => {
    service.block('10.0.0.1', 'manual', 'admin');
    assert.equal(service.isBlocked('10.0.0.1'), true);
  });

  it('returns false after unblocking an IP', () => {
    service.block('10.0.0.2', 'manual', 'admin');
    assert.equal(service.isBlocked('10.0.0.2'), true);
    service.unblock('10.0.0.2');
    assert.equal(service.isBlocked('10.0.0.2'), false);
  });

  it('returns false for expired block after sweep', () => {
    // Insert an already-expired entry directly
    db.prepare(`
      INSERT INTO ip_blocklist (entry_id, ip_address, reason, blocked_by, expires_at)
      VALUES ('test-1', '10.0.0.3', 'manual', 'admin', datetime('now', '-1 hour'))
    `).run();
    service.refreshCache();

    // Before sweep, it may or may not be in cache (depends on SELECT filter)
    service.sweepExpired();
    assert.equal(service.isBlocked('10.0.0.3'), false);
  });
});

describe('IpBlocklistService — block / unblock', () => {
  let db: InstanceType<typeof Database>;
  let service: IpBlocklistService;

  beforeEach(() => {
    db = createTestDb();
    service = new IpBlocklistService(db);
  });

  it('block returns an entry with correct fields', () => {
    const entry = service.block('10.0.0.5', 'abuse', 'system', { note: 'test' });
    assert.equal(entry.ip_address, '10.0.0.5');
    assert.equal(entry.reason, 'abuse');
    assert.equal(entry.blocked_by, 'system');
    assert.equal(entry.note, 'test');
  });

  it('upserts on duplicate IP', () => {
    service.block('10.0.0.6', 'manual', 'admin1');
    service.block('10.0.0.6', 'abuse', 'admin2');
    const list = service.list();
    assert.equal(list.length, 1);
    assert.equal(list[0].reason, 'abuse');
    assert.equal(list[0].blocked_by, 'admin2');
  });

  it('unblock returns false for non-existent IP', () => {
    assert.equal(service.unblock('99.99.99.99'), false);
  });
});

describe('IpBlocklistService — abuse events', () => {
  let db: InstanceType<typeof Database>;
  let service: IpBlocklistService;

  beforeEach(() => {
    db = createTestDb();
    service = new IpBlocklistService(db);
  });

  it('records abuse events', () => {
    service.recordAbuseEvent('10.0.0.10', 'rate_limit_exceeded', '/auth/token');
    service.recordAbuseEvent('10.0.0.10', 'auth_failure', '/auth/token');

    const events = service.getAbuseEvents('10.0.0.10');
    assert.equal(events.length, 2);
    const types = events.map(e => e.event_type).sort();
    assert.deepEqual(types, ['auth_failure', 'rate_limit_exceeded']);
  });

  it('increments hit_count on blocked IP', () => {
    service.block('10.0.0.11', 'manual', 'admin');
    service.recordAbuseEvent('10.0.0.11', 'blocked_request', '/health');

    const list = service.list();
    const entry = list.find(e => e.ip_address === '10.0.0.11');
    assert.ok(entry);
    assert.equal(entry.hit_count, 1);
  });
});

describe('IpBlocklistService — autoBlockCheck', () => {
  let db: InstanceType<typeof Database>;
  let service: IpBlocklistService;

  beforeEach(() => {
    db = createTestDb();
    service = new IpBlocklistService(db);
  });

  it('does not auto-ban below threshold', () => {
    for (let i = 0; i < 10; i++) {
      service.recordAbuseEvent('10.0.0.20', 'rate_limit_exceeded', '/test');
    }
    const blocked = service.autoBlockCheck('10.0.0.20');
    assert.equal(blocked, false);
    assert.equal(service.isBlocked('10.0.0.20'), false);
  });

  it('auto-bans after 50+ events in window', () => {
    for (let i = 0; i < 51; i++) {
      service.recordAbuseEvent('10.0.0.21', 'rate_limit_exceeded', '/test');
    }
    const blocked = service.autoBlockCheck('10.0.0.21');
    assert.equal(blocked, true);
    assert.equal(service.isBlocked('10.0.0.21'), true);
  });

  it('returns false if already blocked', () => {
    service.block('10.0.0.22', 'manual', 'admin');
    const blocked = service.autoBlockCheck('10.0.0.22');
    assert.equal(blocked, false);
  });
});

describe('IpBlocklistService — list and filter', () => {
  let db: InstanceType<typeof Database>;
  let service: IpBlocklistService;

  beforeEach(() => {
    db = createTestDb();
    service = new IpBlocklistService(db);
  });

  it('lists all blocked IPs', () => {
    service.block('10.0.0.30', 'manual', 'admin');
    service.block('10.0.0.31', 'abuse', 'system');
    const list = service.list();
    assert.equal(list.length, 2);
  });

  it('filters by reason', () => {
    service.block('10.0.0.32', 'manual', 'admin');
    service.block('10.0.0.33', 'abuse', 'system');
    const manual = service.list({ reason: 'manual' });
    assert.equal(manual.length, 1);
    assert.equal(manual[0].ip_address, '10.0.0.32');
  });
});

describe('IpBlocklistService — sweepExpired', () => {
  let db: InstanceType<typeof Database>;
  let service: IpBlocklistService;

  beforeEach(() => {
    db = createTestDb();
    service = new IpBlocklistService(db);
  });

  it('removes expired entries', () => {
    db.prepare(`
      INSERT INTO ip_blocklist (entry_id, ip_address, reason, blocked_by, expires_at)
      VALUES ('exp-1', '10.0.0.40', 'manual', 'admin', datetime('now', '-1 hour'))
    `).run();
    db.prepare(`
      INSERT INTO ip_blocklist (entry_id, ip_address, reason, blocked_by, expires_at)
      VALUES ('exp-2', '10.0.0.41', 'manual', 'admin', datetime('now', '+1 hour'))
    `).run();
    service.refreshCache();

    const swept = service.sweepExpired();
    assert.equal(swept, 1);
    assert.equal(service.isBlocked('10.0.0.40'), false);
    assert.equal(service.isBlocked('10.0.0.41'), true);
  });

  it('does not remove permanent blocks', () => {
    service.block('10.0.0.42', 'manual', 'admin'); // no expiresAt = permanent
    service.sweepExpired();
    assert.equal(service.isBlocked('10.0.0.42'), true);
  });
});
