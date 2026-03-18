/**
 * ARC-META Service Tests (Sprint P12)
 *
 * Tests the ARC-META V1 document generation, storage, retrieval,
 * and verification pipeline. Requires the arc-meta-v1.json schema
 * file to be present on disk.
 *
 * 10 tests across 3 describe blocks.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { ARCMetaService } from '../../dist-app/services/arcMeta.js';

// ============================================================
// HELPERS
// ============================================================

let db: any;
let service: ARCMetaService;

function seedPerson(personId?: string): string {
  const id = personId || `person-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
     VALUES (?, 'artist', ?, ?, ?, ?)`
  ).run(id, `Artist ${id}`, `${id}@test.com`, now, now);
  return id;
}

function seedEra(eraId?: string): string {
  const id = eraId || `era-${randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT OR IGNORE INTO eras (era_id, status) VALUES (?, 'active')`
  ).run(id);
  return id;
}

function seedMasterAsset(masterId?: string, creatorId?: string): string {
  const id = masterId || `ma-${randomUUID().slice(0, 8)}`;
  const creator = creatorId || seedPerson();
  const era = seedEra();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO master_assets
       (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
     VALUES (?, 'Test Artwork', ?, ?, 'activated', 'active_circulation', ?, ?, ?)`
  ).run(id, creator, era, `hash-${id}`, now, now);
  return id;
}

function seedCaptureSession(masterId: string, status: string = 'approved'): string {
  const id = `sess-${randomUUID().slice(0, 8)}`;
  const photographer = seedPerson();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO capture_sessions_v2
       (session_id, master_id, photographer_person_id, session_type, status, started_at, completed_at, created_at)
     VALUES (?, ?, ?, 'standard', ?, ?, ?, ?)`
  ).run(id, masterId, photographer, status, now, now, now);
  return id;
}

function seedQcCheckpoint(sessionId: string, passed: boolean = true): string {
  const id = `qc-${randomUUID().slice(0, 8)}`;
  const inspector = seedPerson();
  db.prepare(
    `INSERT INTO qc_checkpoints
       (checkpoint_id, session_id, inspector_person_id, checkpoint_type, passed, score, created_at)
     VALUES (?, ?, ?, 'color_accuracy', ?, 95.0, datetime('now'))`
  ).run(id, sessionId, inspector, passed ? 1 : 0);
  return id;
}

function seedAssetFile(masterId: string, sessionId: string): string {
  const id = `file-${randomUUID().slice(0, 8)}`;
  const hash = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
  db.prepare(
    `INSERT INTO asset_files
       (file_id, master_id, session_id, file_role, file_path, file_size_bytes,
        content_hash_sha256, is_deprecated, uploaded_at)
     VALUES (?, ?, ?, 'tiff_master', '/tmp/test.tiff', 4096, ?, 0, datetime('now'))`
  ).run(id, masterId, sessionId, hash);
  return id;
}

/**
 * Creates a complete master asset with approved capture session,
 * passing QC, and uploaded file — ready for ARC-META generation.
 */
function seedFullAsset(masterId?: string): { masterId: string; sessionId: string; fileId: string } {
  const id = seedMasterAsset(masterId);
  const sessionId = seedCaptureSession(id, 'approved');
  seedQcCheckpoint(sessionId, true);
  const fileId = seedAssetFile(id, sessionId);
  return { masterId: id, sessionId, fileId };
}

// ============================================================
// TESTS
// ============================================================

before(() => {
  db = migrate();
  service = new ARCMetaService(db);
});

describe('generateARCMeta', () => {
  it('generates a valid ARC-META V1 document', async () => {
    const { masterId } = seedFullAsset();

    const doc = await service.generateARCMeta(masterId);

    assert.ok(doc.asset);
    assert.ok(doc.source);
    assert.ok(doc.transform);
    assert.ok(doc.payload);
    assert.ok(doc.integrity);
    assert.equal(doc.transform.engine, 'arc-core');
    assert.ok(doc.integrity.content_digest.startsWith('sha256:'));
    assert.ok(doc.payload.payload_digest.startsWith('sha256:'));
    assert.ok(doc.payload.schema_digest.startsWith('sha256:'));
  });

  it('includes asset_id and source details', async () => {
    const { masterId } = seedFullAsset();

    const doc = await service.generateARCMeta(masterId);

    assert.ok(doc.asset.asset_id);
    assert.ok(doc.source.source_ref.includes('capture_session:'));
    assert.ok(doc.source.source_digest.startsWith('sha256:'));
    assert.equal(doc.source.source_type, 'camera_capture');
  });

  it('populates facts with title and creator', async () => {
    const { masterId } = seedFullAsset();

    const doc = await service.generateARCMeta(masterId);

    assert.equal(doc.payload.facts.title, 'Test Artwork');
    assert.ok(doc.payload.facts.creator);
    assert.ok(doc.payload.facts.creator!.display_name);
  });

  it('throws NOT_FOUND for non-existent master', async () => {
    try {
      await service.generateARCMeta('nonexistent-master');
      assert.fail('should have thrown');
    } catch (err: any) {
      assert.equal(err.statusCode, 404);
      assert.equal(err.error, 'NOT_FOUND');
    }
  });

  it('throws META_PREREQS_REQUIRED without approved session', async () => {
    const masterId = seedMasterAsset();
    // No capture session

    try {
      await service.generateARCMeta(masterId);
      assert.fail('should have thrown');
    } catch (err: any) {
      assert.equal(err.statusCode, 400);
      assert.equal(err.error, 'META_PREREQS_REQUIRED');
    }
  });

  it('includes provenance chain when events exist', async () => {
    const { masterId } = seedFullAsset();

    // Add provenance events (event_date must be ISO datetime for schema validation)
    db.prepare(
      `INSERT INTO provenance_events (event_id, master_id, event_type, event_date, location, recorded_at)
       VALUES (?, ?, 'creation', '2024-01-01T00:00:00Z', 'Studio', datetime('now'))`
    ).run(`prov-${randomUUID().slice(0, 8)}`, masterId);
    db.prepare(
      `INSERT INTO provenance_events (event_id, master_id, event_type, event_date, location, recorded_at)
       VALUES (?, ?, 'exhibition', '2024-06-15T00:00:00Z', 'Gallery', datetime('now'))`
    ).run(`prov-${randomUUID().slice(0, 8)}`, masterId);

    const doc = await service.generateARCMeta(masterId);

    assert.ok(doc.source.chain_of_custody);
    assert.ok(doc.source.chain_of_custody!.length >= 2);
    assert.equal(doc.source.chain_of_custody![0].event_type, 'created');
  });
});

describe('storeARCMeta / getARCMeta', () => {
  it('stores and retrieves ARC-META document', async () => {
    const { masterId } = seedFullAsset();
    const doc = await service.generateARCMeta(masterId);

    const docId = await service.storeARCMeta(masterId, doc);
    assert.ok(docId);

    const retrieved = service.getARCMeta(masterId);
    assert.ok(retrieved);
    assert.deepStrictEqual(retrieved!.asset, doc.asset);
    assert.equal(retrieved!.integrity.content_digest, doc.integrity.content_digest);
  });

  it('getARCMeta returns null for unknown master', () => {
    const result = service.getARCMeta('no-such-master');
    assert.equal(result, null);
  });
});

describe('verifyARCMeta', () => {
  it('verifies a freshly generated document as valid', async () => {
    const { masterId } = seedFullAsset();
    const doc = await service.generateARCMeta(masterId);

    const result = service.verifyARCMeta(doc);
    assert.equal(result.valid, true);
    assert.equal(result.errors.length, 0);
  });

  it('detects tampered payload digest', async () => {
    const { masterId } = seedFullAsset();
    const doc = await service.generateARCMeta(masterId);

    // Tamper with payload digest
    doc.payload.payload_digest = 'sha256:0000000000000000000000000000000000000000000000000000000000000000';

    const result = service.verifyARCMeta(doc);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('Payload digest')));
  });
});
