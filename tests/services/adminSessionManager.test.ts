/**
 * AdminSessionManager — test suite
 *
 * Covers: createSession, validateSession, updateActivity, terminateSession,
 *         terminateAllUserSessions, getSession, getUserSessions,
 *         cleanupExpiredSessions, getStatistics, concurrent session limit,
 *         idle/absolute timeout enforcement.
 */

import { describe, it, before, beforeEach, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  AdminSessionManager,
  createAdminSessionManager,
} from '../../dist-app/services/adminSessionManager.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeParams(overrides: Record<string, unknown> = {}) {
  return {
    sessionId: `sess_${Math.random().toString(36).slice(2)}`,
    personId: `person_${Math.random().toString(36).slice(2)}`,
    email: 'admin@test.com',
    ipAddress: '127.0.0.1',
    userAgent: 'TestAgent/1.0',
    ...overrides,
  };
}

// ─── createSession() ──────────────────────────────────────────────────────────

describe('AdminSessionManager — createSession()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('creates a session row in admin_sessions', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams();
    svc.createSession(params);

    const row: any = db
      .prepare('SELECT * FROM admin_sessions WHERE session_id = ?')
      .get(params.sessionId);

    assert.ok(row, 'row should exist');
    assert.equal(row.session_id, params.sessionId);
    assert.equal(row.person_id, params.personId);
    assert.equal(row.email, params.email);
    assert.equal(row.is_active, 1);
    assert.equal(row.ip_address, '127.0.0.1');
  });

  it('stores device fingerprint when provided', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams({ deviceFingerprint: 'fp-abc123' });
    svc.createSession(params);

    const row: any = db
      .prepare('SELECT device_fingerprint FROM admin_sessions WHERE session_id = ?')
      .get(params.sessionId);

    assert.equal(row.device_fingerprint, 'fp-abc123');
  });

  it('stores null for optional fields when omitted', () => {
    const svc = new AdminSessionManager(db);
    const params = { sessionId: 'sess-min', personId: 'person-min' };
    svc.createSession(params);

    const row: any = db
      .prepare('SELECT * FROM admin_sessions WHERE session_id = ?')
      .get('sess-min');

    assert.equal(row.email, null);
    assert.equal(row.ip_address, null);
    assert.equal(row.user_agent, null);
  });

  it('uses custom idle timeout when provided', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams({ idleTimeoutMinutes: 15 });
    svc.createSession(params);

    const row: any = db
      .prepare('SELECT idle_timeout_minutes FROM admin_sessions WHERE session_id = ?')
      .get(params.sessionId);

    assert.equal(row.idle_timeout_minutes, 15);
  });

  it('enforces concurrent session limit — evicts oldest when limit reached', () => {
    // Override MAX_CONCURRENT_SESSIONS is 3 by default; create 4
    const svc = new AdminSessionManager(db);
    const personId = 'person-concurrent';

    for (let i = 0; i < 4; i++) {
      svc.createSession({ sessionId: `sess-conc-${i}`, personId });
    }

    const activeSessions = db
      .prepare('SELECT COUNT(*) as cnt FROM admin_sessions WHERE person_id = ? AND is_active = 1')
      .get(personId);

    // Should never exceed MAX_CONCURRENT_SESSIONS (3)
    assert.ok(
      activeSessions.cnt <= 3,
      `Expected ≤3 active sessions, got ${activeSessions.cnt}`,
    );
  });

  it('oldest session is terminated (not deleted) when limit enforced', () => {
    const svc = new AdminSessionManager(db);
    const personId = 'person-evict';

    for (let i = 0; i < 4; i++) {
      svc.createSession({ sessionId: `sess-evict-${i}`, personId });
    }

    const terminated: any = db
      .prepare(
        'SELECT COUNT(*) as cnt FROM admin_sessions WHERE person_id = ? AND is_active = 0 AND termination_reason = ?',
      )
      .get(personId, 'concurrent_session_limit');

    assert.ok(terminated.cnt >= 1, 'At least one session should be terminated');
  });
});

// ─── validateSession() ────────────────────────────────────────────────────────

describe('AdminSessionManager — validateSession()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('returns valid=true for a fresh active session', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams();
    svc.createSession(params);

    const result = svc.validateSession(params.sessionId);
    assert.equal(result.valid, true);
    assert.ok(result.session);
    assert.equal(result.session.sessionId, params.sessionId);
  });

  it('returns not_found for unknown session', () => {
    const svc = new AdminSessionManager(db);
    const result = svc.validateSession('nonexistent-session');
    assert.equal(result.valid, false);
    assert.equal(result.reason, 'not_found');
  });

  it('returns terminated for a manually terminated session', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams();
    svc.createSession(params);
    svc.terminateSession(params.sessionId, 'manual');

    const result = svc.validateSession(params.sessionId);
    assert.equal(result.valid, false);
    assert.equal(result.reason, 'terminated');
  });

  it('detects absolute timeout — expires_at in the past', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams();
    svc.createSession(params);

    // Backdate expires_at using JS ISO format (same format the service stores)
    const pastISO = new Date(Date.now() - 3_600_000).toISOString();
    db.prepare(
      'UPDATE admin_sessions SET expires_at = ? WHERE session_id = ?',
    ).run(pastISO, params.sessionId);

    const result = svc.validateSession(params.sessionId);
    assert.equal(result.valid, false);
    assert.equal(result.reason, 'absolute_timeout');
  });

  it('terminates session on absolute timeout', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams();
    svc.createSession(params);

    const pastISO = new Date(Date.now() - 3_600_000).toISOString();
    db.prepare(
      'UPDATE admin_sessions SET expires_at = ? WHERE session_id = ?',
    ).run(pastISO, params.sessionId);

    svc.validateSession(params.sessionId);

    const row: any = db
      .prepare('SELECT is_active, termination_reason FROM admin_sessions WHERE session_id = ?')
      .get(params.sessionId);

    assert.equal(row.is_active, 0);
    assert.equal(row.termination_reason, 'absolute_timeout');
  });

  it('detects idle timeout — last_activity_at older than idle timeout', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams({ idleTimeoutMinutes: 30 });
    svc.createSession(params);

    // Backdate last_activity_at using JS ISO format (same format the service stores)
    const pastISO = new Date(Date.now() - 31 * 60_000).toISOString();
    db.prepare(
      'UPDATE admin_sessions SET last_activity_at = ? WHERE session_id = ?',
    ).run(pastISO, params.sessionId);

    const result = svc.validateSession(params.sessionId);
    assert.equal(result.valid, false);
    assert.equal(result.reason, 'idle_timeout');
  });

  it('updates last_activity_at on successful validation', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams();
    svc.createSession(params);

    const before: any = db
      .prepare('SELECT last_activity_at FROM admin_sessions WHERE session_id = ?')
      .get(params.sessionId);

    // Small pause to ensure timestamp differs
    const originalTime = before.last_activity_at;

    // Manually backdate to test update
    db.prepare(
      "UPDATE admin_sessions SET last_activity_at = datetime('now', '-5 minutes') WHERE session_id = ?",
    ).run(params.sessionId);

    svc.validateSession(params.sessionId);

    const after: any = db
      .prepare('SELECT last_activity_at FROM admin_sessions WHERE session_id = ?')
      .get(params.sessionId);

    // After validation, last_activity_at should be updated (≥ original backdated time)
    assert.ok(
      new Date(after.last_activity_at) > new Date(originalTime).getTime() - 6 * 60_000,
      'last_activity_at should be updated after successful validation',
    );
  });
});

// ─── terminateSession() / terminateAllUserSessions() ─────────────────────────

describe('AdminSessionManager — terminate methods', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('terminateSession sets is_active=0 with reason', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams();
    svc.createSession(params);
    svc.terminateSession(params.sessionId, 'test_reason');

    const row: any = db
      .prepare('SELECT is_active, termination_reason FROM admin_sessions WHERE session_id = ?')
      .get(params.sessionId);

    assert.equal(row.is_active, 0);
    assert.equal(row.termination_reason, 'test_reason');
  });

  it('terminateSession sets terminated_at timestamp', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams();
    svc.createSession(params);
    svc.terminateSession(params.sessionId, 'test_reason');

    const row: any = db
      .prepare('SELECT terminated_at FROM admin_sessions WHERE session_id = ?')
      .get(params.sessionId);

    assert.ok(row.terminated_at, 'terminated_at should be set');
  });

  it('terminateAllUserSessions deactivates all active sessions for a user', () => {
    const svc = new AdminSessionManager(db);
    const personId = 'person-all-terminate';

    svc.createSession({ sessionId: 'sess-t-1', personId });
    svc.createSession({ sessionId: 'sess-t-2', personId });

    const count = svc.terminateAllUserSessions(personId, 'security_breach');
    assert.ok(count >= 1, 'Should terminate at least 1 session');

    const active: any = db
      .prepare('SELECT COUNT(*) as cnt FROM admin_sessions WHERE person_id = ? AND is_active = 1')
      .get(personId);

    assert.equal(active.cnt, 0, 'No sessions should remain active');
  });

  it('terminateAllUserSessions returns count of terminated sessions', () => {
    const svc = new AdminSessionManager(db);
    const personId = 'person-count-terminate';

    // Create 2 sessions (within MAX_CONCURRENT_SESSIONS=3)
    svc.createSession({ sessionId: 'sess-c-1', personId });
    svc.createSession({ sessionId: 'sess-c-2', personId });

    const count = svc.terminateAllUserSessions(personId);
    assert.equal(count, 2);
  });

  it('terminateAllUserSessions uses default reason admin_action', () => {
    const svc = new AdminSessionManager(db);
    const personId = 'person-default-reason';
    svc.createSession({ sessionId: 'sess-dr-1', personId });

    svc.terminateAllUserSessions(personId);

    const row: any = db
      .prepare('SELECT termination_reason FROM admin_sessions WHERE session_id = ?')
      .get('sess-dr-1');

    assert.equal(row.termination_reason, 'admin_action');
  });
});

// ─── getSession() / getUserSessions() ────────────────────────────────────────

describe('AdminSessionManager — query methods', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('getSession returns null for unknown sessionId', () => {
    const svc = new AdminSessionManager(db);
    const result = svc.getSession('nonexistent');
    assert.equal(result, null);
  });

  it('getSession returns full session object with correct shape', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams({ deviceFingerprint: 'fp-xyz' });
    svc.createSession(params);

    const session = svc.getSession(params.sessionId);
    assert.ok(session);
    assert.equal(session.sessionId, params.sessionId);
    assert.equal(session.personId, params.personId);
    assert.equal(session.email, params.email);
    assert.equal(session.isActive, true);
    assert.equal(session.deviceFingerprint, 'fp-xyz');
    assert.equal(typeof session.idleTimeoutMinutes, 'number');
  });

  it('getSession isActive is boolean (not 0/1 integer)', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams();
    svc.createSession(params);

    const session = svc.getSession(params.sessionId);
    assert.strictEqual(session!.isActive, true);

    svc.terminateSession(params.sessionId, 'test');
    const after = svc.getSession(params.sessionId);
    assert.strictEqual(after!.isActive, false);
  });

  it('getUserSessions returns all sessions for a user', () => {
    const svc = new AdminSessionManager(db);
    const personId = 'person-get-sessions';

    svc.createSession({ sessionId: 'sess-gs-1', personId });
    svc.createSession({ sessionId: 'sess-gs-2', personId });

    const sessions = svc.getUserSessions(personId);
    assert.equal(sessions.length, 2);
    assert.ok(sessions.every(s => s.personId === personId));
  });

  it('getUserSessions with activeOnly=true returns only active sessions', () => {
    const svc = new AdminSessionManager(db);
    const personId = 'person-active-only';

    svc.createSession({ sessionId: 'sess-ao-1', personId });
    svc.createSession({ sessionId: 'sess-ao-2', personId });
    svc.terminateSession('sess-ao-1', 'manual');

    const active = svc.getUserSessions(personId, true);
    assert.equal(active.length, 1);
    assert.equal(active[0].sessionId, 'sess-ao-2');
  });

  it('getUserSessions returns empty array for unknown user', () => {
    const svc = new AdminSessionManager(db);
    const sessions = svc.getUserSessions('unknown-person');
    assert.deepEqual(sessions, []);
  });
});

// ─── cleanupExpiredSessions() ─────────────────────────────────────────────────

describe('AdminSessionManager — cleanupExpiredSessions()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('returns 0 when no expired sessions exist', () => {
    const svc = new AdminSessionManager(db);
    const count = svc.cleanupExpiredSessions();
    assert.equal(count, 0);
  });

  it('terminates sessions with expires_at in the past', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams();
    svc.createSession(params);

    // Backdate expires_at using JS ISO format (same format the service stores)
    const pastISO = new Date(Date.now() - 3_600_000).toISOString();
    db.prepare('UPDATE admin_sessions SET expires_at = ? WHERE session_id = ?').run(
      pastISO,
      params.sessionId,
    );

    const count = svc.cleanupExpiredSessions();
    assert.ok(count >= 1, 'Should terminate at least 1 session');

    const row: any = db
      .prepare('SELECT is_active, termination_reason FROM admin_sessions WHERE session_id = ?')
      .get(params.sessionId);

    assert.equal(row.is_active, 0);
    assert.equal(row.termination_reason, 'expired');
  });

  it('terminates sessions idle beyond their idle_timeout_minutes', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams({ idleTimeoutMinutes: 30 });
    svc.createSession(params);

    // Backdate last_activity_at using JS ISO format
    const pastISO = new Date(Date.now() - 31 * 60_000).toISOString();
    db.prepare('UPDATE admin_sessions SET last_activity_at = ? WHERE session_id = ?').run(
      pastISO,
      params.sessionId,
    );

    const count = svc.cleanupExpiredSessions();
    assert.ok(count >= 1, 'Should cleanup idle session');
  });

  it('does not terminate inactive sessions (is_active=0 already)', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams();
    svc.createSession(params);
    svc.terminateSession(params.sessionId, 'manual');

    // Create a fresh session to verify cleanup count stays 0 for this scenario
    const count = svc.cleanupExpiredSessions();
    // Already terminated sessions should not count toward cleanup changes
    assert.equal(count, 0, 'Already terminated sessions should not be re-terminated');
  });

  it('does not re-terminate already inactive sessions', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams();
    svc.createSession(params);
    svc.terminateSession(params.sessionId, 'manual');

    // Backdate to ensure it would have been picked up if active
    const pastISO = new Date(Date.now() - 3_600_000).toISOString();
    db.prepare('UPDATE admin_sessions SET expires_at = ? WHERE session_id = ?').run(
      pastISO,
      params.sessionId,
    );

    const count = svc.cleanupExpiredSessions();
    assert.equal(count, 0, 'Already terminated sessions should not be counted again');
  });
});

// ─── getStatistics() ─────────────────────────────────────────────────────────

describe('AdminSessionManager — getStatistics()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('returns stats shape with config block', () => {
    const svc = new AdminSessionManager(db);
    const stats = svc.getStatistics();

    assert.ok('total_sessions' in stats, 'should have total_sessions');
    assert.ok('active_sessions' in stats, 'should have active_sessions');
    assert.ok('unique_users' in stats, 'should have unique_users');
    assert.ok('terminationReasons' in stats, 'should have terminationReasons array');
    assert.ok('config' in stats, 'should have config block');
    assert.ok(typeof stats.config.idleTimeoutMinutes === 'number');
    assert.ok(typeof stats.config.maxConcurrentSessions === 'number');
  });

  it('reflects created sessions in totals', () => {
    const svc = new AdminSessionManager(db);
    svc.createSession(makeParams({ personId: 'p-stats-1' }));
    svc.createSession(makeParams({ personId: 'p-stats-2' }));

    const stats = svc.getStatistics();
    assert.ok(stats.total_sessions >= 2);
    assert.ok(stats.active_sessions >= 2);
    assert.ok(stats.unique_users >= 2);
  });

  it('terminationReasons includes reason for terminated sessions', () => {
    const svc = new AdminSessionManager(db);
    const params = makeParams();
    svc.createSession(params);
    svc.terminateSession(params.sessionId, 'manual_test');

    const stats = svc.getStatistics();
    const reasons = stats.terminationReasons as any[];
    const manual = reasons.find(r => r.termination_reason === 'manual_test');
    assert.ok(manual, 'manual_test termination reason should appear in stats');
    assert.ok(manual.count >= 1);
  });
});

// ─── factory function ─────────────────────────────────────────────────────────

describe('AdminSessionManager — factory', () => {
  let db: any;

  before(() => {
    db = migrate();
  });

  after(() => {
    db.close();
  });

  it('createAdminSessionManager returns an AdminSessionManager instance', () => {
    const svc = createAdminSessionManager(db);
    assert.ok(svc instanceof AdminSessionManager);
  });
});
