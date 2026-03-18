/**
 * Blockchain Route Tests (Sprint P15)
 *
 * Tests the blockchain minting routes:
 * - GET /blockchain/status/:token_id
 * - POST /blockchain/mint/:token_id
 * - POST /blockchain/retry/:queue_id
 * - GET /blockchain/config
 * - GET /blockchain/queue/stats
 *
 * All tests run with blockchain DISABLED (no real chain), testing guard paths
 * and DB-backed queue stats.
 *
 * 8 tests across 3 describe blocks.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import blockchainRoutes from '../../dist-app/routes/blockchain.js';

// ============================================================
// HELPERS
// ============================================================

let app: FastifyInstance;
let db: any;

function seedPerson(personId: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, full_name, identity_type, created_at, updated_at)
     VALUES (?, 'Test Person', 'artist', ?, ?)`
  ).run(personId, now, now);
}

function seedEra(eraId?: string): string {
  const id = eraId || `era-${randomUUID().slice(0, 8)}`;
  db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES (?, 'active')`).run(id);
  return id;
}

function seedMasterAsset(): string {
  const masterId = `master-${randomUUID().slice(0, 8)}`;
  const personId = `person-${randomUUID().slice(0, 8)}`;
  seedPerson(personId);
  const eraId = seedEra();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'activated', 'active_circulation', ?, ?, ?)`
  ).run(masterId, `Test Asset ${masterId}`, personId, eraId, randomUUID(), now, now);
  return masterId;
}

function seedToken(opts?: { tokenId?: string; status?: string }): string {
  const tokenId = opts?.tokenId || `token-${randomUUID().slice(0, 8)}`;
  const masterId = seedMasterAsset();
  const personId = `person-${randomUUID().slice(0, 8)}`;
  seedPerson(personId);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO tokens (token_id, master_id, edition_type, edition_number, edition_size, status, owner_person_id, created_at, updated_at)
     VALUES (?, ?, 'limited', 1, 10, ?, ?, ?, ?)`
  ).run(tokenId, masterId, opts?.status || 'minted', personId, now, now);
  return tokenId;
}

function seedMintQueueEntry(opts?: { queueId?: string; tokenId?: string; state?: string }): string {
  const queueId = opts?.queueId || `queue-${randomUUID().slice(0, 8)}`;
  const tokenId = opts?.tokenId || seedToken();
  db.prepare(
    `INSERT INTO blockchain_mint_queue (queue_id, token_id, priority, state, attempts, created_at, updated_at)
     VALUES (?, ?, 5, ?, 0, datetime('now'), datetime('now'))`
  ).run(queueId, tokenId, opts?.state || 'pending');
  return queueId;
}

// ============================================================
// SETUP
// ============================================================

before(async () => {
  process.env.NODE_ENV = 'test';
  // Ensure blockchain is disabled so we test guard paths
  delete process.env.BLOCKCHAIN_ENABLED;
  delete process.env.NFT_CONTRACT_ADDRESS;

  db = migrate();
  app = Fastify({ logger: false });
  (app as any).decorate('db', db);

  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: 'test-admin',
      roles: ['admin'],
      caps: ['cap:ops.blockchain.admin'],
      ip_ref: '127.0.0.1',
      device_ref: 'test-agent',
    };
  });

  await app.register(blockchainRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

// ============================================================
// TESTS — Status endpoint
// ============================================================

describe('GET /blockchain/status/:token_id', () => {
  it('returns disabled message when blockchain is not configured', async () => {
    const tokenId = seedToken();
    const res = await app.inject({
      method: 'GET',
      url: `/blockchain/status/${tokenId}`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.enabled, false);
  });
});

// ============================================================
// TESTS — Mint endpoint
// ============================================================

describe('POST /blockchain/mint/:token_id', () => {
  it('returns 400 when blockchain is disabled', async () => {
    const tokenId = seedToken();
    const res = await app.inject({
      method: 'POST',
      url: `/blockchain/mint/${tokenId}`,
      payload: {},
    });

    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'BLOCKCHAIN_DISABLED');
  });
});

// ============================================================
// TESTS — Config & Queue stats
// ============================================================

describe('Blockchain config & queue stats', () => {
  it('GET /blockchain/config returns ok with config map', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/blockchain/config',
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok('data' in body);
  });

  it('GET /blockchain/queue/stats returns stats by state', async () => {
    // Seed some queue entries
    seedMintQueueEntry({ state: 'pending' });
    seedMintQueueEntry({ state: 'pending' });
    seedMintQueueEntry({ state: 'completed' });

    const res = await app.inject({
      method: 'GET',
      url: '/blockchain/queue/stats',
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.by_state));
    assert.ok(typeof body.data.ready_to_process === 'number');
  });

  it('GET /blockchain/queue/stats counts pending items correctly', async () => {
    // Count existing pending entries
    const beforeCount: any = db.prepare(
      "SELECT COUNT(*) as cnt FROM blockchain_mint_queue WHERE state = 'pending'"
    ).get();

    const res = await app.inject({
      method: 'GET',
      url: '/blockchain/queue/stats',
    });

    const body = res.json();
    const pendingStat = body.data.by_state.find((s: any) => s.state === 'pending');
    if (pendingStat) {
      assert.equal(pendingStat.count, beforeCount.cnt);
    }
    assert.ok(body.data.ready_to_process >= 0);
  });

  it('GET /blockchain/config does not expose sensitive values as undefined', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/blockchain/config',
    });

    const body = res.json();
    const data = body.data;
    // Every value should be defined (not undefined)
    for (const key of Object.keys(data)) {
      assert.ok(data[key] !== undefined, `config key ${key} should not be undefined`);
    }
  });

  it('POST /blockchain/retry/:queue_id returns error when blockchain disabled', async () => {
    const queueId = seedMintQueueEntry({ state: 'failed' });

    const res = await app.inject({
      method: 'POST',
      url: `/blockchain/retry/${queueId}`,
      payload: {},
    });

    // When blockchain is disabled, BlockchainService.retryMint returns an error result
    const body = res.json();
    assert.equal(body.ok, false);
  });
});
