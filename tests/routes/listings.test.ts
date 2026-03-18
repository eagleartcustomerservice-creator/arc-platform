/**
 * Listings Route Tests (Sprint P15)
 *
 * Tests the token marketplace listing routes:
 * - POST /ops/listings (create listing)
 * - POST /ops/listings/:listing_id/cancel (cancel listing)
 *
 * 10 tests across 2 describe blocks.
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import listingsRoutes from '../../dist-app/routes/listings.js';

// ============================================================
// HELPERS
// ============================================================

let app: FastifyInstance;
let db: any;

const ACTOR_ID = `person-${randomUUID().slice(0, 8)}`;
const OTHER_PERSON = `person-${randomUUID().slice(0, 8)}`;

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

function seedMasterAsset(creatorId?: string): string {
  const masterId = `master-${randomUUID().slice(0, 8)}`;
  const creator = creatorId || ACTOR_ID;
  seedPerson(creator);
  const eraId = seedEra();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'activated', 'active_circulation', ?, ?, ?)`
  ).run(masterId, `Test Asset ${masterId}`, creator, eraId, randomUUID(), now, now);
  return masterId;
}

function seedToken(opts?: { tokenId?: string; masterId?: string; ownerId?: string; status?: string; priceUsd?: number }): string {
  const tokenId = opts?.tokenId || `token-${randomUUID().slice(0, 8)}`;
  const masterId = opts?.masterId || seedMasterAsset(opts?.ownerId || ACTOR_ID);
  const owner = opts?.ownerId || ACTOR_ID;
  seedPerson(owner);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO tokens (token_id, master_id, edition_type, edition_number, edition_size, status, owner_person_id, price_usd, created_at, updated_at)
     VALUES (?, ?, 'limited', 1, 10, ?, ?, ?, ?, ?)`
  ).run(tokenId, masterId, opts?.status || 'minted', owner, opts?.priceUsd ?? 100, now, now);
  return tokenId;
}

// ============================================================
// SETUP
// ============================================================

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  app = Fastify({ logger: false });
  (app as any).decorate('db', db);

  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: ACTOR_ID,
      roles: ['admin'],
      caps: ['cap:ops.listings.admin'],
      ip_ref: '127.0.0.1',
      device_ref: 'test-agent',
    };
  });

  await app.register(listingsRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

// ============================================================
// TESTS — Create listing
// ============================================================

describe('POST /ops/listings — create listing', () => {
  it('creates a listing for a minted token', async () => {
    const tokenId = seedToken();

    const res = await app.inject({
      method: 'POST',
      url: '/ops/listings',
      payload: { token_id: tokenId, price_usd: 250 },
    });

    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.token_id, tokenId);
    assert.equal(body.data.price_usd, 250);
    assert.equal(body.data.status, 'active');
    assert.equal(body.data.listing_type, 'fixed_price');
  });

  it('records a price_history entry on listing creation', async () => {
    const tokenId = seedToken();

    await app.inject({
      method: 'POST',
      url: '/ops/listings',
      payload: { token_id: tokenId, price_usd: 300 },
    });

    const history: any[] = db.prepare(
      'SELECT * FROM token_price_history WHERE token_id = ? ORDER BY recorded_at DESC'
    ).all(tokenId);
    assert.ok(history.length >= 1);
    assert.equal(history[0].event_type, 'listed');
    assert.equal(history[0].price_usd, 300);
  });

  it('rejects listing for non-existent token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/listings',
      payload: { token_id: 'no-such-token', price_usd: 100 },
    });

    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
  });

  it('rejects listing for token not in minted status', async () => {
    const tokenId = seedToken({ status: 'sold' });

    const res = await app.inject({
      method: 'POST',
      url: '/ops/listings',
      payload: { token_id: tokenId, price_usd: 100 },
    });

    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.ok(body.reason.includes('must be minted'));
  });

  it('rejects duplicate active listing for same token', async () => {
    const tokenId = seedToken();

    // First listing succeeds
    const first = await app.inject({
      method: 'POST',
      url: '/ops/listings',
      payload: { token_id: tokenId, price_usd: 150 },
    });
    assert.equal(first.statusCode, 201);

    // Second listing conflicts
    const second = await app.inject({
      method: 'POST',
      url: '/ops/listings',
      payload: { token_id: tokenId, price_usd: 200 },
    });
    assert.equal(second.statusCode, 409);
  });

  it('rejects listing with invalid schema (missing price_usd)', async () => {
    const tokenId = seedToken();

    const res = await app.inject({
      method: 'POST',
      url: '/ops/listings',
      payload: { token_id: tokenId },
    });

    assert.equal(res.statusCode, 400);
  });

  it('accepts listing_type and expires_at', async () => {
    const tokenId = seedToken();
    const expires = new Date(Date.now() + 86400000).toISOString();

    const res = await app.inject({
      method: 'POST',
      url: '/ops/listings',
      payload: { token_id: tokenId, price_usd: 500, listing_type: 'auction', expires_at: expires },
    });

    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.data.listing_type, 'auction');
    assert.ok(body.data.expires_at);
  });
});

// ============================================================
// TESTS — Cancel listing
// ============================================================

describe('POST /ops/listings/:listing_id/cancel', () => {
  it('cancels an active listing', async () => {
    const tokenId = seedToken();

    const createRes = await app.inject({
      method: 'POST',
      url: '/ops/listings',
      payload: { token_id: tokenId, price_usd: 200 },
    });
    const listingId = createRes.json().data.listing_id;

    const cancelRes = await app.inject({
      method: 'POST',
      url: `/ops/listings/${listingId}/cancel`,
      payload: {},
    });

    assert.equal(cancelRes.statusCode, 200);
    const body = cancelRes.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.status, 'cancelled');
  });

  it('rejects cancellation of non-existent listing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/listings/nonexistent-id/cancel',
      payload: {},
    });

    assert.equal(res.statusCode, 404);
  });

  it('rejects cancellation of already cancelled listing', async () => {
    const tokenId = seedToken();

    const createRes = await app.inject({
      method: 'POST',
      url: '/ops/listings',
      payload: { token_id: tokenId, price_usd: 200 },
    });
    const listingId = createRes.json().data.listing_id;

    // Cancel once
    await app.inject({
      method: 'POST',
      url: `/ops/listings/${listingId}/cancel`,
      payload: {},
    });

    // Cancel again — conflict
    const second = await app.inject({
      method: 'POST',
      url: `/ops/listings/${listingId}/cancel`,
      payload: {},
    });
    assert.equal(second.statusCode, 409);
  });
});
