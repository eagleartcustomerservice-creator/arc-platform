import { buildServer } from '../dist-app/server.js';
import { validateBlockchainConfigOrThrow } from '../dist-app/services/blockchain/validation.js';

if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'test';
}

function fail(message) {
  console.error(`GATE FAIL: ${message}`);
  process.exit(1);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) fail(`${message} (expected ${expected}, got ${actual})`);
}

// Prove env BLOCKCHAIN_ENABLED is not the runtime toggle when a DB handle exists.
process.env.BLOCKCHAIN_ENABLED = 'true';
delete process.env.POLYGON_RPC_URL;
delete process.env.PLATFORM_WALLET_PRIVATE_KEY;
delete process.env.NFT_CONTRACT_ADDRESS;
delete process.env.IPFS_PROVIDER;
delete process.env.PINATA_API_KEY;
delete process.env.PINATA_SECRET_KEY;

const app = await buildServer();
await app.ready();

try {
  // With platform_config.blockchain_enabled=false (default), the server must still start even if
  // BLOCKCHAIN_ENABLED=true and secrets are absent.
  const status = await app.inject({
    method: 'GET',
    url: '/v1/blockchain/status/token-does-not-matter'
  });
  assertEqual(status.statusCode, 200, 'Blockchain status should succeed');
  const body = JSON.parse(status.body);
  assertEqual(body?.data?.enabled, false, 'Blockchain should be disabled by platform_config default');

  const db = app.db;

  // If an operator flips platform_config.blockchain_enabled=true, validation must fail fast without secrets.
  db.prepare(`UPDATE platform_config SET config_value = 'true', updated_at = datetime('now') WHERE config_key = 'blockchain_enabled'`).run();
  let threw = false;
  try {
    validateBlockchainConfigOrThrow(app.log, db);
  } catch {
    threw = true;
  }
  assert(threw, 'Validation should throw when blockchain is enabled but required secrets are missing');

  // Provide minimum viable config and ensure validation passes.
  db.prepare(`UPDATE platform_config SET config_value = ?, updated_at = datetime('now') WHERE config_key = 'blockchain_network'`).run('polygon-amoy');
  db.prepare(`UPDATE platform_config SET config_value = ?, updated_at = datetime('now') WHERE config_key = 'ipfs_provider'`).run('pinata');
  db.prepare(`UPDATE platform_config SET config_value = ?, updated_at = datetime('now') WHERE config_key = 'nft_contract_address'`).run(
    `0x${'1'.repeat(40)}`
  );

  process.env.POLYGON_RPC_URL = 'https://rpc.example.invalid';
  process.env.PLATFORM_WALLET_PRIVATE_KEY = `0x${'2'.repeat(64)}`;
  process.env.PINATA_API_KEY = 'pinata_test_key';
  process.env.PINATA_SECRET_KEY = 'pinata_test_secret';

  validateBlockchainConfigOrThrow(app.log, db);
} finally {
  await app.close();
}

console.log('GATE PASS: blockchain-source-of-truth');

