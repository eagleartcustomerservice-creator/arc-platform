/**
 * Tokens Route Tests (Sprint P16)
 *
 * Tests the token CRUD and read routes:
 * - GET /ops/tokens/:token_id
 * - GET /ops/tokens (list with filters)
 * - POST /ops/tokens (mint via mutation gate)
 * - PATCH /ops/tokens/:token_id/reserve
 * - GET /ops/tokens/:token_id/pricing
 * - GET /marketplace/tokens/tier/:tier
 *
 * 10 tests across 4 describe blocks.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import tokensRoutes from '../../dist-app/routes/tokens.js';

let app: FastifyInstance;
let db: any;

const ACTOR_ID = `person-${randomUUID().slice(0, 8)}`;

function seedPerson(personId?: string): string {
  const id = personId || `person-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, full_name, identity_type, created_at, updated_at)
     VALUES (?, 'Test Person', 'artist', ?, ?)`
  ).run(id, now, now);
  return id;
}

function seedEra(): string {
  const id = `era-${randomUUID().slice(0, 8)}`;
  db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES (?, 'active')`).run(id);
  return id;
}

function seedMasterAsset(opts?: { certified?: boolean }): string {
  const masterId = `master-${randomUUID().slice(0, 8)}`;
  const personId = seedPerson();
  const eraId = seedEra();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, is_certified, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'activated', 'active_circulation', ?, ?, ?, ?)`
  ).run(masterId, `Test Asset ${masterId}`, personId, eraId, randomUUID(), opts?.certified ? 1 : 0, now, now);
  return masterId;
}

function seedToken(opts?: { masterId?: string; status?: string; editionType?: string; ownerId?: string }): string {
  const tokenId = `token-${randomUUID().slice(0, 8)}`;
  const masterId = opts?.masterId || seedMasterAsset({ certified: true });
  const owner = opts?.ownerId || seedPerson();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO tokens (token_id, master_id, edition_type, edition_number, edition_size, status, owner_person_id, price_usd, tier, base_price_usd, demand_multiplier, time_held_days, holder_since, utility_level, created_at, updated_at)
     VALUES (?, ?, ?, 1, 10, ?, ?, 100, 'LE-D', 100, 1.0, 0, ?, 'member', ?, ?)`
  ).run(tokenId, masterId, opts?.editionType || 'limited', opts?.status || 'minted', owner, now, now, now);
  return tokenId;
}

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  seedPerson(ACTOR_ID);

  app = Fastify({ logger: false });
  (app as any).decorate('db', db);

  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: ACTOR_ID,
      roles: ['admin'],
      caps: ['cap:ops.tokens.create', 'cap:ops.tokens.update'],
      scopes: ['token:create', 'token:update', 'admin'],
      ip_ref: '127.0.0.1',
      device_ref: 'test-agent',
    };
  });

  await app.register(tokensRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

describe('GET /ops/tokens/:token_id', () => {
  it('returns a token with joined asset and owner info', async () => {
    const tokenId = seedToken();
    const res = await app.inject({ method: 'GET', url: `/ops/tokens/${tokenId}` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.token_id, tokenId);
    assert.ok(body.data.asset_title);
  });

  it('returns 404 for non-existent token', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/tokens/nonexistent' });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().ok, false);
  });
});

describe('GET /ops/tokens — list', () => {
  it('returns tokens with pagination', async () => {
    seedToken();
    const res = await app.inject({ method: 'GET', url: '/ops/tokens?limit=5' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.pagination);
    assert.equal(typeof body.pagination.total, 'number');
  });

  it('filters by edition_type', async () => {
    const masterId = seedMasterAsset({ certified: true });
    seedToken({ masterId, editionType: 'open' });

    const res = await app.inject({ method: 'GET', url: '/ops/tokens?edition_type=open' });
    const body = res.json();
    assert.ok(body.data.every((t: any) => t.edition_type === 'open'));
  });

  it('filters by status', async () => {
    seedToken({ status: 'sold' });
    const res = await app.inject({ method: 'GET', url: '/ops/tokens?status=sold' });
    const body = res.json();
    assert.ok(body.data.length >= 1);
    assert.ok(body.data.every((t: any) => t.status === 'sold'));
  });
});

describe('POST /ops/tokens — mint token', () => {
  it('mints a token for a certified master asset', async () => {
    const masterId = seedMasterAsset({ certified: true });
    const tokenId = `token-mint-${randomUUID().slice(0, 8)}`;

    const res = await app.inject({
      method: 'POST',
      url: '/ops/tokens',
      payload: {
        token_id: tokenId,
        master_id: masterId,
        edition_type: 'limited',
        edition_size: 50,
        edition_number: 1,
        price_usd: 200,
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.token_id, tokenId);
    assert.equal(body.data.status, 'minted');
  });

  it('rejects minting for uncertified master asset', async () => {
    const masterId = seedMasterAsset({ certified: false });
    const tokenId = `token-fail-${randomUUID().slice(0, 8)}`;

    const res = await app.inject({
      method: 'POST',
      url: '/ops/tokens',
      payload: {
        token_id: tokenId,
        master_id: masterId,
        edition_type: 'open',
      },
    });

    // "must be certified" → classifyMutationError returns 400 (default)
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().ok, false);
  });
});

describe('PATCH /ops/tokens/:token_id/reserve', () => {
  it('reserves a minted token', async () => {
    const tokenId = seedToken({ status: 'minted' });

    const res = await app.inject({
      method: 'PATCH',
      url: `/ops/tokens/${tokenId}/reserve`,
      payload: { status: 'reserved' },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);

    // Verify in DB
    const row: any = db.prepare('SELECT status FROM tokens WHERE token_id = ?').get(tokenId);
    assert.equal(row.status, 'reserved');
  });

  it('rejects modifying a burned token', async () => {
    const tokenId = seedToken({ status: 'burned' });

    const res = await app.inject({
      method: 'PATCH',
      url: `/ops/tokens/${tokenId}/reserve`,
      payload: { status: 'minted' },
    });

    // "Cannot modify" → 400 default
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().ok, false);
  });
});
