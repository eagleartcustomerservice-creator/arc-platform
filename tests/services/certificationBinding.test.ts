import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';
import CertificationService from '../../dist-app/services/certification.js';

function createMigratedDb(): Database.Database {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');

  const migrationsDir = path.join(process.cwd(), 'db', 'migrations');
  const files = fs.readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    db.exec(sql);
  }

  return db;
}

describe('CertificationService bindings', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = createMigratedDb();
  });

  afterEach(() => {
    db.close();
  });

  it('binds certificate to digest, capture session, calibration context, and exposes provenance chain', async () => {
    const creatorId = `creator-${randomUUID()}`;
    const technicianId = `tech-${randomUUID()}`;
    const masterId = `master-${randomUUID()}`;
    const sessionId = `session-${randomUUID()}`;

    const digest = 'b'.repeat(64);
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO people (
        person_id, identity_type, full_name, email, verified, tier, created_at, updated_at
      ) VALUES (?, 'artist', 'Creator One', 'creator@example.org', 1, 'established', ?, ?)
    `).run(creatorId, now, now);

    db.prepare(`
      INSERT INTO people (
        person_id, identity_type, full_name, email, verified, tier, created_at, updated_at
      ) VALUES (?, 'lab_technician', 'Tech One', 'tech@example.org', 1, 'established', ?, ?)
    `).run(technicianId, now, now);

    db.prepare(`
      INSERT INTO master_assets (
        master_id, title, creator_person_id, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at, asset_digest, asset_kind, is_certified
      ) VALUES (?, ?, ?, 'era1', 'captured', 'active_circulation', ?, ?, ?, ?, 'master_capture', 0)
    `).run(masterId, 'Signal Landscape', creatorId, digest, now, now, digest);

    db.prepare(`
      INSERT INTO capture_sessions_v2 (
        session_id, master_id, photographer_person_id, session_type,
        equipment_manifest, color_calibration_id, raw_file_count, processed_file_count,
        status, started_at, completed_at, notes, created_at
      ) VALUES (?, ?, ?, 'museum_grade', ?, 'calib-001', 1, 1, 'approved', ?, ?, 'ready', ?)
    `).run(
      sessionId,
      masterId,
      technicianId,
      JSON.stringify({
        camera: 'Phase One XF',
        lens: '80mm',
        color_checker: 'X-Rite ColorChecker Classic',
        color_profile: 'Adobe RGB'
      }),
      now,
      now,
      now
    );

    db.prepare(`
      INSERT INTO qc_checkpoints (
        checkpoint_id, session_id, inspector_person_id, checkpoint_type,
        passed, score, notes, created_at
      ) VALUES (?, ?, ?, 'color_accuracy', 1, 96, 'pass', ?)
    `).run(`qc-${randomUUID()}`, sessionId, technicianId, now);

    db.prepare(`
      INSERT INTO asset_files (
        file_id, master_id, session_id, file_role, file_path,
        content_hash_sha256, content_hash_sha512, is_deprecated, uploaded_at
      ) VALUES (?, ?, ?, 'tiff_master', '/tmp/not-read.tiff', ?, ?, 0, ?)
    `).run(`asset-file-${randomUUID()}`, masterId, sessionId, digest, 'c'.repeat(128), now);

    db.prepare(`
      INSERT INTO provenance_events (
        event_id, master_id, event_type, event_date, location,
        parties_involved, documentation, recorded_at, recorded_by
      ) VALUES (?, ?, 'creation', ?, 'Studio', ?, 'Initial capture', ?, ?)
    `).run(`prov-${randomUUID()}`, masterId, now, JSON.stringify([creatorId]), now, creatorId);

    db.prepare(`
      INSERT INTO lifecycle_transitions (
        transition_id, master_id, from_state, to_state, actor_person_id,
        transition_reason, transition_metadata, created_at
      ) VALUES (?, ?, 'captured', 'mastered', ?, 'qc_pass', ?, ?)
    `).run(`lt-${randomUUID()}`, masterId, technicianId, JSON.stringify({ source: 'test' }), now);

    const service = new CertificationService(db, {
      info() {},
      warn() {},
      error() {}
    });

    const issued = await service.issueCertificate({
      masterId,
      captureData: {
        lightTemperature: 5200,
        colorProfile: 'Adobe RGB',
        cameraSystem: 'Phase One XF',
        lensSpec: '80mm f/2.8',
        polarizationApplied: true,
        dynamicRangeStops: 15,
        colorAccuracyDeltaE: 1.9,
        resolutionPPI: 600,
        sharpnessScore: 94,
        grainPreservationScore: 92
      },
      technicianPersonId: technicianId,
      printAuthorized: true,
      maxEditionSize: 50,
      commercialLicenseEligible: true
    });

    assert.strictEqual(issued.binding.assetDigestSha256, digest);
    assert.strictEqual(issued.binding.digestSource, 'master_asset_asset_digest');
    assert.strictEqual(issued.binding.captureSessionId, sessionId);
    assert.ok(issued.binding.certificatePayloadHash.length === 64);

    const row: any = db.prepare(`
      SELECT *
      FROM optical_certifications
      WHERE certificate_id = ?
    `).get(issued.certificateId);

    assert.strictEqual(row.asset_digest_sha256, digest);
    assert.strictEqual(row.capture_session_id, sessionId);
    assert.ok(typeof row.capture_session_snapshot_json === 'string' && row.capture_session_snapshot_json.length > 0);
    assert.ok(typeof row.calibration_context_json === 'string' && row.calibration_context_json.length > 0);
    assert.ok(typeof row.qr_payload === 'string' && row.qr_payload.length > 0);

    const verification = service.verifyCertificate(issued.certificateNumber, 'api', '127.0.0.1');
    assert.ok(verification);
    assert.strictEqual(verification.valid, true);
    assert.strictEqual(verification.binding.asset_digest_sha256, digest);
    assert.strictEqual(verification.binding.capture_session_id, sessionId);
    assert.ok(Array.isArray(verification.provenance_chain.provenance_events));
    assert.ok(Array.isArray(verification.provenance_chain.lifecycle_transitions));
    assert.ok(Array.isArray(verification.provenance_chain.audit_events));
  });
});
