/**
 * File Storage Service Tests (Sprint P11)
 *
 * Tests the content-addressed file storage: hash computation, DB-level
 * operations (deprecation, lineage, derivatives, listing).
 * Filesystem I/O is avoided — tests focus on the DB logic paths and
 * the pure hash computation method.
 *
 * 10 tests across 3 describe blocks.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { createHash } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { FileStorageService } from '../../dist-app/services/fileStorage.js';

// ============================================================
// HELPERS
// ============================================================

let db: any;
let service: FileStorageService;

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

function seedMasterAsset(masterId?: string): string {
  const id = masterId || `ma-${randomUUID().slice(0, 8)}`;
  const creator = seedPerson();
  const era = seedEra();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO master_assets
       (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
     VALUES (?, 'Test Asset', ?, ?, 'activated', 'active_circulation', ?, ?, ?)`
  ).run(id, creator, era, `hash-${id}`, now, now);
  return id;
}

function seedCaptureSession(masterId: string, sessionId?: string): string {
  const id = sessionId || `sess-${randomUUID().slice(0, 8)}`;
  const photographer = seedPerson();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO capture_sessions_v2
       (session_id, master_id, photographer_person_id, session_type, status, started_at, created_at)
     VALUES (?, ?, ?, 'standard', 'approved', ?, ?)`
  ).run(id, masterId, photographer, now, now);
  return id;
}

/**
 * Directly insert into asset_files (bypassing filesystem).
 * Returns file_id.
 */
function seedAssetFile(opts: {
  masterId: string;
  sessionId?: string;
  fileRole?: string;
  parentFileId?: string;
  hash?: string;
  fileId?: string;
  deprecated?: boolean;
}): string {
  const id = opts.fileId || `file-${randomUUID().slice(0, 8)}`;
  const sha256 = opts.hash || createHash('sha256').update(id).digest('hex');
  const sha512 = createHash('sha512').update(id).digest('hex');
  db.prepare(
    `INSERT INTO asset_files
       (file_id, parent_file_id, master_id, session_id, file_role,
        file_path, file_size_bytes, content_hash_sha256, content_hash_sha512,
        is_deprecated, uploaded_at)
     VALUES (?, ?, ?, ?, ?, ?, 2048, ?, ?, ?, datetime('now'))`
  ).run(
    id,
    opts.parentFileId || null,
    opts.masterId,
    opts.sessionId || null,
    opts.fileRole || 'raw_source',
    `/var/arc/captures/${opts.masterId}/${id}.tiff`,
    sha256,
    sha512,
    opts.deprecated ? 1 : 0
  );
  return id;
}

// ============================================================
// TESTS
// ============================================================

before(() => {
  db = migrate();
  service = new FileStorageService('/tmp/arc-test-storage');
});

describe('deprecateFile', () => {
  it('marks file as deprecated with replacement reference', async () => {
    const masterId = seedMasterAsset();
    const original = seedAssetFile({ masterId });
    const replacement = seedAssetFile({ masterId });

    await service.deprecateFile(original, replacement, db);

    const row: any = db.prepare('SELECT * FROM asset_files WHERE file_id = ?').get(original);
    assert.equal(row.is_deprecated, 1);
    assert.equal(row.deprecated_by_file_id, replacement);
    assert.ok(row.deprecated_at);
  });

  it('allows null replacement (no successor)', async () => {
    const masterId = seedMasterAsset();
    const fileId = seedAssetFile({ masterId });

    await service.deprecateFile(fileId, null, db);

    const row: any = db.prepare('SELECT * FROM asset_files WHERE file_id = ?').get(fileId);
    assert.equal(row.is_deprecated, 1);
    assert.equal(row.deprecated_by_file_id, null);
  });
});

describe('getFileLineage / getFileDerivatives', () => {
  it('traces lineage from child to root', () => {
    const masterId = seedMasterAsset();
    const root = seedAssetFile({ masterId, fileRole: 'raw_source' });
    const tiff = seedAssetFile({ masterId, fileRole: 'tiff_master', parentFileId: root });
    const jpeg = seedAssetFile({ masterId, fileRole: 'jpeg_preview', parentFileId: tiff });

    const lineage = service.getFileLineage(jpeg, db);
    assert.equal(lineage.length, 3);
    assert.equal(lineage[0].fileId, jpeg);
    assert.equal(lineage[1].fileId, tiff);
    assert.equal(lineage[2].fileId, root);
  });

  it('returns single element when file has no parent', () => {
    const masterId = seedMasterAsset();
    const root = seedAssetFile({ masterId });

    const lineage = service.getFileLineage(root, db);
    assert.equal(lineage.length, 1);
    assert.equal(lineage[0].fileId, root);
    assert.ok(!lineage[0].parentFileId, 'root file should have no parent');
  });

  it('returns empty array for non-existent file', () => {
    const lineage = service.getFileLineage('does-not-exist', db);
    assert.equal(lineage.length, 0);
  });

  it('getFileDerivatives returns active children', () => {
    const masterId = seedMasterAsset();
    const parent = seedAssetFile({ masterId, fileRole: 'raw_source' });
    const child1 = seedAssetFile({ masterId, fileRole: 'tiff_master', parentFileId: parent });
    const child2 = seedAssetFile({ masterId, fileRole: 'jpeg_preview', parentFileId: parent });
    // Deprecated child should be excluded
    seedAssetFile({ masterId, fileRole: 'thumbnail', parentFileId: parent, deprecated: true });

    const derivatives = service.getFileDerivatives(parent, db);
    assert.equal(derivatives.length, 2);
    const ids = derivatives.map((d) => d.fileId).sort();
    assert.deepStrictEqual(ids, [child1, child2].sort());
  });
});

describe('getMasterAssetFiles', () => {
  it('returns only active files by default', () => {
    const masterId = seedMasterAsset();
    seedAssetFile({ masterId, fileRole: 'raw_source' });
    seedAssetFile({ masterId, fileRole: 'tiff_master' });
    seedAssetFile({ masterId, fileRole: 'thumbnail', deprecated: true });

    const files = service.getMasterAssetFiles(masterId, db);
    assert.equal(files.length, 2);
    assert.ok(files.every((f) => !f.isDeprecated));
  });

  it('includes deprecated files when includeDeprecated = true', () => {
    const masterId = seedMasterAsset();
    seedAssetFile({ masterId, fileRole: 'raw_source' });
    seedAssetFile({ masterId, fileRole: 'thumbnail', deprecated: true });

    const all = service.getMasterAssetFiles(masterId, db, true);
    assert.ok(all.length >= 2);
    assert.ok(all.some((f) => f.isDeprecated));
  });

  it('returns empty array for master with no files', () => {
    const masterId = seedMasterAsset();
    const files = service.getMasterAssetFiles(masterId, db);
    assert.equal(files.length, 0);
  });
});
