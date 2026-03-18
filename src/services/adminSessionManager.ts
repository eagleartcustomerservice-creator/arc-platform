/**
 * Admin Session Manager Service
 *
 * Manages admin user sessions with timeout and concurrency limits.
 * Enforces idle timeout, absolute timeout, and max concurrent sessions.
 */

import type { Database } from 'better-sqlite3';

// ============================================================================
// Configuration
// ============================================================================

const IDLE_TIMEOUT_MINUTES = parseInt(process.env.ADMIN_SESSION_IDLE_TIMEOUT || '30', 10);
const ABSOLUTE_TIMEOUT_MINUTES = parseInt(process.env.ADMIN_SESSION_ABSOLUTE_TIMEOUT || '480', 10); // 8 hours
const MAX_CONCURRENT_SESSIONS = parseInt(process.env.ADMIN_MAX_CONCURRENT_SESSIONS || '3', 10);

// ============================================================================
// Types
// ============================================================================

export interface AdminSession {
  sessionId: string;
  personId: string;
  email?: string;
  createdAt: string;
  lastActivityAt: string;
  expiresAt: string;
  idleTimeoutMinutes: number;
  ipAddress?: string;
  userAgent?: string;
  deviceFingerprint?: string;
  isActive: boolean;
  terminationReason?: string;
  terminatedAt?: string;
}

export interface CreateSessionParams {
  sessionId: string; // JWT jti claim
  personId: string;
  email?: string;
  ipAddress?: string;
  userAgent?: string;
  deviceFingerprint?: string;
  idleTimeoutMinutes?: number;
  absoluteTimeoutMinutes?: number;
}

export interface SessionValidationResult {
  valid: boolean;
  reason?: 'idle_timeout' | 'absolute_timeout' | 'terminated' | 'not_found';
  session?: AdminSession;
}

// ============================================================================
// Service
// ============================================================================

export class AdminSessionManager {
  constructor(private db: Database) {}

  /**
   * Create a new admin session
   * Enforces concurrent session limits
   */
  createSession(params: CreateSessionParams): void {
    const now = new Date().toISOString();
    const idleTimeout = params.idleTimeoutMinutes || IDLE_TIMEOUT_MINUTES;
    const absoluteTimeout = params.absoluteTimeoutMinutes || ABSOLUTE_TIMEOUT_MINUTES;

    const expiresAt = new Date(Date.now() + absoluteTimeout * 60_000).toISOString();

    // Enforce concurrent session limit
    this.enforceSessionLimit(params.personId);

    // Create session
    this.db.prepare(`
      INSERT INTO admin_sessions (
        session_id,
        person_id,
        email,
        created_at,
        last_activity_at,
        expires_at,
        idle_timeout_minutes,
        ip_address,
        user_agent,
        device_fingerprint,
        is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `).run(
      params.sessionId,
      params.personId,
      params.email || null,
      now,
      now,
      expiresAt,
      idleTimeout,
      params.ipAddress || null,
      params.userAgent || null,
      params.deviceFingerprint || null
    );
  }

  /**
   * Validate a session and update last activity
   * Returns validation result with reason if invalid
   */
  validateSession(sessionId: string): SessionValidationResult {
    const session = this.getSession(sessionId);

    if (!session) {
      return { valid: false, reason: 'not_found' };
    }

    if (!session.isActive) {
      return { valid: false, reason: 'terminated', session };
    }

    const now = Date.now();

    // Check absolute timeout
    const expiresAt = new Date(session.expiresAt).getTime();
    if (now > expiresAt) {
      this.terminateSession(sessionId, 'absolute_timeout');
      return { valid: false, reason: 'absolute_timeout', session };
    }

    // Check idle timeout
    const lastActivityAt = new Date(session.lastActivityAt).getTime();
    const idleTimeoutMs = session.idleTimeoutMinutes * 60_000;
    if (now - lastActivityAt > idleTimeoutMs) {
      this.terminateSession(sessionId, 'idle_timeout');
      return { valid: false, reason: 'idle_timeout', session };
    }

    // Session is valid - update last activity
    this.updateActivity(sessionId);

    return { valid: true, session };
  }

  /**
   * Update session last activity timestamp
   */
  updateActivity(sessionId: string): void {
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE admin_sessions
      SET last_activity_at = ?
      WHERE session_id = ? AND is_active = 1
    `).run(now, sessionId);
  }

  /**
   * Terminate a session
   */
  terminateSession(sessionId: string, reason: string): void {
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE admin_sessions
      SET
        is_active = 0,
        termination_reason = ?,
        terminated_at = ?
      WHERE session_id = ?
    `).run(reason, now, sessionId);
  }

  /**
   * Terminate all sessions for a user
   */
  terminateAllUserSessions(personId: string, reason: string = 'admin_action'): number {
    const now = new Date().toISOString();

    const result = this.db.prepare(`
      UPDATE admin_sessions
      SET
        is_active = 0,
        termination_reason = ?,
        terminated_at = ?
      WHERE person_id = ? AND is_active = 1
    `).run(reason, now, personId);

    return result.changes;
  }

  /**
   * Get a session by ID
   */
  getSession(sessionId: string): AdminSession | null {
    const row: any = this.db.prepare(`
      SELECT
        session_id as sessionId,
        person_id as personId,
        email,
        created_at as createdAt,
        last_activity_at as lastActivityAt,
        expires_at as expiresAt,
        idle_timeout_minutes as idleTimeoutMinutes,
        ip_address as ipAddress,
        user_agent as userAgent,
        device_fingerprint as deviceFingerprint,
        is_active as isActive,
        termination_reason as terminationReason,
        terminated_at as terminatedAt
      FROM admin_sessions
      WHERE session_id = ?
    `).get(sessionId);

    if (!row) return null;

    return {
      sessionId: row.sessionId,
      personId: row.personId,
      email: row.email,
      createdAt: row.createdAt,
      lastActivityAt: row.lastActivityAt,
      expiresAt: row.expiresAt,
      idleTimeoutMinutes: row.idleTimeoutMinutes,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      deviceFingerprint: row.deviceFingerprint,
      isActive: row.isActive === 1,
      terminationReason: row.terminationReason,
      terminatedAt: row.terminatedAt,
    };
  }

  /**
   * List all sessions for a user
   */
  getUserSessions(personId: string, activeOnly: boolean = false): AdminSession[] {
    let query = `
      SELECT
        session_id as sessionId,
        person_id as personId,
        email,
        created_at as createdAt,
        last_activity_at as lastActivityAt,
        expires_at as expiresAt,
        idle_timeout_minutes as idleTimeoutMinutes,
        ip_address as ipAddress,
        user_agent as userAgent,
        device_fingerprint as deviceFingerprint,
        is_active as isActive,
        termination_reason as terminationReason,
        terminated_at as terminatedAt
      FROM admin_sessions
      WHERE person_id = ?
    `;

    if (activeOnly) {
      query += ' AND is_active = 1';
    }

    query += ' ORDER BY last_activity_at DESC';

    const rows: any[] = this.db.prepare(query).all(personId);

    return rows.map(row => ({
      sessionId: row.sessionId,
      personId: row.personId,
      email: row.email,
      createdAt: row.createdAt,
      lastActivityAt: row.lastActivityAt,
      expiresAt: row.expiresAt,
      idleTimeoutMinutes: row.idleTimeoutMinutes,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      deviceFingerprint: row.deviceFingerprint,
      isActive: row.isActive === 1,
      terminationReason: row.terminationReason,
      terminatedAt: row.terminatedAt,
    }));
  }

  /**
   * Enforce concurrent session limit for a user
   * Terminates oldest inactive sessions if limit exceeded
   */
  private enforceSessionLimit(personId: string): void {
    const activeSessions = this.getUserSessions(personId, true);

    if (activeSessions.length < MAX_CONCURRENT_SESSIONS) {
      return; // Under limit
    }

    // Sort by last activity (oldest first)
    activeSessions.sort((a, b) =>
      new Date(a.lastActivityAt).getTime() - new Date(b.lastActivityAt).getTime()
    );

    // Terminate oldest sessions to make room
    const sessionsToTerminate = activeSessions.length - MAX_CONCURRENT_SESSIONS + 1;

    for (let i = 0; i < sessionsToTerminate; i++) {
      this.terminateSession(
        activeSessions[i].sessionId,
        'concurrent_session_limit'
      );
    }
  }

  /**
   * Clean up expired sessions
   * Soft-deletes sessions that have expired
   */
  cleanupExpiredSessions(): number {
    const now = new Date().toISOString();

    const result = this.db.prepare(`
      UPDATE admin_sessions
      SET
        is_active = 0,
        termination_reason = 'expired',
        terminated_at = ?
      WHERE is_active = 1
        AND (
          expires_at < ?
          OR datetime(last_activity_at, '+' || idle_timeout_minutes || ' minutes') < ?
        )
    `).run(now, now, now);

    return result.changes;
  }

  /**
   * Get session statistics
   */
  getStatistics(): any {
    const stats: any = this.db.prepare(`
      SELECT
        COUNT(*) as total_sessions,
        SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as active_sessions,
        COUNT(DISTINCT person_id) as unique_users,
        COUNT(DISTINCT CASE WHEN is_active = 1 THEN person_id END) as active_users,
        AVG(CASE WHEN is_active = 1 THEN
          (julianday('now') - julianday(last_activity_at)) * 24 * 60
        END) as avg_idle_time_minutes
      FROM admin_sessions
      WHERE created_at > datetime('now', '-7 days')
    `).get();

    // Get termination reason breakdown
    const terminationReasons: any[] = this.db.prepare(`
      SELECT
        termination_reason,
        COUNT(*) as count
      FROM admin_sessions
      WHERE is_active = 0
        AND terminated_at > datetime('now', '-7 days')
      GROUP BY termination_reason
    `).all();

    return {
      ...stats,
      terminationReasons,
      config: {
        idleTimeoutMinutes: IDLE_TIMEOUT_MINUTES,
        absoluteTimeoutMinutes: ABSOLUTE_TIMEOUT_MINUTES,
        maxConcurrentSessions: MAX_CONCURRENT_SESSIONS,
      },
    };
  }
}

/**
 * Factory function to create admin session manager instance
 */
export function createAdminSessionManager(db: Database): AdminSessionManager {
  return new AdminSessionManager(db);
}
