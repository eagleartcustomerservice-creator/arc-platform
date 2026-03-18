import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

/**
 * Rate Limiting Middleware — Tests
 *
 * Validates tiered rate-limit classification, progressive penalties,
 * PenaltyTracker decay logic, and per-user key generation.
 */

// ── Inline the classifyRequest logic for unit testing ───────────

interface MockRequest {
  url: string;
  method: string;
  ip: string;
  headers: Record<string, string>;
}

function classifyRequest(request: MockRequest): string {
  const url = request.url;
  const method = request.method;

  if (url.startsWith('/health')) return 'health';

  if (url.startsWith('/auth/token') ||
      url.startsWith('/auth/password/bootstrap') ||
      url.startsWith('/auth/refresh') ||
      url.startsWith('/auth/logout')) {
    return 'auth';
  }

  // MFA + password endpoints — same brute-force protection as login
  if (url.startsWith('/auth/mfa/') ||
      url.startsWith('/auth/password/')) {
    return 'auth';
  }

  if (url.startsWith('/marketplace/checkout') ||
      (url.startsWith('/payments/') && method !== 'GET')) {
    return 'payment';
  }

  if (url.startsWith('/blockchain/mint') ||
      url.startsWith('/blockchain/retry')) {
    return 'blockchain';
  }

  if (url.startsWith('/ops/media/upload')) {
    return 'upload';
  }

  if (url.startsWith('/ops/compliance/erasure') ||
      url.startsWith('/ops/gdpr/')) {
    return 'compliance';
  }

  if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    return 'write';
  }

  return 'default';
}

// ── Inline extractSubjectFromBearer for unit testing ────────────

function extractSubjectFromBearer(authHeader: string | undefined): string | null {
  if (typeof authHeader !== 'string') return null;
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (typeof payload.sub === 'string' && payload.sub.length > 0) return payload.sub;
  } catch { /* not a JWT or invalid base64 */ }
  return null;
}

function fakeJwt(sub: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub })).toString('base64url');
  return `${header}.${payload}.fakesig`;
}

// ── Inline the PenaltyTracker for unit testing ──────────────────

class PenaltyTracker {
  private hits = new Map<string, { count: number; lastHit: number }>();
  private readonly decayMs: number;

  constructor(decayMs = 300_000) {
    this.decayMs = decayMs;
  }

  recordHit(key: string): number {
    const now = Date.now();
    const entry = this.hits.get(key);

    if (!entry || (now - entry.lastHit) > this.decayMs) {
      this.hits.set(key, { count: 1, lastHit: now });
      return 1;
    }

    entry.count++;
    entry.lastHit = now;
    return Math.min(entry.count, 4);
  }

  prune(): void {
    const cutoff = Date.now() - this.decayMs * 2;
    for (const [key, entry] of this.hits) {
      if (entry.lastHit < cutoff) this.hits.delete(key);
    }
  }

  get size(): number {
    return this.hits.size;
  }
}

// ── Rate Tier Constants (mirror security.ts) ────────────────────

const RATE_TIERS: Record<string, { max: number; window: number }> = {
  health:     { max: 200, window: 60_000 },
  auth:       { max: 10,  window: 60_000 },
  payment:    { max: 5,   window: 60_000 },
  blockchain: { max: 5,   window: 60_000 },
  upload:     { max: 10,  window: 60_000 },
  compliance: { max: 5,   window: 60_000 },
  write:      { max: 30,  window: 60_000 },
  default:    { max: 100, window: 60_000 },
};

// ── Tests ───────────────────────────────────────────────────────

describe('Rate Limiting — Request Classification', () => {
  it('classifies health endpoints as health tier', () => {
    assert.equal(classifyRequest({ url: '/health', method: 'GET', ip: '1.2.3.4', headers: {} }), 'health');
    assert.equal(classifyRequest({ url: '/health/live', method: 'GET', ip: '1.2.3.4', headers: {} }), 'health');
    assert.equal(classifyRequest({ url: '/health/ready', method: 'GET', ip: '1.2.3.4', headers: {} }), 'health');
  });

  it('classifies auth endpoints as auth tier', () => {
    assert.equal(classifyRequest({ url: '/auth/token', method: 'POST', ip: '1.2.3.4', headers: {} }), 'auth');
    assert.equal(classifyRequest({ url: '/auth/password/bootstrap', method: 'POST', ip: '1.2.3.4', headers: {} }), 'auth');
    assert.equal(classifyRequest({ url: '/auth/refresh', method: 'POST', ip: '1.2.3.4', headers: {} }), 'auth');
    assert.equal(classifyRequest({ url: '/auth/logout', method: 'POST', ip: '1.2.3.4', headers: {} }), 'auth');
  });

  it('classifies MFA endpoints as auth tier (brute-force protection)', () => {
    assert.equal(classifyRequest({ url: '/auth/mfa/verify', method: 'POST', ip: '1.2.3.4', headers: {} }), 'auth');
    assert.equal(classifyRequest({ url: '/auth/mfa/enable', method: 'POST', ip: '1.2.3.4', headers: {} }), 'auth');
    assert.equal(classifyRequest({ url: '/auth/mfa/verify-setup', method: 'POST', ip: '1.2.3.4', headers: {} }), 'auth');
    assert.equal(classifyRequest({ url: '/auth/mfa/disable', method: 'POST', ip: '1.2.3.4', headers: {} }), 'auth');
  });

  it('classifies password endpoints as auth tier', () => {
    assert.equal(classifyRequest({ url: '/auth/password/rotate', method: 'POST', ip: '1.2.3.4', headers: {} }), 'auth');
    assert.equal(classifyRequest({ url: '/auth/password/request-reset', method: 'POST', ip: '1.2.3.4', headers: {} }), 'auth');
    assert.equal(classifyRequest({ url: '/auth/password/reset', method: 'POST', ip: '1.2.3.4', headers: {} }), 'auth');
  });

  it('classifies non-auth GET as default (not auth)', () => {
    // /auth/me is a GET — should be default, not auth
    assert.equal(classifyRequest({ url: '/auth/me', method: 'GET', ip: '1.2.3.4', headers: {} }), 'default');
  });

  it('classifies payment endpoints as payment tier', () => {
    assert.equal(classifyRequest({ url: '/marketplace/checkout', method: 'POST', ip: '1.2.3.4', headers: {} }), 'payment');
    assert.equal(classifyRequest({ url: '/payments/capture', method: 'POST', ip: '1.2.3.4', headers: {} }), 'payment');
    assert.equal(classifyRequest({ url: '/payments/refund', method: 'POST', ip: '1.2.3.4', headers: {} }), 'payment');
    // GET on payments is default, not payment
    assert.equal(classifyRequest({ url: '/payments/status', method: 'GET', ip: '1.2.3.4', headers: {} }), 'default');
  });

  it('classifies blockchain endpoints as blockchain tier', () => {
    assert.equal(classifyRequest({ url: '/blockchain/mint', method: 'POST', ip: '1.2.3.4', headers: {} }), 'blockchain');
    assert.equal(classifyRequest({ url: '/blockchain/retry', method: 'POST', ip: '1.2.3.4', headers: {} }), 'blockchain');
    // Other blockchain GETs are default
    assert.equal(classifyRequest({ url: '/blockchain/status', method: 'GET', ip: '1.2.3.4', headers: {} }), 'default');
  });

  it('classifies upload endpoints as upload tier', () => {
    assert.equal(classifyRequest({ url: '/ops/media/upload', method: 'POST', ip: '1.2.3.4', headers: {} }), 'upload');
  });

  it('classifies compliance/GDPR endpoints as compliance tier', () => {
    assert.equal(classifyRequest({ url: '/ops/compliance/erasure', method: 'POST', ip: '1.2.3.4', headers: {} }), 'compliance');
    assert.equal(classifyRequest({ url: '/ops/gdpr/request', method: 'POST', ip: '1.2.3.4', headers: {} }), 'compliance');
    assert.equal(classifyRequest({ url: '/ops/gdpr/status', method: 'GET', ip: '1.2.3.4', headers: {} }), 'compliance');
  });

  it('classifies POST/PUT/PATCH/DELETE as write tier', () => {
    assert.equal(classifyRequest({ url: '/masters', method: 'POST', ip: '1.2.3.4', headers: {} }), 'write');
    assert.equal(classifyRequest({ url: '/masters/abc', method: 'PUT', ip: '1.2.3.4', headers: {} }), 'write');
    assert.equal(classifyRequest({ url: '/tokens/abc', method: 'PATCH', ip: '1.2.3.4', headers: {} }), 'write');
    assert.equal(classifyRequest({ url: '/tokens/abc', method: 'DELETE', ip: '1.2.3.4', headers: {} }), 'write');
  });

  it('classifies GET requests as default tier', () => {
    assert.equal(classifyRequest({ url: '/masters', method: 'GET', ip: '1.2.3.4', headers: {} }), 'default');
    assert.equal(classifyRequest({ url: '/tokens', method: 'GET', ip: '1.2.3.4', headers: {} }), 'default');
    assert.equal(classifyRequest({ url: '/marketplace/search', method: 'GET', ip: '1.2.3.4', headers: {} }), 'default');
  });

  it('sensitive tiers are the most restrictive', () => {
    // payment, blockchain, compliance are the strictest (5/min)
    assert.equal(RATE_TIERS.payment.max, 5);
    assert.equal(RATE_TIERS.blockchain.max, 5);
    assert.equal(RATE_TIERS.compliance.max, 5);
    // auth is strict (10/min)
    assert.ok(RATE_TIERS.auth.max <= RATE_TIERS.upload.max);
    // upload (10/min) <= write (30/min) < default (100/min) < health (200/min)
    assert.ok(RATE_TIERS.upload.max <= RATE_TIERS.write.max);
    assert.ok(RATE_TIERS.write.max < RATE_TIERS.default.max);
    assert.ok(RATE_TIERS.default.max < RATE_TIERS.health.max);
  });

  it('all tiers have a 60-second window', () => {
    for (const [_name, tier] of Object.entries(RATE_TIERS)) {
      assert.equal(tier.window, 60_000, `${_name} tier should have 60s window`);
    }
  });
});

describe('Rate Limiting — Progressive Penalties', () => {
  let tracker: PenaltyTracker;

  beforeEach(() => {
    tracker = new PenaltyTracker(100); // Short decay for testing
  });

  it('returns multiplier 1 on first hit', () => {
    assert.equal(tracker.recordHit('ip-1'), 1);
  });

  it('increases multiplier on repeated hits', () => {
    assert.equal(tracker.recordHit('ip-1'), 1);
    assert.equal(tracker.recordHit('ip-1'), 2);
    assert.equal(tracker.recordHit('ip-1'), 3);
    assert.equal(tracker.recordHit('ip-1'), 4);
  });

  it('caps multiplier at 4', () => {
    for (let i = 0; i < 10; i++) {
      tracker.recordHit('ip-1');
    }
    assert.equal(tracker.recordHit('ip-1'), 4);
  });

  it('resets after decay period', async () => {
    tracker.recordHit('ip-1');
    tracker.recordHit('ip-1');
    assert.equal(tracker.recordHit('ip-1'), 3);

    // Wait for decay
    await new Promise(r => setTimeout(r, 150));
    assert.equal(tracker.recordHit('ip-1'), 1); // Reset
  });

  it('tracks different IPs independently', () => {
    tracker.recordHit('ip-1');
    tracker.recordHit('ip-1');
    assert.equal(tracker.recordHit('ip-1'), 3);

    assert.equal(tracker.recordHit('ip-2'), 1); // Different IP starts at 1
  });

  it('prunes stale entries', async () => {
    tracker.recordHit('ip-1');
    tracker.recordHit('ip-2');
    assert.equal(tracker.size, 2);

    // Wait for double-decay (prune cutoff)
    await new Promise(r => setTimeout(r, 250));
    tracker.prune();
    assert.equal(tracker.size, 0);
  });

  it('does not prune recent entries', () => {
    tracker.recordHit('ip-1');
    tracker.prune();
    assert.equal(tracker.size, 1);
  });
});

describe('Rate Limiting — Key Generation', () => {
  it('generates tier-scoped keys to isolate rate limits', () => {
    const healthReq = { url: '/health/live', method: 'GET', ip: '10.0.0.1', headers: {} };
    const apiReq = { url: '/masters', method: 'GET', ip: '10.0.0.1', headers: {} };

    const healthTier = classifyRequest(healthReq);
    const apiTier = classifyRequest(apiReq);

    const healthKey = `${healthTier}:ip:${healthReq.ip}`;
    const apiKey = `${apiTier}:ip:${apiReq.ip}`;

    assert.notEqual(healthKey, apiKey, 'Health and API keys should differ for same IP');
    assert.equal(healthKey, 'health:ip:10.0.0.1');
    assert.equal(apiKey, 'default:ip:10.0.0.1');
  });
});

describe('Rate Limiting — Per-User Key Generation', () => {
  it('extracts user from valid Bearer JWT', () => {
    const jwt = fakeJwt('person-123');
    const result = extractSubjectFromBearer(`Bearer ${jwt}`);
    assert.equal(result, 'person-123');
  });

  it('falls back to null for missing auth header', () => {
    assert.equal(extractSubjectFromBearer(undefined), null);
    assert.equal(extractSubjectFromBearer(''), null);
  });

  it('falls back to null for non-Bearer auth', () => {
    assert.equal(extractSubjectFromBearer('Basic dXNlcjpwYXNz'), null);
    assert.equal(extractSubjectFromBearer('Token abc'), null);
  });

  it('falls back to null for malformed JWT (not 3 parts)', () => {
    assert.equal(extractSubjectFromBearer('Bearer not-a-jwt'), null);
    assert.equal(extractSubjectFromBearer('Bearer part1.part2'), null);
  });

  it('generates user-based key for authenticated requests', () => {
    const jwt = fakeJwt('artist-456');
    const userId = extractSubjectFromBearer(`Bearer ${jwt}`);
    assert.ok(userId);
    const tier = classifyRequest({ url: '/masters', method: 'GET', ip: '10.0.0.1', headers: {} });
    const key = `${tier}:user:${userId}`;
    assert.equal(key, 'default:user:artist-456');
  });

  it('generates IP-based key for unauthenticated requests', () => {
    const userId = extractSubjectFromBearer(undefined);
    assert.equal(userId, null);
    const tier = classifyRequest({ url: '/auth/token', method: 'POST', ip: '192.168.1.1', headers: {} });
    const key = `${tier}:ip:192.168.1.1`;
    assert.equal(key, 'auth:ip:192.168.1.1');
  });
});

// ── Integration: X-RateLimit-* Response Headers ─────────────────

import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';

describe('Rate Limit — Response Headers (Integration)', () => {
  const LIMIT = 5;

  async function buildApp() {
    const app = Fastify({ logger: false });

    await app.register(rateLimit, {
      global: true,
      max: LIMIT,
      timeWindow: 60_000,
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
    });

    app.get('/test', async () => ({ ok: true }));

    await app.ready();
    return app;
  }

  it('X-RateLimit-Limit header present on normal response', async () => {
    const app = await buildApp();
    try {
      const res = await app.inject({ method: 'GET', url: '/test' });
      assert.strictEqual(res.statusCode, 200);
      assert.ok(res.headers['x-ratelimit-limit'], 'X-RateLimit-Limit header should be present');
      assert.strictEqual(String(res.headers['x-ratelimit-limit']), String(LIMIT));
    } finally {
      await app.close();
    }
  });

  it('X-RateLimit-Remaining decrements with each request', async () => {
    const app = await buildApp();
    try {
      const res1 = await app.inject({ method: 'GET', url: '/test' });
      const remaining1 = parseInt(String(res1.headers['x-ratelimit-remaining']));

      const res2 = await app.inject({ method: 'GET', url: '/test' });
      const remaining2 = parseInt(String(res2.headers['x-ratelimit-remaining']));

      assert.ok(remaining2 < remaining1, `Remaining should decrement: ${remaining1} → ${remaining2}`);
    } finally {
      await app.close();
    }
  });

  it('X-RateLimit-Reset is a valid timestamp', async () => {
    const app = await buildApp();
    try {
      const res = await app.inject({ method: 'GET', url: '/test' });
      const reset = res.headers['x-ratelimit-reset'];
      assert.ok(reset, 'X-RateLimit-Reset should be present');
      const resetVal = parseInt(String(reset));
      assert.ok(resetVal > 0, `Reset should be a positive number, got: ${resetVal}`);
    } finally {
      await app.close();
    }
  });

  it('headers present on 429 response', async () => {
    const app = await buildApp();
    try {
      // Exhaust the limit
      for (let i = 0; i < LIMIT; i++) {
        await app.inject({ method: 'GET', url: '/test' });
      }
      // This should be rate limited
      const res = await app.inject({ method: 'GET', url: '/test' });
      assert.strictEqual(res.statusCode, 429);
      assert.ok(res.headers['x-ratelimit-limit'], 'Limit header should be on 429');
      assert.ok(res.headers['x-ratelimit-remaining'] !== undefined, 'Remaining header should be on 429');
    } finally {
      await app.close();
    }
  });

  it('header values match configured limits', async () => {
    const app = await buildApp();
    try {
      const res = await app.inject({ method: 'GET', url: '/test' });
      assert.strictEqual(String(res.headers['x-ratelimit-limit']), String(LIMIT));
      assert.strictEqual(String(res.headers['x-ratelimit-remaining']), String(LIMIT - 1));
    } finally {
      await app.close();
    }
  });

  it('Retry-After header on 429 response', async () => {
    const app = await buildApp();
    try {
      // Exhaust the limit
      for (let i = 0; i < LIMIT; i++) {
        await app.inject({ method: 'GET', url: '/test' });
      }
      const res = await app.inject({ method: 'GET', url: '/test' });
      assert.strictEqual(res.statusCode, 429);
      assert.ok(res.headers['retry-after'], 'Retry-After header should be present on 429');
      const retryAfter = parseInt(String(res.headers['retry-after']));
      assert.ok(retryAfter > 0, `Retry-After should be positive, got: ${retryAfter}`);
    } finally {
      await app.close();
    }
  });
});
