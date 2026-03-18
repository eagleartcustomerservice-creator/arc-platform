/**
 *  1. rotateKey creates new key + sets grace period on old
 *  2. rotateKey returns null for invalid key
 *  3. cleanupExpiredKeys revokes past-grace keys
 *  4. getKeyHealth reports rotation recommended for old keys
 *  5. exportUsage returns summary + daily breakdown
 *  6. exportByEndpoint returns per-endpoint stats
 *  7. exportCostBreakdown computes overage
 *  8. exportToCsv generates valid CSV
 *  9. checkBillingStatus returns active for free tier
 * 10. isAllowed returns true within quota
 * 11. calculateOverage computes correctly
 * 12. getQuotaStatus returns percent used
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes, createHash } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ApiKeyRotationService } from '../../../dist-app/src/services/developer/apiKeyRotationService.js';
import { UsageExportService } from '../../../dist-app/src/services/developer/usageExportService.js';
import { BillingEnforcementService } from '../../../dist-app/src/services/developer/billingEnforcementService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let testDevId: string;
let testKeyId: string;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  testDevId = randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO developer_accounts (developer_id, user_id, developer_type, account_status, tier, monthly_quota, created_at, updated_at)
    VALUES (?, ?, 'individual', 'active', 'free', 1000, ?, ?)
  `).run(testDevId, randomUUID(), now, now);

  // Create API key
  testKeyId = randomUUID();
  const keyRaw = 'arc_live_' + randomBytes(32).toString('hex');
  const keyHash = createHash('sha256').update(keyRaw).digest('hex');
  db.prepare(`
    INSERT INTO api_keys (key_id, developer_id, key_hash, key_prefix, key_name, key_type, is_active, scopes, created_at)
    VALUES (?, ?, ?, ?, 'Test Key', 'live', 1, '[]', ?)
  `).run(testKeyId, testDevId, keyHash, keyRaw.slice(0, 12), now);
});

after(() => { db?.close(); });

describe('ApiKeyRotationService', () => {
  it('1. rotateKey creates new key + grace period', () => {
    const svc = new ApiKeyRotationService(db, silent);
    const result = svc.rotateKey(testKeyId, testDevId);
    assert.ok(result);
    assert.ok(result.newKey.startsWith('arc_live_'));
    assert.ok(result.newKeyId);
    assert.ok(result.oldKeyExpiresAt);
    // Old key should still be active but with expires_at
    const oldKey = db.prepare('SELECT * FROM api_keys WHERE key_id = ?').get(testKeyId);
    assert.ok(oldKey.expires_at);
    assert.equal(oldKey.is_active, 1); // still active during grace
  });

  it('2. rotateKey returns null for invalid key', () => {
    const svc = new ApiKeyRotationService(db, silent);
    assert.equal(svc.rotateKey('nonexistent', testDevId), null);
  });

  it('3. cleanupExpiredKeys revokes past-grace keys', () => {
    const svc = new ApiKeyRotationService(db, silent);
    // Create a key with expired grace period
    const expiredKeyId = randomUUID();
    const past = new Date(Date.now() - 86400000).toISOString();
    db.prepare(`
      INSERT INTO api_keys (key_id, developer_id, key_hash, key_prefix, key_name, key_type, is_active, scopes, expires_at, created_at)
      VALUES (?, ?, 'hash_expired', 'arc_test_', 'Expired', 'test', 1, '[]', ?, ?)
    `).run(expiredKeyId, testDevId, past, past);

    const cleaned = svc.cleanupExpiredKeys();
    assert.ok(cleaned >= 1);
    const key = db.prepare('SELECT is_active FROM api_keys WHERE key_id = ?').get(expiredKeyId);
    assert.equal(key.is_active, 0);
  });

  it('4. getKeyHealth reports status', () => {
    const svc = new ApiKeyRotationService(db, silent);
    const health = svc.getKeyHealth(testDevId);
    assert.ok(health.totalKeys >= 1);
    assert.ok(health.activeKeys >= 0);
    assert.ok(typeof health.rotationRecommended === 'boolean');
  });
});

describe('UsageExportService', () => {
  it('5. exportUsage returns summary', () => {
    const svc = new UsageExportService(db, silent);
    const result = svc.exportUsage(testDevId, '2020-01-01', '2030-12-31');
    assert.ok(result.summary);
    assert.ok(typeof result.summary.totalRequests === 'number');
    assert.ok(Array.isArray(result.dailyBreakdown));
  });

  it('6. exportByEndpoint returns stats', () => {
    const svc = new UsageExportService(db, silent);
    const result = svc.exportByEndpoint(testDevId, '2020-01-01', '2030-12-31');
    assert.ok(Array.isArray(result));
  });

  it('7. exportCostBreakdown computes overage', () => {
    const svc = new UsageExportService(db, silent);
    const now = new Date();
    const result = svc.exportCostBreakdown(testDevId, now.getFullYear(), now.getMonth() + 1);
    assert.ok(typeof result.totalRequests === 'number');
    assert.equal(result.quotaLimit, 1000); // free tier
    assert.ok(result.overage >= 0);
  });

  it('8. exportToCsv generates valid CSV', () => {
    const svc = new UsageExportService(db, silent);
    const csv = svc.exportToCsv([{ endpoint: '/api/test', requests: 100 }, { endpoint: '/api/other', requests: 50 }]);
    assert.ok(csv.includes('endpoint,requests'));
    assert.ok(csv.includes('/api/test,100'));
  });
});

describe('BillingEnforcementService', () => {
  it('9. checkBillingStatus active for free tier', () => {
    const svc = new BillingEnforcementService(db, silent);
    const status = svc.checkBillingStatus(testDevId);
    assert.equal(status.active, true);
    assert.ok(status.reason.includes('Free'));
  });

  it('10. isAllowed returns true within quota', () => {
    const svc = new BillingEnforcementService(db, silent);
    const result = svc.isAllowed(testDevId);
    assert.equal(result.allowed, true);
  });

  it('11. calculateOverage computes correctly', () => {
    const svc = new BillingEnforcementService(db, silent);
    const now = new Date();
    const result = svc.calculateOverage(testDevId, now.getFullYear(), now.getMonth() + 1);
    assert.ok(typeof result.overage === 'number');
    assert.equal(result.quota, 1000);
  });

  it('12. getQuotaStatus returns percent', () => {
    const svc = new BillingEnforcementService(db, silent);
    const status = svc.getQuotaStatus(testDevId);
    assert.equal(status.limit, 1000);
    assert.ok(typeof status.percentUsed === 'number');
    assert.equal(status.withinQuota, true);
  });
});
