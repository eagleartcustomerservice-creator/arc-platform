/**
 * Creator Auth Routes
 *
 * Cookie-based session authentication for the creator portal (artist portal).
 * Replaces JWT-in-localStorage with server-managed httpOnly cookie sessions.
 *
 * Endpoints:
 *   POST /auth/creator/login     — email + password → session cookie + CSRF token
 *   POST /auth/creator/mfa-verify — MFA challenge → session cookie (mfa_verified=1)
 *   POST /auth/creator/logout    — revoke session, clear cookies
 *   GET  /auth/creator/me        — return current actor from session
 */

import { FastifyPluginAsync } from 'fastify';
import { createHash, randomUUID } from 'node:crypto';
import { verifyPassword } from '../auth/password.js';
import { capsFromRoles } from '../auth/caps.js';
import { MfaService } from '../services/mfa.js';
import type { CreatorSessionManager } from '../services/creatorSessionManager.js';

// ── Constants ────────────────────────────────────────────────────────────

const COOKIE_OPTIONS_SESSION = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 12 * 60 * 60, // 12 hours in seconds
};

const COOKIE_OPTIONS_CSRF = {
  httpOnly: false, // JS-readable for double-submit
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 12 * 60 * 60,
};

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

// ── Helpers ──────────────────────────────────────────────────────────────

function deriveAuditSignature(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function writeAuditEvent(params: {
  db: any;
  logger: any;
  actorPersonId: string;
  action: 'create' | 'update' | 'revoke';
  objectType: string;
  objectId: string;
  reasonCode: string;
  note?: string;
  ipRef?: string;
  deviceRef?: string;
}) {
  try {
    const timestamp = new Date().toISOString();
    const eventId = randomUUID();
    const signatureHash = deriveAuditSignature({
      eventId,
      timestamp,
      actor_person_id: params.actorPersonId,
      action: params.action,
      object_type: params.objectType,
      object_id: params.objectId,
      reason_code: params.reasonCode,
    });

    params.db.prepare(`
      INSERT INTO audit_events (
        event_id, timestamp, actor_person_id, action, object_type, object_id,
        reason_code, note, ip_ref, device_ref, signature_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      eventId, timestamp, params.actorPersonId, params.action,
      params.objectType, params.objectId, params.reasonCode,
      params.note ?? null, params.ipRef ?? null, params.deviceRef ?? null,
      signatureHash,
    );
  } catch (error: any) {
    params.logger.error({ error: error.message }, 'Failed to write creator auth audit event');
  }
}

function buildActorResponse(db: any, personId: string) {
  const person: any = db.prepare(`
    SELECT person_id, identity_type, email, full_name, tier, wallet_address, role_overrides_json
    FROM people WHERE person_id = ?
  `).get(personId);
  if (!person) return null;

  const roles: string[] = [person.identity_type || 'user'];
  if (person.role_overrides_json) {
    try {
      const overrides = JSON.parse(person.role_overrides_json);
      if (Array.isArray(overrides)) roles.push(...overrides);
    } catch { /* ignore */ }
  }

  const caps = capsFromRoles(roles);

  return {
    person_id: person.person_id,
    identity_type: person.identity_type,
    email: person.email,
    full_name: person.full_name,
    tier: person.tier,
    roles,
    caps,
  };
}

// ── Routes ───────────────────────────────────────────────────────────────

const creatorAuthRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const sessionManager = (fastify as any).creatorSessionManager as CreatorSessionManager;

  // ── POST /auth/creator/login ─────────────────────────────────────────
  fastify.post('/auth/creator/login', async (request, reply) => {
    const { email, password } = request.body as { email?: string; password?: string };

    if (!email || !password) {
      return reply.code(400).send({ ok: false, error: 'INVALID_INPUT', reason: 'Email and password required' });
    }

    // Lookup person by email, falling back to person_id (for Lab ID login)
    const identifier = email.toLowerCase().trim();
    const person: any = db.prepare(
      'SELECT person_id, email, full_name, identity_type FROM people WHERE email = ? LIMIT 1',
    ).get(identifier)
      ?? db.prepare(
        'SELECT person_id, email, full_name, identity_type FROM people WHERE person_id = ? LIMIT 1',
      ).get(identifier);

    if (!person) {
      return reply.code(401).send({ ok: false, error: 'INVALID_CREDENTIALS', reason: 'Invalid email or password' });
    }

    // Lookup credentials
    const creds: any = db.prepare(
      'SELECT password_hash, password_salt, password_algorithm, failed_attempts, locked_until, disabled_at FROM person_credentials WHERE person_id = ?',
    ).get(person.person_id);

    if (!creds) {
      return reply.code(401).send({ ok: false, error: 'INVALID_CREDENTIALS', reason: 'Invalid email or password' });
    }

    // Check disabled
    if (creds.disabled_at) {
      return reply.code(403).send({ ok: false, error: 'ACCOUNT_DISABLED', reason: 'Account is disabled' });
    }

    // Check lockout
    if (creds.locked_until && new Date(creds.locked_until).getTime() > Date.now()) {
      return reply.code(429).send({ ok: false, error: 'ACCOUNT_LOCKED', reason: 'Account temporarily locked due to failed attempts' });
    }

    // Verify password
    const passwordValid = verifyPassword(password, creds.password_salt, creds.password_hash);

    if (!passwordValid) {
      // Increment failed attempts + lockout
      const attempts = (creds.failed_attempts || 0) + 1;
      const lockedUntil = attempts >= MAX_FAILED_ATTEMPTS
        ? new Date(Date.now() + LOCKOUT_MS).toISOString()
        : null;

      db.prepare('UPDATE person_credentials SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE person_id = ?')
        .run(attempts, lockedUntil, new Date().toISOString(), person.person_id);

      writeAuditEvent({
        db, logger: fastify.log,
        actorPersonId: person.person_id,
        action: 'update',
        objectType: 'creator_session',
        objectId: person.person_id,
        reasonCode: 'login_failed',
        note: `Failed login attempt ${attempts}`,
        ipRef: request.ip,
        deviceRef: request.headers['user-agent'] as string,
      });

      return reply.code(401).send({ ok: false, error: 'INVALID_CREDENTIALS', reason: 'Invalid email or password' });
    }

    // Reset failed attempts on success
    db.prepare('UPDATE person_credentials SET failed_attempts = 0, locked_until = NULL, last_verified_at = ?, updated_at = ? WHERE person_id = ?')
      .run(new Date().toISOString(), new Date().toISOString(), person.person_id);

    // Check MFA enrollment
    const mfaService = new MfaService(db);
    const mfaEnabled = mfaService.isMfaEnabled(person.person_id);

    if (mfaEnabled) {
      // Create MFA challenge — don't create session yet
      const challengeId = mfaService.createChallenge(person.person_id, randomUUID());

      writeAuditEvent({
        db, logger: fastify.log,
        actorPersonId: person.person_id,
        action: 'create',
        objectType: 'mfa_challenge',
        objectId: challengeId,
        reasonCode: 'creator_login_mfa',
        ipRef: request.ip,
        deviceRef: request.headers['user-agent'] as string,
      });

      return reply.send({
        ok: true,
        mfa_required: true,
        challenge_id: challengeId,
        person_id: person.person_id,
      });
    }

    // No MFA — create session directly
    const session = sessionManager.createSession({
      personId: person.person_id,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'] as string,
      mfaVerified: false,
    });

    // Set cookies
    reply.setCookie('arc_sid', session.cookieValue, COOKIE_OPTIONS_SESSION);
    reply.setCookie('arc_csrf', session.csrfToken, COOKIE_OPTIONS_CSRF);

    const actor = buildActorResponse(db, person.person_id);

    writeAuditEvent({
      db, logger: fastify.log,
      actorPersonId: person.person_id,
      action: 'create',
      objectType: 'creator_session',
      objectId: session.sessionId,
      reasonCode: 'creator_login',
      ipRef: request.ip,
      deviceRef: request.headers['user-agent'] as string,
    });

    return reply.send({ ok: true, actor, session_id: session.sessionId });
  });

  // ── POST /auth/creator/mfa-verify ───────────────────────────────────
  fastify.post('/auth/creator/mfa-verify', async (request, reply) => {
    const { challenge_id, code, person_id } = request.body as {
      challenge_id?: string;
      code?: string;
      person_id?: string;
    };

    if (!challenge_id || !code || !person_id) {
      return reply.code(400).send({ ok: false, error: 'INVALID_INPUT', reason: 'challenge_id, code, and person_id required' });
    }

    const mfaService = new MfaService(db);

    try {
      const result = mfaService.verifyChallenge(challenge_id, code);
      if (!result) {
        return reply.code(401).send({ ok: false, error: 'MFA_FAILED', reason: 'Invalid MFA code' });
      }
    } catch {
      return reply.code(401).send({ ok: false, error: 'MFA_FAILED', reason: 'Invalid or expired MFA challenge' });
    }

    // MFA verified — create session with mfa_verified=1
    const session = sessionManager.createSession({
      personId: person_id,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'] as string,
      mfaVerified: true,
    });

    reply.setCookie('arc_sid', session.cookieValue, COOKIE_OPTIONS_SESSION);
    reply.setCookie('arc_csrf', session.csrfToken, COOKIE_OPTIONS_CSRF);

    const actor = buildActorResponse(db, person_id);

    writeAuditEvent({
      db, logger: fastify.log,
      actorPersonId: person_id,
      action: 'create',
      objectType: 'creator_session',
      objectId: session.sessionId,
      reasonCode: 'creator_login_mfa_verified',
      ipRef: request.ip,
      deviceRef: request.headers['user-agent'] as string,
    });

    return reply.send({ ok: true, actor, session_id: session.sessionId, mfa_verified: true });
  });

  // ── POST /auth/creator/logout ────────────────────────────────────────
  fastify.post('/auth/creator/logout', async (request, reply) => {
    const cookieValue = (request as any).cookies?.arc_sid;

    if (cookieValue) {
      // Log before revoking (so we can capture session info)
      const validation = sessionManager.validateSession(cookieValue);
      if (validation.valid && validation.session) {
        writeAuditEvent({
          db, logger: fastify.log,
          actorPersonId: validation.session.personId,
          action: 'revoke',
          objectType: 'creator_session',
          objectId: validation.session.sessionId,
          reasonCode: 'creator_logout',
          ipRef: request.ip,
          deviceRef: request.headers['user-agent'] as string,
        });
      }

      sessionManager.revokeSession(cookieValue);
    }

    // Clear cookies
    reply.clearCookie('arc_sid', { path: '/' });
    reply.clearCookie('arc_csrf', { path: '/' });

    return reply.send({ ok: true });
  });

  // ── GET /auth/creator/me ─────────────────────────────────────────────
  fastify.get('/auth/creator/me', async (request, reply) => {
    const cookieValue = (request as any).cookies?.arc_sid;
    if (!cookieValue) {
      return reply.code(401).send({ ok: false, error: 'AUTH_REQUIRED', reason: 'No session cookie' });
    }

    const validation = sessionManager.validateSession(cookieValue);
    if (!validation.valid || !validation.session) {
      reply.clearCookie('arc_sid', { path: '/' });
      reply.clearCookie('arc_csrf', { path: '/' });
      return reply.code(401).send({ ok: false, error: 'SESSION_INVALID', reason: validation.reason || 'Invalid session' });
    }

    const actor = buildActorResponse(db, validation.session.personId);
    if (!actor) {
      return reply.code(404).send({ ok: false, error: 'USER_NOT_FOUND' });
    }

    return reply.send({
      ok: true,
      actor,
      session: {
        session_id: validation.session.sessionId,
        mfa_verified: validation.session.mfaVerified,
        created_at: validation.session.createdAt,
        expires_at: validation.session.expiresAt,
      },
    });
  });
};

export default creatorAuthRoutes;
