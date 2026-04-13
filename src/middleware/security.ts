import { FastifyPluginAsync, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import rateLimit from '@fastify/rate-limit';
import helmet from '@fastify/helmet';
import type { IpBlocklistService } from '../services/ipBlocklist.js';

/**
 * Security Middleware
 *
 * Comprehensive security hardening for production:
 * - Tiered rate limiting (global + per-route-class)
 * - Progressive penalties for repeat offenders
 * - Security headers (helmet)
 * - CORS configuration
 * - Request size limits
 * - Sanitization helpers
 *
 * Rate Limit Tiers:
 *   health     — 200/min  (monitoring probes)
 *   auth       — 10/min   (login, bootstrap, token refresh — brute-force protection)
 *   payment    — 5/min    (checkout, payment mutations)
 *   blockchain — 5/min    (mint, retry — on-chain operations)
 *   upload     — 10/min   (media uploads)
 *   compliance — 5/min    (GDPR erasure, compliance endpoints)
 *   write      — 30/min   (POST/PUT/PATCH/DELETE mutations)
 *   default    — 100/min  (everything else)
 *
 * Override via env: RATE_LIMIT_MAX, RATE_LIMIT_WINDOW
 */

// ── Rate Limit Tiers ──────────────────────────────────────────────

interface RateTier {
  max: number;
  window: number; // ms
}

const RATE_TIERS: Record<string, RateTier> = {
  health: { max: 200, window: 60_000 }, // Kubernetes probes
  auth: { max: 10, window: 60_000 }, // Brute-force protection
  payment: { max: 5, window: 60_000 }, // Checkout, payment mutations
  blockchain: { max: 5, window: 60_000 }, // Mint, retry — on-chain operations
  upload: { max: 10, window: 60_000 }, // Media uploads
  compliance: { max: 5, window: 60_000 }, // GDPR erasure, compliance
  write: { max: 30, window: 60_000 }, // General mutation endpoints
  default: { max: 100, window: 60_000 }, // Read endpoints
};

function normalizeRoutePath(rawUrl: string): string {
  let normalized = rawUrl.split('?')[0] || '/';
  normalized = normalized.replace(/\/{2,}/g, '/');
  if (normalized.length > 1) {
    normalized = normalized.replace(/\/+$/, '');
  }

  if (normalized === '/v1') return '/';
  if (normalized.startsWith('/v1/')) {
    return normalized.slice(3);
  }

  return normalized || '/';
}

function parseCorsOrigins(rawOrigins: string | undefined): string[] {
  return (rawOrigins || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

function appendVary(existing: string | undefined, value: string): string {
  if (!existing) return value;
  const values = existing
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  if (!values.includes(value)) values.push(value);
  return values.join(', ');
}

/**
 * Classify a request into a rate-limit tier.
 */
export function classifyRequest(request: FastifyRequest): string {
  const url = normalizeRoutePath(request.url);
  const method = request.method;

  // Health/liveness probes and metrics scraping — generous limit
  if (url.startsWith('/health') || url === '/metrics' || url === '/metrics/json') return 'health';

  // Auth endpoints — strict limit (brute-force protection)
  if (
    url.startsWith('/auth/token') ||
    url.startsWith('/auth/password/bootstrap') ||
    url.startsWith('/auth/refresh') ||
    url.startsWith('/auth/logout')
  ) {
    return 'auth';
  }

  // MFA + password endpoints — same brute-force protection as login
  if (url.startsWith('/auth/mfa/') || url.startsWith('/auth/password/')) {
    return 'auth';
  }

  // Payment endpoints — very strict (financial operations)
  if (url.startsWith('/marketplace/checkout') || (url.startsWith('/payments/') && method !== 'GET')) {
    return 'payment';
  }

  // Blockchain endpoints — very strict (on-chain operations)
  if (url.startsWith('/blockchain/mint') || url.startsWith('/blockchain/retry')) {
    return 'blockchain';
  }

  // Media upload — moderate-strict
  if (url.startsWith('/ops/media/upload')) {
    return 'upload';
  }

  // Compliance/GDPR — very strict (irreversible operations)
  if (url.startsWith('/ops/compliance/erasure') || url.startsWith('/ops/gdpr/')) {
    return 'compliance';
  }

  // General mutations — moderate limit
  if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    return 'write';
  }

  return 'default';
}

// ── Progressive Penalty Tracker ───────────────────────────────────

/**
 * Tracks IPs that have been rate-limited and applies progressive penalties.
 * After N rate-limit hits, the window multiplier increases.
 */
class PenaltyTracker {
  private hits = new Map<string, { count: number; lastHit: number }>();
  private readonly decayMs = 300_000; // 5 minutes decay

  /** Record a rate-limit hit and return the penalty multiplier (1-4x). */
  recordHit(key: string): number {
    const now = Date.now();
    const entry = this.hits.get(key);

    if (!entry || now - entry.lastHit > this.decayMs) {
      this.hits.set(key, { count: 1, lastHit: now });
      return 1;
    }

    entry.count++;
    entry.lastHit = now;

    // Progressive multiplier: 1x → 2x → 3x → 4x (cap)
    return Math.min(entry.count, 4);
  }

  /** Periodic cleanup of stale entries. */
  prune(): void {
    const cutoff = Date.now() - this.decayMs * 2;
    for (const [key, entry] of this.hits) {
      if (entry.lastHit < cutoff) this.hits.delete(key);
    }
  }
}

const penaltyTracker = new PenaltyTracker();

// Prune stale penalty entries every 5 minutes
setInterval(() => penaltyTracker.prune(), 300_000).unref();

/**
 * Input validation helpers
 */
export const validators = {
  /**
   * Validate UUID format
   */
  isValidUUID(str: string): boolean {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return uuidRegex.test(str);
  },

  /**
   * Validate filename for path traversal
   */
  isValidFilename(filename: string): boolean {
    // Block path traversal attempts
    if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      return false;
    }
    // Block null bytes
    if (filename.includes('\0')) {
      return false;
    }
    // Check length
    if (filename.length > 255 || filename.length === 0) {
      return false;
    }
    return true;
  },

  /**
   * Validate file extension
   */
  isValidExtension(filename: string, allowedExtensions: string[]): boolean {
    const ext = filename.split('.').pop()?.toLowerCase();
    if (!ext) return false;
    return allowedExtensions.includes(ext);
  },

  /**
   * Sanitize string input (basic XSS prevention)
   */
  sanitizeString(str: string): string {
    if (typeof str !== 'string') return '';
    return str
      .replace(/[<>]/g, '') // Remove angle brackets
      .replace(/javascript:/gi, '') // Remove javascript: protocol
      .replace(/on\w+=/gi, '') // Remove event handlers
      .trim()
      .substring(0, 10000); // Max 10k chars
  },

  /**
   * Validate email format
   */
  isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email) && email.length <= 320;
  },

  /**
   * Validate numeric input with range
   */
  isValidNumber(value: any, min?: number, max?: number): boolean {
    const num = Number(value);
    if (!Number.isFinite(num)) return false;
    if (min !== undefined && num < min) return false;
    if (max !== undefined && num > max) return false;
    return true;
  },

  /**
   * Validate pagination parameters
   */
  validatePagination(limit: any, offset: any): { limit: number; offset: number } | null {
    const l = Number(limit || 50);
    const o = Number(offset || 0);

    if (!Number.isInteger(l) || l < 1 || l > 1000) return null;
    if (!Number.isInteger(o) || o < 0) return null;

    return { limit: l, offset: o };
  },

  /**
   * Validate USD amount (non-negative, max 2 decimal places)
   */
  isValidUSD(amount: any): boolean {
    const num = Number(amount);
    if (!Number.isFinite(num)) return false;
    if (num < 0) return false;
    if (num > 1000000) return false; // Max $1M per transaction
    // Check max 2 decimal places
    const decimals = (num.toString().split('.')[1] || '').length;
    if (decimals > 2) return false;
    return true;
  },

  /**
   * Validate capability string
   */
  isValidCapability(cap: string): boolean {
    return /^cap:[a-z_]+\.[a-z_]+\.[a-z_]+$/.test(cap);
  },

  /**
   * Validate date string (ISO 8601)
   */
  isValidISODate(dateStr: string): boolean {
    const date = new Date(dateStr);
    return !isNaN(date.getTime()) && date.toISOString() === dateStr;
  },
};

/**
 * Security plugin
 */
const securityPlugin: FastifyPluginAsync = async (fastify) => {
  // Register helmet for security headers
  await fastify.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'"],
        frameSrc: ["'none'"],
        reportUri: ['/ops/security/csp-report'],
      },
    },
    crossOriginEmbedderPolicy: false, // Allow embedding for admin tools
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
  });

  // CORS is registered in server.ts before this plugin.
  // This onSend hook ensures CORS headers are present on error responses
  // (e.g. 401/403 from auth) where the CORS plugin might not add them.
  const onSendCorsOrigins = parseCorsOrigins(process.env.CORS_ORIGIN);
  const onSendAllowAll = onSendCorsOrigins.includes('*');
  const onSendAllowed = onSendCorsOrigins.filter((o) => o !== '*');

  fastify.addHook('onSend', async (request, reply, payload) => {
    const origin = request.headers.origin;
    if (typeof origin !== 'string' || origin.length === 0) return payload;

    const allowed =
      onSendAllowAll
      || (onSendAllowed.length === 0 && process.env.NODE_ENV !== 'production')
      || onSendAllowed.includes(origin);

    if (!allowed) return payload;

    reply.header('Access-Control-Allow-Origin', origin);
    reply.header('Access-Control-Allow-Credentials', 'true');
    reply.header('Vary', appendVary(reply.getHeader('Vary') as string | undefined, 'Origin'));

    return payload;
  });

  // ── Per-User Rate Limit Key Extraction ────────────────────────
  //
  // Extract the JWT `sub` claim from Bearer header without signature
  // verification. Used only for rate-limit keying — not for auth.
  // Worst case for forged token: creates a unique rate-limit bucket.
  //
  function extractSubjectFromBearer(authHeader: string | undefined): string | null {
    if (typeof authHeader !== 'string') return null;
    if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      if (typeof payload.sub === 'string' && payload.sub.length > 0) return payload.sub;
    } catch {
      /* not a JWT or invalid base64 */
    }
    return null;
  }

  // ── Rate Limiting — tiered + progressive penalties ────────────
  //
  // Global rate limit applies to all routes. Individual routes can
  // be more restrictive via the onRequest hook below.
  //
  const globalMax = parseInt(process.env.RATE_LIMIT_MAX || '100');
  const globalWindow = parseInt(process.env.RATE_LIMIT_WINDOW || '60000');

  // Override tier defaults with env vars if set
  if (process.env.RATE_LIMIT_MAX) {
    RATE_TIERS.default.max = globalMax;
  }
  if (process.env.RATE_LIMIT_WINDOW) {
    for (const tier of Object.values(RATE_TIERS)) {
      tier.window = globalWindow;
    }
  }

  await fastify.register(rateLimit, {
    global: true,
    max: (request: FastifyRequest, _key: string) => {
      const tier = classifyRequest(request);
      return RATE_TIERS[tier]?.max || RATE_TIERS.default.max;
    },
    timeWindow: globalWindow,
    cache: 10000,
    allowList: (process.env.RATE_LIMIT_ALLOW_LIST || '').split(',').filter(Boolean),
    skipOnError: false,
    keyGenerator: (request: FastifyRequest) => {
      // Hybrid rate-limit key: per-user when Bearer JWT is present, per-IP otherwise
      const tier = classifyRequest(request);
      const userId = extractSubjectFromBearer(request.headers.authorization as string | undefined);
      if (userId) return `${tier}:user:${userId}`;
      return `${tier}:ip:${request.ip}`;
    },
    addHeaders: {
      'x-ratelimit-limit': true,
      'x-ratelimit-remaining': true,
      'x-ratelimit-reset': true,
    },
    addHeadersOnExceeding: {
      'x-ratelimit-limit': true,
      'x-ratelimit-remaining': true,
      'x-ratelimit-reset': true,
    },
    errorResponseBuilder: (request: FastifyRequest, context: any) => {
      const key = request.ip;
      const multiplier = penaltyTracker.recordHit(key);
      const retryAfter = Math.ceil(((context.ttl || globalWindow) * multiplier) / 1000);

      request.log.warn(
        {
          ip: request.ip,
          url: request.url,
          tier: classifyRequest(request),
          penalty_multiplier: multiplier,
          retry_after_sec: retryAfter,
        },
        'Rate limit exceeded',
      );

      // Record abuse event for auto-ban escalation
      const blocklist = (fastify as any).ipBlocklist as IpBlocklistService | undefined;
      if (blocklist) {
        blocklist.recordAbuseEvent(request.ip, 'rate_limit_exceeded', request.url);
        blocklist.autoBlockCheck(request.ip);
      }

      return {
        ok: false,
        error: 'RATE_LIMIT_EXCEEDED',
        reason: `Too many requests. Please try again in ${retryAfter} seconds.`,
        retry_after: retryAfter,
      };
    },
    onExceeding: (request: FastifyRequest, _key: string) => {
      // Log when a client is approaching the limit (80% threshold)
      request.log.debug(
        {
          ip: request.ip,
          url: request.url,
          tier: classifyRequest(request),
        },
        'Rate limit approaching',
      );
    },
  });

  // ── IP Blocklist enforcement ─────────────────────────────────
  // Checks the root-scoped IpBlocklistService (decorated on app in server.ts).
  // Must run before rate-limiting and logging hooks.
  fastify.addHook('onRequest', async (request, reply) => {
    const blocklist = (fastify as any).ipBlocklist as IpBlocklistService | undefined;
    if (!blocklist) return; // Service not yet decorated (e.g. in isolated test)
    const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
    if (!LOOPBACK.includes(request.ip) && blocklist.isBlocked(request.ip)) {
      blocklist.recordAbuseEvent(request.ip, 'blocked_request', request.url);
      return reply.code(403).send({
        ok: false,
        error: 'IP_BLOCKED',
        reason: 'Your IP address has been blocked',
      });
    }
  });

  // Add request logging hook
  fastify.addHook('onRequest', async (request, _reply) => {
    request.log.info(
      {
        method: request.method,
        url: request.url,
        ip: request.ip,
        user_agent: request.headers['user-agent'],
      },
      'Incoming request',
    );
  });

  // Add response time tracking
  fastify.addHook('onRequest', async (request, _reply) => {
    (request as any).startTime = Date.now();
  });

  fastify.addHook('onResponse', async (request, reply) => {
    const responseTime = Date.now() - ((request as any).startTime || Date.now());
    request.log.info(
      {
        method: request.method,
        url: request.url,
        status: reply.statusCode,
        response_time_ms: responseTime,
      },
      'Request completed',
    );
  });

  // Add error logging
  fastify.addHook('onError', async (request, reply, error) => {
    request.log.error(
      {
        method: request.method,
        url: request.url,
        error: error.message,
        stack: error.stack,
      },
      'Request error',
    );
  });

  // Body size limits — skip multipart (file uploads have their own limits via @fastify/multipart)
  fastify.addHook('preHandler', async (request, _reply) => {
    const ct = request.headers['content-type'] || '';
    if (ct.startsWith('multipart/')) return;
    const contentLength = request.headers['content-length'];
    if (contentLength) {
      const size = parseInt(contentLength, 10);
      if (size > 10 * 1024 * 1024) {
        throw new Error('Request body too large');
      }
    }
  });
};

export default fp(securityPlugin, {
  name: 'arc-security',
  fastify: '5.x',
});
