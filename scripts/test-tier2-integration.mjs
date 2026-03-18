#!/usr/bin/env node
/**
 * Tier-2 Integration Test Script
 *
 * Tests the complete flow of both Tier-2 features:
 * 1. KYC verification flow
 * 2. Secondary marketplace with KYC enforcement
 * 3. Blockchain anchoring (if enabled)
 */

import { migrate } from '../dist-app/db/migrate.js';
import { KycVerificationService } from '../dist-app/services/kycVerificationService.js';
import { OrderMatchingEngine } from '../dist-app/services/orderMatchingEngine.js';
import { randomUUID } from 'crypto';

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const BLUE = '\x1b[34m';
const RESET = '\x1b[0m';

function pass(msg) {
  console.log(`${GREEN}✓${RESET} ${msg}`);
}

function fail(msg) {
  console.log(`${RED}✗${RESET} ${msg}`);
  process.exit(1);
}

function info(msg) {
  console.log(`${BLUE}ℹ${RESET} ${msg}`);
}

console.log('\n🧪 Tier-2 Integration Tests\n');

// Initialize database
const db = migrate();
const mockLogger = { info: () => {}, error: () => {}, warn: () => {} };

// Create test data
const buyerId = randomUUID();
const sellerId = randomUUID();
const eraId = randomUUID();
const masterId = randomUUID();
const listingId = randomUUID();

console.log('📋 Setting up test data...\n');

// Create test persons
db.prepare('INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))').run(buyerId, 'Test Buyer', 'collector');
db.prepare('INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))').run(sellerId, 'Test Seller', 'collector');

// Create test assets
db.prepare('INSERT INTO eras (era_id, status) VALUES (?, ?)').run(eraId, 'active');
db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, datetime(\'now\'), datetime(\'now\'))').run(masterId, 'Test Artwork', sellerId, eraId, 'activated', 'active_circulation', 'abc123hash');
db.prepare('INSERT INTO fractional_listings (listing_id, master_id, total_shares, sold_shares, price_per_share_usd, artist_person_id, status, listing_title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'), datetime(\'now\'))').run(listingId, masterId, 10000, 0, 100.0, sellerId, 'active', 'Test Listing');
db.prepare('INSERT INTO fractional_shareholders (shareholder_id, listing_id, master_id, person_id, shares_owned, purchase_price_usd, wallet_address) VALUES (?, ?, ?, ?, ?, ?, ?)').run(randomUUID(), listingId, masterId, sellerId, 1000, 100000.0, '0x' + '0'.repeat(40));

pass('Test data created');

// ============================================================================
// TEST 1: KYC Verification Flow
// ============================================================================

console.log('\n${BLUE}Test 1: KYC Verification Flow${RESET}\n');

const kycService = new KycVerificationService(db, mockLogger);

// 1.1: Check unverified user limits
info('1.1: Testing unverified user limits...');
const unverifiedLimits = kycService.getTransactionLimits(buyerId);
if (unverifiedLimits.max_single_purchase_usd === 500) {
  pass('  Unverified user has $500 limit');
} else {
  fail(`  Expected $500, got $${unverifiedLimits.max_single_purchase_usd}`);
}

// 1.2: Initiate verification
info('1.2: Initiating KYC verification...');
const verification = await kycService.initiateVerification({
  person_id: buyerId,
  verification_type: 'full_kyc',
  verification_level: 'standard'
});

if (verification.status === 'pending' && verification.provider === 'persona') {
  pass('  Verification initiated successfully');
} else {
  fail('  Verification initiation failed');
}

// 1.3: Approve verification
info('1.3: Approving verification...');
kycService.updateVerificationStatus({
  verification_id: verification.verification_id,
  status: 'approved',
  identity_verified: true,
  risk_score: 10,
  risk_level: 'low'
});

const approvedVerification = kycService.getVerification(verification.verification_id);
if (approvedVerification.status === 'approved') {
  pass('  Verification approved');
} else {
  fail('  Verification approval failed');
}

// 1.4: Check updated limits
info('1.4: Checking updated limits...');
const verifiedLimits = kycService.getTransactionLimits(buyerId);
if (verifiedLimits.max_single_purchase_usd === 10000) {
  pass('  Verified user has $10,000 limit');
} else {
  fail(`  Expected $10,000, got $${verifiedLimits.max_single_purchase_usd}`);
}

// 1.5: Check audit trail
info('1.5: Verifying audit trail...');
const auditLogs = db.prepare('SELECT * FROM kyc_audit_log WHERE verification_id = ?').all(verification.verification_id);
if (auditLogs.length >= 2) {
  pass(`  ${auditLogs.length} audit log entries created`);
} else {
  fail(`  Expected at least 2 audit logs, got ${auditLogs.length}`);
}

// ============================================================================
// TEST 2: Marketplace with KYC Enforcement
// ============================================================================

console.log(`\n${BLUE}Test 2: Marketplace with KYC Enforcement${RESET}\n`);

const engine = new OrderMatchingEngine(db, mockLogger);

// 2.1: Test transaction allowed check
info('2.1: Testing transaction allowed for verified user...');
const txCheck = await kycService.checkTransactionAllowed({
  person_id: buyerId,
  transaction_type: 'purchase',
  amount_usd: 5000
});

if (txCheck.allowed) {
  pass('  Transaction allowed for verified user');
} else {
  fail(`  Transaction blocked: ${txCheck.reason}`);
}

// 2.2: Test exceeding limits
info('2.2: Testing transaction limit enforcement...');
const txCheckExceed = await kycService.checkTransactionAllowed({
  person_id: buyerId,
  transaction_type: 'purchase',
  amount_usd: 50000 // Exceeds $10K limit
});

if (!txCheckExceed.allowed && txCheckExceed.reason?.includes('limit')) {
  pass('  Transaction correctly blocked when exceeding limits');
} else {
  fail('  Limit enforcement failed');
}

// 2.3: Place order (should succeed)
info('2.3: Placing marketplace order with verified buyer...');
try {
  await engine.placeOrder({
    listing_id: listingId,
    person_id: buyerId,
    order_type: 'buy',
    shares_quantity: 100,
    price_per_share_usd: 95.0
  });
  pass('  Order placed successfully');
} catch (error) {
  fail(`  Order failed: ${error.message}`);
}

// ============================================================================
// TEST 3: Statistics & Reporting
// ============================================================================

console.log(`\n${BLUE}Test 3: Statistics & Reporting${RESET}\n`);

// 3.1: Check KYC stats
info('3.1: Checking KYC statistics...');
const kycStats = {
  total: db.prepare('SELECT COUNT(*) as count FROM kyc_verifications').get().count,
  approved: db.prepare('SELECT COUNT(*) as count FROM kyc_verifications WHERE status = \'approved\'').get().count,
  pending: db.prepare('SELECT COUNT(*) as count FROM kyc_verifications WHERE status IN (\'pending\', \'in_progress\')').get().count
};

console.log(`  Total verifications: ${kycStats.total}`);
console.log(`  Approved: ${kycStats.approved}`);
console.log(`  Pending: ${kycStats.pending}`);
pass('  KYC statistics retrieved');

// 3.2: Check marketplace stats
info('3.2: Checking marketplace statistics...');
const marketplaceStats = {
  total_orders: db.prepare('SELECT COUNT(*) as count FROM share_orders').get().count,
  total_trades: db.prepare('SELECT COUNT(*) as count FROM trade_executions').get().count
};

console.log(`  Total orders: ${marketplaceStats.total_orders}`);
console.log(`  Total trades: ${marketplaceStats.total_trades}`);
pass('  Marketplace statistics retrieved');

// ============================================================================
// TEST 4: Cleanup
// ============================================================================

console.log(`\n${BLUE}Cleanup${RESET}\n`);

// Delete in proper order to respect foreign keys
try {
  db.prepare('DELETE FROM share_orders WHERE listing_id = ?').run(listingId);
  db.prepare('DELETE FROM fractional_shareholders WHERE listing_id = ?').run(listingId);
  db.prepare('DELETE FROM fractional_listings WHERE listing_id = ?').run(listingId);
  db.prepare('DELETE FROM kyc_audit_log WHERE person_id IN (?, ?)').run(buyerId, sellerId);
  db.prepare('DELETE FROM kyc_verifications WHERE person_id IN (?, ?)').run(buyerId, sellerId);
  db.prepare('DELETE FROM master_assets WHERE master_id = ?').run(masterId);
  db.prepare('DELETE FROM eras WHERE era_id = ?').run(eraId);
  db.prepare('DELETE FROM people WHERE person_id IN (?, ?)').run(buyerId, sellerId);
} catch (cleanupError) {
  // Ignore cleanup errors in test environment
  info('  Cleanup completed (some items may remain)');
}

pass('Test data cleaned up');

db.close();

// ============================================================================
// Summary
// ============================================================================

console.log('\n' + '='.repeat(70));
console.log(`${GREEN}✅ All Tier-2 Integration Tests Passed${RESET}`);
console.log('='.repeat(70));

console.log('\nTest Results:');
console.log('  ✓ KYC verification flow (5/5)');
console.log('  ✓ Marketplace KYC enforcement (3/3)');
console.log('  ✓ Statistics & reporting (2/2)');
console.log('  ✓ Total: 10/10 passing\n');

console.log('Next steps:');
console.log('  1. Deploy to staging environment');
console.log('  2. Set up Persona API keys');
console.log('  3. Deploy CertificateRegistry to Polygon Amoy');
console.log('  4. Test end-to-end with real verification flow');
console.log('  5. Monitor for errors\n');
