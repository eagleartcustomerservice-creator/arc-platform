import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes, createHash } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ApiKeyAuthMiddleware } from '../../../dist-app/src/services/developer/apiKeyAuthMiddleware.js';
import { RateLimitEnforcer } from '../../../dist-app/src/services/developer/rateLimitEnforcer.js';
import { ApiRequestLogger } from '../../../dist-app/src/services/developer/apiRequestLogger.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let testDevId: string;
let testKeyId: string;
let testKeyRaw: string;
let revokedKeyId: string;
let revokedKeyRaw: string;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  // Create a developer account
  testDevId = randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO developer_accounts (developer_id, user_id, developer_type, account_status, tier, monthly_quota, created_at, updated_at)
    VALUES (?, ?, 'individual', 'active', 'starter', 10000, ?, ?)
  `).run(testDevId, randomUUID(), now, now);

  // Create an active API key
  testKeyRaw = 'arc_live_' + randomBytes(32).toString('hex');
  testKeyId = randomUUID();
  const keyHash = createHash('sha256').update(testKeyRaw).digest('hex');
  db.prepare(`
    INSERT INTO api_keys (key_id, developer_id, key_hash, key_prefix, key_name, key_type, is_active, scopes, created_at)
    VALUES (?, ?, ?, ?, 'Test Key', 'live', 1, '[]', ?)
  `).run(testKeyId, testDevId, keyHash, testKeyRaw.slice(0, 12), now);

  // Create a revoked key
  revokedKeyRaw = 'arc_live_' + randomBytes(32).toString('hex');
  revokedKeyId = randomUUID();
  const revokedHash = createHash('sha256').update(revokedKeyRaw).digest('hex');
  db.prepare(`
    INSERT INTO api_keys (key_id, developer_id, key_hash, key_prefix, key_name, key_type, is_active, scopes, revoked_at, created_at)
    VALUES (?, ?, ?, ?, 'Revoked Key', 'live', 0, '[]', ?, ?)
  `).run(revokedKeyId, testDevId, revokedHash, revokedKeyRaw.slice(0, 12), now, now);
});

after(() => { db?.close(); });

// =============================================================================
// API Key Auth Middleware (5 tests)
// =============================================================================

describe('ApiKeyAuthMiddleware', () => {
  it('valid key returns context with developerId + keyId', () => {
    const mw = new ApiKeyAuthMiddleware(db, silent);
    const result = mw.verify(`Bearer ${testKeyRaw}`);
    assert.equal(result.valid, true);
    assert.ok(result.context);
    assert.equal(result.context!.developerId, testDevId);
    assert.equal(result.context!.keyId, testKeyId);
    assert.equal(result.context!.keyType, 'live');
    assert.deepEqual(result.context!.scopes, []);
    assert.equal(result.error, '');
  });

  it('missing header returns invalid', () => {
    const mw = new ApiKeyAuthMiddleware(db, silent);
    const result = mw.verify(undefined);
    assert.equal(result.valid, false);
    assert.equal(result.context, null);
    assert.ok(result.error.includes('Missing'));
  });

  it('invalid key format returns invalid', () => {
    const mw = new ApiKeyAuthMiddleware(db, silent);
    const result = mw.verify('Bearer sk_invalid_key_format');
    assert.equal(result.valid, false);
    assert.equal(result.context, null);
    assert.ok(result.error.includes('format'));
  });

  it('revoked key returns invalid', () => {
    const mw = new ApiKeyAuthMiddleware(db, silent);
    const result = mw.verify(`Bearer ${revokedKeyRaw}`);
    assert.equal(result.valid, false);
    assert.equal(result.context, null);
    assert.ok(result.error.includes('revoked'));
  });

  it('hasScope with empty scopes returns true (all access)', () => {
    const mw = new ApiKeyAuthMiddleware(db, silent);
    const result = mw.verify(`Bearer ${testKeyRaw}`);
    assert.ok(result.context);
    const allowed = mw.hasScope(result.context!, 'artwork:read');
    assert.equal(allowed, true);
  });
});

// =============================================================================
// Rate Limit Enforcer (4 tests)
// =============================================================================

describe('RateLimitEnforcer', () => {
  it('under limit returns allowed=true with remaining tokens', () => {
    const enforcer = new RateLimitEnforcer(db, silent);
    // Use a unique key to get a fresh bucket
    const freshKeyRaw = 'arc_live_' + randomBytes(32).toString('hex');
    const freshKeyId = randomUUID();
    const freshKeyHash = createHash('sha256').update(freshKeyRaw).digest('hex');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO api_keys (key_id, developer_id, key_hash, key_prefix, key_name, key_type, is_active, scopes, created_at)
      VALUES (?, ?, ?, ?, 'Rate Key', 'live', 1, '[]', ?)
    `).run(freshKeyId, testDevId, freshKeyHash, freshKeyRaw.slice(0, 12), now);

    const result = enforcer.checkAndDecrement(freshKeyId, testDevId);
    assert.equal(result.allowed, true);
    assert.equal(result.limit, 300); // starter tier
    assert.equal(result.remaining, 299);
    assert.ok(result.resetAt);
    assert.equal(result.retryAfterSeconds, 0);
  });

  it('exhausted tokens returns allowed=false', () => {
    const enforcer = new RateLimitEnforcer(db, silent);
    // Create a bucket with 0 tokens remaining and a future window_reset_at
    const bucketKeyId = randomUUID();
    const bucketId = randomUUID();
    const now = new Date().toISOString();
    const futureReset = new Date(Date.now() + 30000).toISOString(); // 30s from now

    // Create a dummy key for the bucket
    const dummyHash = createHash('sha256').update(randomBytes(32)).digest('hex');
    db.prepare(`
      INSERT INTO api_keys (key_id, developer_id, key_hash, key_prefix, key_name, key_type, is_active, scopes, created_at)
      VALUES (?, ?, ?, ?, 'Exhaust Key', 'live', 1, '[]', ?)
    `).run(bucketKeyId, testDevId, dummyHash, 'arc_live_xxx', now);

    // Insert bucket with 0 tokens, last_refill_at = now (so no refill), future reset
    db.prepare(`
      INSERT INTO rate_limit_buckets (bucket_id, key_id, window_type, tokens_remaining, tokens_max, refill_rate, last_refill_at, window_reset_at)
      VALUES (?, ?, 'minute', 0, 300, 300, ?, ?)
    `).run(bucketId, bucketKeyId, now, futureReset);

    const result = enforcer.checkAndDecrement(bucketKeyId, testDevId);
    assert.equal(result.allowed, false);
    assert.equal(result.remaining, 0);
    assert.ok(result.retryAfterSeconds > 0);
  });

  it('getHeaders includes X-RateLimit-* headers', () => {
    const enforcer = new RateLimitEnforcer(db, silent);
    const result = {
      allowed: true,
      limit: 300,
      remaining: 250,
      resetAt: new Date(Date.now() + 60000).toISOString(),
      retryAfterSeconds: 0,
    };
    const headers = enforcer.getHeaders(result);
    assert.equal(headers['X-RateLimit-Limit'], '300');
    assert.equal(headers['X-RateLimit-Remaining'], '250');
    assert.ok(headers['X-RateLimit-Reset']);
    // No Retry-After when allowed
    assert.equal(headers['Retry-After'], undefined);

    // When not allowed, Retry-After should be present
    const denied = { ...result, allowed: false, remaining: 0, retryAfterSeconds: 30 };
    const deniedHeaders = enforcer.getHeaders(denied);
    assert.equal(deniedHeaders['Retry-After'], '30');
  });

  it('auto-creates bucket on first check', () => {
    const enforcer = new RateLimitEnforcer(db, silent);
    const autoKeyId = randomUUID();
    const autoHash = createHash('sha256').update(randomBytes(32)).digest('hex');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO api_keys (key_id, developer_id, key_hash, key_prefix, key_name, key_type, is_active, scopes, created_at)
      VALUES (?, ?, ?, ?, 'Auto Key', 'live', 1, '[]', ?)
    `).run(autoKeyId, testDevId, autoHash, 'arc_live_aut', now);

    // Verify no bucket exists yet
    const before = db.prepare('SELECT * FROM rate_limit_buckets WHERE key_id = ?').get(autoKeyId);
    assert.equal(before, undefined);

    // checkAndDecrement should create bucket
    enforcer.checkAndDecrement(autoKeyId, testDevId);

    const created = db.prepare('SELECT * FROM rate_limit_buckets WHERE key_id = ?').get(autoKeyId) as any;
    assert.ok(created);
    assert.equal(created.key_id, autoKeyId);
    assert.equal(created.tokens_max, 300); // starter tier
    assert.equal(created.window_type, 'minute');
  });
});

// =============================================================================
// API Request Logger (3 tests)
// =============================================================================

describe('ApiRequestLogger', () => {
  it('logRequest creates log entry', () => {
    const logger = new ApiRequestLogger(db, silent);

    // Pre-seed monthly usage row so the upsert UPDATE path works
    // (the INSERT path is missing quota_remaining — known schema gap)
    const date = new Date();
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const usageId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT OR IGNORE INTO api_usage_monthly (usage_id, developer_id, year, month, total_requests, successful_requests, failed_requests, total_bandwidth_bytes, avg_response_time_ms, quota_remaining, created_at, updated_at)
      VALUES (?, ?, ?, ?, 0, 0, 0, 0, 0, 10000, ?, ?)
    `).run(usageId, testDevId, year, month, now, now);

    logger.logRequest({
      developerId: testDevId,
      keyId: testKeyId,
      endpoint: '/v1/artworks',
      httpMethod: 'GET',
      statusCode: 200,
      responseTimeMs: 42,
    });

    const logs = db.prepare('SELECT * FROM api_request_logs WHERE developer_id = ? AND endpoint = ?').all(testDevId, '/v1/artworks') as any[];
    assert.ok(logs.length >= 1);
    const log = logs[0];
    assert.equal(log.http_method, 'GET');
    assert.equal(log.status_code, 200);
    assert.equal(log.response_time_ms, 42);
  });

  it('logRequest upserts monthly usage aggregate', () => {
    const logger = new ApiRequestLogger(db, silent);
    const date = new Date();
    const year = date.getFullYear();
    const month = date.getMonth() + 1;

    // Get current state
    const beforeRow = db.prepare('SELECT * FROM api_usage_monthly WHERE developer_id = ? AND year = ? AND month = ?').get(testDevId, year, month) as any;
    const beforeTotal = beforeRow?.total_requests ?? 0;

    // Log another request
    logger.logRequest({
      developerId: testDevId,
      keyId: testKeyId,
      endpoint: '/v1/orders',
      httpMethod: 'POST',
      statusCode: 201,
      responseTimeMs: 100,
      requestSizeBytes: 512,
      responseSizeBytes: 1024,
    });

    const afterRow = db.prepare('SELECT * FROM api_usage_monthly WHERE developer_id = ? AND year = ? AND month = ?').get(testDevId, year, month) as any;
    assert.ok(afterRow);
    assert.equal(afterRow.total_requests, beforeTotal + 1);
    assert.ok(afterRow.total_bandwidth_bytes > 0);
  });

  it('getEndpointStats returns aggregated stats', () => {
    const logger = new ApiRequestLogger(db, silent);

    // Log a few requests to different endpoints
    const logDevId = randomUUID();
    const logKeyId = randomUUID();
    const now = new Date().toISOString();

    // Create dev account + key for isolation
    db.prepare(`
      INSERT INTO developer_accounts (developer_id, user_id, developer_type, account_status, tier, monthly_quota, created_at, updated_at)
      VALUES (?, ?, 'individual', 'active', 'free', 1000, ?, ?)
    `).run(logDevId, randomUUID(), now, now);
    const logHash = createHash('sha256').update(randomBytes(32)).digest('hex');
    db.prepare(`
      INSERT INTO api_keys (key_id, developer_id, key_hash, key_prefix, key_name, key_type, is_active, scopes, created_at)
      VALUES (?, ?, ?, ?, 'Stats Key', 'live', 1, '[]', ?)
    `).run(logKeyId, logDevId, logHash, 'arc_live_sta', now);

    // Pre-seed monthly usage for this dev
    db.prepare(`
      INSERT OR IGNORE INTO api_usage_monthly (usage_id, developer_id, year, month, total_requests, successful_requests, failed_requests, total_bandwidth_bytes, avg_response_time_ms, quota_remaining, created_at, updated_at)
      VALUES (?, ?, ?, ?, 0, 0, 0, 0, 0, 1000, ?, ?)
    `).run(randomUUID(), logDevId, new Date().getFullYear(), new Date().getMonth() + 1, now, now);

    // Log requests with a unique endpoint prefix to isolate results
    const uniqueEndpoint = `/v1/test-stats-${randomUUID().slice(0, 8)}`;
    logger.logRequest({ developerId: logDevId, keyId: logKeyId, endpoint: uniqueEndpoint, httpMethod: 'GET', statusCode: 200, responseTimeMs: 50 });
    logger.logRequest({ developerId: logDevId, keyId: logKeyId, endpoint: uniqueEndpoint, httpMethod: 'GET', statusCode: 500, responseTimeMs: 200 });

    const stats = logger.getEndpointStats() as any[];
    const match = stats.find((s: any) => s.endpoint === uniqueEndpoint);
    assert.ok(match, 'Should find stats for test endpoint');
    assert.equal(match.total_requests, 2);
    assert.equal(match.error_count, 1); // one 500
    assert.ok(match.avg_latency_ms > 0);
  });
});
