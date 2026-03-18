/**
 * Archive Route Tests (Sprint P16)
 *
 * Tests the archive status and list routes:
 * - GET /ops/master-assets/:master_id/archive-status
 * - GET /ops/master-assets/archived
 *
 * NOTE: Skips fingerprint-calculate and archive-commit routes because
 * they require ObjectStorageService.fromEnv() (filesystem reads).
 *
 * 8 tests across 2 describe blocks.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID, createHash } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import archiveRoutes from '../../dist-app/routes/archive.js';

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

function seedMasterAsset(opts?: { certified?: boolean; state?: string }): string {
  const masterId = `master-${randomUUID().slice(0, 8)}`;
  const personId = seedPerson();
  const eraId = seedEra();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, is_certified, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'active_circulation', ?, ?, ?, ?)`
  ).run(masterId, `Test Asset ${masterId}`, personId, eraId, opts?.state || 'activated', randomUUID(), opts?.certified ? 1 : 0, now, now);
  return masterId;
}

function seedArchiveState(masterId: string, opts?: { archived?: boolean; fingerprint?: string }): void {
  const now = new Date().toISOString();
  const fp = opts?.fingerprint || createHash('sha256').update(masterId).digest('hex');
  db.prepare(`
    INSERT OR REPLACE INTO master_asset_archive_state (
      master_id, content_fingerprint, fingerprint_calculated_at,
      is_archived, archived_at, archive_notes, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(masterId, fp, now, opts?.archived ? 1 : 0, opts?.archived ? now : null, opts?.archived ? 'Test archive' : null, now);
}

before(async () => {
  process.env.NODE_ENV = 'test';
  // Set OBJECT_STORAGE_TYPE to local so ObjectStorageService.fromEnv() doesn't fail
  process.env.OBJECT_STORAGE_TYPE = 'local';
  process.env.OBJECT_STORAGE_BASE_PATH = '/tmp/arc-test-archive';

  db = migrate();
  seedPerson(ACTOR_ID);

  app = Fastify({ logger: false });
  (app as any).decorate('db', db);

  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: ACTOR_ID,
      roles: ['admin'],
      caps: ['cap:ops.archive.admin'],
      scopes: ['admin'],
      ip_ref: '127.0.0.1',
      device_ref: 'test-agent',
    };
  });

  await app.register(archiveRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

// ============================================================
// Archive status
// ============================================================

describe('GET /ops/master-assets/:master_id/archive-status', () => {
  it('returns archive status for asset with fingerprint', async () => {
    const masterId = seedMasterAsset({ certified: true });
    seedArchiveState(masterId, { archived: false });

    const res = await app.inject({
      method: 'GET',
      url: `/ops/master-assets/${masterId}/archive-status`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.master_id, masterId);
    assert.equal(body.data.is_certified, true);
    assert.equal(body.data.is_archived, false);
    assert.equal(body.data.has_fingerprint, true);
    assert.ok(body.data.content_fingerprint);
  });

  it('returns status for archived asset', async () => {
    const masterId = seedMasterAsset({ certified: true, state: 'archived' });
    seedArchiveState(masterId, { archived: true });

    const res = await app.inject({
      method: 'GET',
      url: `/ops/master-assets/${masterId}/archive-status`,
    });

    const body = res.json();
    assert.equal(body.data.is_archived, true);
    assert.equal(body.data.locked, true);
    assert.ok(body.data.archived_at);
  });

  it('returns status for asset without fingerprint', async () => {
    const masterId = seedMasterAsset({ certified: true });

    const res = await app.inject({
      method: 'GET',
      url: `/ops/master-assets/${masterId}/archive-status`,
    });

    const body = res.json();
    assert.equal(body.data.has_fingerprint, false);
    assert.equal(body.data.content_fingerprint, null);
  });

  it('returns 404 for non-existent master', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/master-assets/nonexistent/archive-status',
    });
    assert.equal(res.statusCode, 404);
  });

  it('includes provenance audit events', async () => {
    const masterId = seedMasterAsset({ certified: true });
    seedArchiveState(masterId, { archived: false });

    // Seed an audit event for this master
    const sigHash = createHash('sha256').update(randomUUID()).digest('hex');
    db.prepare(`
      INSERT INTO audit_events (event_id, timestamp, actor_person_id, action, object_type, object_id, reason_code, signature_hash)
      VALUES (?, datetime('now'), ?, 'update', 'master_asset', ?, 'TEST', ?)
    `).run(randomUUID(), ACTOR_ID, masterId, sigHash);

    const res = await app.inject({
      method: 'GET',
      url: `/ops/master-assets/${masterId}/archive-status`,
    });

    const body = res.json();
    assert.ok(Array.isArray(body.data.provenance_events));
    assert.ok(body.data.provenance_events.length >= 1);
  });
});

// ============================================================
// Archived list
// ============================================================

describe('GET /ops/master-assets/archived', () => {
  it('returns list of archived assets with pagination', async () => {
    const masterId = seedMasterAsset({ certified: true, state: 'archived' });
    seedArchiveState(masterId, { archived: true });

    const res = await app.inject({
      method: 'GET',
      url: '/ops/master-assets/archived',
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.archived_masters));
    assert.ok(body.data.pagination);
    assert.ok(body.data.archived_masters.length >= 1);
  });

  it('respects limit and offset', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/master-assets/archived?limit=1&offset=0',
    });

    const body = res.json();
    assert.ok(body.data.archived_masters.length <= 1);
    assert.equal(body.data.pagination.limit, 1);
  });

  it('returns empty list when no archived assets exist', async () => {
    // Create a fresh Fastify instance with empty DB to test zero-state
    const emptyDb = migrate();
    const emptyApp = Fastify({ logger: false });
    (emptyApp as any).decorate('db', emptyDb);
    emptyApp.decorateRequest('actor', undefined);
    emptyApp.addHook('preHandler', async (request) => {
      (request as any).actor = { actor_person_id: 'test', roles: ['admin'], caps: [], scopes: ['admin'], ip_ref: '127.0.0.1', device_ref: 'test' };
    });
    await emptyApp.register(archiveRoutes);
    await emptyApp.ready();

    const res = await emptyApp.inject({
      method: 'GET',
      url: '/ops/master-assets/archived',
    });

    const body = res.json();
    assert.equal(body.data.archived_masters.length, 0);
    assert.equal(body.data.pagination.total, 0);

    await emptyApp.close();
    emptyDb.close();
  });
});
