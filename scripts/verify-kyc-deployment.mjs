#!/usr/bin/env node
/**
 * KYC Deployment Verification Script
 *
 * Checks that KYC integration is properly deployed:
 * 1. Database tables exist
 * 2. Default transaction limits are configured
 * 3. API routes are registered
 * 4. Service methods work correctly
 */

import Database from 'better-sqlite3';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { migrate } from '../dist-app/db/migrate.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const RESET = '\x1b[0m';

function pass(msg) {
  console.log(`${GREEN}✓${RESET} ${msg}`);
}

function fail(msg) {
  console.log(`${RED}✗${RESET} ${msg}`);
  process.exit(1);
}

function warn(msg) {
  console.log(`${YELLOW}⚠${RESET} ${msg}`);
}

console.log('\n🔍 KYC Deployment Verification\n');

// 1. Check database tables
console.log('📊 Checking database schema...');

const db = migrate();

const tables = db.prepare(`
  SELECT name FROM sqlite_master
  WHERE type='table'
  AND name LIKE 'kyc_%'
  ORDER BY name
`).all();

const expectedTables = [
  'kyc_verifications',
  'kyc_transaction_limits',
  'kyc_audit_log',
  'kyc_provider_webhooks'
];

expectedTables.forEach(table => {
  if (tables.find(t => t.name === table)) {
    pass(`Table exists: ${table}`);
  } else {
    fail(`Table missing: ${table}`);
  }
});

// 2. Check views
const views = db.prepare(`
  SELECT name FROM sqlite_master
  WHERE type='view'
  AND name LIKE 'v_%kyc%'
  ORDER BY name
`).all();

const expectedViews = [
  'v_person_kyc_status',
  'v_pending_kyc_reviews'
];

expectedViews.forEach(view => {
  if (views.find(v => v.name === view)) {
    pass(`View exists: ${view}`);
  } else {
    fail(`View missing: ${view}`);
  }
});

// 3. Check default transaction limits
console.log('\n💰 Checking transaction limits...');

const limits = db.prepare(`
  SELECT verification_level, max_single_purchase_usd, max_daily_purchase_usd, active
  FROM kyc_transaction_limits
  ORDER BY max_single_purchase_usd ASC
`).all();

if (limits.length !== 4) {
  fail(`Expected 4 transaction limit tiers, found ${limits.length}`);
}

const expectedLimits = [
  { level: 'none', single: 500, daily: 1000 },
  { level: 'basic', single: 2000, daily: 5000 },
  { level: 'standard', single: 10000, daily: 25000 },
  { level: 'enhanced', single: 100000, daily: 250000 }
];

expectedLimits.forEach((expected, idx) => {
  const actual = limits[idx];
  if (
    actual.verification_level === expected.level &&
    actual.max_single_purchase_usd === expected.single &&
    actual.max_daily_purchase_usd === expected.daily &&
    actual.active === 1
  ) {
    pass(`${expected.level} tier: $${expected.single} single, $${expected.daily} daily`);
  } else {
    fail(`${expected.level} tier mismatch: expected $${expected.single}/$${expected.daily}, got $${actual.max_single_purchase_usd}/$${actual.max_daily_purchase_usd}`);
  }
});

// 4. Check platform config
console.log('\n⚙️  Checking platform configuration...');

const config = db.prepare(`
  SELECT config_key, config_value
  FROM platform_config
  WHERE config_key LIKE 'kyc_%'
  ORDER BY config_key
`).all();

const expectedConfig = [
  'kyc_provider',
  'kyc_verification_expiry_days',
  'kyc_required_for_marketplace',
  'kyc_required_for_fractional',
  'kyc_sanctions_screening_enabled',
  'kyc_manual_review_threshold'
];

expectedConfig.forEach(key => {
  const entry = config.find(c => c.config_key === key);
  if (entry) {
    pass(`${key} = ${entry.config_value}`);
  } else {
    warn(`Config missing: ${key}`);
  }
});

// 5. Check service functionality
console.log('\n🔧 Testing KYC service...');

import { KycVerificationService } from '../dist-app/services/kycVerificationService.js';
import { randomUUID } from 'crypto';

const mockLogger = {
  info: () => {},
  error: () => {},
  warn: () => {}
};

const service = new KycVerificationService(db, mockLogger);

// Create test person
const testPersonId = randomUUID();
db.prepare(`
  INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at)
  VALUES (?, ?, ?, datetime('now'), datetime('now'))
`).run(testPersonId, 'Test User', 'collector');

try {
  // Test: Get limits for unverified user
  const limits = service.getTransactionLimits(testPersonId);
  if (limits.max_single_purchase_usd === 500) {
    pass('Unverified user gets "none" tier limits ($500)');
  } else {
    fail(`Expected $500 limit, got $${limits.max_single_purchase_usd}`);
  }

  // Test: Initiate verification
  const verification = await service.initiateVerification({
    person_id: testPersonId,
    verification_type: 'full_kyc',
    verification_level: 'standard'
  });

  if (verification.status === 'pending' && verification.provider === 'persona') {
    pass('Verification initiated with status=pending, provider=persona');
  } else {
    fail(`Unexpected verification state: status=${verification.status}, provider=${verification.provider}`);
  }

  // Test: Check transaction allowed
  const checkResult = await service.checkTransactionAllowed({
    person_id: testPersonId,
    transaction_type: 'purchase',
    amount_usd: 1000
  });

  if (!checkResult.allowed && checkResult.reason?.includes('verification required')) {
    pass('Unverified user blocked from purchasing');
  } else {
    fail('Unverified user should be blocked from purchasing');
  }

  // Test: Approve verification
  service.updateVerificationStatus({
    verification_id: verification.verification_id,
    status: 'approved',
    identity_verified: true
  });

  const updatedVerification = service.getVerification(verification.verification_id);
  if (updatedVerification.status === 'approved') {
    pass('Verification status updated to approved');
  } else {
    fail('Failed to approve verification');
  }

  // Test: Get limits for verified user
  const verifiedLimits = service.getTransactionLimits(testPersonId);
  if (verifiedLimits.max_single_purchase_usd === 10000) {
    pass('Verified user gets "standard" tier limits ($10,000)');
  } else {
    fail(`Expected $10,000 limit, got $${verifiedLimits.max_single_purchase_usd}`);
  }

  // Test: Check audit log
  const auditLogs = db.prepare(`
    SELECT * FROM kyc_audit_log
    WHERE verification_id = ?
    ORDER BY triggered_at ASC
  `).all(verification.verification_id);

  if (auditLogs.length >= 2) {
    const initiated = auditLogs.find(log => log.event_type === 'verification_initiated');
    const approved = auditLogs.find(log => log.event_type === 'verification_approved');
    if (initiated && approved) {
      pass(`Audit trail created (${auditLogs.length} events)`);
    } else {
      warn('Audit trail incomplete');
    }
  } else {
    warn('Expected at least 2 audit log entries');
  }

} catch (error) {
  fail(`Service test failed: ${error.message}`);
}

// 6. Check routes are registered
console.log('\n🛣️  Checking API routes...');

const routeFile = join(__dirname, '../src/routes/kycVerification.ts');
const serverFile = join(__dirname, '../src/server.ts');

try {
  const { readFileSync } = await import('fs');

  const routeContent = readFileSync(routeFile, 'utf-8');
  if (routeContent.includes('POST /ops/kyc/verifications')) {
    pass('Route file contains KYC endpoints');
  }

  const serverContent = readFileSync(serverFile, 'utf-8');
  if (serverContent.includes('kycVerificationRoutes')) {
    pass('Routes registered in server.ts');
  } else {
    warn('Routes may not be registered in server.ts');
  }
} catch (error) {
  warn(`Could not verify route registration: ${error.message}`);
}

// Cleanup (delete verification first due to foreign key)
db.prepare('DELETE FROM kyc_audit_log WHERE person_id = ?').run(testPersonId);
db.prepare('DELETE FROM kyc_verifications WHERE person_id = ?').run(testPersonId);
db.prepare('DELETE FROM people WHERE person_id = ?').run(testPersonId);
db.close();

console.log(`\n${GREEN}✅ KYC Deployment Verified${RESET}\n`);
console.log('Next steps:');
console.log('  1. Set PERSONA_API_KEY environment variable');
console.log('  2. Set PERSONA_TEMPLATE_ID environment variable');
console.log('  3. Configure webhook URL in Persona dashboard');
console.log('  4. Test end-to-end verification flow\n');
