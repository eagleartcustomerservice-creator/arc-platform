/**
 * Capture Prerequisites Service Tests (Sprint P11)
 *
 * Tests the capture prerequisite checker used by the certification pipeline.
 * Validates that only approved sessions with passing QC and uploaded files
 * qualify for certification.
 *
 * 10 tests across 2 describe blocks.
 */
import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  findCaptureSessionEligibleForCertification,
  assertCapturePrereqsForCertification
} from '../../dist-app/services/capturePrereqs.js';

// ============================================================
// HELPERS
// ============================================================

let db: any;

function seedPerson(personId?: string): string {
  const id = personId || `person-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
     VALUES (?, 'artist', ?, ?, ?, ?)`
  ).run(id, `Test ${id}`, `${id}@test.com`, now, now);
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
     VALUES (?, 'Test Asset', ?, ?, 'activated', 'active_circulation', ?, ?, ?)`
  ).run(id, creator, era, `hash-${id}`, now, now);
  return id;
}

function seedCaptureSession(
  masterId: string,
  status: string = 'approved',
  sessionId?: string
): string {
  const id = sessionId || `sess-${randomUUID().slice(0, 8)}`;
  const photographer = seedPerson();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO capture_sessions_v2
       (session_id, master_id, photographer_person_id, session_type, status, started_at, completed_at, created_at)
     VALUES (?, ?, ?, 'standard', ?, ?, ?, ?)`
  ).run(id, masterId, photographer, status, now, now, now);
  return id;
}

function seedQcCheckpoint(
  sessionId: string,
  passed: boolean = true,
  checkpointType: string = 'color_accuracy'
): string {
  const id = `qc-${randomUUID().slice(0, 8)}`;
  const inspector = seedPerson();
  db.prepare(
    `INSERT INTO qc_checkpoints
       (checkpoint_id, session_id, inspector_person_id, checkpoint_type, passed, score, created_at)
     VALUES (?, ?, ?, ?, ?, 95.0, datetime('now'))`
  ).run(id, sessionId, inspector, checkpointType, passed ? 1 : 0);
  return id;
}

function seedAssetFile(
  masterId: string,
  sessionId: string,
  fileRole: string = 'raw_source'
): string {
  const id = `file-${randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO asset_files
       (file_id, master_id, session_id, file_role, file_path, file_size_bytes,
        content_hash_sha256, is_deprecated, uploaded_at)
     VALUES (?, ?, ?, ?, '/tmp/test.tiff', 1024, ?, 0, datetime('now'))`
  ).run(id, masterId, sessionId, fileRole, `sha256-${id}`);
  return id;
}

// ============================================================
// TESTS
// ============================================================

before(() => {
  db = migrate();
});

describe('findCaptureSessionEligibleForCertification', () => {
  it('returns eligible session with approved status, passing QC, and files', () => {
    const masterId = seedMasterAsset();
    const sessionId = seedCaptureSession(masterId, 'approved');
    seedQcCheckpoint(sessionId, true, 'color_accuracy');
    seedQcCheckpoint(sessionId, true, 'sharpness');
    seedAssetFile(masterId, sessionId, 'raw_source');

    const result = findCaptureSessionEligibleForCertification(db, masterId);
    assert.ok(result, 'should return a result');
    assert.equal(result!.session_id, sessionId);
    assert.equal(result!.qc_total, 2);
    assert.equal(result!.qc_failed, 0);
    assert.equal(result!.file_count, 1);
  });

  it('returns null when no approved sessions exist', () => {
    const masterId = seedMasterAsset();
    seedCaptureSession(masterId, 'rejected');

    const result = findCaptureSessionEligibleForCertification(db, masterId);
    assert.equal(result, null);
  });

  it('skips sessions with zero QC checkpoints', () => {
    const masterId = seedMasterAsset();
    seedCaptureSession(masterId, 'approved');
    // No QC checkpoints seeded

    const result = findCaptureSessionEligibleForCertification(db, masterId);
    assert.equal(result, null);
  });

  it('skips sessions with failed QC checkpoints', () => {
    const masterId = seedMasterAsset();
    const sessionId = seedCaptureSession(masterId, 'approved');
    seedQcCheckpoint(sessionId, true, 'color_accuracy');
    seedQcCheckpoint(sessionId, false, 'sharpness'); // one failure
    seedAssetFile(masterId, sessionId);

    const result = findCaptureSessionEligibleForCertification(db, masterId);
    assert.equal(result, null);
  });

  it('skips sessions with no uploaded files', () => {
    const masterId = seedMasterAsset();
    const sessionId = seedCaptureSession(masterId, 'approved');
    seedQcCheckpoint(sessionId, true);
    // No files seeded

    const result = findCaptureSessionEligibleForCertification(db, masterId);
    assert.equal(result, null);
  });

  it('ignores deprecated files when counting', () => {
    const masterId = seedMasterAsset();
    const sessionId = seedCaptureSession(masterId, 'approved');
    seedQcCheckpoint(sessionId, true);
    const fileId = seedAssetFile(masterId, sessionId);
    // Deprecate the only file
    db.prepare(`UPDATE asset_files SET is_deprecated = 1 WHERE file_id = ?`).run(fileId);

    const result = findCaptureSessionEligibleForCertification(db, masterId);
    assert.equal(result, null);
  });
});

describe('assertCapturePrereqsForCertification', () => {
  it('returns prereqs when session is fully eligible', () => {
    const masterId = seedMasterAsset();
    const sessionId = seedCaptureSession(masterId, 'approved');
    seedQcCheckpoint(sessionId, true);
    seedAssetFile(masterId, sessionId);

    const result = assertCapturePrereqsForCertification(db, masterId);
    assert.equal(result.session_id, sessionId);
    assert.equal(result.qc_total, 1);
    assert.equal(result.qc_failed, 0);
    assert.ok(result.file_count >= 1);
  });

  it('throws CAPTURE_PREREQS_REQUIRED when no approved session exists', () => {
    const masterId = seedMasterAsset();
    // No sessions at all

    try {
      assertCapturePrereqsForCertification(db, masterId);
      assert.fail('should have thrown');
    } catch (err: any) {
      assert.equal(err.error, 'CAPTURE_PREREQS_REQUIRED');
      assert.equal(err.statusCode, 400);
      assert.ok(err.reason.includes('approved capture session'));
    }
  });

  it('throws when approved session has no QC checkpoints', () => {
    const masterId = seedMasterAsset();
    seedCaptureSession(masterId, 'approved');
    // No QC checkpoints

    try {
      assertCapturePrereqsForCertification(db, masterId);
      assert.fail('should have thrown');
    } catch (err: any) {
      assert.equal(err.error, 'CAPTURE_PREREQS_REQUIRED');
      assert.ok(err.reason.includes('QC checkpoint'));
    }
  });

  it('throws when approved session has failed QC', () => {
    const masterId = seedMasterAsset();
    const sessionId = seedCaptureSession(masterId, 'approved');
    seedQcCheckpoint(sessionId, false, 'exposure');
    seedAssetFile(masterId, sessionId);

    try {
      assertCapturePrereqsForCertification(db, masterId);
      assert.fail('should have thrown');
    } catch (err: any) {
      assert.equal(err.error, 'CAPTURE_PREREQS_REQUIRED');
      assert.ok(err.reason.includes('QC checkpoints to pass'));
    }
  });
});
