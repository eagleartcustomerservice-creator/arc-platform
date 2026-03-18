/**
 * CreatorSessionManager — test suite
 *
 * Covers: createSession, validateSession, validateCsrf, upgradeMfa,
 *         revokeSession, rotateSession, revokeAllForPerson,
 *         getActiveSessions, cleanupExpired, getStatistics,
 *         concurrent session limit enforcement.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  CreatorSessionManager,
  createCreatorSessionManager,
} from '../../dist-app/services/creatorSessionManager.js';

function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

// ─── createSession() ────────────────────────────────────────────────────

describe('CreatorSessionManager — createSession()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('creates a session row in creator_sessions', () => {
    const svc = new CreatorSessionManager(db);
    const result = svc.createSession({ personId: 'person_1' });

    assert.ok(result.sessionId, 'should have sessionId');
    assert.ok(result.cookieValue, 'should have cookieValue');
    assert.ok(result.csrfToken, 'should have csrfToken');
    assert.ok(result.expiresAt, 'should have expiresAt');

    const row: any = db.prepare('SELECT * FROM creator_sessions WHERE session_id = ?').get(result.sessionId);
    assert.ok(row, 'row should exist');
    assert.equal(row.person_id, 'person_1');
    assert.equal(row.mfa_verified, 0);
  });

  it('stores hashed cookie value — not raw', () => {
    const svc = new CreatorSessionManager(db);
    const result = svc.createSession({ personId: 'person_1' });

    const row: any = db.prepare('SELECT session_hash FROM creator_sessions WHERE session_id = ?').get(result.sessionId);
    assert.equal(row.session_hash, sha256(result.cookieValue));
  });

  it('stores hashed CSRF token', () => {
    const svc = new CreatorSessionManager(db);
    const result = svc.createSession({ personId: 'person_1' });

    const row: any = db.prepare('SELECT csrf_token_hash FROM creator_sessions WHERE session_id = ?').get(result.sessionId);
    assert.equal(row.csrf_token_hash, sha256(result.csrfToken));
  });

  it('records IP and user-agent when provided', () => {
    const svc = new CreatorSessionManager(db);
    const result = svc.createSession({
      personId: 'person_1',
      ipAddress: '10.0.0.1',
      userAgent: 'Mozilla/5.0',
    });

    const row: any = db.prepare('SELECT ip_address, user_agent FROM creator_sessions WHERE session_id = ?').get(result.sessionId);
    assert.equal(row.ip_address, '10.0.0.1');
    assert.equal(row.user_agent, 'Mozilla/5.0');
  });

  it('sets mfa_verified when specified', () => {
    const svc = new CreatorSessionManager(db);
    const result = svc.createSession({ personId: 'person_1', mfaVerified: true });

    const row: any = db.prepare('SELECT mfa_verified FROM creator_sessions WHERE session_id = ?').get(result.sessionId);
    assert.equal(row.mfa_verified, 1);
  });

  it('generates unique cookie values for each session', () => {
    const svc = new CreatorSessionManager(db);
    const r1 = svc.createSession({ personId: 'person_1' });
    const r2 = svc.createSession({ personId: 'person_1' });
    assert.notEqual(r1.cookieValue, r2.cookieValue);
    assert.notEqual(r1.csrfToken, r2.csrfToken);
  });
});

// ─── validateSession() ──────────────────────────────────────────────────

describe('CreatorSessionManager — validateSession()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('validates a live session', () => {
    const svc = new CreatorSessionManager(db);
    const { cookieValue } = svc.createSession({ personId: 'person_1' });

    const result = svc.validateSession(cookieValue);
    assert.equal(result.valid, true);
    assert.ok(result.session);
    assert.equal(result.session!.personId, 'person_1');
  });

  it('rejects unknown cookie value', () => {
    const svc = new CreatorSessionManager(db);
    const result = svc.validateSession('totally-fake-cookie');
    assert.equal(result.valid, false);
    assert.equal(result.reason, 'not_found');
  });

  it('rejects empty cookie value', () => {
    const svc = new CreatorSessionManager(db);
    const result = svc.validateSession('');
    assert.equal(result.valid, false);
  });

  it('rejects revoked session', () => {
    const svc = new CreatorSessionManager(db);
    const { cookieValue } = svc.createSession({ personId: 'person_1' });
    svc.revokeSession(cookieValue);

    const result = svc.validateSession(cookieValue);
    assert.equal(result.valid, false);
    assert.equal(result.reason, 'revoked');
  });

  it('rejects expired session', () => {
    const svc = new CreatorSessionManager(db);
    const { cookieValue, sessionId } = svc.createSession({ personId: 'person_1' });

    // Manually expire the session
    const past = new Date(Date.now() - 86400_000).toISOString();
    db.prepare('UPDATE creator_sessions SET expires_at = ? WHERE session_id = ?').run(past, sessionId);

    const result = svc.validateSession(cookieValue);
    assert.equal(result.valid, false);
    assert.equal(result.reason, 'expired');
  });

  it('updates last_seen_at on valid session', () => {
    const svc = new CreatorSessionManager(db);
    const { cookieValue, sessionId } = svc.createSession({ personId: 'person_1' });

    const before: any = db.prepare('SELECT last_seen_at FROM creator_sessions WHERE session_id = ?').get(sessionId);

    // Small delay to ensure timestamps differ
    svc.validateSession(cookieValue);

    const after: any = db.prepare('SELECT last_seen_at FROM creator_sessions WHERE session_id = ?').get(sessionId);
    assert.ok(after.last_seen_at >= before.last_seen_at);
  });
});

// ─── validateCsrf() ────────────────────────────────────────────────────

describe('CreatorSessionManager — validateCsrf()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('accepts valid CSRF token matching the session', () => {
    const svc = new CreatorSessionManager(db);
    const { cookieValue, csrfToken } = svc.createSession({ personId: 'person_1' });

    assert.equal(svc.validateCsrf(cookieValue, csrfToken), true);
  });

  it('rejects wrong CSRF token', () => {
    const svc = new CreatorSessionManager(db);
    const { cookieValue } = svc.createSession({ personId: 'person_1' });

    assert.equal(svc.validateCsrf(cookieValue, 'wrong-token'), false);
  });

  it('rejects CSRF check for revoked session', () => {
    const svc = new CreatorSessionManager(db);
    const { cookieValue, csrfToken } = svc.createSession({ personId: 'person_1' });
    svc.revokeSession(cookieValue);

    assert.equal(svc.validateCsrf(cookieValue, csrfToken), false);
  });

  it('rejects empty inputs', () => {
    const svc = new CreatorSessionManager(db);
    assert.equal(svc.validateCsrf('', 'token'), false);
    assert.equal(svc.validateCsrf('cookie', ''), false);
  });
});

// ─── upgradeMfa() ──────────────────────────────────────────────────────

describe('CreatorSessionManager — upgradeMfa()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('sets mfa_verified to 1', () => {
    const svc = new CreatorSessionManager(db);
    const { cookieValue, sessionId } = svc.createSession({ personId: 'person_1' });

    const before: any = db.prepare('SELECT mfa_verified FROM creator_sessions WHERE session_id = ?').get(sessionId);
    assert.equal(before.mfa_verified, 0);

    svc.upgradeMfa(cookieValue);

    const after: any = db.prepare('SELECT mfa_verified FROM creator_sessions WHERE session_id = ?').get(sessionId);
    assert.equal(after.mfa_verified, 1);
  });

  it('validates session shows mfaVerified after upgrade', () => {
    const svc = new CreatorSessionManager(db);
    const { cookieValue } = svc.createSession({ personId: 'person_1' });

    svc.upgradeMfa(cookieValue);

    const result = svc.validateSession(cookieValue);
    assert.equal(result.valid, true);
    assert.equal(result.session?.mfaVerified, true);
  });
});

// ─── revokeSession() + revokeAllForPerson() ─────────────────────────────

describe('CreatorSessionManager — revocation', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('revokes a specific session', () => {
    const svc = new CreatorSessionManager(db);
    const { cookieValue } = svc.createSession({ personId: 'person_1' });

    svc.revokeSession(cookieValue);

    const result = svc.validateSession(cookieValue);
    assert.equal(result.valid, false);
    assert.equal(result.reason, 'revoked');
  });

  it('revokeAllForPerson revokes all sessions for a user', () => {
    const svc = new CreatorSessionManager(db);
    const s1 = svc.createSession({ personId: 'person_1' });
    const s2 = svc.createSession({ personId: 'person_1' });
    const s3 = svc.createSession({ personId: 'person_2' }); // different user

    const count = svc.revokeAllForPerson('person_1');
    assert.equal(count, 2);

    assert.equal(svc.validateSession(s1.cookieValue).valid, false);
    assert.equal(svc.validateSession(s2.cookieValue).valid, false);
    assert.equal(svc.validateSession(s3.cookieValue).valid, true); // untouched
  });
});

// ─── rotateSession() ────────────────────────────────────────────────────

describe('CreatorSessionManager — rotateSession()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('creates new session and revokes old one', () => {
    const svc = new CreatorSessionManager(db);
    const old = svc.createSession({ personId: 'person_1', mfaVerified: true });

    const rotated = svc.rotateSession(old.cookieValue);
    assert.ok(rotated, 'should return new session');
    assert.notEqual(rotated!.cookieValue, old.cookieValue);

    // Old session is revoked
    assert.equal(svc.validateSession(old.cookieValue).valid, false);

    // New session is valid
    const validation = svc.validateSession(rotated!.cookieValue);
    assert.equal(validation.valid, true);
    assert.equal(validation.session?.mfaVerified, true); // preserves MFA status
  });

  it('returns null for invalid cookie', () => {
    const svc = new CreatorSessionManager(db);
    const result = svc.rotateSession('nonexistent-cookie');
    assert.equal(result, null);
  });
});

// ─── getActiveSessions() ────────────────────────────────────────────────

describe('CreatorSessionManager — getActiveSessions()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('returns only active (non-revoked, non-expired) sessions', () => {
    const svc = new CreatorSessionManager(db);
    svc.createSession({ personId: 'person_1' });
    const s2 = svc.createSession({ personId: 'person_1' });
    svc.createSession({ personId: 'person_1' });

    // Revoke one
    svc.revokeSession(s2.cookieValue);

    const active = svc.getActiveSessions('person_1');
    assert.equal(active.length, 2);
  });

  it('returns empty for unknown user', () => {
    const svc = new CreatorSessionManager(db);
    const active = svc.getActiveSessions('nobody');
    assert.equal(active.length, 0);
  });
});

// ─── Concurrent session limit ───────────────────────────────────────────

describe('CreatorSessionManager — concurrent session limit', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('evicts a session when limit exceeded', () => {
    const svc = new CreatorSessionManager(db);
    const sessions = [];

    // Create sessions up to the limit (default 5)
    for (let i = 0; i < 5; i++) {
      sessions.push(svc.createSession({ personId: 'person_1' }));
    }

    // All 5 should be valid
    for (const s of sessions) {
      assert.equal(svc.validateSession(s.cookieValue).valid, true);
    }

    // Create a 6th — should evict one session to stay at limit
    const sixth = svc.createSession({ personId: 'person_1' });

    // Count how many of the original 5 are still valid
    const stillValid = sessions.filter(s => svc.validateSession(s.cookieValue).valid).length;
    // At least one must have been revoked
    assert.ok(stillValid <= 4, `Expected <= 4 still valid, got ${stillValid}`);

    // Newest (sixth) should be valid
    assert.equal(svc.validateSession(sixth.cookieValue).valid, true);

    // Total active sessions should be <= MAX_CONCURRENT_SESSIONS (5)
    const active = svc.getActiveSessions('person_1');
    assert.ok(active.length <= 5, `Expected <= 5 active sessions, got ${active.length}`);
  });
});

// ─── cleanupExpired() ───────────────────────────────────────────────────

describe('CreatorSessionManager — cleanupExpired()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('removes sessions expired more than 7 days ago', () => {
    const svc = new CreatorSessionManager(db);
    const { sessionId } = svc.createSession({ personId: 'person_1' });

    // Set expiry to 8 days ago
    const old = new Date(Date.now() - 8 * 86400_000).toISOString();
    db.prepare('UPDATE creator_sessions SET expires_at = ? WHERE session_id = ?').run(old, sessionId);

    const deleted = svc.cleanupExpired();
    assert.ok(deleted >= 1);

    const row = db.prepare('SELECT * FROM creator_sessions WHERE session_id = ?').get(sessionId);
    assert.equal(row, undefined);
  });

  it('preserves active sessions', () => {
    const svc = new CreatorSessionManager(db);
    const { sessionId } = svc.createSession({ personId: 'person_1' });

    const deleted = svc.cleanupExpired();
    // Session is fresh — should not be deleted
    const row = db.prepare('SELECT * FROM creator_sessions WHERE session_id = ?').get(sessionId);
    assert.ok(row, 'active session should remain');
  });
});

// ─── getStatistics() ────────────────────────────────────────────────────

describe('CreatorSessionManager — getStatistics()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('returns session statistics', () => {
    const svc = new CreatorSessionManager(db);
    svc.createSession({ personId: 'person_1' });
    svc.createSession({ personId: 'person_2' });

    const stats = svc.getStatistics();
    assert.ok(stats);
    assert.ok(stats.total_sessions >= 2);
    assert.ok(stats.active_sessions >= 2);
    assert.ok(stats.unique_users >= 2);
  });
});

// ─── Factory ────────────────────────────────────────────────────────────

describe('CreatorSessionManager — factory', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('createCreatorSessionManager returns a usable instance', () => {
    const svc = createCreatorSessionManager(db);
    assert.ok(svc instanceof CreatorSessionManager);
    const result = svc.createSession({ personId: 'factory_test' });
    assert.ok(result.cookieValue);
  });
});
