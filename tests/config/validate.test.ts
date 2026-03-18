/**
 * Environment Validation Tests
 *
 * Validates that validateEnvironment() correctly enforces
 * required env vars, numeric bounds, enum constraints,
 * and production vs development severity levels.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { validateEnvironment } from '../../dist-app/config/validate.js';

describe('validateEnvironment', () => {
  let savedEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    savedEnv = { ...process.env };
    // Clear all relevant env vars for a clean slate
    const keys = [
      'NODE_ENV', 'JWT_SECRET', 'DB_PATH', 'DATABASE_PATH',
      'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_ENABLED',
      'OPENAI_API_KEY', 'AUTH_BOOTSTRAP_SECRET', 'MEDIA_SIGNING_SECRET',
      'MEDIA_STORAGE_PROVIDER', 'BLOCKCHAIN_ENABLED', 'POLYGON_RPC_URL',
      'PLATFORM_WALLET_PRIVATE_KEY', 'NFT_CONTRACT_ADDRESS',
      'IPFS_PROVIDER', 'PINATA_API_KEY', 'PINATA_SECRET_KEY',
      'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY',
      'DATABASE_PROVIDER', 'POSTGRES_URL',
      'CDC_EXPORT_FORMAT', 'MINT_DAILY_CAP',
      'AI_MONTHLY_BUDGET', 'AI_CONFIDENCE_THRESHOLD',
      'PORT', 'RATE_LIMIT_MAX', 'PLATFORM_FEE_PERCENTAGE',
      'PAYOUT_MINIMUM_USD', 'PAYOUT_SCHEDULE',
      'FRONTEND_URL', 'CORS_ORIGIN',
      'METRICS_SCRAPE_TOKEN',
      'ALERT_WEBHOOK_URL',
      'AUTH_BOOTSTRAP_SECRET_ALLOW_IN_PROD',
    ];
    for (const key of keys) {
      delete process.env[key];
    }
  });

  afterEach(() => {
    process.env = savedEnv;
  });

  // ── 1. Dev mode: valid with no env vars ──────────────────────────
  it('returns valid with no env vars set (dev mode)', () => {
    process.env.NODE_ENV = 'development';
    const result = validateEnvironment();
    assert.equal(result.valid, true, 'should be valid in dev with no vars');
    assert.equal(result.errors.length, 0, 'should have no errors');
  });

  // ── 2. Production errors when JWT_SECRET missing ─────────────────
  it('production errors when JWT_SECRET missing', () => {
    process.env.NODE_ENV = 'production';
    const result = validateEnvironment();
    assert.equal(result.valid, false);
    const jwtError = result.errors.find(e => e.includes('JWT_SECRET'));
    assert.ok(jwtError, 'should include JWT_SECRET error');
  });

  // ── 3. Production errors when PLATFORM_WALLET_PRIVATE_KEY missing with blockchain enabled ──
  it('production errors when PLATFORM_WALLET_PRIVATE_KEY missing with blockchain enabled', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    process.env.BLOCKCHAIN_ENABLED = 'true';
    const result = validateEnvironment();
    const walletError = result.errors.find(e => e.includes('PLATFORM_WALLET_PRIVATE_KEY'));
    assert.ok(walletError, 'should error for missing PLATFORM_WALLET_PRIVATE_KEY in production');
  });

  // ── 4. Warns about POLYGON_RPC_URL when blockchain enabled ───────
  it('warns about POLYGON_RPC_URL when blockchain enabled', () => {
    process.env.NODE_ENV = 'development';
    process.env.BLOCKCHAIN_ENABLED = 'true';
    const result = validateEnvironment();
    const rpcWarn = result.warnings.find(w => w.includes('POLYGON_RPC_URL'));
    assert.ok(rpcWarn, 'should warn about missing POLYGON_RPC_URL');
  });

  // ── 5. Production errors when S3 credentials missing for s3 provider ──
  it('production errors when S3 credentials missing for s3 provider', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    process.env.MEDIA_STORAGE_PROVIDER = 's3';
    const result = validateEnvironment();
    const s3Error = result.errors.find(e => e.includes('S3_ACCESS_KEY_ID'));
    assert.ok(s3Error, 'should error for missing S3 credentials in production');
  });

  // ── 6. Production errors when POSTGRES_URL missing for postgres provider ──
  it('production errors when POSTGRES_URL missing for postgres provider', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    process.env.DATABASE_PROVIDER = 'postgres';
    const result = validateEnvironment();
    const pgError = result.errors.find(e => e.includes('POSTGRES_URL'));
    assert.ok(pgError, 'should error for missing POSTGRES_URL in production');
  });

  // ── 7. Validates CDC_EXPORT_FORMAT accepts ndjson ────────────────
  it('validates CDC_EXPORT_FORMAT accepts ndjson', () => {
    process.env.NODE_ENV = 'development';
    process.env.CDC_EXPORT_FORMAT = 'ndjson';
    const result = validateEnvironment();
    const cdcError = result.errors.find(e => e.includes('CDC_EXPORT_FORMAT'));
    assert.equal(cdcError, undefined, 'ndjson should be accepted');
  });

  // ── 8. Validates CDC_EXPORT_FORMAT rejects invalid ───────────────
  it('validates CDC_EXPORT_FORMAT rejects invalid', () => {
    process.env.NODE_ENV = 'development';
    process.env.CDC_EXPORT_FORMAT = 'xml';
    const result = validateEnvironment();
    const cdcError = result.errors.find(e => e.includes('CDC_EXPORT_FORMAT'));
    assert.ok(cdcError, 'xml should be rejected as invalid CDC_EXPORT_FORMAT');
  });

  // ── 9. Validates MINT_DAILY_CAP must be positive integer ─────────
  it('validates MINT_DAILY_CAP must be positive integer', () => {
    process.env.NODE_ENV = 'development';
    process.env.MINT_DAILY_CAP = '-5';
    const result = validateEnvironment();
    const capError = result.errors.find(e => e.includes('MINT_DAILY_CAP'));
    assert.ok(capError, 'negative MINT_DAILY_CAP should error');
  });

  // ── 10. Validates AI_MONTHLY_BUDGET must be positive number ──────
  it('validates AI_MONTHLY_BUDGET must be positive number', () => {
    process.env.NODE_ENV = 'development';
    process.env.AI_MONTHLY_BUDGET = 'abc';
    const result = validateEnvironment();
    const budgetError = result.errors.find(e => e.includes('AI_MONTHLY_BUDGET'));
    assert.ok(budgetError, 'non-numeric AI_MONTHLY_BUDGET should error');
  });

  // ── 11. Validates AI_CONFIDENCE_THRESHOLD range 0-1 ──────────────
  it('validates AI_CONFIDENCE_THRESHOLD range 0-1', () => {
    process.env.NODE_ENV = 'development';
    process.env.AI_CONFIDENCE_THRESHOLD = '2.5';
    const result = validateEnvironment();
    const threshError = result.errors.find(e => e.includes('AI_CONFIDENCE_THRESHOLD'));
    assert.ok(threshError, 'AI_CONFIDENCE_THRESHOLD > 1 should error');
  });

  // ── 12. Production upgrades Stripe warnings to errors when STRIPE_ENABLED=true ──
  it('production upgrades Stripe warnings to errors when STRIPE_ENABLED=true', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    process.env.STRIPE_ENABLED = 'true';
    const result = validateEnvironment();
    const stripeKeyError = result.errors.find(e =>
      e.includes('STRIPE_SECRET_KEY') && e.includes('STRIPE_ENABLED')
    );
    assert.ok(stripeKeyError, 'should error for missing STRIPE_SECRET_KEY when STRIPE_ENABLED=true in production');
  });

  // ── 13. Production requires explicit DB_PATH when using sqlite ──
  it('production requires DB_PATH when DATABASE_PROVIDER is not postgres', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    const result = validateEnvironment();
    const dbPathError = result.errors.find(e => e.includes('DB_PATH'));
    assert.ok(dbPathError, 'should error when DB_PATH is missing in production sqlite mode');
  });

  // ── 14. Production requires FRONTEND_URL + CORS_ORIGIN ──────────
  it('production requires FRONTEND_URL and CORS_ORIGIN', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    process.env.DB_PATH = '/tmp/arc-prod.db';
    process.env.MEDIA_SIGNING_SECRET = 'media-signing-secret-that-is-long-enough-1234';
    const result = validateEnvironment();
    assert.ok(result.errors.find(e => e.includes('FRONTEND_URL')));
    assert.ok(result.errors.find(e => e.includes('CORS_ORIGIN')));
  });

  // ── 15. Production rejects wildcard CORS ────────────────────────
  it('production rejects wildcard CORS_ORIGIN', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    process.env.DB_PATH = '/tmp/arc-prod.db';
    process.env.MEDIA_SIGNING_SECRET = 'media-signing-secret-that-is-long-enough-1234';
    process.env.FRONTEND_URL = 'https://marketplace.arc.art';
    process.env.CORS_ORIGIN = '*';
    const result = validateEnvironment();
    assert.ok(result.errors.find(e => e.includes('wildcard')));
  });

  // ── 16. Production requires explicit MEDIA_SIGNING_SECRET ───────
  it('production requires MEDIA_SIGNING_SECRET', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    process.env.DB_PATH = '/tmp/arc-prod.db';
    process.env.FRONTEND_URL = 'https://marketplace.arc.art';
    process.env.CORS_ORIGIN = 'https://marketplace.arc.art';
    const result = validateEnvironment();
    assert.ok(result.errors.find(e => e.includes('MEDIA_SIGNING_SECRET')));
  });

  // ── 17. Production blocks bootstrap secret unless explicitly allowed ──
  it('production blocks AUTH_BOOTSTRAP_SECRET unless allow flag is set', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    process.env.DB_PATH = '/tmp/arc-prod.db';
    process.env.MEDIA_SIGNING_SECRET = 'media-signing-secret-that-is-long-enough-1234';
    process.env.FRONTEND_URL = 'https://marketplace.arc.art';
    process.env.CORS_ORIGIN = 'https://marketplace.arc.art';
    process.env.AUTH_BOOTSTRAP_SECRET = 'bootstrap-secret-for-production-drill';
    const result = validateEnvironment();
    assert.ok(result.errors.find(e => e.includes('AUTH_BOOTSTRAP_SECRET')));
  });

  // ── 18. Production accepts allow flag for temporary bootstrap window ──
  it('production allows AUTH_BOOTSTRAP_SECRET when explicit allow flag is set', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    process.env.DB_PATH = '/tmp/arc-prod.db';
    process.env.MEDIA_SIGNING_SECRET = 'media-signing-secret-that-is-long-enough-1234';
    process.env.FRONTEND_URL = 'https://marketplace.arc.art';
    process.env.CORS_ORIGIN = 'https://marketplace.arc.art';
    process.env.AUTH_BOOTSTRAP_SECRET = 'bootstrap-secret-for-production-drill';
    process.env.AUTH_BOOTSTRAP_SECRET_ALLOW_IN_PROD = 'true';
    const result = validateEnvironment();
    const bootstrapError = result.errors.find(e => e.includes('AUTH_BOOTSTRAP_SECRET'));
    assert.equal(bootstrapError, undefined, 'allow flag should suppress production bootstrap secret error');
  });

  // ── 19. Production rejects default metrics scrape token ────────
  it('production rejects development default METRICS_SCRAPE_TOKEN', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    process.env.DB_PATH = '/tmp/arc-prod.db';
    process.env.MEDIA_SIGNING_SECRET = 'media-signing-secret-that-is-long-enough-1234';
    process.env.FRONTEND_URL = 'https://marketplace.arc.art';
    process.env.CORS_ORIGIN = 'https://marketplace.arc.art';
    process.env.ALERT_WEBHOOK_URL = 'https://hooks.example.com/arc-prod';
    process.env.METRICS_SCRAPE_TOKEN = 'arc-dev-prometheus-scrape-token';
    const result = validateEnvironment();
    assert.ok(result.errors.find(e => e.includes('METRICS_SCRAPE_TOKEN') && e.includes('development default')));
  });

  // ── 20. Production requires stronger metrics scrape token length ──
  it('production rejects weak METRICS_SCRAPE_TOKEN length', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    process.env.DB_PATH = '/tmp/arc-prod.db';
    process.env.MEDIA_SIGNING_SECRET = 'media-signing-secret-that-is-long-enough-1234';
    process.env.FRONTEND_URL = 'https://marketplace.arc.art';
    process.env.CORS_ORIGIN = 'https://marketplace.arc.art';
    process.env.ALERT_WEBHOOK_URL = 'https://hooks.example.com/arc-prod';
    process.env.METRICS_SCRAPE_TOKEN = 'short-token';
    const result = validateEnvironment();
    assert.ok(result.errors.find(e => e.includes('METRICS_SCRAPE_TOKEN') && e.includes('at least 24 characters')));
  });

  // ── 21. Production requires metrics scrape token ───────────────
  it('production requires METRICS_SCRAPE_TOKEN', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    process.env.DB_PATH = '/tmp/arc-prod.db';
    process.env.MEDIA_SIGNING_SECRET = 'media-signing-secret-that-is-long-enough-1234';
    process.env.FRONTEND_URL = 'https://marketplace.arc.art';
    process.env.CORS_ORIGIN = 'https://marketplace.arc.art';
    process.env.ALERT_WEBHOOK_URL = 'https://hooks.example.com/arc-prod';
    const result = validateEnvironment();
    assert.ok(result.errors.find(e => e.includes('Missing METRICS_SCRAPE_TOKEN')));
  });

  // ── 22. Production requires alert webhook URL ──────────────────
  it('production requires ALERT_WEBHOOK_URL', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a]very-long-production-secret-that-is-more-than-32-chars';
    process.env.DB_PATH = '/tmp/arc-prod.db';
    process.env.MEDIA_SIGNING_SECRET = 'media-signing-secret-that-is-long-enough-1234';
    process.env.FRONTEND_URL = 'https://marketplace.arc.art';
    process.env.CORS_ORIGIN = 'https://marketplace.arc.art';
    process.env.METRICS_SCRAPE_TOKEN = 'prod-metrics-token-should-be-long-enough-123';
    const result = validateEnvironment();
    assert.ok(result.errors.find(e => e.includes('Missing ALERT_WEBHOOK_URL')));
  });
});
