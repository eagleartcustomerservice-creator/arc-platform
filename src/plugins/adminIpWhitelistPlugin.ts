/**
 * Admin IP Whitelist Plugin
 *
 * Fastify plugin that enforces IP whitelisting for admin routes.
 * Blocks requests from non-whitelisted IPs to /ops/* endpoints.
 */

import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import fp from 'fastify-plugin';
import type { AdminIpWhitelistService } from '../services/adminIpWhitelist.js';

// ============================================================================
// Configuration
// ============================================================================

const ADMIN_IP_WHITELIST_ENABLED = process.env.ADMIN_IP_WHITELIST_ENABLED === 'true';
const ADMIN_IP_WHITELIST_BYPASS =
  process.env.NODE_ENV !== 'production' && process.env.ADMIN_IP_WHITELIST_BYPASS === 'true';

// Default allowed IPs (comma-separated)
const DEFAULT_ALLOWED_IPS = process.env.ADMIN_IP_WHITELIST_DEFAULT
  ? process.env.ADMIN_IP_WHITELIST_DEFAULT.split(',').map(ip => ip.trim())
  : ['127.0.0.1', '::1']; // Localhost by default

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Extract client IP address from request
 * Supports X-Forwarded-For and X-Real-IP headers
 */
function getClientIp(request: FastifyRequest): string {
  // Check X-Forwarded-For header (comma-separated list, first is client)
  const forwardedFor = request.headers['x-forwarded-for'];
  if (forwardedFor) {
    const ips = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor;
    const firstIp = ips.split(',')[0].trim();
    if (firstIp) return firstIp;
  }

  // Check X-Real-IP header
  const realIp = request.headers['x-real-ip'];
  if (realIp) {
    return Array.isArray(realIp) ? realIp[0] : realIp;
  }

  // Fallback to direct connection IP
  return request.ip;
}

/**
 * Check if IP is in default allowed list
 */
function isDefaultAllowed(ip: string): boolean {
  for (const allowedIp of DEFAULT_ALLOWED_IPS) {
    if (ip === allowedIp) {
      return true;
    }

    // Support CIDR notation in defaults
    if (allowedIp.includes('/')) {
      // Simple CIDR check (IPv4 only)
      const [network, bits] = allowedIp.split('/');
      const mask = ~((1 << (32 - parseInt(bits))) - 1);

      const ipNum = ipToNumber(ip);
      const networkNum = ipToNumber(network);

      if ((ipNum & mask) === (networkNum & mask)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Convert IP address string to number
 */
function ipToNumber(ip: string): number {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(isNaN)) {
    return 0;
  }
  return (parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3];
}

// ============================================================================
// Plugin
// ============================================================================

const adminIpWhitelistPlugin: FastifyPluginAsync = async (fastify) => {
  // Skip if IP whitelisting is disabled
  if (!ADMIN_IP_WHITELIST_ENABLED) {
    fastify.log.info('Admin IP whitelisting is DISABLED (set ADMIN_IP_WHITELIST_ENABLED=true to enable)');
    return;
  }

  // Warn if bypass is enabled
  if (ADMIN_IP_WHITELIST_BYPASS) {
    fastify.log.warn('Admin IP whitelist bypass is ENABLED - all IPs allowed (development only!)');
  }

  const whitelistService = (fastify as any).adminIpWhitelist as AdminIpWhitelistService;

  if (!whitelistService) {
    fastify.log.warn('AdminIpWhitelistService not available - IP whitelisting disabled');
    return;
  }

  fastify.log.info({ defaultAllowedIps: DEFAULT_ALLOWED_IPS }, 'Admin IP whitelisting enabled');

  // Hook to enforce IP whitelisting on admin routes
  fastify.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    // Only enforce on admin API routes
    if (!request.url.startsWith('/ops/') && !request.url.startsWith('/v1/ops/')) {
      return;
    }

    // Skip health checks
    if (request.url.includes('/health')) {
      return;
    }

    // Allow bypass if configured (development only)
    if (ADMIN_IP_WHITELIST_BYPASS) {
      return;
    }

    // Extract client IP
    const clientIp = getClientIp(request);

    // Check if IP is in default allowed list
    if (isDefaultAllowed(clientIp)) {
      return;
    }

    // Check if IP is whitelisted
    if (whitelistService.isWhitelisted(clientIp)) {
      return;
    }

    // IP not whitelisted - block request
    fastify.log.warn(
      {
        clientIp,
        url: request.url,
        method: request.method,
        userAgent: request.headers['user-agent'],
      },
      'Blocked admin request from non-whitelisted IP'
    );

    return reply.code(403).send({
      ok: false,
      error: 'IP_NOT_WHITELISTED',
      reason: 'Access to admin routes is restricted to whitelisted IP addresses',
    });
  });
};

export default fp(adminIpWhitelistPlugin, {
  name: 'adminIpWhitelistPlugin',
});
