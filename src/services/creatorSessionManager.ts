/**
 * Creator Session Manager
 *
 * Server-managed sessions for the creator portal (artist portal).
 * Uses httpOnly cookies instead of JWT in localStorage.
 *
 * Session flow:
 *   1. Login → createSession() → returns raw cookie value + CSRF token
 *   2. Every request → validateSession(cookieValue) → checks hash, expiry, revocation
 *   3. Mutations → validateCsrf(cookieValue, headerToken) → double-submit check
 *   4. MFA verify → upgradeMfa(cookieValue) → sets mfa_verified = 1
 *   5. Logout → revokeSession(cookieValue)
 *
 * Security:
 *   - Cookie values are random 256-bit tokens (base64url)
 *   - Only SHA-256 hashes stored in DB — raw values never persisted
 *   - CSRF tokens are separate random values, also hashed
 *   - Concurrent session limits enforced (oldest evicted)
 *   - Expired / revoked sessions cleaned up periodically
 */

import { randomBytes, createHash } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';

// ============================================================================
// Configuration
// ============================================================================

const SESSION_TTL_HOURS = parseInt(process.env.CREATOR_SESSION_TTL_HOURS || '12', 10);
const MAX_CONCURRENT_SESSIONS = parseInt(process.env.CREATOR_MAX_CONCURRENT_SESSIONS || '5', 10);

// ============================================================================
// Types
// ============================================================================

export interface CreatorSession {
  sessionId: string;
  personId: string;
  mfaVerified: boolean;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  revokedAt: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface CreateSessionParams {
  personId: string;
  ipAddress?: string;
  userAgent?: string;
  mfaVerified?: boolean;
}

export interface CreateSessionResult {
  sessionId: string;
  cookieValue: string;
  csrfToken: string;
  expiresAt: string;
}

export interface SessionValidationResult {
  valid: boolean;
  reason?: 'expired' | 'revoked' | 'not_found';
  session?: CreatorSession;
}

// ============================================================================
// Helpers
// ============================================================================

function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

function mapRow(row: any): CreatorSession {
  return {
    sessionId: row.session_id,
    personId: row.person_id,
    mfaVerified: row.mfa_verified === 1,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at || null,
    ipAddress: row.ip_address || null,
    userAgent: row.user_agent || null,
  };
}

// ============================================================================
// Service
// ============================================================================

export class CreatorSessionManager {
  constructor(private db: Database) {}

  /**
   * Create a new server-managed session.
   * Returns the raw cookie value and CSRF token (never stored in DB).
   */
  createSession(params: CreateSessionParams): CreateSessionResult {
    const sessionId = randomUUID();
    const cookieValue = generateToken();
    const csrfToken = generateToken();
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600_000).toISOString();

    // Enforce concurrent session limit
    this.enforceSessionLimit(params.personId);

    this.db.prepare(`
      INSERT INTO creator_sessions (
        session_id, person_id, session_hash, csrf_token_hash,
        mfa_verified, created_at, last_seen_at, expires_at,
        ip_address, user_agent
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      sessionId,
      params.personId,
      sha256(cookieValue),
      sha256(csrfToken),
      params.mfaVerified ? 1 : 0,
      now,
      now,
      expiresAt,
      params.ipAddress || null,
      params.userAgent || null,
    );

    return { sessionId, cookieValue, csrfToken, expiresAt };
  }

  /**
   * Validate a session by hashing the cookie value and looking up the record.
   * Updates last_seen_at on success.
   */
  validateSession(cookieValue: string): SessionValidationResult {
    if (!cookieValue) return { valid: false, reason: 'not_found' };

    const hash = sha256(cookieValue);
    const row: any = this.db.prepare(`
      SELECT * FROM creator_sessions WHERE session_hash = ?
    `).get(hash);

    if (!row) return { valid: false, reason: 'not_found' };

    const session = mapRow(row);

    if (session.revokedAt) {
      return { valid: false, reason: 'revoked', session };
    }

    if (new Date(session.expiresAt).getTime() < Date.now()) {
      return { valid: false, reason: 'expired', session };
    }

    // Update last_seen_at
    this.db.prepare(`
      UPDATE creator_sessions SET last_seen_at = ? WHERE session_id = ?
    `).run(new Date().toISOString(), session.sessionId);

    return { valid: true, session };
  }

  /**
   * Validate CSRF token against the session's stored hash.
   * Used for double-submit cookie defense on state-changing requests.
   */
  validateCsrf(cookieValue: string, csrfHeader: string): boolean {
    if (!cookieValue || !csrfHeader) return false;

    const sessionHash = sha256(cookieValue);
    const row: any = this.db.prepare(`
      SELECT csrf_token_hash FROM creator_sessions
      WHERE session_hash = ? AND revoked_at IS NULL
    `).get(sessionHash);

    if (!row) return false;
    return row.csrf_token_hash === sha256(csrfHeader);
  }

  /**
   * Upgrade session to MFA-verified status.
   * Called after successful TOTP/backup code verification.
   */
  upgradeMfa(cookieValue: string): void {
    const hash = sha256(cookieValue);
    this.db.prepare(`
      UPDATE creator_sessions SET mfa_verified = 1
      WHERE session_hash = ? AND revoked_at IS NULL
    `).run(hash);
  }

  /**
   * Revoke a single session (logout).
   */
  revokeSession(cookieValue: string): void {
    const hash = sha256(cookieValue);
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE creator_sessions SET revoked_at = ?
      WHERE session_hash = ? AND revoked_at IS NULL
    `).run(now, hash);
  }

  /**
   * Rotate session: revoke old, create new (for privilege escalation).
   * Returns new cookie value and CSRF token.
   */
  rotateSession(oldCookieValue: string): CreateSessionResult | null {
    const validation = this.validateSession(oldCookieValue);
    if (!validation.valid || !validation.session) return null;

    const session = validation.session;
    this.revokeSession(oldCookieValue);

    return this.createSession({
      personId: session.personId,
      ipAddress: session.ipAddress || undefined,
      userAgent: session.userAgent || undefined,
      mfaVerified: session.mfaVerified,
    });
  }

  /**
   * Revoke all sessions for a person (password change, security event).
   */
  revokeAllForPerson(personId: string): number {
    const now = new Date().toISOString();
    const result = this.db.prepare(`
      UPDATE creator_sessions SET revoked_at = ?
      WHERE person_id = ? AND revoked_at IS NULL
    `).run(now, personId);
    return result.changes;
  }

  /**
   * Get all active sessions for a person.
   */
  getActiveSessions(personId: string): CreatorSession[] {
    const rows: any[] = this.db.prepare(`
      SELECT * FROM creator_sessions
      WHERE person_id = ? AND revoked_at IS NULL AND expires_at > datetime('now')
      ORDER BY last_seen_at DESC
    `).all(personId);
    return rows.map(mapRow);
  }

  /**
   * Clean up expired and long-revoked sessions.
   */
  cleanupExpired(): number {
    const cutoff = new Date(Date.now() - 7 * 86400_000).toISOString(); // 7 days
    const result = this.db.prepare(`
      DELETE FROM creator_sessions
      WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)
    `).run(cutoff, cutoff);
    return result.changes;
  }

  /**
   * Get session statistics.
   */
  getStatistics(): any {
    return this.db.prepare(`
      SELECT
        COUNT(*) as total_sessions,
        SUM(CASE WHEN revoked_at IS NULL AND expires_at > datetime('now') THEN 1 ELSE 0 END) as active_sessions,
        COUNT(DISTINCT person_id) as unique_users,
        COUNT(DISTINCT CASE WHEN revoked_at IS NULL AND expires_at > datetime('now') THEN person_id END) as active_users
      FROM creator_sessions
      WHERE created_at > datetime('now', '-7 days')
    `).get();
  }

  // ── Private ─────────────────────────────────────────────────────────────

  /**
   * Enforce concurrent session limit by revoking oldest sessions.
   */
  private enforceSessionLimit(personId: string): void {
    const active = this.getActiveSessions(personId);
    if (active.length < MAX_CONCURRENT_SESSIONS) return;

    // Revoke oldest sessions to make room
    const toRevoke = active.length - MAX_CONCURRENT_SESSIONS + 1;
    const oldest = active.slice(-toRevoke); // sorted newest-first, so slice from end
    const now = new Date().toISOString();

    for (const session of oldest) {
      this.db.prepare(`
        UPDATE creator_sessions SET revoked_at = ?
        WHERE session_id = ? AND revoked_at IS NULL
      `).run(now, session.sessionId);
    }
  }
}

// ============================================================================
// Factory
// ============================================================================

export function createCreatorSessionManager(db: Database): CreatorSessionManager {
  return new CreatorSessionManager(db);
}
