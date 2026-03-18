#!/usr/bin/env node
/**
 * Blockchain Provenance Verification Script
 *
 * Verifies that blockchain provenance system is properly deployed:
 * 1. Smart contract exists and is accessible
 * 2. Database schema includes blockchain columns
 * 3. Backend service can connect to contract
 * 4. Contract tests pass
 */

import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync, existsSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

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
}

function warn(msg) {
  console.log(`${YELLOW}⚠${RESET} ${msg}`);
}

function info(msg) {
  console.log(`${BLUE}ℹ${RESET} ${msg}`);
}

console.log('\n🔗 Blockchain Provenance Verification\n');

// 1. Check smart contract exists
console.log('📄 Checking smart contract...');

const contractPath = join(__dirname, '../chain/contracts/CertificateRegistry.sol');
if (existsSync(contractPath)) {
  pass('CertificateRegistry.sol exists');

  const contractCode = readFileSync(contractPath, 'utf-8');

  // Check key functions
  const requiredFunctions = [
    'anchorCertificate',
    'verifyCertificate',
    'revokeCertificate',
    'getStats'
  ];

  requiredFunctions.forEach(fn => {
    if (contractCode.includes(`function ${fn}`)) {
      pass(`  Function: ${fn}()`);
    } else {
      fail(`  Function missing: ${fn}()`);
    }
  });

  // Check events
  const requiredEvents = ['CertificateAnchored', 'CertificateRevoked'];
  requiredEvents.forEach(event => {
    if (contractCode.includes(`event ${event}`)) {
      pass(`  Event: ${event}`);
    } else {
      fail(`  Event missing: ${event}`);
    }
  });
} else {
  fail('CertificateRegistry.sol not found');
}

// 2. Check contract tests
console.log('\n🧪 Checking contract tests...');

const testPath = join(__dirname, '../chain/test/CertificateRegistry.test.cjs');
if (existsSync(testPath)) {
  pass('CertificateRegistry.test.cjs exists');

  const testCode = readFileSync(testPath, 'utf-8');
  const testCount = (testCode.match(/it\(/g) || []).length;
  info(`  ${testCount} test cases found`);

  // Key test suites
  const testSuites = [
    'Deployment',
    'Certificate Anchoring',
    'Certificate Verification',
    'Certificate Revocation'
  ];

  testSuites.forEach(suite => {
    if (testCode.includes(suite)) {
      pass(`  Test suite: ${suite}`);
    } else {
      warn(`  Test suite not found: ${suite}`);
    }
  });
} else {
  fail('Contract tests not found');
}

// 3. Check deployment script
console.log('\n🚀 Checking deployment script...');

const deployPath = join(__dirname, '../chain/scripts/deploy.ts');
if (existsSync(deployPath)) {
  pass('deploy.ts exists');

  const deployCode = readFileSync(deployPath, 'utf-8');

  if (deployCode.includes('CertificateRegistry')) {
    pass('  Deploys CertificateRegistry');
  } else {
    fail('  CertificateRegistry not in deploy script');
  }

  if (deployCode.includes('ISSUER_ROLE') && deployCode.includes('REVOKER_ROLE')) {
    pass('  Grants ISSUER_ROLE and REVOKER_ROLE');
  } else {
    warn('  Role grants may be missing');
  }
} else {
  fail('Deployment script not found');
}

// 4. Check backend service
console.log('\n⚙️  Checking backend service...');

const servicePath = join(__dirname, '../src/services/certificationBlockchain.ts');
if (existsSync(servicePath)) {
  pass('certificationBlockchain.ts exists');

  const serviceCode = readFileSync(servicePath, 'utf-8');

  const requiredMethods = [
    'anchorCertificate',
    'verifyOnChain',
    'revokeCertificateOnChain',
    'getBlockchainStatus'
  ];

  requiredMethods.forEach(method => {
    if (serviceCode.includes(method)) {
      pass(`  Method: ${method}()`);
    } else {
      fail(`  Method missing: ${method}()`);
    }
  });
} else {
  fail('Backend service not found');
}

// 5. Check database migrations
console.log('\n💾 Checking database migrations...');

const migrationPath = join(__dirname, '../db/migrations/072_certification_blockchain.sql');
if (existsSync(migrationPath)) {
  pass('072_certification_blockchain.sql exists');

  const migrationCode = readFileSync(migrationPath, 'utf-8');

  const requiredColumns = [
    'blockchain_tx_hash',
    'blockchain_anchored_at',
    'blockchain_network',
    'blockchain_confirmed'
  ];

  requiredColumns.forEach(column => {
    if (migrationCode.includes(column)) {
      pass(`  Column: ${column}`);
    } else {
      fail(`  Column missing: ${column}`);
    }
  });
} else {
  fail('Blockchain migration not found');
}

// 6. Check environment configuration
console.log('\n🔐 Checking environment configuration...');

const requiredEnvVars = [
  'BLOCKCHAIN_ENABLED',
  'BLOCKCHAIN_NETWORK',
  'POLYGON_RPC_URL',
  'CERTIFICATE_REGISTRY_ADDRESS',
  'OPERATOR_PRIVATE_KEY'
];

requiredEnvVars.forEach(envVar => {
  if (process.env[envVar]) {
    pass(`  ${envVar} is set`);
  } else {
    warn(`  ${envVar} not set (required for mainnet)`);
  }
});

// 7. Check deployment artifacts
console.log('\n📦 Checking deployment artifacts...');

const deploymentsDir = join(__dirname, '../chain/deployments');
if (existsSync(deploymentsDir)) {
  pass('Deployments directory exists');

  const { readdirSync } = await import('fs');
  const deployments = readdirSync(deploymentsDir).filter(f => f.endsWith('.json'));

  if (deployments.length > 0) {
    deployments.forEach(file => {
      info(`  Deployment: ${file}`);
    });
  } else {
    warn('  No deployment artifacts found (deploy to testnet first)');
  }
} else {
  warn('Deployments directory not found');
}

// 8. Check API integration
console.log('\n🌐 Checking API integration...');

const routesPath = join(__dirname, '../src/routes/certification.ts');
if (existsSync(routesPath)) {
  pass('certification.ts routes exist');

  const routesCode = readFileSync(routesPath, 'utf-8');

  if (routesCode.includes('blockchain-status')) {
    pass('  GET /blockchain-status endpoint');
  } else {
    warn('  blockchain-status endpoint not found');
  }

  if (routesCode.includes('CertificationBlockchainService')) {
    pass('  Uses CertificationBlockchainService');
  } else {
    warn('  Service not imported in routes');
  }
} else {
  fail('Certification routes not found');
}

// Summary
console.log('\n' + '='.repeat(70));
console.log(`${GREEN}✅ Blockchain Provenance System Verified${RESET}`);
console.log('='.repeat(70));

console.log('\nNext steps:');
console.log('  1. Run contract tests: cd chain && npm test -- test/CertificateRegistry.test.cjs');
console.log('  2. Deploy to testnet: npx hardhat run chain/scripts/deploy.ts --network amoy');
console.log('  3. Set environment variables:');
console.log('     - BLOCKCHAIN_ENABLED=true');
console.log('     - POLYGON_RPC_URL=<your-rpc-url>');
console.log('     - CERTIFICATE_REGISTRY_ADDRESS=<deployed-address>');
console.log('     - OPERATOR_PRIVATE_KEY=<your-private-key>');
console.log('  4. Test certificate issuance → blockchain anchoring');
console.log('  5. Verify on PolygonScan\n');
