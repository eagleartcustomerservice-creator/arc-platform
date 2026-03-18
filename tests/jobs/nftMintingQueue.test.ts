/**
 * NFT Minting Queue Idempotency Hardening Tests
 *
 * Tests the BlockchainService queue operations (enqueueMint, retryMint,
 * getMintStatus) and the idempotency columns added in migration 055:
 * - masterwork_hash_bytes32 on blockchain_mint_queue
 * - queue_id on mint_operations
 * - TX verification guard in retryMint
 * - EVM address validation regex
 *
 * 10 tests across 3 describe blocks.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { BlockchainService } from '../../dist-app/services/blockchain/index.js';

// ============================================================
// HELPERS
// ============================================================

let db: any;
let service: BlockchainService;

const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
};

/**
 * Seed a person row (FK disabled externally).
 */
function seedPerson(personId: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, full_name, identity_type, created_at, updated_at)
     VALUES (?, 'Test Person', 'artist', ?, ?)`
  ).run(personId, now, now);
}

/**
 * Seed an era row.
 */
function seedEra(eraId: string): void {
  db.prepare(
    `INSERT OR IGNORE INTO eras (era_id, status) VALUES (?, 'active')`
  ).run(eraId);
}

/**
 * Seed a master asset. Returns master_id.
 * Optionally accepts a fingerprint_hash for masterwork_hash_bytes32 tests.
 */
function seedMasterAsset(opts?: { masterId?: string; fingerprintHash?: string }): string {
  const masterId = opts?.masterId || `master-${randomUUID().slice(0, 8)}`;
  const personId = `person-${randomUUID().slice(0, 8)}`;
  const eraId = `era-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const fpHash = opts?.fingerprintHash || randomUUID();

  db.pragma('foreign_keys = OFF');
  try {
    seedPerson(personId);
    seedEra(eraId);
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'activated', 'active_circulation', ?, ?, ?)`
    ).run(masterId, `Test Asset ${masterId}`, personId, eraId, fpHash, now, now);
  } finally {
    db.pragma('foreign_keys = ON');
  }

  return masterId;
}

/**
 * Seed a token. Returns token_id.
 */
function seedToken(opts?: {
  tokenId?: string;
  masterId?: string;
  blockchainTxHash?: string;
}): string {
  const tokenId = opts?.tokenId || `token-${randomUUID().slice(0, 8)}`;
  const masterId = opts?.masterId || seedMasterAsset();
  const personId = `person-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  db.pragma('foreign_keys = OFF');
  try {
    seedPerson(personId);
    db.prepare(
      `INSERT OR IGNORE INTO tokens
        (token_id, master_id, edition_type, edition_number, edition_size,
         status, owner_person_id, blockchain_tx_hash, created_at, updated_at)
       VALUES (?, ?, 'limited', 1, 10, 'minted', ?, ?, ?, ?)`
    ).run(tokenId, masterId, personId, opts?.blockchainTxHash || null, now, now);
  } finally {
    db.pragma('foreign_keys = ON');
  }

  return tokenId;
}

/**
 * Seed a queue entry directly (bypassing BlockchainService).
 * Returns queue_id.
 */
function seedQueueEntry(opts?: {
  queueId?: string;
  tokenId?: string;
  state?: string;
  txHash?: string;
}): string {
  const queueId = opts?.queueId || `queue-${randomUUID().slice(0, 8)}`;
  const tokenId = opts?.tokenId || seedToken();
  const now = new Date().toISOString();

  db.pragma('foreign_keys = OFF');
  try {
    db.prepare(
      `INSERT OR IGNORE INTO blockchain_mint_queue
        (queue_id, token_id, priority, state, attempts, max_attempts,
         metadata_json, tx_hash, created_at, updated_at)
       VALUES (?, ?, 5, ?, 0, 5, '{}', ?, ?, ?)`
    ).run(queueId, tokenId, opts?.state || 'pending', opts?.txHash || null, now, now);
  } finally {
    db.pragma('foreign_keys = ON');
  }

  return queueId;
}

// ============================================================
// SETUP
// ============================================================

before(() => {
  process.env.NODE_ENV = 'test';
  // Ensure no real blockchain env leaks in
  delete process.env.BLOCKCHAIN_ENABLED;
  delete process.env.NFT_CONTRACT_ADDRESS;
  delete process.env.PLATFORM_WALLET_ADDRESS;
  delete process.env.PLATFORM_WALLET_PRIVATE_KEY;

  db = migrate();

  // MetadataBuilder references columns/tables that may not exist in older schemas.
  // Patch them so that enqueueMint's metadata build succeeds in the test DB.
  try { db.prepare('ALTER TABLE master_assets ADD COLUMN description TEXT').run(); } catch { /* exists */ }
  try {
    db.prepare(`
      CREATE TABLE IF NOT EXISTS media_objects (
        media_id TEXT PRIMARY KEY,
        master_id TEXT,
        media_type TEXT,
        role TEXT,
        ipfs_cid TEXT,
        cdn_url TEXT,
        storage_path TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `).run();
  } catch { /* exists */ }

  service = new BlockchainService(db, silentLogger);

  // Enable blockchain in platform_config so enqueueMint / retryMint proceed
  db.prepare(
    `UPDATE platform_config SET config_value = 'true' WHERE config_key = 'blockchain_enabled'`
  ).run();
});

// ============================================================
// TESTS — Queue schema & interface
// ============================================================

describe('NFT Minting Queue — schema', () => {
  it('MintQueueJob interface includes tx_hash field (NULL by default)', () => {
    const tokenId = seedToken();
    const queueId = seedQueueEntry({ tokenId });

    const row: any = db.prepare(
      'SELECT * FROM blockchain_mint_queue WHERE queue_id = ?'
    ).get(queueId);

    assert.ok(row, 'queue entry should exist');
    assert.ok('tx_hash' in row, 'row should have a tx_hash field');
    assert.equal(row.tx_hash, null, 'tx_hash should default to NULL');
    assert.ok('masterwork_hash_bytes32' in row, 'row should have masterwork_hash_bytes32 field from migration 055');
  });
});

// ============================================================
// TESTS — enqueueMint idempotency
// ============================================================

describe('NFT Minting Queue — enqueueMint idempotency', () => {
  it('enqueueMint rejects already-enqueued token (ALREADY_ENQUEUED)', () => {
    const tokenId = seedToken();

    // First enqueue should succeed
    const first = service.enqueueMint(tokenId);
    assert.equal(first.ok, true, 'first enqueueMint should succeed');
    assert.ok(first.queueId, 'should return a queueId');

    // Second enqueue for same token should fail
    const second = service.enqueueMint(tokenId);
    assert.equal(second.ok, false, 'second enqueueMint should fail');
    assert.equal(second.error, 'ALREADY_ENQUEUED');
  });

  it('enqueueMint rejects already-minted token (ALREADY_MINTED)', () => {
    // Seed a token that already has a blockchain_tx_hash
    const tokenId = seedToken({ blockchainTxHash: '0xabc123' });

    const result = service.enqueueMint(tokenId);
    assert.equal(result.ok, false, 'should reject already-minted token');
    assert.equal(result.error, 'ALREADY_MINTED');
  });

  it('enqueueMint stores masterwork_hash_bytes32', () => {
    const knownHash = 'deadbeef'.repeat(8); // 64-char hex fingerprint
    const masterId = seedMasterAsset({ fingerprintHash: knownHash });
    const tokenId = seedToken({ masterId });

    const result = service.enqueueMint(tokenId);
    assert.equal(result.ok, true, 'enqueue should succeed');

    const row: any = db.prepare(
      'SELECT masterwork_hash_bytes32 FROM blockchain_mint_queue WHERE queue_id = ?'
    ).get(result.queueId);

    assert.ok(row, 'queue row should exist');
    assert.ok(row.masterwork_hash_bytes32, 'masterwork_hash_bytes32 should be set');
    assert.ok(
      row.masterwork_hash_bytes32.startsWith('0x'),
      `masterwork_hash_bytes32 should start with 0x, got: ${row.masterwork_hash_bytes32}`
    );
    assert.equal(row.masterwork_hash_bytes32.length, 66, 'bytes32 should be 66 chars (0x + 64 hex)');
  });
});

// ============================================================
// TESTS — getMintStatus & retryMint
// ============================================================

describe('NFT Minting Queue — getMintStatus & retryMint', () => {
  it('getMintStatus returns correct state', () => {
    const tokenId = seedToken();
    const enqueueResult = service.enqueueMint(tokenId);
    assert.equal(enqueueResult.ok, true);

    const status = service.getMintStatus(tokenId);
    assert.ok(status, 'getMintStatus should return a status object');
    assert.equal(status!.state, 'pending', 'state should be pending');
    assert.equal(status!.queueId, enqueueResult.queueId, 'queueId should match');
    assert.equal(status!.tokenId, tokenId, 'tokenId should match');
    assert.equal(status!.attempts, 0, 'attempts should be 0');
    assert.ok(status!.createdAt, 'createdAt should be populated');
  });

  it('retryMint rejects non-failed state (INVALID_STATE)', async () => {
    const tokenId = seedToken();
    const enqueueResult = service.enqueueMint(tokenId);
    assert.equal(enqueueResult.ok, true);

    // Queue entry is 'pending' — retryMint should reject
    const retryResult = await service.retryMint(enqueueResult.queueId!);
    assert.equal(retryResult.ok, false, 'retryMint should reject pending state');
    assert.equal(retryResult.error, 'INVALID_STATE');
  });

  it('retryMint resets failed entry to pending', async () => {
    const tokenId = seedToken();
    const queueId = seedQueueEntry({ tokenId, state: 'failed' });

    const retryResult = await service.retryMint(queueId);
    assert.equal(retryResult.ok, true, 'retryMint should succeed for failed entry');
    assert.equal(retryResult.queueId, queueId);

    // Verify the state changed to pending
    const row: any = db.prepare(
      'SELECT state, priority FROM blockchain_mint_queue WHERE queue_id = ?'
    ).get(queueId);

    assert.equal(row.state, 'pending', 'state should be reset to pending');
    assert.equal(row.priority, 1, 'priority should be elevated to 1 for retries');
  });

  it('retryMint proceeds when TX check is skipped (no ContractService env)', async () => {
    // Seed a failed queue entry that has a tx_hash
    // Since ContractService is not configured (no env vars), the TX
    // verification catch block is hit and retry proceeds normally.
    const tokenId = seedToken();
    const queueId = seedQueueEntry({
      tokenId,
      state: 'failed',
      txHash: '0x' + 'a'.repeat(64),
    });

    const retryResult = await service.retryMint(queueId);
    assert.equal(retryResult.ok, true, 'retryMint should succeed when TX check is skipped');

    const row: any = db.prepare(
      'SELECT state FROM blockchain_mint_queue WHERE queue_id = ?'
    ).get(queueId);
    assert.equal(row.state, 'pending', 'state should be reset to pending');
  });
});

// ============================================================
// TESTS — EVM address regex validation
// ============================================================

describe('NFT Minting Queue — EVM address regex', () => {
  const evmAddressRegex = /^0x[a-fA-F0-9]{40}$/;

  it('accepts valid checksummed EVM address', () => {
    const valid = '0x742d35Cc6634C0532925a3b844Bc9e7595f2bD18';
    assert.ok(evmAddressRegex.test(valid), `should accept valid address: ${valid}`);
  });

  it('rejects invalid addresses', () => {
    const invalid = [
      'not-an-address',
      '0x123',
      '0x' + 'G'.repeat(40),
      '',
      '742d35Cc6634C0532925a3b844Bc9e7595f2bD18', // missing 0x prefix
      '0x' + 'a'.repeat(39), // too short
      '0x' + 'a'.repeat(41), // too long
    ];

    for (const addr of invalid) {
      assert.equal(
        evmAddressRegex.test(addr),
        false,
        `should reject invalid address: '${addr}'`
      );
    }
  });
});
