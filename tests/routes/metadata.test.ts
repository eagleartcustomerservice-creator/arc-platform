/**
 * Metadata Route Tests (Sprint P15)
 *
 * Tests the asset metadata and provenance routes:
 * - GET /ops/metadata/:master_id
 * - GET /ops/provenance/:master_id
 *
 * Uses direct DB seeding for metadata/provenance reads.
 * Mutation endpoints (POST) are tested via inject with actor + caps.
 *
 * 10 tests across 3 describe blocks.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import metadataRoutes from '../../dist-app/routes/metadata.js';

// ============================================================
// HELPERS
// ============================================================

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

function seedMasterAsset(masterId?: string): string {
  const id = masterId || `master-${randomUUID().slice(0, 8)}`;
  const personId = seedPerson();
  const eraId = seedEra();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'activated', 'active_circulation', ?, ?, ?)`
  ).run(id, `Test Asset ${id}`, personId, eraId, randomUUID(), now, now);
  return id;
}

function seedMetadata(masterId: string, opts?: {
  key?: string; value?: string; metadataType?: string; valueType?: string;
}): string {
  const metadataId = randomUUID();
  db.prepare(`
    INSERT INTO asset_metadata (metadata_id, master_id, metadata_type, key, value, value_type, source, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(
    metadataId, masterId,
    opts?.metadataType || 'descriptive',
    opts?.key || 'title',
    opts?.value || 'Test Artwork',
    opts?.valueType || 'string',
    'test-source'
  );
  return metadataId;
}

function seedProvenanceEvent(masterId: string, opts?: {
  eventType?: string; eventDate?: string; location?: string; recordedBy?: string;
}): string {
  const eventId = randomUUID();
  const recordedBy = opts?.recordedBy || seedPerson();
  db.prepare(`
    INSERT INTO provenance_events (event_id, master_id, event_type, event_date, location, recorded_at, recorded_by)
    VALUES (?, ?, ?, ?, ?, datetime('now'), ?)
  `).run(
    eventId, masterId,
    opts?.eventType || 'creation',
    opts?.eventDate || '2024-06-15T00:00:00Z',
    opts?.location || 'New York Studio',
    recordedBy
  );
  return eventId;
}

// ============================================================
// SETUP
// ============================================================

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
      caps: ['cap:ops.metadata.create', 'cap:ops.arc_meta.create', 'cap:ops.provenance.create'],
      ip_ref: '127.0.0.1',
      device_ref: 'test-agent',
    };
  });

  await app.register(metadataRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

// ============================================================
// TESTS — Metadata read
// ============================================================

describe('GET /ops/metadata/:master_id', () => {
  it('returns metadata for a master asset', async () => {
    const masterId = seedMasterAsset();
    seedMetadata(masterId, { key: 'title', value: 'Sunset Over Mountains' });
    seedMetadata(masterId, { key: 'medium', value: 'Photography', metadataType: 'technical' });

    const res = await app.inject({
      method: 'GET',
      url: `/ops/metadata/${masterId}`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data.length >= 2);
  });

  it('filters by metadata_type query param', async () => {
    const masterId = seedMasterAsset();
    seedMetadata(masterId, { key: 'title', metadataType: 'descriptive' });
    seedMetadata(masterId, { key: 'resolution', metadataType: 'technical' });

    const res = await app.inject({
      method: 'GET',
      url: `/ops/metadata/${masterId}?metadata_type=technical`,
    });

    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.every((m: any) => m.metadata_type === 'technical'));
  });

  it('returns empty array for master with no metadata', async () => {
    const masterId = seedMasterAsset();

    const res = await app.inject({
      method: 'GET',
      url: `/ops/metadata/${masterId}`,
    });

    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.length, 0);
  });

  it('parses JSON value_type correctly', async () => {
    const masterId = seedMasterAsset();
    seedMetadata(masterId, {
      key: 'tags',
      value: '["landscape","sunset"]',
      valueType: 'json',
    });

    const res = await app.inject({
      method: 'GET',
      url: `/ops/metadata/${masterId}`,
    });

    const body = res.json();
    const tagsMeta = body.data.find((m: any) => m.key === 'tags');
    assert.ok(tagsMeta);
    assert.ok(Array.isArray(tagsMeta.value));
    assert.deepEqual(tagsMeta.value, ['landscape', 'sunset']);
  });
});

// ============================================================
// TESTS — Provenance read
// ============================================================

describe('GET /ops/provenance/:master_id', () => {
  it('returns provenance chain for a master asset', async () => {
    const masterId = seedMasterAsset();
    seedProvenanceEvent(masterId, { eventType: 'creation', eventDate: '2024-01-01T00:00:00Z' });
    seedProvenanceEvent(masterId, { eventType: 'exhibition', eventDate: '2024-06-01T00:00:00Z' });

    const res = await app.inject({
      method: 'GET',
      url: `/ops/provenance/${masterId}`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data.length >= 2);
    // Should be sorted by event_date ASC
    assert.ok(body.data[0].event_date <= body.data[1].event_date);
  });

  it('returns empty array for master with no provenance', async () => {
    const masterId = seedMasterAsset();

    const res = await app.inject({
      method: 'GET',
      url: `/ops/provenance/${masterId}`,
    });

    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.length, 0);
  });

  it('parses parties_involved JSON back to array', async () => {
    const masterId = seedMasterAsset();
    const eventId = randomUUID();
    const recorder = seedPerson();
    db.prepare(`
      INSERT INTO provenance_events (event_id, master_id, event_type, event_date, parties_involved, recorded_at, recorded_by)
      VALUES (?, ?, 'sale', '2024-03-01T00:00:00Z', ?, datetime('now'), ?)
    `).run(eventId, masterId, JSON.stringify(['Alice', 'Bob']), recorder);

    const res = await app.inject({
      method: 'GET',
      url: `/ops/provenance/${masterId}`,
    });

    const body = res.json();
    const saleEvent = body.data.find((e: any) => e.event_id === eventId);
    assert.ok(saleEvent);
    assert.deepEqual(saleEvent.parties_involved, ['Alice', 'Bob']);
  });
});

// ============================================================
// TESTS — Metadata write (via mutation gate)
// ============================================================

describe('POST /ops/metadata/:master_id — create metadata', () => {
  it('creates metadata entry for existing master asset', async () => {
    const masterId = seedMasterAsset();

    const res = await app.inject({
      method: 'POST',
      url: `/ops/metadata/${masterId}`,
      payload: {
        metadata_type: 'descriptive',
        key: 'description',
        value: 'A beautiful landscape photo',
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.metadata_id);
    assert.equal(body.data.key, 'description');
  });

  it('rejects metadata for non-existent master asset', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/metadata/nonexistent-master',
      payload: {
        metadata_type: 'descriptive',
        key: 'title',
        value: 'Test',
      },
    });

    assert.equal(res.statusCode, 404);
  });
});
