/**
 * Creator Session Plugin
 *
 * Fastify plugin that validates cookie-based sessions for creator portal requests.
 * Enforces CSRF protection on state-changing (non-GET/HEAD/OPTIONS) requests.
 *
 * Flow:
 *   1. Check for arc_sid cookie on every request
 *   2. If present → validate session via CreatorSessionManager
 *   3. If non-GET → validate X-CSRF-Token header against session's stored CSRF hash
 *   4. If invalid → clear cookies + return 401
 *   5. Attach request.creatorSession for downstream use (MFA gating, etc.)
 *
 * Periodic cleanup of expired sessions runs every 5 minutes.
 */

import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import fp from 'fastify-plugin';
import type { CreatorSessionManager } from '../services/creatorSessionManager.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const creatorSessionPlugin: FastifyPluginAsync = async (fastify) => {
  const sessionManager = (fastify as any).creatorSessionManager as CreatorSessionManager;

  if (!sessionManager) {
    fastify.log.warn('CreatorSessionManager not available - creator session management disabled');
    return;
  }

  fastify.log.info('Creator session management enabled');

  // Validate session + CSRF on every request that carries a cookie
  fastify.addHook('preHandler', async (request: FastifyRequest, reply: FastifyReply) => {
    const cookieValue = (request as any).cookies?.arc_sid;
    if (!cookieValue || typeof cookieValue !== 'string') {
      return; // No cookie — let auth plugin handle via Bearer token
    }

    // Validate session
    const result = sessionManager.validateSession(cookieValue);
    if (!result.valid || !result.session) {
      // Session expired or revoked — clear cookies
      reply.clearCookie('arc_sid', { path: '/' });
      reply.clearCookie('arc_csrf', { path: '/' });
      // Don't return 401 here — the auth plugin may have already authenticated via Bearer
      // Just don't attach creatorSession
      return;
    }

    // Attach session metadata for downstream use
    (request as any).creatorSession = {
      sessionId: result.session.sessionId,
      personId: result.session.personId,
      mfaVerified: result.session.mfaVerified,
    };

    // CSRF validation on state-changing requests
    if (!SAFE_METHODS.has(request.method.toUpperCase())) {
      // Skip CSRF check on auth routes (login sets the cookies, can't have CSRF yet).
      // Use includes() because routeOptions.url contains the /v1 prefix.
      const routeUrl = (request as any).routeOptions?.url as string | undefined;
      const isAuthRoute = routeUrl?.includes('/auth/creator/');
      if (!isAuthRoute) {
        const csrfHeader = request.headers['x-csrf-token'] as string;
        if (!csrfHeader || !sessionManager.validateCsrf(cookieValue, csrfHeader)) {
          return reply.code(403).send({
            ok: false,
            error: 'CSRF_INVALID',
            reason: 'Invalid or missing CSRF token',
          });
        }
      }
    }
  });

  // Schedule periodic cleanup of expired sessions
  const cleanupInterval = setInterval(() => {
    try {
      const cleaned = sessionManager.cleanupExpired();
      if (cleaned > 0) {
        fastify.log.info({ cleaned }, 'Cleaned up expired creator sessions');
      }
    } catch (err) {
      fastify.log.error({ err }, 'Failed to clean up expired creator sessions');
    }
  }, 5 * 60 * 1000); // Every 5 minutes

  // Clean up interval on shutdown
  fastify.addHook('onClose', async () => {
    clearInterval(cleanupInterval);
  });
};

export default fp(creatorSessionPlugin, {
  name: 'creatorSessionPlugin',
});
