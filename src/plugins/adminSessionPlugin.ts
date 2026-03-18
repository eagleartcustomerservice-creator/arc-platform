/**
 * Admin Session Plugin
 *
 * Fastify plugin that enforces session timeout and concurrency limits.
 * Validates sessions on every admin request and updates activity timestamps.
 */

import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import fp from 'fastify-plugin';
import type { AdminSessionManager } from '../services/adminSessionManager.js';

// ============================================================================
// Plugin
// ============================================================================

const adminSessionPlugin: FastifyPluginAsync = async (fastify) => {
  const sessionManager = (fastify as any).adminSessionManager as AdminSessionManager;

  if (!sessionManager) {
    fastify.log.warn('AdminSessionManager not available - session management disabled');
    return;
  }

  fastify.log.info('Admin session management enabled');

  // Hook to validate sessions on admin routes
  fastify.addHook('preHandler', async (request: FastifyRequest, reply: FastifyReply) => {
    // Only enforce on admin API routes
    if (!request.url.startsWith('/ops/') && !request.url.startsWith('/v1/ops/')) {
      return;
    }

    // Skip health checks
    if (request.url.includes('/health')) {
      return;
    }

    // Extract session ID from JWT
    const actor = (request as any).actor;
    if (!actor || !actor.jti) {
      // No JWT or no jti claim - allow auth plugin to handle
      return;
    }

    // Only enforce session management for users with ops capabilities
    // Regular users (collector, artist, etc.) can access /ops/ routes without admin sessions
    const caps: string[] = actor.caps || [];
    const requiresSessionManagement = caps.some((cap: string) => cap.startsWith('cap:ops.'));
    if (!requiresSessionManagement) {
      return;
    }

    const sessionId = actor.jti;

    // Validate session
    const validationResult = sessionManager.validateSession(sessionId);

    if (!validationResult.valid) {
      const { reason } = validationResult;

      // Log session invalidation
      fastify.log.warn(
        {
          sessionId,
          personId: actor.actor_person_id,
          reason,
          url: request.url,
        },
        'Admin session invalid'
      );

      // Return appropriate error based on reason
      if (reason === 'idle_timeout') {
        return reply.code(401).send({
          ok: false,
          error: 'SESSION_IDLE_TIMEOUT',
          reason: 'Your session expired due to inactivity. Please log in again.',
          details: {
            sessionId,
            terminationReason: reason,
          },
        });
      }

      if (reason === 'absolute_timeout') {
        return reply.code(401).send({
          ok: false,
          error: 'SESSION_ABSOLUTE_TIMEOUT',
          reason: 'Your session has reached its maximum duration. Please log in again.',
          details: {
            sessionId,
            terminationReason: reason,
          },
        });
      }

      if (reason === 'terminated') {
        return reply.code(401).send({
          ok: false,
          error: 'SESSION_TERMINATED',
          reason: 'Your session was terminated. This may be due to concurrent session limits or administrative action.',
          details: {
            sessionId,
            terminationReason: validationResult.session?.terminationReason,
          },
        });
      }

      // Generic session invalid
      return reply.code(401).send({
        ok: false,
        error: 'SESSION_INVALID',
        reason: 'Your session is no longer valid. Please log in again.',
      });
    }

    // Session is valid - activity timestamp already updated by validateSession()
  });

  // Schedule periodic cleanup of expired sessions
  const cleanupInterval = setInterval(() => {
    try {
      const cleaned = sessionManager.cleanupExpiredSessions();
      if (cleaned > 0) {
        fastify.log.info({ cleaned }, 'Cleaned up expired admin sessions');
      }
    } catch (err) {
      fastify.log.error({ err }, 'Failed to clean up expired sessions');
    }
  }, 5 * 60 * 1000); // Every 5 minutes

  // Clean up interval on shutdown
  fastify.addHook('onClose', async () => {
    clearInterval(cleanupInterval);
  });
};

export default fp(adminSessionPlugin, {
  name: 'adminSessionPlugin',
});
