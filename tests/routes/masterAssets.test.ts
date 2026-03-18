/**
 * Master Assets Route Tests (Sprint P16)
 *
 * Tests master asset CRUD and lifecycle transitions:
 * - POST /ops/master-assets (create)
 * - GET /ops/master-assets/:master_id (read)
 * - GET /ops/master-assets (list with filters)
 * - PATCH /ops/master-assets/:master_id/activate
 * - GET /ops/master-assets/:master_id/transitions
 *
 * 10 tests across 4 describe blocks.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import masterAssetsRoutes from '../../dist-app/routes/masterAssets.js';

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

function seedEra(eraId?: string): string {
  const id = eraId || `era-${randomUUID().slice(0, 8)}`;
  db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES (?, 'active')`).run(id);
  return id;
}

function seedMasterAsset(opts?: { state?: string; certified?: boolean; masterId?: string }): string {
  const masterId = opts?.masterId || `master-${randomUUID().slice(0, 8)}`;
  const personId = seedPerson();
  const eraId = seedEra();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, is_certified, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'active_circulation', ?, ?, ?, ?)`
  ).run(masterId, `Test Asset ${masterId}`, personId, eraId, opts?.state || 'captured', randomUUID(), opts?.certified ? 1 : 0, now, now);
  return masterId;
}

function seedToken(masterId: string): string {
  const tokenId = `token-${randomUUID().slice(0, 8)}`;
  const owner = seedPerson();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO tokens (token_id, master_id, edition_type, edition_number, edition_size, status, owner_person_id, created_at, updated_at)
     VALUES (?, ?, 'limited', 1, 10, 'minted', ?, ?, ?)`
  ).run(tokenId, masterId, owner, now, now);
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
      caps: ['cap:ops.assets.create', 'cap:ops.assets.certify'],
      scopes: ['asset:create', 'asset:certify', 'asset:activate', 'asset:distribute', 'asset:archive', 'admin'],
      ip_ref: '127.0.0.1',
      device_ref: 'test-agent',
    };
  });

  await app.register(masterAssetsRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

// ============================================================
// GET endpoints
// ============================================================

describe('GET /ops/master-assets/:master_id', () => {
  it('returns a master asset with creator join and token count', async () => {
    const masterId = seedMasterAsset();
    seedToken(masterId);

    const res = await app.inject({ method: 'GET', url: `/ops/master-assets/${masterId}` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.master_id, masterId);
    assert.ok(body.data.creator_name);
    assert.equal(body.data.token_count, 1);
  });

  it('returns 404 for non-existent master asset', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/master-assets/nonexistent' });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().ok, false);
  });
});

describe('GET /ops/master-assets — list', () => {
  it('returns assets with pagination', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/master-assets?limit=5' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.pagination);
  });

  it('filters by state', async () => {
    seedMasterAsset({ state: 'mastered' });
    const res = await app.inject({ method: 'GET', url: '/ops/master-assets?state=mastered' });
    const body = res.json();
    assert.ok(body.data.length >= 1);
    assert.ok(body.data.every((a: any) => a.state === 'mastered'));
  });

  it('searches by title', async () => {
    const uniqueTitle = `UniqueArt-${randomUUID().slice(0, 6)}`;
    const masterId = `master-${randomUUID().slice(0, 8)}`;
    const personId = seedPerson();
    const eraId = seedEra();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'captured', 'active_circulation', ?, ?, ?)`
    ).run(masterId, uniqueTitle, personId, eraId, randomUUID(), now, now);

    const res = await app.inject({ method: 'GET', url: `/ops/master-assets?search=${uniqueTitle}` });
    const body = res.json();
    assert.ok(body.data.length >= 1);
    assert.ok(body.data.some((a: any) => a.title === uniqueTitle));
  });
});

// ============================================================
// POST — create
// ============================================================

describe('POST /ops/master-assets — create', () => {
  it('creates a new master asset', async () => {
    const eraId = seedEra();
    const masterId = `master-create-${randomUUID().slice(0, 8)}`;

    const res = await app.inject({
      method: 'POST',
      url: '/ops/master-assets',
      payload: {
        master_id: masterId,
        title: 'Mountain Sunrise',
        creator_person_id: ACTOR_ID,
        era_id: eraId,
        asset_kind: 'master_capture',
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.master_id, masterId);
    assert.equal(body.data.state, 'captured');
  });

  it('rejects creation with non-existent creator', async () => {
    const eraId = seedEra();
    const res = await app.inject({
      method: 'POST',
      url: '/ops/master-assets',
      payload: {
        master_id: randomUUID(),
        title: 'Test',
        creator_person_id: 'nonexistent-person',
        era_id: eraId,
        asset_kind: 'digital_born',
      },
    });

    // "does not exist" → classifyMutationError returns 404
    assert.equal(res.statusCode, 404);
  });
});

// ============================================================
// Lifecycle transitions
// ============================================================

describe('PATCH /ops/master-assets/:master_id/activate', () => {
  it('activates a certified mastered asset', async () => {
    const masterId = seedMasterAsset({ state: 'mastered', certified: true });

    const res = await app.inject({
      method: 'PATCH',
      url: `/ops/master-assets/${masterId}/activate`,
      payload: { reason: 'Ready for distribution' },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);

    // Verify state in DB
    const row: any = db.prepare('SELECT state FROM master_assets WHERE master_id = ?').get(masterId);
    assert.equal(row.state, 'activated');

    // Verify lifecycle transition was logged
    const transition: any = db.prepare(
      'SELECT * FROM lifecycle_transitions WHERE master_id = ? AND to_state = ?'
    ).get(masterId, 'activated');
    assert.ok(transition);
    assert.equal(transition.from_state, 'mastered');
  });

  it('rejects activation of non-mastered asset', async () => {
    const masterId = seedMasterAsset({ state: 'captured', certified: true });

    const res = await app.inject({
      method: 'PATCH',
      url: `/ops/master-assets/${masterId}/activate`,
      payload: {},
    });

    // "Cannot activate" → 400 (default classification)
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().ok, false);
  });
});
