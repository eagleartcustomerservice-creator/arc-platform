import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

function applyMigrations(db: Database.Database, options?: { upTo?: string; only?: string[] }) {
  const migrationsDir = path.join(process.cwd(), 'db', 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const selected = options?.only
    ? files.filter((file) => options.only!.includes(file))
    : options?.upTo
      ? files.filter((file) => file <= options.upTo!)
      : files;

  for (const file of selected) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    db.exec(sql);
  }
}

describe('038 trust backfill migration', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    applyMigrations(db, { upTo: '037_print_network_cogs.sql' });
  });

  afterEach(() => {
    db.close();
  });

  it('backfills legacy media object-addressing and certification binding fields', () => {
    const now = new Date().toISOString();
    const creatorId = `creator-${randomUUID()}`;
    const techId = `tech-${randomUUID()}`;
    const masterId = `master-${randomUUID()}`;
    const mediaFileId = `media-${randomUUID()}`;
    const sessionId = `session-${randomUUID()}`;
    const certId = `cert-${randomUUID()}`;
    const digest = 'd'.repeat(64);

    db.prepare(`
      INSERT INTO people (person_id, identity_type, full_name, email, verified, tier, created_at, updated_at)
      VALUES (?, 'artist', 'Creator Backfill', 'creator-backfill@example.org', 1, 'established', ?, ?)
    `).run(creatorId, now, now);

    db.prepare(`
      INSERT INTO people (person_id, identity_type, full_name, email, verified, tier, created_at, updated_at)
      VALUES (?, 'lab_technician', 'Tech Backfill', 'tech-backfill@example.org', 1, 'established', ?, ?)
    `).run(techId, now, now);

    db.prepare(`
      INSERT INTO master_assets (
        master_id, title, creator_person_id, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at, asset_digest, asset_kind, is_certified
      ) VALUES (?, 'Backfill Piece', ?, 'era1', 'captured', 'active_circulation', ?, ?, ?, ?, 'master_capture', 1)
    `).run(masterId, creatorId, digest, now, now, digest);

    db.prepare(`
      INSERT INTO media_files (
        file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path, uploaded_at
      ) VALUES (?, 'legacy-master.tiff', 'legacy-master.tiff', 'image/tiff', 12345, '/tmp/legacy-master.tiff', ?)
    `).run(mediaFileId, now);

    db.prepare(`
      INSERT INTO master_asset_media (attachment_id, master_id, file_id, media_role, created_at)
      VALUES (?, ?, ?, 'primary', ?)
    `).run(`attach-${randomUUID()}`, masterId, mediaFileId, now);

    db.prepare(`
      INSERT INTO capture_sessions_v2 (
        session_id, master_id, photographer_person_id, session_type, status,
        started_at, completed_at, created_at, color_calibration_id
      ) VALUES (?, ?, ?, 'museum_grade', 'approved', ?, ?, ?, 'calib-backfill')
    `).run(sessionId, masterId, techId, now, now, now);

    db.prepare(`
      INSERT INTO optical_certifications (
        certificate_id, master_id, certificate_number, fidelity_score, precision_level,
        certification_date, certifying_technician_person_id, qr_code_hash, created_at
      ) VALUES (?, ?, 'EFA-OPC-2026-99999', 96, 5, ?, ?, 'abcd1234efgh5678ijkl9012mnop3456', ?)
    `).run(certId, masterId, now, techId, now);

    applyMigrations(db, { only: ['038_trust_backfill.sql'] });

    const media: any = db.prepare('SELECT * FROM media_files WHERE file_id = ?').get(mediaFileId);
    assert.equal(media.content_hash_sha256, digest);
    assert.equal(media.storage_provider, 'filesystem');
    assert.equal(media.bucket_name, 'local');
    assert.ok(typeof media.object_key === 'string' && media.object_key.startsWith('media/sha256/dd/dd/'));
    assert.ok(media.object_key.endsWith('.tiff'));

    const cert: any = db.prepare('SELECT * FROM optical_certifications WHERE certificate_id = ?').get(certId);
    assert.equal(cert.asset_digest_sha256, digest);
    assert.equal(cert.digest_source, 'master_asset_asset_digest');
    assert.equal(cert.capture_session_id, sessionId);
    assert.ok(typeof cert.capture_session_snapshot_json === 'string' && cert.capture_session_snapshot_json.length > 2);
    assert.ok(typeof cert.calibration_context_json === 'string' && cert.calibration_context_json.length > 2);
    assert.equal(
      cert.verification_url,
      '/public/verify-certificate?certificate_number=EFA-OPC-2026-99999'
    );
    assert.ok(typeof cert.qr_payload === 'string' && cert.qr_payload.includes('"certificate_number":"EFA-OPC-2026-99999"'));
  });
});
