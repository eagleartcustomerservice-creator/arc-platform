/**
 * Admin Audit Plugin
 *
 * Fastify plugin that automatically logs all admin API actions to the audit trail.
 * Intercepts requests to /ops/* routes and creates audit log entries.
 */

import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import fp from 'fastify-plugin';
import type { AdminAuditLogService, ActionCategory } from '../services/adminAuditLog.js';

// ============================================================================
// Types
// ============================================================================

interface AuditMetadata {
  actionType?: string;
  actionCategory?: ActionCategory;
  resourceType?: string;
  resourceId?: string;
  sensitiveData?: boolean;
  requiresReview?: boolean;
}

// Extend Fastify request to include audit metadata
declare module 'fastify' {
  interface FastifyRequest {
    auditMetadata?: AuditMetadata;
  }
}

// ============================================================================
// Action Type Mapping
// ============================================================================

/**
 * Map HTTP method + route pattern to action type
 */
function deriveActionType(method: string, path: string): string | null {
  const patterns: Array<[RegExp, string, string]> = [
    // User management
    [/^\/ops\/users$/, 'GET', 'user.list'],
    [/^\/ops\/users\/[^/]+$/, 'GET', 'user.view'],
    [/^\/ops\/users\/[^/]+$/, 'PATCH', 'user.update'],
    [/^\/ops\/users\/[^/]+\/suspend$/, 'POST', 'user.suspend'],
    [/^\/ops\/users\/[^/]+\/reactivate$/, 'POST', 'user.reactivate'],
    [/^\/ops\/users\/[^/]+$/, 'DELETE', 'user.delete'],

    // Transaction management
    [/^\/ops\/transactions$/, 'GET', 'transaction.list'],
    [/^\/ops\/transactions\/[^/]+$/, 'GET', 'transaction.view'],
    [/^\/ops\/transactions\/[^/]+\/refund$/, 'POST', 'transaction.refund'],

    // Analytics
    [/^\/ops\/analytics\/financial$/, 'GET', 'analytics.financial'],
    [/^\/ops\/analytics\/revenue$/, 'GET', 'analytics.revenue'],
    [/^\/ops\/analytics\/users$/, 'GET', 'analytics.users'],

    // Blockchain
    [/^\/ops\/blockchain\/minting\/[^/]+\/retry$/, 'POST', 'blockchain.mint_retry'],
    [/^\/ops\/blockchain\/minting\/[^/]+\/cancel$/, 'POST', 'blockchain.mint_cancel'],

    // Certifications
    [/^\/ops\/certifications\/[^/]+\/approve$/, 'POST', 'certification.approve'],
    [/^\/ops\/certifications\/[^/]+\/reject$/, 'POST', 'certification.reject'],

    // Featured content
    [/^\/ops\/featured$/, 'POST', 'featured.add'],
    [/^\/ops\/featured\/[^/]+$/, 'PATCH', 'featured.update'],
    [/^\/ops\/featured\/[^/]+$/, 'DELETE', 'featured.remove'],

    // Settings
    [/^\/ops\/settings$/, 'PATCH', 'settings.update'],

    // Audit
    [/^\/ops\/audit$/, 'GET', 'audit.view'],
    [/^\/ops\/audit\/export$/, 'GET', 'audit.export'],
  ];

  for (const [pattern, methodMatch, actionType] of patterns) {
    if (pattern.test(path) && method === methodMatch) {
      return actionType;
    }
  }

  return null;
}

/**
 * Derive action category from action type
 */
function deriveActionCategory(actionType: string): ActionCategory {
  if (actionType.startsWith('user.')) return 'user_management';
  if (actionType.startsWith('transaction.')) return 'financial';
  if (actionType.startsWith('certification.') || actionType.startsWith('featured.')) return 'content';
  if (actionType.startsWith('blockchain.')) return 'blockchain';
  if (actionType.startsWith('settings.')) return 'settings';
  if (actionType.startsWith('audit.')) return 'security';
  if (actionType.startsWith('analytics.')) return 'system';

  return 'system';
}

/**
 * Derive resource type from action type
 */
function deriveResourceType(actionType: string): string {
  const parts = actionType.split('.');
  return parts[0]; // e.g., 'user' from 'user.suspend'
}

/**
 * Extract resource ID from route parameters
 */
function extractResourceId(request: FastifyRequest): string | undefined {
  const params = request.params as any;

  // Common parameter names for resource IDs
  const idFields = ['id', 'userId', 'transactionId', 'certificationId', 'assetId'];

  for (const field of idFields) {
    if (params[field]) {
      return params[field];
    }
  }

  return undefined;
}

/**
 * Determine if action involves sensitive data
 */
function isSensitiveAction(actionType: string): boolean {
  const sensitiveActions = [
    'user.delete',
    'user.suspend',
    'transaction.refund',
    'settings.update',
  ];

  return sensitiveActions.includes(actionType);
}

/**
 * Determine if action requires review
 */
function requiresReview(actionType: string): boolean {
  const reviewActions = [
    'user.delete',
    'transaction.refund',
    'blockchain.mint_cancel',
  ];

  return reviewActions.includes(actionType);
}

// ============================================================================
// Plugin
// ============================================================================

const adminAuditPlugin: FastifyPluginAsync = async (fastify) => {
  const auditService = (fastify as any).adminAuditLog as AdminAuditLogService;

  if (!auditService) {
    fastify.log.warn('AdminAuditLogService not available - audit logging disabled');
    return;
  }

  // Hook to capture response for audit logging
  fastify.addHook('onResponse', async (request: FastifyRequest, reply: FastifyReply) => {
    // Only log admin API routes
    if (!request.url.startsWith('/ops/') && !request.url.startsWith('/v1/ops/')) {
      return;
    }

    // Skip health checks and monitoring endpoints
    if (request.url.includes('/health') || request.url.includes('/metrics')) {
      return;
    }

    // Only log state-changing operations and sensitive reads
    const stateChangingMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];
    const isStateChanging = stateChangingMethods.includes(request.method);
    const isSensitiveRead = request.method === 'GET' && (
      request.url.includes('/transactions') ||
      request.url.includes('/users') ||
      request.url.includes('/audit')
    );

    if (!isStateChanging && !isSensitiveRead) {
      return;
    }

    // Extract actor information
    const actor = (request as any).actor;
    if (!actor || !actor.actor_person_id) {
      // No authenticated admin - skip audit (should not happen for /ops/ routes)
      return;
    }

    // Derive action type
    const rawPath = request.url.split('?')[0].replace('/v1', ''); // Remove query string and version prefix
    const actionType = deriveActionType(request.method, rawPath);

    if (!actionType) {
      // Unknown action type - log as generic
      return;
    }

    const actionCategory = deriveActionCategory(actionType);
    const resourceType = deriveResourceType(actionType);
    const resourceId = extractResourceId(request);

    // Determine if successful (2xx status code)
    const success = reply.statusCode >= 200 && reply.statusCode < 300;

    try {
      auditService.logAction({
        actorPersonId: actor.actor_person_id,
        actorEmail: actor.email,
        actorRole: actor.roles?.[0],
        actionType,
        actionCategory,
        resourceType,
        resourceId,
        ipAddress: actor.ip_ref || request.ip,
        userAgent: request.headers['user-agent'],
        requestId: (request as any).id,
        success,
        failureReason: success ? undefined : `HTTP ${reply.statusCode}`,
        metadata: {
          method: request.method,
          url: request.url,
          statusCode: reply.statusCode,
        },
        sensitiveData: isSensitiveAction(actionType),
        requiresReview: requiresReview(actionType),
      });
    } catch (err) {
      // Don't fail the request if audit logging fails
      fastify.log.error({ err, actionType, actorPersonId: actor.actor_person_id }, 'Failed to log admin action');
    }
  });
};

export default fp(adminAuditPlugin, {
  name: 'adminAuditPlugin',
});
