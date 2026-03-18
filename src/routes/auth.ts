import { FastifyPluginAsync } from 'fastify';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { capsFromRoles, clampRequestedCaps } from '../auth/caps.js';
import { createPasswordDigest, secureEqual, validatePasswordStrength, verifyPassword } from '../auth/password.js';
import { mintRefreshToken, hashToken } from '../auth/refresh.js';
import { Actor, generateToken } from '../auth/token.js';
import { ROLE_CAPABILITIES } from '../auth/roleMap.js';
import { MfaService } from '../services/mfa.js';
import {
  authTokenSchema,
  authBootstrapSchema,
  authRefreshSchema,
  authLogoutSchema,
  authPasswordRotateSchema,
  authWalletUpdateSchema,
  authMfaVerifySetupSchema,
  authMfaVerifySchema,
  authMfaDisableSchema,
  authRevokeAllSessionsSchema,
  authPasswordRequestResetSchema,
  authPasswordResetSchema,
} from '../schemas/auth.js';

const WALLET_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

type PayoutVerificationState = 'not_connected' | 'pending_onboarding' | 'restricted' | 'verified' | 'disabled';

function parseJsonObject(raw: unknown): Record<string, any> | null {
  if (typeof raw !== 'string' || raw.trim().length === 0) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, any>;
  } catch {
    return null;
  }
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry) => typeof entry === 'string');
}

/**
 * Determine which portal URL to redirect to based on user roles.
 * Implements the 3-company architecture routing:
 * - CHROMA: capture operators, QC inspectors → /chroma
 * - EAGLE: lab technicians, fulfillment staff → /eagle
 * - ARC: platform admins, certification admins → /arc
 * - Artist Portal: artists → /artist
 * - Marketplace: collectors, default → /marketplace
 */
function determinePortalUrl(roles: string[]): string {
  // CHROMA routes (capture studio)
  if (roles.includes('capture_operator') || roles.includes('qc_inspector')) {
    return '/chroma';
  }

  // EAGLE routes (fulfillment & production)
  if (roles.includes('lab_technician') || roles.includes('fulfillment_admin') || roles.includes('facility_manager')) {
    return '/eagle';
  }

  // ARC routes (verification & licensing platform)
  if (roles.includes('platform_admin') || roles.includes('certification_admin') || roles.includes('licensing_admin') || roles.includes('marketplace_admin')) {
    return '/arc';
  }

  // Artist Portal
  if (roles.includes('artist')) {
    return '/artist';
  }

  // Default: Marketplace (collectors, customers)
  return '/marketplace';
}

function resolvePayoutReadiness(account: any) {
  if (!account) {
    return {
      connected_account: false,
      connected_account_id: null,
      onboarding_complete: false,
      payouts_enabled: false,
      charges_enabled: false,
      verification_state: 'not_connected' as PayoutVerificationState,
      currently_due_count: 0,
      past_due_count: 0,
      ready_for_payouts: false,
      updated_at: null,
    };
  }

  const requirements = parseJsonObject(account.requirements_json) ?? {};
  const currentlyDue = toStringArray(requirements.currently_due);
  const pastDue = toStringArray(requirements.past_due);
  const disabledReason = typeof requirements.disabled_reason === 'string' ? requirements.disabled_reason.trim() : '';

  let verificationState: PayoutVerificationState;
  if (disabledReason.length > 0) {
    verificationState = 'disabled';
  } else if (!account.onboarding_complete) {
    verificationState = 'pending_onboarding';
  } else if (account.payouts_enabled && account.charges_enabled) {
    verificationState = 'verified';
  } else {
    verificationState = 'restricted';
  }

  return {
    connected_account: true,
    connected_account_id: account.stripe_account_id,
    onboarding_complete: Boolean(account.onboarding_complete),
    payouts_enabled: Boolean(account.payouts_enabled),
    charges_enabled: Boolean(account.charges_enabled),
    verification_state: verificationState,
    currently_due_count: currentlyDue.length,
    past_due_count: pastDue.length,
    disabled_reason: disabledReason.length > 0 ? disabledReason : null,
    ready_for_payouts: verificationState === 'verified',
    updated_at: account.updated_at ?? null,
  };
}

function getPayoutReadiness(db: any, personId: string) {
  const account = db
    .prepare(
      `
    SELECT
      stripe_account_id,
      onboarding_complete,
      payouts_enabled,
      charges_enabled,
      requirements_json,
      updated_at
    FROM stripe_connect_accounts
    WHERE person_id = ?
    LIMIT 1
  `,
    )
    .get(personId);

  return resolvePayoutReadiness(account);
}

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
  beforeSnapshot?: unknown;
  afterSnapshot?: unknown;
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
      before: params.beforeSnapshot,
      after: params.afterSnapshot,
    });

    params.db
      .prepare(
        `
      INSERT INTO audit_events (
        event_id, timestamp, actor_person_id, action, object_type, object_id,
        reason_code, note, before_snapshot_json, after_snapshot_json,
        ip_ref, device_ref, signature_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        eventId,
        timestamp,
        params.actorPersonId,
        params.action,
        params.objectType,
        params.objectId,
        params.reasonCode,
        params.note ?? null,
        params.beforeSnapshot === undefined ? null : JSON.stringify(params.beforeSnapshot),
        params.afterSnapshot === undefined ? null : JSON.stringify(params.afterSnapshot),
        params.ipRef ?? null,
        params.deviceRef ?? null,
        signatureHash,
      );
  } catch (error: any) {
    params.logger.error({ error: error.message }, 'Failed to write auth audit event');
  }
}

function isAdminActor(actor: Actor | undefined): boolean {
  if (!actor) return false;
  return (actor.roles ?? []).includes('admin');
}

function requireActor(request: any, reply: any): Actor | null {
  const actor = request.actor as Actor | undefined;
  if (!actor) {
    reply.code(401).send({
      ok: false,
      error: 'UNAUTHORIZED',
      reason: 'Authentication required',
    });
    return null;
  }
  return actor;
}

function readHeaderValue(headers: Record<string, unknown>, name: string): string {
  const raw = headers[name.toLowerCase()] ?? headers[name];
  if (Array.isArray(raw)) {
    return typeof raw[0] === 'string' ? raw[0].trim() : '';
  }
  return typeof raw === 'string' ? raw.trim() : '';
}

const authRoutes: FastifyPluginAsync = async (fastify) => {
  // POST /auth/password/bootstrap - Provision initial credential with bootstrap secret
  fastify.post('/auth/password/bootstrap', { schema: { body: authBootstrapSchema } }, async (request, reply) => {
    const bootstrapSecret = (process.env.AUTH_BOOTSTRAP_SECRET || '').trim();
    if (!bootstrapSecret) {
      return reply.code(404).send({
        ok: false,
        error: 'BOOTSTRAP_DISABLED',
        reason: 'Credential bootstrap is disabled',
      });
    }

    const providedSecret = readHeaderValue(request.headers as Record<string, unknown>, 'x-auth-bootstrap');
    if (!providedSecret || !secureEqual(providedSecret, bootstrapSecret)) {
      return reply.code(401).send({
        ok: false,
        error: 'INVALID_BOOTSTRAP_SECRET',
        reason: 'Invalid bootstrap secret',
      });
    }

    const body = (request.body || {}) as any;
    const personId = typeof body.person_id === 'string' ? body.person_id.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!personId || !password) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'person_id and password are required',
      });
    }

    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      return reply.code(400).send({
        ok: false,
        error: 'WEAK_PASSWORD',
        reason: passwordError,
      });
    }

    const db = (fastify as any).db;
    const person = db.prepare('SELECT person_id, email FROM people WHERE person_id = ?').get(personId);
    if (!person) {
      return reply.code(404).send({
        ok: false,
        error: 'PERSON_NOT_FOUND',
        reason: `Person '${personId}' not found`,
      });
    }

    if (email && typeof person.email === 'string' && person.email.trim().length > 0) {
      if (email !== person.email.trim().toLowerCase()) {
        return reply.code(403).send({
          ok: false,
          error: 'EMAIL_MISMATCH',
          reason: 'Provided email does not match person record',
        });
      }
    }

    const digest = createPasswordDigest(password);
    const nowIso = new Date().toISOString();
    db.prepare(
      `
      INSERT INTO person_credentials (
        person_id, password_hash, password_salt, password_algorithm,
        failed_attempts, locked_until, last_verified_at, disabled_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 0, NULL, NULL, NULL, ?, ?)
      ON CONFLICT(person_id) DO UPDATE SET
        password_hash = excluded.password_hash,
        password_salt = excluded.password_salt,
        password_algorithm = excluded.password_algorithm,
        failed_attempts = 0,
        locked_until = NULL,
        disabled_at = NULL,
        updated_at = excluded.updated_at
    `,
    ).run(personId, digest.hash, digest.salt, digest.algorithm, nowIso, nowIso);

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: personId,
      action: 'update',
      objectType: 'auth_identity',
      objectId: personId,
      reasonCode: 'password_bootstrap',
      note: request.url,
      ipRef: request.ip,
      deviceRef: String(request.headers['user-agent'] || ''),
    });

    return reply.send({
      ok: true,
      data: {
        person_id: personId,
        password_set: true,
      },
    });
  });

  // POST /auth/token - Generate access + refresh token (refresh is rotated on use)
  fastify.post('/auth/token', { schema: { body: authTokenSchema } }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const { person_id, roles, tier, email, caps_requested, password } = body;

    if (!person_id) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'person_id is required',
      });
    }

    const db = (fastify as any).db;
    const person = db.prepare('SELECT * FROM people WHERE person_id = ?').get(person_id)
      ?? db.prepare('SELECT * FROM people WHERE email = ? LIMIT 1').get(person_id.toLowerCase().trim());
    if (!person) {
      return reply.code(404).send({
        ok: false,
        error: 'PERSON_NOT_FOUND',
        reason: `Person '${person_id}' not found`,
      });
    }

    // Resolve the canonical person_id (input may have been an email)
    const resolvedPersonId: string = person.person_id;

    const requestedTier = typeof tier === 'string' ? tier.trim() : '';
    const personTier = typeof person.tier === 'string' ? person.tier.trim() : '';
    if (requestedTier.length > 0 && personTier.length > 0 && requestedTier !== personTier) {
      return reply.code(403).send({
        ok: false,
        error: 'TIER_OVERRIDE_FORBIDDEN',
        reason: 'tier cannot be overridden during token issuance',
      });
    }

    const requestedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const personEmail = typeof person.email === 'string' ? person.email.trim().toLowerCase() : '';
    if (requestedEmail.length > 0 && personEmail.length > 0 && requestedEmail !== personEmail) {
      return reply.code(403).send({
        ok: false,
        error: 'EMAIL_OVERRIDE_FORBIDDEN',
        reason: 'email cannot be overridden during token issuance',
      });
    }

    const suppliedPassword = typeof password === 'string' ? password : '';
    if (!suppliedPassword) {
      return reply.code(400).send({
        ok: false,
        error: 'CREDENTIALS_REQUIRED',
        reason: 'password is required',
      });
    }

    const credentials = db
      .prepare(
        `
      SELECT
        password_hash,
        password_salt,
        failed_attempts,
        locked_until,
        disabled_at
      FROM person_credentials
      WHERE person_id = ?
      LIMIT 1
    `,
      )
      .get(resolvedPersonId);

    if (!credentials || credentials.disabled_at) {
      writeAuditEvent({
        db,
        logger: fastify.log,
        actorPersonId: resolvedPersonId,
        action: 'revoke',
        objectType: 'auth_identity',
        objectId: resolvedPersonId,
        reasonCode: 'credential_missing_or_disabled',
        note: request.url,
        ipRef: request.ip,
        deviceRef: String(request.headers['user-agent'] || ''),
      });
      return reply.code(401).send({
        ok: false,
        error: 'INVALID_CREDENTIALS',
        reason: 'Invalid credentials',
      });
    }

    if (credentials.locked_until && new Date(credentials.locked_until).getTime() > Date.now()) {
      return reply.code(423).send({
        ok: false,
        error: 'ACCOUNT_LOCKED',
        reason: 'Account temporarily locked due to failed login attempts',
      });
    }

    const passwordValid = verifyPassword(suppliedPassword, credentials.password_salt, credentials.password_hash);
    if (!passwordValid) {
      const failedAttempts = Number(credentials.failed_attempts || 0) + 1;
      const lockUntil = failedAttempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCKOUT_MS).toISOString() : null;

      db.prepare(
        `
        UPDATE person_credentials
        SET failed_attempts = ?,
            locked_until = ?,
            updated_at = ?
        WHERE person_id = ?
      `,
      ).run(failedAttempts, lockUntil, new Date().toISOString(), resolvedPersonId);

      writeAuditEvent({
        db,
        logger: fastify.log,
        actorPersonId: resolvedPersonId,
        action: 'revoke',
        objectType: 'auth_identity',
        objectId: resolvedPersonId,
        reasonCode: 'invalid_password',
        note: request.url,
        ipRef: request.ip,
        deviceRef: String(request.headers['user-agent'] || ''),
      });

      return reply.code(401).send({
        ok: false,
        error: 'INVALID_CREDENTIALS',
        reason: 'Invalid credentials',
      });
    }

    db.prepare(
      `
      UPDATE person_credentials
      SET failed_attempts = 0,
          locked_until = NULL,
          last_verified_at = ?,
          updated_at = ?
      WHERE person_id = ?
    `,
    ).run(new Date().toISOString(), new Date().toISOString(), resolvedPersonId);

    // ── MFA Check ──────────────────────────────────────────────
    // If MFA is enabled, return a challenge instead of a token.
    const mfaService = new MfaService(db);
    if (mfaService.isMfaEnabled(resolvedPersonId)) {
      const challengeSessionId = randomUUID();
      const challengeId = mfaService.createChallenge(resolvedPersonId, challengeSessionId);

      writeAuditEvent({
        db,
        logger: fastify.log,
        actorPersonId: resolvedPersonId,
        action: 'create',
        objectType: 'mfa_challenge',
        objectId: challengeId,
        reasonCode: 'mfa_challenge_issued',
        note: request.url,
        ipRef: request.ip,
        deviceRef: String(request.headers['user-agent'] || ''),
      });

      return reply.send({
        ok: true,
        mfa_required: true,
        challenge_id: challengeId,
        message: 'MFA verification required. POST /auth/mfa/verify with challenge_id and code.',
      });
    }
    // ── End MFA Check ──────────────────────────────────────────

    const baseRoles = deriveRolesFromPerson(person);
    const requestedRoles = normalizeRoles(roles);
    const tokenRoles = requestedRoles ?? baseRoles;

    if (requestedRoles) {
      const disallowedRoles = requestedRoles.filter((role) => !baseRoles.includes(role));
      if (disallowedRoles.length > 0) {
        return reply.code(403).send({
          ok: false,
          error: 'ROLE_OVERRIDE_FORBIDDEN',
          reason: `Requested role(s) not assignable: ${disallowedRoles.join(', ')}`,
        });
      }
    }

    const allowedCaps = capsFromRoles(tokenRoles);
    const requestedCaps = normalizeCapsRequested(caps_requested);
    const grantedCaps = requestedCaps === null ? allowedCaps : clampRequestedCaps(requestedCaps, allowedCaps);

    if (grantedCaps.length === 0) {
      return reply.code(400).send({
        ok: false,
        error: 'NO_CAPS_GRANTED',
        reason: 'No capabilities granted for this actor',
      });
    }

    const session_id = randomUUID();
    const refresh = mintRefreshToken({ person_id: resolvedPersonId, session_id });
    const accessToken = generateToken(resolvedPersonId, grantedCaps, tokenRoles, person.tier, person.email, '15m', session_id);

    db.prepare(
      `
      INSERT INTO refresh_tokens (
        jti, person_id, session_id, token_hash, issued_at, expires_at,
        revoked_at, rotated_at, replaced_by_jti, ip, user_agent
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)
    `,
    ).run(
      refresh.jti,
      resolvedPersonId,
      session_id,
      refresh.token_hash,
      refresh.issued_at,
      refresh.expires_at,
      request.ip,
      request.headers['user-agent'],
    );

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: resolvedPersonId,
      action: 'create',
      objectType: 'auth_session',
      objectId: session_id,
      reasonCode: 'token_issued',
      afterSnapshot: {
        session_id,
        roles: tokenRoles,
        caps: grantedCaps,
      },
      ipRef: request.ip,
      deviceRef: String(request.headers['user-agent'] || ''),
    });

    return reply.send({
      ok: true,
      access_token: accessToken,
      refresh_token: refresh.token,
      token_type: 'Bearer',
      expires_in: 900,
      session_id,
      portal_url: determinePortalUrl(tokenRoles),
      person: {
        person_id: person.person_id,
        full_name: person.full_name,
        identity_type: person.identity_type,
        tier: person.tier,
        wallet_address: person.wallet_address ?? null,
        payout_readiness: getPayoutReadiness(db, person.person_id),
      },
      caps_granted: grantedCaps,
      roles_granted: tokenRoles,
    });
  });

  // POST /auth/refresh - Rotate refresh token and issue new access token
  fastify.post('/auth/refresh', { schema: { body: authRefreshSchema } }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const { refresh_token } = body;

    if (!refresh_token) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'refresh_token is required',
      });
    }

    const db = (fastify as any).db;
    const token_hash = hashToken(refresh_token);
    const now = new Date();
    const nowIso = now.toISOString();

    const row = db
      .prepare(
        `
      SELECT * FROM refresh_tokens WHERE token_hash = ?
    `,
      )
      .get(token_hash);

    if (!row) {
      return reply.code(401).send({
        ok: false,
        error: 'INVALID_REFRESH_TOKEN',
        reason: 'Refresh token not found',
      });
    }

    if (row.revoked_at) {
      return reply.code(401).send({
        ok: false,
        error: 'REFRESH_REVOKED',
        reason: 'Refresh token revoked',
      });
    }

    if (new Date(row.expires_at).getTime() <= now.getTime()) {
      return reply.code(401).send({
        ok: false,
        error: 'REFRESH_EXPIRED',
        reason: 'Refresh token expired',
      });
    }

    const person = db.prepare('SELECT * FROM people WHERE person_id = ?').get(row.person_id);
    if (!person) {
      return reply.code(404).send({
        ok: false,
        error: 'PERSON_NOT_FOUND',
        reason: `Person '${row.person_id}' not found`,
      });
    }

    const roles = deriveRolesFromPerson(person);
    const allowedCaps = capsFromRoles(roles);
    if (allowedCaps.length === 0) {
      return reply.code(401).send({
        ok: false,
        error: 'INVALID_REFRESH_TOKEN',
        reason: 'No capabilities available for this actor',
      });
    }

    const accessToken = generateToken(
      row.person_id,
      allowedCaps,
      roles,
      person.tier,
      person.email,
      '15m',
      row.session_id,
    );

    const refreshed = mintRefreshToken({ person_id: row.person_id, session_id: row.session_id, now });

    const rotateTxn = db.transaction(() => {
      db.prepare(
        `
        INSERT INTO refresh_tokens (
          jti, person_id, session_id, token_hash, issued_at, expires_at,
          revoked_at, rotated_at, replaced_by_jti, ip, user_agent
        ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)
      `,
      ).run(
        refreshed.jti,
        row.person_id,
        row.session_id,
        refreshed.token_hash,
        refreshed.issued_at,
        refreshed.expires_at,
        request.ip,
        request.headers['user-agent'],
      );

      const update = db
        .prepare(
          `
        UPDATE refresh_tokens
        SET rotated_at = ?, replaced_by_jti = ?
        WHERE token_hash = ? AND rotated_at IS NULL AND revoked_at IS NULL
      `,
        )
        .run(nowIso, refreshed.jti, token_hash);

      if (update.changes === 0) {
        throw new Error('ROTATE_CONFLICT');
      }

      return update.changes;
    });

    let result = 0;
    try {
      result = rotateTxn();
    } catch (error: any) {
      if (error?.message !== 'ROTATE_CONFLICT') {
        throw error;
      }
    }

    if (result === 0) {
      db.prepare(
        `
        UPDATE refresh_tokens SET revoked_at = ?
        WHERE person_id = ? AND session_id = ? AND revoked_at IS NULL
      `,
      ).run(nowIso, row.person_id, row.session_id);

      writeAuditEvent({
        db,
        logger: fastify.log,
        actorPersonId: row.person_id,
        action: 'revoke',
        objectType: 'auth_session',
        objectId: row.session_id,
        reasonCode: 'refresh_reuse_detected',
        note: request.url,
        ipRef: request.ip,
        deviceRef: String(request.headers['user-agent'] || ''),
      });

      return reply.code(401).send({
        ok: false,
        error: 'REFRESH_REUSED_SESSION_REVOKED',
        reason: 'Refresh token reuse detected',
      });
    }

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: row.person_id,
      action: 'update',
      objectType: 'auth_session',
      objectId: row.session_id,
      reasonCode: 'refresh_rotated',
      note: request.url,
      ipRef: request.ip,
      deviceRef: String(request.headers['user-agent'] || ''),
    });

    return reply.send({
      ok: true,
      access_token: accessToken,
      refresh_token: refreshed.token,
      token_type: 'Bearer',
      expires_in: 900,
      session_id: row.session_id,
      caps_granted: allowedCaps,
      roles_granted: roles,
    });
  });

  // POST /auth/logout - Revoke a single refresh session
  fastify.post(
    '/auth/logout',
    {
      schema: { body: authLogoutSchema },
      preValidation: (request: any, _reply: any, done: any) => {
        if (!request.body) request.body = {};
        done();
      },
    },
    async (request, reply) => {
      const body = (request.body || {}) as any;
      const actor = (request as any).actor as Actor | undefined;
      const refreshToken = typeof body.refresh_token === 'string' ? body.refresh_token.trim() : '';
      const requestedSession = typeof body.session_id === 'string' ? body.session_id.trim() : '';

      if (!refreshToken && !requestedSession) {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_REQUEST',
          reason: 'refresh_token or session_id is required',
        });
      }

      const db = (fastify as any).db;
      const nowIso = new Date().toISOString();

      let targetSession = requestedSession.length > 0 ? requestedSession : undefined;
      let targetPersonId: string | undefined;

      if (refreshToken.length > 0) {
        const token_hash = hashToken(refreshToken);
        const tokenRow = db
          .prepare(
            `
        SELECT session_id, person_id
        FROM refresh_tokens
        WHERE token_hash = ?
        LIMIT 1
      `,
          )
          .get(token_hash);

        if (tokenRow) {
          targetSession = targetSession ?? tokenRow.session_id;
          targetPersonId = tokenRow.person_id;
        }
      }

      if (requestedSession.length > 0 && !actor && refreshToken.length === 0) {
        return reply.code(401).send({
          ok: false,
          error: 'AUTH_REQUIRED',
          reason: 'session_id logout requires authentication',
        });
      }

      if (actor && targetPersonId && actor.actor_person_id !== targetPersonId && !isAdminActor(actor)) {
        return reply.code(403).send({
          ok: false,
          error: 'FORBIDDEN',
          reason: 'Cannot revoke another actor session',
        });
      }

      if (!targetSession) {
        return reply.send({
          ok: true,
          revoked: 0,
        });
      }

      let revoked = 0;
      let ownerForAudit = actor?.actor_person_id ?? targetPersonId ?? null;

      if (actor && !isAdminActor(actor)) {
        const ownedSession = db
          .prepare(
            `
        SELECT 1
        FROM refresh_tokens
        WHERE person_id = ? AND session_id = ?
        LIMIT 1
      `,
          )
          .get(actor.actor_person_id, targetSession);

        if (!ownedSession) {
          return reply.code(404).send({
            ok: false,
            error: 'SESSION_NOT_FOUND',
            reason: `Session '${targetSession}' not found`,
          });
        }

        revoked = db
          .prepare(
            `
        UPDATE refresh_tokens
        SET revoked_at = ?
        WHERE person_id = ? AND session_id = ? AND revoked_at IS NULL
      `,
          )
          .run(nowIso, actor.actor_person_id, targetSession).changes;

        ownerForAudit = actor.actor_person_id;
      } else if (targetPersonId) {
        revoked = db
          .prepare(
            `
        UPDATE refresh_tokens
        SET revoked_at = ?
        WHERE person_id = ? AND session_id = ? AND revoked_at IS NULL
      `,
          )
          .run(nowIso, targetPersonId, targetSession).changes;
      } else {
        revoked = db
          .prepare(
            `
        UPDATE refresh_tokens
        SET revoked_at = ?
        WHERE session_id = ? AND revoked_at IS NULL
      `,
          )
          .run(nowIso, targetSession).changes;
      }

      if (ownerForAudit && revoked > 0) {
        writeAuditEvent({
          db,
          logger: fastify.log,
          actorPersonId: ownerForAudit,
          action: 'revoke',
          objectType: 'auth_session',
          objectId: targetSession,
          reasonCode: 'logout',
          note: request.url,
          ipRef: request.ip,
          deviceRef: String(request.headers['user-agent'] || ''),
        });
      }

      return reply.send({
        ok: true,
        session_id: targetSession,
        revoked,
      });
    },
  );

  // POST /auth/password/rotate - Rotate current actor password and revoke other sessions
  fastify.post('/auth/password/rotate', { schema: { body: authPasswordRotateSchema } }, async (request, reply) => {
    const actor = requireActor(request as any, reply);
    if (!actor) return;

    const body = (request.body || {}) as any;
    const currentPassword = typeof body.current_password === 'string' ? body.current_password : '';
    const newPassword = typeof body.new_password === 'string' ? body.new_password : '';

    if (!currentPassword || !newPassword) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'current_password and new_password are required',
      });
    }

    const strengthError = validatePasswordStrength(newPassword);
    if (strengthError) {
      return reply.code(400).send({
        ok: false,
        error: 'WEAK_PASSWORD',
        reason: strengthError,
      });
    }

    const db = (fastify as any).db;
    const creds = db
      .prepare(
        `
      SELECT password_hash, password_salt, disabled_at
      FROM person_credentials
      WHERE person_id = ?
      LIMIT 1
    `,
      )
      .get(actor.actor_person_id);

    if (!creds || creds.disabled_at) {
      return reply.code(404).send({
        ok: false,
        error: 'CREDENTIALS_NOT_FOUND',
        reason: 'No active credentials for actor',
      });
    }

    if (!verifyPassword(currentPassword, creds.password_salt, creds.password_hash)) {
      writeAuditEvent({
        db,
        logger: fastify.log,
        actorPersonId: actor.actor_person_id,
        action: 'revoke',
        objectType: 'auth_identity',
        objectId: actor.actor_person_id,
        reasonCode: 'password_rotate_invalid_current',
        note: request.url,
        ipRef: request.ip,
        deviceRef: String(request.headers['user-agent'] || ''),
      });

      return reply.code(401).send({
        ok: false,
        error: 'INVALID_CREDENTIALS',
        reason: 'Current password is incorrect',
      });
    }

    const next = createPasswordDigest(newPassword);
    const nowIso = new Date().toISOString();
    db.prepare(
      `
      UPDATE person_credentials
      SET password_hash = ?,
          password_salt = ?,
          password_algorithm = ?,
          failed_attempts = 0,
          locked_until = NULL,
          last_verified_at = ?,
          updated_at = ?
      WHERE person_id = ?
    `,
    ).run(next.hash, next.salt, next.algorithm, nowIso, nowIso, actor.actor_person_id);

    const revokedOtherSessions = actor.session_id
      ? db
          .prepare(
            `
          UPDATE refresh_tokens
          SET revoked_at = ?
          WHERE person_id = ? AND session_id <> ? AND revoked_at IS NULL
        `,
          )
          .run(nowIso, actor.actor_person_id, actor.session_id).changes
      : db
          .prepare(
            `
          UPDATE refresh_tokens
          SET revoked_at = ?
          WHERE person_id = ? AND revoked_at IS NULL
        `,
          )
          .run(nowIso, actor.actor_person_id).changes;

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: actor.actor_person_id,
      action: 'update',
      objectType: 'auth_identity',
      objectId: actor.actor_person_id,
      reasonCode: 'password_rotated',
      note: request.url,
      afterSnapshot: {
        revoked_other_sessions: revokedOtherSessions,
      },
      ipRef: request.ip,
      deviceRef: String(request.headers['user-agent'] || ''),
    });

    return reply.send({
      ok: true,
      data: {
        person_id: actor.actor_person_id,
        password_rotated: true,
        revoked_other_sessions: revokedOtherSessions,
      },
    });
  });

  // ── Password Reset Flow ──────────────────────────────────────────

  // POST /auth/password/request-reset — Request a password reset email (public, no auth)
  fastify.post(
    '/auth/password/request-reset',
    { schema: { body: authPasswordRequestResetSchema } },
    async (request, reply) => {
      const body = (request.body || {}) as any;
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

      const db = (fastify as any).db;
      const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

      // Always return success to prevent email enumeration
      const successResponse = {
        ok: true,
        data: { message: 'If an account exists with that email, a password reset link has been sent.' },
      };

      if (!email) {
        return reply.send(successResponse);
      }

      const person = db
        .prepare(
          `
      SELECT person_id, email, full_name
      FROM people
      WHERE LOWER(email) = ?
      LIMIT 1
    `,
        )
        .get(email);

      if (!person) {
        return reply.send(successResponse);
      }

      // Check for credentials — only allow reset if credentials exist
      const creds = db
        .prepare(
          `
      SELECT person_id, disabled_at
      FROM person_credentials
      WHERE person_id = ?
      LIMIT 1
    `,
        )
        .get(person.person_id);

      if (!creds || creds.disabled_at) {
        return reply.send(successResponse);
      }

      // Generate token: 32 random bytes, base64url-encoded
      const rawToken = randomBytes(32).toString('base64url');
      const tokenHash = createHash('sha256').update(rawToken).digest('hex');
      const nowIso = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1 hour

      db.prepare(
        `
      INSERT INTO password_reset_tokens (token_hash, person_id, created_at, expires_at)
      VALUES (?, ?, ?, ?)
    `,
      ).run(tokenHash, person.person_id, nowIso, expiresAt);

      // Queue reset email
      const emailService = (fastify as any).email;
      if (emailService) {
        emailService.queue({
          to: person.email,
          toName: person.full_name || undefined,
          subject: 'Reset Your Password — ARC Platform',
          template: 'password_reset',
          data: {
            reset_url: `${FRONTEND_URL}/reset-password?token=${rawToken}`,
            person_name: person.full_name || 'there',
          },
          eventType: 'password_reset',
          personId: person.person_id,
          idempotencyKey: `pw-reset:${person.person_id}:${tokenHash.slice(0, 16)}`,
        });
      }

      writeAuditEvent({
        db,
        logger: fastify.log,
        actorPersonId: person.person_id,
        action: 'create',
        objectType: 'password_reset_token',
        objectId: tokenHash.slice(0, 16),
        reasonCode: 'password_reset_requested',
        note: request.url,
        ipRef: request.ip,
        deviceRef: String(request.headers['user-agent'] || ''),
      });

      return reply.send(successResponse);
    },
  );

  // POST /auth/password/reset — Execute password reset with token (public, no auth)
  fastify.post('/auth/password/reset', { schema: { body: authPasswordResetSchema } }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
    const newPassword = typeof body.new_password === 'string' ? body.new_password : '';

    if (!rawToken) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_TOKEN',
        reason: 'Reset token is required',
      });
    }

    // Validate password strength
    const strengthError = validatePasswordStrength(newPassword);
    if (strengthError) {
      return reply.code(400).send({
        ok: false,
        error: 'WEAK_PASSWORD',
        reason: strengthError,
      });
    }

    const db = (fastify as any).db;
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');

    const resetToken = db
      .prepare(
        `
      SELECT token_hash, person_id, created_at, expires_at, used_at
      FROM password_reset_tokens
      WHERE token_hash = ?
      LIMIT 1
    `,
      )
      .get(tokenHash);

    if (!resetToken) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_TOKEN',
        reason: 'Invalid or unknown reset token',
      });
    }

    if (resetToken.used_at) {
      return reply.code(400).send({
        ok: false,
        error: 'TOKEN_USED',
        reason: 'This reset token has already been used',
      });
    }

    if (new Date(resetToken.expires_at) <= new Date()) {
      return reply.code(400).send({
        ok: false,
        error: 'TOKEN_EXPIRED',
        reason: 'This reset token has expired. Please request a new one.',
      });
    }

    // Verify credentials exist and are not disabled
    const creds = db
      .prepare(
        `
      SELECT person_id, disabled_at
      FROM person_credentials
      WHERE person_id = ?
      LIMIT 1
    `,
      )
      .get(resetToken.person_id);

    if (!creds || creds.disabled_at) {
      return reply.code(400).send({
        ok: false,
        error: 'CREDENTIALS_NOT_FOUND',
        reason: 'No active credentials found',
      });
    }

    // Update password
    const next = createPasswordDigest(newPassword);
    const nowIso = new Date().toISOString();

    db.prepare(
      `
      UPDATE person_credentials
      SET password_hash = ?,
          password_salt = ?,
          password_algorithm = ?,
          failed_attempts = 0,
          locked_until = NULL,
          last_verified_at = ?,
          updated_at = ?
      WHERE person_id = ?
    `,
    ).run(next.hash, next.salt, next.algorithm, nowIso, nowIso, resetToken.person_id);

    // Mark token as used
    db.prepare(
      `
      UPDATE password_reset_tokens
      SET used_at = ?, used_ip = ?
      WHERE token_hash = ?
    `,
    ).run(nowIso, request.ip, tokenHash);

    // Revoke ALL sessions for this person
    const revokedSessions = db
      .prepare(
        `
      UPDATE refresh_tokens
      SET revoked_at = ?
      WHERE person_id = ? AND revoked_at IS NULL
    `,
      )
      .run(nowIso, resetToken.person_id).changes;

    // Queue password changed notification
    const person = db
      .prepare(
        `
      SELECT email, full_name FROM people WHERE person_id = ? LIMIT 1
    `,
      )
      .get(resetToken.person_id);

    const emailService = (fastify as any).email;
    if (emailService && person?.email) {
      emailService.queue({
        to: person.email,
        toName: person.full_name || undefined,
        subject: 'Your Password Has Been Changed — ARC Platform',
        template: 'password_changed',
        data: {
          person_name: person.full_name || 'there',
        },
        eventType: 'password_changed',
        personId: resetToken.person_id,
        idempotencyKey: `pw-changed:${resetToken.person_id}:${nowIso}`,
      });
    }

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: resetToken.person_id,
      action: 'update',
      objectType: 'auth_identity',
      objectId: resetToken.person_id,
      reasonCode: 'password_reset_completed',
      note: request.url,
      afterSnapshot: {
        revoked_sessions: revokedSessions,
        reset_via: 'email_token',
      },
      ipRef: request.ip,
      deviceRef: String(request.headers['user-agent'] || ''),
    });

    return reply.send({
      ok: true,
      data: {
        person_id: resetToken.person_id,
        password_reset: true,
        revoked_sessions: revokedSessions,
      },
    });
  });

  // GET /auth/sessions - List actor sessions/devices
  fastify.get('/auth/sessions', async (request, reply) => {
    const actor = requireActor(request as any, reply);
    if (!actor) return;

    const db = (fastify as any).db;
    const rows = db
      .prepare(
        `
      SELECT
        summary.session_id,
        summary.started_at,
        summary.token_count,
        latest.issued_at AS latest_issued_at,
        latest.expires_at AS expires_at,
        latest.revoked_at AS revoked_at,
        latest.ip AS ip,
        latest.user_agent AS user_agent
      FROM (
        SELECT
          session_id,
          MIN(issued_at) AS started_at,
          COUNT(*) AS token_count
        FROM refresh_tokens
        WHERE person_id = ?
        GROUP BY session_id
      ) summary
      JOIN refresh_tokens latest
        ON latest.jti = (
          SELECT rt.jti
          FROM refresh_tokens rt
          WHERE rt.person_id = ? AND rt.session_id = summary.session_id
          ORDER BY datetime(rt.issued_at) DESC
          LIMIT 1
        )
      ORDER BY datetime(latest.issued_at) DESC
    `,
      )
      .all(actor.actor_person_id, actor.actor_person_id);

    const now = Date.now();
    const sessions = rows.map((row: any) => {
      const active = !row.revoked_at && new Date(row.expires_at).getTime() > now;
      return {
        session_id: row.session_id,
        current: actor.session_id ? row.session_id === actor.session_id : false,
        active,
        started_at: row.started_at,
        last_issued_at: row.latest_issued_at,
        expires_at: row.expires_at,
        revoked_at: row.revoked_at || null,
        token_chain_length: row.token_count,
        ip: row.ip || null,
        user_agent: row.user_agent || null,
      };
    });

    return reply.send({
      ok: true,
      data: {
        current_session_id: actor.session_id ?? null,
        total_sessions: sessions.length,
        active_sessions: sessions.filter((session: any) => session.active).length,
        sessions,
      },
    });
  });

  // DELETE /auth/sessions/:session_id - Revoke a specific session
  fastify.delete('/auth/sessions/:session_id', async (request, reply) => {
    const actor = requireActor(request as any, reply);
    if (!actor) return;

    const { session_id } = request.params as { session_id: string };
    const targetSession = typeof session_id === 'string' ? session_id.trim() : '';
    if (!targetSession) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'session_id is required',
      });
    }

    const db = (fastify as any).db;
    const nowIso = new Date().toISOString();
    const admin = isAdminActor(actor);

    const existing = admin
      ? db.prepare('SELECT person_id FROM refresh_tokens WHERE session_id = ? LIMIT 1').get(targetSession)
      : db
          .prepare('SELECT person_id FROM refresh_tokens WHERE person_id = ? AND session_id = ? LIMIT 1')
          .get(actor.actor_person_id, targetSession);

    if (!existing) {
      return reply.code(404).send({
        ok: false,
        error: 'SESSION_NOT_FOUND',
        reason: `Session '${targetSession}' not found`,
      });
    }

    const revoked = admin
      ? db
          .prepare(
            `
          UPDATE refresh_tokens
          SET revoked_at = ?
          WHERE session_id = ? AND revoked_at IS NULL
        `,
          )
          .run(nowIso, targetSession).changes
      : db
          .prepare(
            `
          UPDATE refresh_tokens
          SET revoked_at = ?
          WHERE person_id = ? AND session_id = ? AND revoked_at IS NULL
        `,
          )
          .run(nowIso, actor.actor_person_id, targetSession).changes;

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: admin ? existing.person_id : actor.actor_person_id,
      action: 'revoke',
      objectType: 'auth_session',
      objectId: targetSession,
      reasonCode: 'session_revoke',
      note: request.url,
      ipRef: request.ip,
      deviceRef: String(request.headers['user-agent'] || ''),
    });

    return reply.send({
      ok: true,
      session_id: targetSession,
      revoked,
    });
  });

  // POST /auth/sessions/revoke-all - Revoke all sessions for current actor
  fastify.post(
    '/auth/sessions/revoke-all',
    {
      schema: { body: authRevokeAllSessionsSchema },
      preValidation: (request: any, _reply: any, done: any) => {
        if (!request.body) request.body = {};
        done();
      },
    },
    async (request, reply) => {
      const actor = requireActor(request as any, reply);
      if (!actor) return;

      const body = (request.body || {}) as any;
      const exceptCurrent = Boolean(body.except_current);

      if (exceptCurrent && !actor.session_id) {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_REQUEST',
          reason: 'Current session cannot be preserved because token has no session_id',
        });
      }

      const db = (fastify as any).db;
      const nowIso = new Date().toISOString();

      const revoked = exceptCurrent
        ? db
            .prepare(
              `
          UPDATE refresh_tokens
          SET revoked_at = ?
          WHERE person_id = ? AND session_id <> ? AND revoked_at IS NULL
        `,
            )
            .run(nowIso, actor.actor_person_id, actor.session_id).changes
        : db
            .prepare(
              `
          UPDATE refresh_tokens
          SET revoked_at = ?
          WHERE person_id = ? AND revoked_at IS NULL
        `,
            )
            .run(nowIso, actor.actor_person_id).changes;

      writeAuditEvent({
        db,
        logger: fastify.log,
        actorPersonId: actor.actor_person_id,
        action: 'revoke',
        objectType: 'auth_session',
        objectId: 'all',
        reasonCode: exceptCurrent ? 'session_revoke_all_except_current' : 'session_revoke_all',
        note: request.url,
        afterSnapshot: {
          revoked,
          except_current: exceptCurrent,
        },
        ipRef: request.ip,
        deviceRef: String(request.headers['user-agent'] || ''),
      });

      return reply.send({
        ok: true,
        revoked,
        except_current: exceptCurrent,
      });
    },
  );

  // PATCH /auth/me/wallet - Set or clear wallet address for the current actor
  fastify.patch('/auth/me/wallet', { schema: { body: authWalletUpdateSchema } }, async (request, reply) => {
    const actor = requireActor(request as any, reply);
    if (!actor) return;

    const body = (request.body || {}) as any;
    if (!Object.prototype.hasOwnProperty.call(body, 'wallet_address')) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'wallet_address is required',
      });
    }

    let normalizedWallet: string | null = null;
    if (body.wallet_address !== null && body.wallet_address !== undefined) {
      const value = String(body.wallet_address).trim();
      if (value.length > 0) {
        if (!WALLET_ADDRESS_REGEX.test(value)) {
          return reply.code(400).send({
            ok: false,
            error: 'INVALID_WALLET_ADDRESS',
            reason: 'wallet_address must be an EVM address (0x + 40 hex chars)',
          });
        }
        normalizedWallet = value.toLowerCase();
      }
    }

    const db = (fastify as any).db;
    const before = db.prepare('SELECT wallet_address FROM people WHERE person_id = ?').get(actor.actor_person_id);

    if (!before) {
      return reply.code(404).send({
        ok: false,
        error: 'PERSON_NOT_FOUND',
        reason: `Person '${actor.actor_person_id}' not found`,
      });
    }

    db.prepare(
      `
      UPDATE people
      SET wallet_address = ?, updated_at = ?
      WHERE person_id = ?
    `,
    ).run(normalizedWallet, new Date().toISOString(), actor.actor_person_id);

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: actor.actor_person_id,
      action: 'update',
      objectType: 'person',
      objectId: actor.actor_person_id,
      reasonCode: 'wallet_update',
      note: request.url,
      beforeSnapshot: { wallet_address: before.wallet_address ?? null },
      afterSnapshot: { wallet_address: normalizedWallet },
      ipRef: request.ip,
      deviceRef: String(request.headers['user-agent'] || ''),
    });

    return reply.send({
      ok: true,
      data: {
        person_id: actor.actor_person_id,
        wallet_address: normalizedWallet,
      },
    });
  });

  // GET /auth/me - Get current user info
  fastify.get('/auth/me', async (request, reply) => {
    const actor = requireActor(request as any, reply);
    if (!actor) return;

    const db = (fastify as any).db;
    const person = db.prepare('SELECT * FROM people WHERE person_id = ?').get(actor.actor_person_id);

    return reply.send({
      ok: true,
      actor: {
        person_id: actor.actor_person_id,
        session_id: actor.session_id,
        roles: actor.roles,
        caps: actor.caps,
        tier: actor.tier,
        email: actor.email,
        token_expires: actor.exp,
      },
      person: person
        ? {
            ...person,
            wallet_address: person.wallet_address ?? null,
            payout_readiness: getPayoutReadiness(db, actor.actor_person_id),
          }
        : null,
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // MFA / TOTP ENDPOINTS
  // ═══════════════════════════════════════════════════════════════

  // POST /auth/mfa/enable - Start MFA setup (no body required)
  fastify.post('/auth/mfa/enable', async (request, reply) => {
    const actor = requireActor(request as any, reply);
    if (!actor) return;

    const db = (fastify as any).db;
    const mfaService = new MfaService(db);

    if (mfaService.isMfaEnabled(actor.actor_person_id)) {
      return reply.code(409).send({
        ok: false,
        error: 'MFA_ALREADY_ENABLED',
        reason: 'MFA is already enabled for this account',
      });
    }

    const person = db.prepare('SELECT email FROM people WHERE person_id = ?').get(actor.actor_person_id) as any;
    if (!person) {
      return reply.code(400).send({
        ok: false,
        error: 'PROFILE_REQUIRED',
        reason: 'Create a profile record before enabling MFA',
      });
    }

    const email = person.email || actor.email || actor.actor_person_id;

    const result = mfaService.enableMFA(actor.actor_person_id, email);

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: actor.actor_person_id,
      action: 'create',
      objectType: 'mfa_secret',
      objectId: actor.actor_person_id,
      reasonCode: 'mfa_setup_initiated',
      ipRef: request.ip,
      deviceRef: String(request.headers['user-agent'] || ''),
    });

    return reply.code(201).send({
      ok: true,
      secret: result.secret,
      qr_uri: result.qr_uri,
      backup_codes: result.backup_codes,
      message: 'Scan QR code with authenticator app, then verify with POST /auth/mfa/verify-setup',
    });
  });

  // POST /auth/mfa/verify-setup - Complete MFA setup
  fastify.post('/auth/mfa/verify-setup', { schema: { body: authMfaVerifySetupSchema } }, async (request, reply) => {
    const actor = requireActor(request as any, reply);
    if (!actor) return;

    const body = (request.body || {}) as any;
    const code = typeof body.code === 'string' ? body.code.trim() : '';

    if (!code) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'code is required',
      });
    }

    const db = (fastify as any).db;
    const mfaService = new MfaService(db);

    const verified = mfaService.verifySetup(actor.actor_person_id, code);
    if (!verified) {
      return reply.code(401).send({
        ok: false,
        error: 'INVALID_MFA_CODE',
        reason: 'Invalid TOTP code',
      });
    }

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: actor.actor_person_id,
      action: 'update',
      objectType: 'mfa_secret',
      objectId: actor.actor_person_id,
      reasonCode: 'mfa_enabled',
      ipRef: request.ip,
      deviceRef: String(request.headers['user-agent'] || ''),
    });

    return reply.send({
      ok: true,
      mfa_enabled: true,
      message: 'MFA is now enabled for your account',
    });
  });

  // POST /auth/mfa/verify - Verify MFA challenge (step 2 of login)
  fastify.post('/auth/mfa/verify', { schema: { body: authMfaVerifySchema } }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const challengeId = typeof body.challenge_id === 'string' ? body.challenge_id.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';

    if (!challengeId || !code) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'challenge_id and code are required',
      });
    }

    const db = (fastify as any).db;
    const mfaService = new MfaService(db);

    const result = mfaService.verifyChallenge(challengeId, code);
    if (!result) {
      return reply.code(401).send({
        ok: false,
        error: 'INVALID_MFA_CODE',
        reason: 'Invalid or expired MFA challenge',
      });
    }

    // Issue tokens (same as normal login flow)
    const person = db.prepare('SELECT * FROM people WHERE person_id = ?').get(result.person_id) as any;
    if (!person) {
      return reply.code(404).send({
        ok: false,
        error: 'PERSON_NOT_FOUND',
        reason: `Person '${result.person_id}' not found`,
      });
    }

    const tokenRoles = deriveRolesFromPerson(person);
    const grantedCaps = capsFromRoles(tokenRoles);

    const session_id = result.session_id;
    const refresh = mintRefreshToken({ person_id: result.person_id, session_id });
    const accessToken = generateToken(
      result.person_id,
      grantedCaps,
      tokenRoles,
      person.tier,
      person.email,
      '15m',
      session_id,
    );

    db.prepare(
      `
      INSERT INTO refresh_tokens (
        jti, person_id, session_id, token_hash, issued_at, expires_at,
        revoked_at, rotated_at, replaced_by_jti, ip, user_agent
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)
    `,
    ).run(
      refresh.jti,
      result.person_id,
      session_id,
      refresh.token_hash,
      refresh.issued_at,
      refresh.expires_at,
      request.ip,
      request.headers['user-agent'],
    );

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: result.person_id,
      action: 'create',
      objectType: 'auth_session',
      objectId: session_id,
      reasonCode: 'mfa_verified_token_issued',
      afterSnapshot: { session_id, roles: tokenRoles, caps: grantedCaps },
      ipRef: request.ip,
      deviceRef: String(request.headers['user-agent'] || ''),
    });

    return reply.send({
      ok: true,
      access_token: accessToken,
      refresh_token: refresh.token,
      token_type: 'Bearer',
      expires_in: 900,
      session_id,
      portal_url: determinePortalUrl(tokenRoles),
      person: {
        person_id: person.person_id,
        full_name: person.full_name,
        identity_type: person.identity_type,
        tier: person.tier,
        wallet_address: person.wallet_address ?? null,
        payout_readiness: getPayoutReadiness(db, person.person_id),
      },
      caps_granted: grantedCaps,
      roles_granted: tokenRoles,
    });
  });

  // POST /auth/mfa/disable - Disable MFA
  fastify.post('/auth/mfa/disable', { schema: { body: authMfaDisableSchema } }, async (request, reply) => {
    const actor = requireActor(request as any, reply);
    if (!actor) return;

    const body = (request.body || {}) as any;
    const password = typeof body.password === 'string' ? body.password : '';

    // Require password confirmation to disable MFA
    if (!password) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'password is required to disable MFA',
      });
    }

    const db = (fastify as any).db;
    const creds = db
      .prepare(
        `
      SELECT password_hash, password_salt FROM person_credentials WHERE person_id = ?
    `,
      )
      .get(actor.actor_person_id) as any;

    if (!creds || !verifyPassword(password, creds.password_salt, creds.password_hash)) {
      return reply.code(401).send({
        ok: false,
        error: 'INVALID_CREDENTIALS',
        reason: 'Invalid password',
      });
    }

    const mfaService = new MfaService(db);
    const disabled = mfaService.disableMFA(actor.actor_person_id);

    if (!disabled) {
      return reply.code(404).send({
        ok: false,
        error: 'MFA_NOT_ENABLED',
        reason: 'MFA is not enabled for this account',
      });
    }

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: actor.actor_person_id,
      action: 'revoke',
      objectType: 'mfa_secret',
      objectId: actor.actor_person_id,
      reasonCode: 'mfa_disabled',
      ipRef: request.ip,
      deviceRef: String(request.headers['user-agent'] || ''),
    });

    return reply.send({
      ok: true,
      mfa_disabled: true,
    });
  });

  // GET /auth/mfa/status - Check MFA status
  fastify.get('/auth/mfa/status', async (request, reply) => {
    const actor = requireActor(request as any, reply);
    if (!actor) return;

    const db = (fastify as any).db;
    const mfaService = new MfaService(db);
    const status = mfaService.getStatus(actor.actor_person_id);
    const remainingCodes = status.enabled ? mfaService.getRemainingBackupCodes(actor.actor_person_id) : 0;

    return reply.send({
      ok: true,
      mfa: {
        ...status,
        remaining_backup_codes: remainingCodes,
      },
    });
  });

  // POST /auth/mfa/backup-codes/regenerate - Generate new backup codes
  fastify.post('/auth/mfa/backup-codes/regenerate', async (request, reply) => {
    const actor = requireActor(request as any, reply);
    if (!actor) return;

    const db = (fastify as any).db;
    const mfaService = new MfaService(db);

    const codes = mfaService.regenerateBackupCodes(actor.actor_person_id);
    if (!codes) {
      return reply.code(409).send({
        ok: false,
        error: 'MFA_NOT_ENABLED',
        reason: 'MFA must be enabled to regenerate backup codes',
      });
    }

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: actor.actor_person_id,
      action: 'update',
      objectType: 'mfa_backup_codes',
      objectId: actor.actor_person_id,
      reasonCode: 'backup_codes_regenerated',
      ipRef: request.ip,
      deviceRef: String(request.headers['user-agent'] || ''),
    });

    return reply.send({
      ok: true,
      backup_codes: codes,
      message: 'Save these codes securely. Previous codes are invalidated.',
    });
  });
};

function determineRoles(identityType: string, tier?: string): string[] {
  const roles: string[] = ['user'];

  if (identityType === 'artist') {
    roles.push('artist');
    if (tier === 'established' || tier === 'master' || tier === 'legendary') {
      roles.push('artist_established');
    }
    if (tier === 'master' || tier === 'legendary') {
      roles.push('artist_master');
    }
    if (tier === 'legendary') {
      roles.push('artist_legendary');
    }
  } else if (identityType === 'lab_technician') {
    roles.push('lab_technician');
  } else if (identityType === 'curator') {
    roles.push('curator');
  } else if (identityType === 'institutional') {
    roles.push('institutional');
  } else if (identityType === 'collector') {
    roles.push('collector');
  } else {
    roles.push('guest');
  }

  return roles;
}

function parseRoleOverrides(raw: unknown): string[] {
  if (typeof raw !== 'string' || raw.trim().length === 0) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((role) => typeof role === 'string')
      .map((role) => role.trim())
      .filter((role) => role.length > 0);
  } catch {
    return [];
  }
}

function deriveRolesFromPerson(person: any): string[] {
  const inferred = determineRoles(person.identity_type, person.tier);
  const overrides = parseRoleOverrides(person.role_overrides_json);
  const knownRoles = [...inferred, ...overrides].filter((role) => role in ROLE_CAPABILITIES);
  return Array.from(new Set(knownRoles)).sort();
}

function normalizeRoles(value: unknown): string[] | null {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) return null;
  const roles = value
    .filter((role) => typeof role === 'string')
    .map((role) => role.trim())
    .filter((role) => role.length > 0);
  return Array.from(new Set(roles)).sort();
}

function normalizeCapsRequested(value: unknown): string[] | null {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) return [];
  const caps = value
    .filter((cap) => typeof cap === 'string')
    .map((cap) => cap.trim())
    .filter((cap) => cap.length > 0);
  return Array.from(new Set(caps)).sort();
}

export default authRoutes;
