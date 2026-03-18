#!/usr/bin/env node

/**
 * Tier-1 Features Verification Script
 *
 * Verifies that all 3 Tier-1 features are properly installed and configured.
 * Run this before deploying to staging/production.
 *
 * Usage: node scripts/verify-tier1-features.mjs
 */

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const BLUE = '\x1b[34m';
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';

let passed = 0;
let failed = 0;
let warnings = 0;

function log(message, color = RESET) {
  console.log(`${color}${message}${RESET}`);
}

function check(name, condition, errorMsg) {
  if (condition) {
    log(`  ✅ ${name}`, GREEN);
    passed++;
    return true;
  } else {
    log(`  ❌ ${name}`, RED);
    if (errorMsg) log(`     ${errorMsg}`, RED);
    failed++;
    return false;
  }
}

function warn(name, message) {
  log(`  ⚠️  ${name}`, YELLOW);
  if (message) log(`     ${message}`, YELLOW);
  warnings++;
}

function header(text) {
  log(`\n${BOLD}${BLUE}${text}${RESET}`);
  log('─'.repeat(80));
}

// ============================================================================
// Verification Tests
// ============================================================================

header('🔍 Verifying Tier-1 Features Installation');

// Database Migrations
header('📦 Database Migrations');
check(
  'Migration 079 (Fraud Detection)',
  existsSync('db/migrations/079_fraud_detection_system.sql'),
  'File db/migrations/079_fraud_detection_system.sql not found'
);
check(
  'Migration 080 (Exhibition Loans)',
  existsSync('db/migrations/080_exhibition_loan_program.sql'),
  'File db/migrations/080_exhibition_loan_program.sql not found'
);
check(
  'Migration 081 (Fractional Ownership)',
  existsSync('db/migrations/081_fractional_ownership.sql'),
  'File db/migrations/081_fractional_ownership.sql not found'
);

// Backend Services
header('🔧 Backend Services');
check(
  'FraudDetectionService',
  existsSync('src/services/fraudDetection.ts'),
  'File src/services/fraudDetection.ts not found'
);
check(
  'ExhibitionLoanService',
  existsSync('src/services/exhibitionLoan.ts'),
  'File src/services/exhibitionLoan.ts not found'
);
check(
  'FractionalOwnershipService',
  existsSync('src/services/fractionalOwnership.ts'),
  'File src/services/fractionalOwnership.ts not found'
);

// API Routes
header('🌐 API Routes');
check(
  'Fraud Detection Routes',
  existsSync('src/routes/fraudDetection.ts'),
  'File src/routes/fraudDetection.ts not found'
);
check(
  'Exhibition Loan Routes',
  existsSync('src/routes/exhibitionLoans.ts'),
  'File src/routes/exhibitionLoans.ts not found'
);
check(
  'Fractional Ownership Routes',
  existsSync('src/routes/fractionalOwnership.ts'),
  'File src/routes/fractionalOwnership.ts not found'
);

// Server.ts Registration
header('⚙️  Server Configuration');
if (existsSync('src/server.ts')) {
  const serverContent = readFileSync('src/server.ts', 'utf-8');

  check(
    'Fraud Detection Routes Import',
    serverContent.includes("import fraudDetectionRoutes from './routes/fraudDetection.js'"),
    'fraudDetectionRoutes import not found in server.ts'
  );

  check(
    'Exhibition Loan Routes Import',
    serverContent.includes("import exhibitionLoansRoutes from './routes/exhibitionLoans.js'"),
    'exhibitionLoansRoutes import not found in server.ts'
  );

  check(
    'Fractional Ownership Routes Import',
    serverContent.includes("import fractionalOwnershipRoutes from './routes/fractionalOwnership.js'"),
    'fractionalOwnershipRoutes import not found in server.ts'
  );

  check(
    'Fraud Detection Routes Registration',
    serverContent.includes('await v1.register(fraudDetectionRoutes)'),
    'fraudDetectionRoutes registration not found in server.ts'
  );

  check(
    'Exhibition Loan Routes Registration',
    serverContent.includes('await v1.register(exhibitionLoansRoutes)'),
    'exhibitionLoansRoutes registration not found in server.ts'
  );

  check(
    'Fractional Ownership Routes Registration',
    serverContent.includes('await v1.register(fractionalOwnershipRoutes)'),
    'fractionalOwnershipRoutes registration not found in server.ts'
  );
} else {
  check('Server.ts exists', false, 'File src/server.ts not found');
}

// Smart Contracts
header('⛓️  Smart Contracts');
check(
  'FractionalMasterwork Contract',
  existsSync('chain/contracts/FractionalMasterwork.sol'),
  'File chain/contracts/FractionalMasterwork.sol not found'
);
check(
  'FractionalMasterwork Tests',
  existsSync('chain/test/FractionalMasterwork.test.cjs'),
  'File chain/test/FractionalMasterwork.test.cjs not found'
);
check(
  'Deployment Script',
  existsSync('chain/scripts/deploy-fractional.ts'),
  'File chain/scripts/deploy-fractional.ts not found'
);
check(
  'Contract Artifacts',
  existsSync('chain/artifacts/contracts/FractionalMasterwork.sol/FractionalMasterwork.json'),
  'Contract not compiled. Run: cd chain && npx hardhat compile'
);

// Documentation
header('📚 Documentation');
check(
  'Integration Guide',
  existsSync('docs/TIER1_FEATURES_INTEGRATION.md'),
  'File docs/TIER1_FEATURES_INTEGRATION.md not found'
);

// Build Verification
header('🏗️  Build Verification');
check(
  'TypeScript Config',
  existsSync('tsconfig.app.json'),
  'File tsconfig.app.json not found'
);
check(
  'Hardhat Config',
  existsSync('chain/hardhat.config.ts'),
  'File chain/hardhat.config.ts not found'
);

// Environment Variables
header('🔐 Environment Configuration');
if (existsSync('.env')) {
  const envContent = readFileSync('.env', 'utf-8');

  if (envContent.includes('FRACTIONAL_MASTERWORK_ADDRESS')) {
    check('FRACTIONAL_MASTERWORK_ADDRESS', true);
  } else {
    warn('FRACTIONAL_MASTERWORK_ADDRESS', 'Not set in .env (required after contract deployment)');
  }

  if (envContent.includes('OPERATOR_ADDRESS')) {
    check('OPERATOR_ADDRESS', true);
  } else {
    warn('OPERATOR_ADDRESS', 'Not set in .env (required for production)');
  }
} else {
  warn('.env file', 'Not found - copy from .env.example');
}

// Summary
header('📊 Verification Summary');
log(`\n  Passed:   ${GREEN}${passed}${RESET}`);
log(`  Failed:   ${RED}${failed}${RESET}`);
log(`  Warnings: ${YELLOW}${warnings}${RESET}`);

if (failed > 0) {
  log(`\n${RED}${BOLD}❌ Verification FAILED${RESET}`);
  log(`${RED}Please fix the issues above before deploying.${RESET}\n`);
  process.exit(1);
} else if (warnings > 0) {
  log(`\n${YELLOW}${BOLD}⚠️  Verification passed with warnings${RESET}`);
  log(`${YELLOW}Review warnings above before deploying to production.${RESET}\n`);
  process.exit(0);
} else {
  log(`\n${GREEN}${BOLD}✅ All checks passed! Ready for deployment.${RESET}\n`);

  // Deployment Instructions
  log(`${BLUE}${BOLD}Next Steps:${RESET}`);
  log(`  1. Run database migrations: npm run db:migrate`);
  log(`  2. Deploy smart contract: npx hardhat run scripts/deploy-fractional.ts --network amoy`);
  log(`  3. Update .env with contract address`);
  log(`  4. Run integration tests: npm test`);
  log(`  5. Deploy to staging\n`);

  process.exit(0);
}
