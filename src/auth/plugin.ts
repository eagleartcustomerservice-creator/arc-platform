import { FastifyPluginAsync, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { timingSafeEqual } from 'node:crypto';
import { Actor, verifyAccessToken } from './token.js';
import { CAPABILITIES } from './capabilities.js';
import { ROUTE_MAP } from '../routes/routeMap.js';
import { requireCapability } from './guard.js';
import { capsFromRoles } from './caps.js';
import type { TokenBlacklistService } from '../services/tokenBlacklist.js';
import type { CreatorSessionManager } from '../services/creatorSessionManager.js';

declare module 'fastify' {
  interface FastifyRequest {
    actor?: Actor;
    creatorSession?: { sessionId: string; personId: string; mfaVerified: boolean };
  }
}

const SPOOF_HEADERS = [
  'x-actor-id',
  'x-roles',
  'x-role',
  'x-permissions',
  'x-scope',
  'x-actor-roles',
  'x-actor',
  'x-user-id',
  'x-user',
  'x-admin',
  'x-authz',
];

const METRICS_ROUTE_PATHS = new Set(['/metrics', '/metrics/json']);

function stripSpoofedHeaders(req: FastifyRequest) {
  const headers = req.headers as Record<string, unknown>;
  for (const header of SPOOF_HEADERS) {
    if (header in headers) {
      delete headers[header];
    }
  }
}

function normalizePath(routePath: string): string {
  let normalized = routePath.split('?')[0] || '/';
  normalized = normalized.replace(/\/{2,}/g, '/');
  // Strip API version prefix so lookup keys match ROUTE_MAP entries
  if (normalized.startsWith('/v1/')) {
    normalized = normalized.slice(3);
  } else if (normalized === '/v1') {
    normalized = '/';
  }
  if (normalized.length > 1) {
    normalized = normalized.replace(/\/+$/, '');
  }
  return normalized || '/';
}

function methodKey(method: string): string {
  const upper = method.toUpperCase();
  if (upper === 'HEAD') return 'GET';
  return upper;
}

const ROUTE_LOOKUP = new Map<string, (typeof ROUTE_MAP)[number]>();
for (const entry of ROUTE_MAP) {
  const key = `${entry.method} ${normalizePath(entry.path)}`;
  ROUTE_LOOKUP.set(key, entry);
}

function resolveRoute(method: string, routeUrl: string) {
  const key = `${methodKey(method)} ${normalizePath(routeUrl)}`;
  return { key, entry: ROUTE_LOOKUP.get(key) };
}

function readUserAgent(req: FastifyRequest): string | undefined {
  const ua = req.headers['user-agent'];
  if (Array.isArray(ua)) return ua[0];
  if (typeof ua === 'string') return ua;
  return undefined;
}

function bearerFromHeader(req: FastifyRequest): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) return token;
  }
  // Fallback: support ?token= query param for SSE endpoints (EventSource can't send headers)
  const qToken = (req.query as Record<string, string | undefined>)?.token;
  if (typeof qToken === 'string' && qToken.length > 0) return qToken;
  return null;
}

function safeTokenEqual(left: string, right: string): boolean {
  const l = Buffer.from(left);
  const r = Buffer.from(right);
  if (l.length !== r.length) {
    return false;
  }
  return timingSafeEqual(l, r);
}

function canUseMetricsScrapeToken(routeUrl: string, requiredCap: string, token: string | null): boolean {
  if (!token) {
    return false;
  }
  if (requiredCap !== CAPABILITIES.OPS_METRICS_READ) {
    return false;
  }
  if (!METRICS_ROUTE_PATHS.has(normalizePath(routeUrl))) {
    return false;
  }
  const configured = process.env.METRICS_SCRAPE_TOKEN?.trim();
  if (!configured) {
    return false;
  }
  return safeTokenEqual(token, configured);
}

/**
 * Try to resolve an Actor from the arc_sid cookie (creator portal sessions).
 * Returns null if no cookie or invalid session.
 */
function tryResolveCookieActor(
  req: FastifyRequest,
  sessionManager: CreatorSessionManager | undefined,
  fastify: any,
): Actor | null {
  if (!sessionManager) return null;

  const cookieValue = (req as any).cookies?.arc_sid;
  if (!cookieValue || typeof cookieValue !== 'string') return null;

  const result = sessionManager.validateSession(cookieValue);
  if (!result.valid || !result.session) return null;

  // Resolve roles + capabilities from DB
  const db = fastify.db;
  if (!db) return null;

  const person: any = db.prepare(
    'SELECT person_id, identity_type, email, full_name, role_overrides_json FROM people WHERE person_id = ?',
  ).get(result.session.personId);
  if (!person) return null;

  // Build roles from identity_type + overrides
  const roles: string[] = [person.identity_type || 'user'];
  if (person.role_overrides_json) {
    try {
      const overrides = JSON.parse(person.role_overrides_json);
      if (Array.isArray(overrides)) roles.push(...overrides);
    } catch { /* ignore parse errors */ }
  }

  const caps = capsFromRoles(roles);

  // Attach creator session metadata to request for downstream use (MFA gate, etc.)
  (req as any).creatorSession = {
    sessionId: result.session.sessionId,
    personId: result.session.personId,
    mfaVerified: result.session.mfaVerified,
  };

  return Object.freeze({
    actor_person_id: person.person_id,
    roles,
    caps,
    email: person.email,
    ip_ref: req.ip,
    device_ref: readUserAgent(req),
  });
}

const authPlugin: FastifyPluginAsync = async (fastify) => {
  fastify.decorateRequest('actor', undefined);

  // Decorate with requireCapability helper for route-level capability checks
  fastify.decorate('requireCapability', requireCapability);

  fastify.addHook('preHandler', async (req, reply) => {
    stripSpoofedHeaders(req);

    const routeUrl = (req as any).routeOptions?.url as string | undefined;
    if (!routeUrl || routeUrl === '*' || routeUrl === '/*') {
      return;
    }

    // Skip auth for local-only automation routes
    if (routeUrl.startsWith('/music/')) {
      return;
    }

    const { key, entry } = resolveRoute(req.method, routeUrl);
    if (!entry) {
      req.actor = undefined;
      fastify.log.error({ route_key: key }, 'Route missing from ROUTE_MAP');
      return reply.code(500).send({
        ok: false,
        error: 'ROUTE_UNMAPPED',
        reason: key,
      });
    }

    const token = bearerFromHeader(req);

    // Token blacklist service (root-scoped, may be undefined in isolated tests)
    const blacklist = (fastify as any).tokenBlacklist as TokenBlacklistService | undefined;

    // ── Cookie-based session auth (fallback when no Bearer token) ──────────
    // Creator portal sends httpOnly `arc_sid` cookie instead of Authorization header.
    // Try cookie auth if no Bearer token is present.
    const sessionManager = (fastify as any).creatorSessionManager as CreatorSessionManager | undefined;

    if (entry.auth.type === 'public') {
      if (!token) {
        // Try cookie auth on public routes (optional)
        const cookieActor = tryResolveCookieActor(req, sessionManager, fastify);
        req.actor = cookieActor ?? undefined;
        return;
      }

      const actor = verifyAccessToken(token);
      if (!actor) {
        req.actor = undefined;
        return;
      }

      // Check token revocation for public routes (optional auth)
      if (blacklist && blacklist.isRevoked(actor.jti)) {
        req.actor = undefined;
        return; // Silently ignore revoked token on public routes
      }
      if (blacklist && blacklist.isRevokedByTimestamp(actor.actor_person_id, actor.iat)) {
        req.actor = undefined;
        return; // Silently ignore blanket-revoked token on public routes
      }

      const enriched = Object.freeze({
        ...actor,
        ip_ref: req.ip,
        device_ref: readUserAgent(req),
      });
      req.actor = enriched;
      return;
    }

    if (!token) {
      // No Bearer token — try cookie-based session auth
      const cookieActor = tryResolveCookieActor(req, sessionManager, fastify);
      if (cookieActor) {
        req.actor = cookieActor;
        // Check capability requirement
        if (entry.auth.type === 'cap') {
          const required = entry.auth.cap;
          if (!cookieActor.caps.includes(required)) {
            return reply.code(403).send({
              ok: false,
              error: 'FORBIDDEN',
              reason: 'CAPABILITY_REQUIRED',
              required: [required],
              present: cookieActor.caps,
            });
          }
        }
        return;
      }

      req.actor = undefined;
      return reply.code(401).send({
        ok: false,
        error: 'AUTH_REQUIRED',
        reason: 'Bearer token or session cookie required',
      });
    }

    if (entry.auth.type === 'cap' && canUseMetricsScrapeToken(routeUrl, entry.auth.cap, token)) {
      req.actor = Object.freeze({
        actor_person_id: 'system:prometheus',
        roles: ['system'],
        caps: [CAPABILITIES.OPS_METRICS_READ],
        ip_ref: req.ip,
        device_ref: readUserAgent(req),
      });
      return;
    }

    const actor = verifyAccessToken(token);
    if (!actor) {
      req.actor = undefined;
      return reply.code(401).send({
        ok: false,
        error: 'INVALID_TOKEN',
        reason: 'Invalid or expired token',
      });
    }

    // Check token revocation
    if (blacklist && blacklist.isRevoked(actor.jti)) {
      req.actor = undefined;
      return reply.code(401).send({
        ok: false,
        error: 'TOKEN_REVOKED',
        reason: 'This token has been revoked',
      });
    }
    if (blacklist && blacklist.isRevokedByTimestamp(actor.actor_person_id, actor.iat)) {
      req.actor = undefined;
      return reply.code(401).send({
        ok: false,
        error: 'TOKEN_REVOKED',
        reason: 'This token has been revoked',
      });
    }

    const enriched = Object.freeze({
      ...actor,
      ip_ref: req.ip,
      device_ref: readUserAgent(req),
    });
    req.actor = enriched;

    if (entry.auth.type === 'cap') {
      const required = entry.auth.cap;
      if (!enriched.caps.includes(required)) {
        return reply.code(403).send({
          ok: false,
          error: 'FORBIDDEN',
          reason: 'CAPABILITY_REQUIRED',
          required: [required],
          present: enriched.caps,
        });
      }
    }
  });
};

export default fp(authPlugin, {
  name: 'auth-plugin',
});
