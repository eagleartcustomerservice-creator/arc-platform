import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { TokenBlacklistService } from '../../dist-app/services/tokenBlacklist.js';

/**
 * Token Blacklist Service Tests
 *
 * Validates JTI-based access token revocation:
 * 1. isRevoked returns false for unknown JTI
 * 2. isRevoked returns true after revoke()
 * 3. sweepExpired removes expired entries
 * 4. revokeAllForPerson updates existing entries
 * 5. getStats returns correct counts
 */

function createTestDb(): InstanceType<typeof Database> {
  const db = new Database(':memory:');
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS token_blacklist (
      jti TEXT PRIMARY KEY,
      person_id TEXT NOT NULL,
      revoked_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      reason TEXT NOT NULL CHECK(reason IN ('logout', 'password_change', 'admin_revoke', 'session_revoke', 'compromise'))
    );

    CREATE INDEX IF NOT EXISTS idx_token_blacklist_expires ON token_blacklist(expires_at);
    CREATE INDEX IF NOT EXISTS idx_token_blacklist_person ON token_blacklist(person_id);

    CREATE TABLE IF NOT EXISTS person_revocations (
      person_id          TEXT PRIMARY KEY,
      revoked_all_before TEXT NOT NULL,
      reason             TEXT NOT NULL,
      created_at         TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  return db;
}

describe('TokenBlacklistService — isRevoked', () => {
  let db: InstanceType<typeof Database>;
  let service: TokenBlacklistService;

  beforeEach(() => {
    db = createTestDb();
    service = new TokenBlacklistService(db);
  });

  it('returns false for unknown JTI', () => {
    assert.equal(service.isRevoked('nonexistent-jti'), false);
  });

  it('returns false for undefined JTI', () => {
    assert.equal(service.isRevoked(undefined), false);
  });

  it('returns true after revoke()', () => {
    const futureExpiry = new Date(Date.now() + 3600_000).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
    service.revoke('jti-123', 'person-1', futureExpiry, 'logout');
    assert.equal(service.isRevoked('jti-123'), true);
  });

  it('handles duplicate revoke gracefully', () => {
    const futureExpiry = new Date(Date.now() + 3600_000).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
    service.revoke('jti-dup', 'person-1', futureExpiry, 'logout');
    service.revoke('jti-dup', 'person-1', futureExpiry, 'compromise'); // INSERT OR IGNORE
    assert.equal(service.isRevoked('jti-dup'), true);
  });
});

describe('TokenBlacklistService — sweepExpired', () => {
  let db: InstanceType<typeof Database>;
  let service: TokenBlacklistService;

  beforeEach(() => {
    db = createTestDb();
    service = new TokenBlacklistService(db);
  });

  it('removes expired entries', () => {
    // Insert an expired entry directly
    db.prepare(`
      INSERT INTO token_blacklist (jti, person_id, expires_at, reason)
      VALUES ('expired-1', 'person-1', datetime('now', '-1 hour'), 'logout')
    `).run();
    service.refreshCache();

    const swept = service.sweepExpired();
    assert.equal(swept, 1);
    assert.equal(service.isRevoked('expired-1'), false);
  });

  it('keeps non-expired entries', () => {
    const futureExpiry = new Date(Date.now() + 3600_000).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
    service.revoke('active-1', 'person-1', futureExpiry, 'logout');
    service.sweepExpired();
    assert.equal(service.isRevoked('active-1'), true);
  });

  it('returns 0 when nothing to sweep', () => {
    assert.equal(service.sweepExpired(), 0);
  });
});

describe('TokenBlacklistService — revokeAllForPerson', () => {
  let db: InstanceType<typeof Database>;
  let service: TokenBlacklistService;

  beforeEach(() => {
    db = createTestDb();
    service = new TokenBlacklistService(db);
  });

  it('updates existing entries for person', () => {
    const futureExpiry = new Date(Date.now() + 3600_000).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
    service.revoke('jti-a', 'person-1', futureExpiry, 'logout');
    service.revoke('jti-b', 'person-1', futureExpiry, 'logout');
    service.revoke('jti-c', 'person-2', futureExpiry, 'logout');

    const updated = service.revokeAllForPerson('person-1', 'password_change');
    assert.equal(updated, 2);
  });

  it('returns 0 for unknown person', () => {
    const updated = service.revokeAllForPerson('unknown-person', 'compromise');
    assert.equal(updated, 0);
  });
});

describe('TokenBlacklistService — getStats', () => {
  let db: InstanceType<typeof Database>;
  let service: TokenBlacklistService;

  beforeEach(() => {
    db = createTestDb();
    service = new TokenBlacklistService(db);
  });

  it('returns 0 for empty blacklist', () => {
    assert.equal(service.getStats().active, 0);
  });

  it('returns correct active count', () => {
    const futureExpiry = new Date(Date.now() + 3600_000).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
    service.revoke('jti-1', 'p1', futureExpiry, 'logout');
    service.revoke('jti-2', 'p1', futureExpiry, 'logout');
    assert.equal(service.getStats().active, 2);
  });
});

describe('TokenBlacklistService — refreshCache', () => {
  let db: InstanceType<typeof Database>;
  let service: TokenBlacklistService;

  beforeEach(() => {
    db = createTestDb();
    service = new TokenBlacklistService(db);
  });

  it('picks up entries added directly to DB', () => {
    assert.equal(service.isRevoked('direct-1'), false);

    const futureExpiry = new Date(Date.now() + 3600_000).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
    db.prepare(`
      INSERT INTO token_blacklist (jti, person_id, expires_at, reason)
      VALUES ('direct-1', 'person-1', ?, 'logout')
    `).run(futureExpiry);

    service.refreshCache();
    assert.equal(service.isRevoked('direct-1'), true);
  });

  it('loads person_revocations into revocationMap after refreshCache()', () => {
    const revokedBefore = new Date(Date.now() - 1000).toISOString(); // 1 second ago
    db.prepare(`
      INSERT INTO person_revocations (person_id, revoked_all_before, reason)
      VALUES ('refresh-person', ?, 'password_change')
    `).run(revokedBefore);

    service.refreshCache();

    // Token issued 2 seconds ago (before revocation) should be blocked
    const oldIat = Math.floor((Date.now() - 2000) / 1000);
    assert.equal(service.isRevokedByTimestamp('refresh-person', oldIat), true);

    // Token issued 1 second in the future (after revocation) should pass
    const futureIat = Math.floor((Date.now() + 1000) / 1000);
    assert.equal(service.isRevokedByTimestamp('refresh-person', futureIat), false);
  });
});

describe('TokenBlacklistService — isRevokedByTimestamp', () => {
  let db: InstanceType<typeof Database>;
  let service: TokenBlacklistService;

  beforeEach(() => {
    db = createTestDb();
    service = new TokenBlacklistService(db);
  });

  it('returns false for unknown personId', () => {
    const iat = Math.floor(Date.now() / 1000) - 300;
    assert.equal(service.isRevokedByTimestamp('unknown-person', iat), false);
  });

  it('returns false for undefined iat', () => {
    service.revokeAllForPerson('person-ts-1', 'password_change');
    assert.equal(service.isRevokedByTimestamp('person-ts-1', undefined), false);
  });

  it('returns true for iat before revocation timestamp', () => {
    service.revokeAllForPerson('person-ts-2', 'password_change');
    // Token issued 60 seconds before the revocation call (clearly in the past)
    const oldIat = Math.floor(Date.now() / 1000) - 60;
    assert.equal(service.isRevokedByTimestamp('person-ts-2', oldIat), true);
  });

  it('returns false for iat after revocation timestamp', () => {
    service.revokeAllForPerson('person-ts-3', 'password_change');
    // Token issued 60 seconds into the future (clearly after revocation)
    const futureIat = Math.floor(Date.now() / 1000) + 60;
    assert.equal(service.isRevokedByTimestamp('person-ts-3', futureIat), false);
  });

  it('revokeAllForPerson() inserts row into person_revocations', () => {
    service.revokeAllForPerson('person-ts-4', 'compromise');
    const row: any = db.prepare(`SELECT * FROM person_revocations WHERE person_id = ?`).get('person-ts-4');
    assert.ok(row, 'row should exist in person_revocations');
    assert.equal(row.reason, 'compromise');
    assert.ok(row.revoked_all_before, 'revoked_all_before should be set');
  });

  it('second revokeAllForPerson() updates existing row (UPSERT, not duplicate)', () => {
    service.revokeAllForPerson('person-ts-5', 'password_change');
    service.revokeAllForPerson('person-ts-5', 'compromise');

    const rows: any[] = db.prepare(`SELECT * FROM person_revocations WHERE person_id = ?`).all('person-ts-5');
    assert.equal(rows.length, 1, 'should be exactly 1 row after two calls (UPSERT)');
    assert.equal(rows[0].reason, 'compromise', 'reason should be updated to latest call');
  });

  it('getStats() includes person_revocations count', () => {
    service.revokeAllForPerson('person-ts-6', 'password_change');
    const stats = service.getStats();
    assert.ok('person_revocations' in stats, 'getStats() should include person_revocations');
    assert.ok(stats.person_revocations >= 1);
  });
});
