/**
 * EvidenceService Tests
 *
 * Covers: createCaptureSession, getCaptureSession, createCalibrationBundle,
 * createQcReport, assembleEvidencePacket (full + partial), getStats,
 * deterministic hash stability.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { EvidenceService } from '../../dist-app/services/evidenceService.js';

// ── Fixtures ────────────────────────────────────────────────────────────────

const MASTER_ID = 'ev-master-1';
const PERSON_ID = 'ev-person-1';

describe('EvidenceService', () => {
  let db: any;
  let svc: EvidenceService;
  const now = new Date().toISOString();

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new EvidenceService(db);

    // Seed minimal data
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'EV User', ?, ?)`,
    ).run(PERSON_ID, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'EV Master', 'era-1', 'mastered', 'active_circulation', 'fp-ev-1', ?, ?)`,
    ).run(MASTER_ID, PERSON_ID, now, now);
  });

  // ── Capture Sessions ──────────────────────────────────────────────────────

  describe('createCaptureSession', () => {
    it('creates a capture session and returns a row with session_id', () => {
      const session = svc.createCaptureSession({ masterAssetId: MASTER_ID });
      assert.ok(typeof session.session_id === 'string' && session.session_id.length > 0);
      assert.equal(session.master_asset_id, MASTER_ID);
    });

    it('stores operator_id and capture_device_fingerprint when provided', () => {
      const session = svc.createCaptureSession({
        masterAssetId: MASTER_ID,
        operatorId: 'ev-op-1',
        captureDeviceFingerprint: 'Phase One IQ4 150MP',
        notes: 'Natural light, 12:00pm',
      });
      assert.equal(session.operator_id, 'ev-op-1');
      assert.equal(session.capture_device_fingerprint, 'Phase One IQ4 150MP');
      assert.equal(session.notes, 'Natural light, 12:00pm');
    });

    it('stores lighting_profile JSON correctly', () => {
      const profile = { type: 'natural', lux: 12000 };
      const session = svc.createCaptureSession({
        masterAssetId: MASTER_ID,
        lightingProfile: profile,
      });
      assert.ok(session.lighting_profile !== null);
      const parsed = JSON.parse(session.lighting_profile!);
      assert.equal(parsed.type, 'natural');
      assert.equal(parsed.lux, 12000);
    });
  });

  describe('getCaptureSession', () => {
    it('returns the session by ID', () => {
      const created = svc.createCaptureSession({ masterAssetId: MASTER_ID });
      const fetched = svc.getCaptureSession(created.session_id);
      assert.ok(fetched !== null);
      assert.equal(fetched!.session_id, created.session_id);
    });

    it('returns null for unknown session_id', () => {
      const result = svc.getCaptureSession('nonexistent-session-id');
      assert.equal(result, null);
    });
  });

  // ── Calibration Bundles ───────────────────────────────────────────────────

  describe('createCalibrationBundle', () => {
    let sessionId: string;

    before(() => {
      const s = svc.createCaptureSession({ masterAssetId: MASTER_ID, operatorId: 'ev-op-cal' });
      sessionId = s.session_id;
    });

    it('creates a calibration bundle and returns a row with bundle_id', () => {
      const bundle = svc.createCalibrationBundle({
        sessionId,
        iccProfileName: 'ProPhoto RGB',
        targetChartId: 'X-Rite ColorChecker',
      });
      assert.ok(typeof bundle.bundle_id === 'string' && bundle.bundle_id.length > 0);
      assert.equal(bundle.session_id, sessionId);
      assert.equal(bundle.icc_profile_name, 'ProPhoto RGB');
    });

    it('computes a non-empty calibration_hash (sha256 hex, 64 chars)', () => {
      const bundle = svc.createCalibrationBundle({ sessionId });
      assert.ok(typeof bundle.calibration_hash === 'string');
      assert.equal(bundle.calibration_hash.length, 64);
    });

    it('calibration_hash is deterministic for same inputs', () => {
      const opts = { sessionId, iccProfileName: 'sRGB', targetChartId: 'IT8-target', calibratedAt: '2025-01-01T00:00:00.000Z' };
      const b1 = svc.createCalibrationBundle(opts);
      const b2 = svc.createCalibrationBundle(opts);
      assert.equal(b1.calibration_hash, b2.calibration_hash);
    });
  });

  // ── QC Reports ────────────────────────────────────────────────────────────

  describe('createQcReport', () => {
    let sessionId: string;

    before(() => {
      const s = svc.createCaptureSession({ masterAssetId: MASTER_ID, operatorId: 'ev-op-qc' });
      sessionId = s.session_id;
    });

    it('creates a QC report with qc_result=pass', () => {
      const report = svc.createQcReport({
        sessionId,
        checklistJson: { focus: 'sharp', exposure: 'correct', color: 'accurate' },
        qcResult: 'pass',
      });
      assert.ok(typeof report.report_id === 'string' && report.report_id.length > 0);
      assert.equal(report.qc_result, 'pass');
    });

    it('creates a QC report with qc_result=fail', () => {
      const report = svc.createQcReport({
        sessionId,
        checklistJson: { focus: 'blurry' },
        qcResult: 'fail',
      });
      assert.equal(report.qc_result, 'fail');
    });

    it('creates a QC report with qc_result=conditional', () => {
      const report = svc.createQcReport({
        sessionId,
        checklistJson: { focus: 'acceptable', notes: 'Minor edge softness' },
        qcResult: 'conditional',
      });
      assert.equal(report.qc_result, 'conditional');
    });

    it('stores checklist_json as valid JSON string', () => {
      const checklist = { a: 1, b: 'two' };
      const report = svc.createQcReport({ sessionId, checklistJson: checklist, qcResult: 'pass' });
      const parsed = JSON.parse(report.checklist_json);
      assert.equal(parsed.a, 1);
      assert.equal(parsed.b, 'two');
    });

    it('stores qc_photos_manifest_hash when provided', () => {
      const report = svc.createQcReport({
        sessionId,
        checklistJson: { ok: true },
        qcResult: 'pass',
        qcPhotosManifestHash: 'abc123manifest',
      });
      assert.equal(report.qc_photos_manifest_hash, 'abc123manifest');
    });
  });

  // ── Evidence Packet Assembly ──────────────────────────────────────────────

  describe('assembleEvidencePacket', () => {
    const ASSET_FULL = 'ev-master-full';
    const ASSET_NO_SESSION = 'ev-master-nosession';
    let sessionId: string;

    before(() => {
      // Seed a second master asset
      db.prepare(
        `INSERT OR IGNORE INTO master_assets
           (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
            fingerprint_hash, created_at, updated_at)
         VALUES (?, ?, 'EV Full Master', 'era-1', 'mastered', 'active_circulation', 'fp-ev-2', ?, ?)`,
      ).run(ASSET_FULL, PERSON_ID, now, now);

      // Create full evidence chain for ASSET_FULL
      const s = svc.createCaptureSession({
        masterAssetId: ASSET_FULL,
        operatorId: 'ev-op-assemble',
        captureDeviceFingerprint: 'Nikon D850',
        completedAt: now,
      });
      sessionId = s.session_id;
      svc.createCalibrationBundle({ sessionId, iccProfileName: 'ProPhoto RGB', calibratedAt: now });
      svc.createQcReport({ sessionId, checklistJson: { all: 'pass' }, qcResult: 'pass', qcSignedAt: now });
    });

    it('returns null when no capture session exists for the asset', () => {
      const result = svc.assembleEvidencePacket(ASSET_NO_SESSION);
      assert.equal(result, null);
    });

    it('returns an EvidencePacketV1 with evidence_packet_id when session exists', () => {
      const packet = svc.assembleEvidencePacket(ASSET_FULL);
      assert.ok(packet !== null);
      assert.ok(typeof packet!.evidence_packet_id === 'string' && packet!.evidence_packet_id.length > 0);
    });

    it('packet has correct master_asset_id and capture_session_id', () => {
      const packet = svc.assembleEvidencePacket(ASSET_FULL);
      assert.ok(packet !== null);
      assert.equal(packet!.master_asset_id, ASSET_FULL);
      assert.equal(packet!.capture_session_id, sessionId);
    });

    it('packet has capture_session_hash (64-char sha256 hex)', () => {
      const packet = svc.assembleEvidencePacket(ASSET_FULL);
      assert.ok(packet !== null);
      assert.ok(typeof packet!.capture_session_hash === 'string');
      assert.equal((packet!.capture_session_hash as string).length, 64);
    });

    it('packet has calibration_bundle_hash (64-char sha256 hex)', () => {
      const packet = svc.assembleEvidencePacket(ASSET_FULL);
      assert.ok(packet !== null);
      assert.ok(typeof packet!.calibration_bundle_hash === 'string');
      assert.equal((packet!.calibration_bundle_hash as string).length, 64);
    });

    it('packet has qc_report_hash (64-char sha256 hex)', () => {
      const packet = svc.assembleEvidencePacket(ASSET_FULL);
      assert.ok(packet !== null);
      assert.ok(typeof packet!.qc_report_hash === 'string');
      assert.equal((packet!.qc_report_hash as string).length, 64);
    });

    it('packet capture_session_hash is deterministic across calls', () => {
      const p1 = svc.assembleEvidencePacket(ASSET_FULL);
      const p2 = svc.assembleEvidencePacket(ASSET_FULL);
      assert.ok(p1 !== null && p2 !== null);
      assert.equal(p1!.capture_session_hash, p2!.capture_session_hash);
    });

    it('packet calibration_bundle_hash is deterministic across calls', () => {
      const p1 = svc.assembleEvidencePacket(ASSET_FULL);
      const p2 = svc.assembleEvidencePacket(ASSET_FULL);
      assert.ok(p1 !== null && p2 !== null);
      assert.equal(p1!.calibration_bundle_hash, p2!.calibration_bundle_hash);
    });

    it('packet qc_report_hash is deterministic across calls', () => {
      const p1 = svc.assembleEvidencePacket(ASSET_FULL);
      const p2 = svc.assembleEvidencePacket(ASSET_FULL);
      assert.ok(p1 !== null && p2 !== null);
      assert.equal(p1!.qc_report_hash, p2!.qc_report_hash);
    });

    it('returns packet without calibration/qc hashes when only session exists', () => {
      const ASSET_SESSION_ONLY = 'ev-master-session-only';
      db.prepare(
        `INSERT OR IGNORE INTO master_assets
           (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
            fingerprint_hash, created_at, updated_at)
         VALUES (?, ?, 'EV Session Only', 'era-1', 'mastered', 'active_circulation', 'fp-ev-3', ?, ?)`,
      ).run(ASSET_SESSION_ONLY, PERSON_ID, now, now);
      svc.createCaptureSession({ masterAssetId: ASSET_SESSION_ONLY });
      const packet = svc.assembleEvidencePacket(ASSET_SESSION_ONLY);
      assert.ok(packet !== null);
      assert.equal(packet!.calibration_bundle_hash, undefined);
      assert.equal(packet!.qc_report_hash, undefined);
    });
  });

  // ── Stats ─────────────────────────────────────────────────────────────────

  describe('getStats', () => {
    it('returns stats with expected numeric fields', () => {
      const stats = svc.getStats();
      assert.ok(typeof stats.total_sessions === 'number');
      assert.ok(typeof stats.total_calibrations === 'number');
      assert.ok(typeof stats.total_qc_reports === 'number');
      assert.ok(typeof stats.pass_rate === 'number');
    });

    it('total_sessions is positive (seeded sessions above)', () => {
      const stats = svc.getStats();
      assert.ok(stats.total_sessions > 0);
    });

    it('pass_rate is between 0 and 1', () => {
      const stats = svc.getStats();
      assert.ok(stats.pass_rate >= 0 && stats.pass_rate <= 1);
    });

    it('pass_rate is 0 when no QC reports exist', () => {
      // Create fresh DB to test empty state
      const freshDb = migrate();
      freshDb.pragma('foreign_keys = OFF');
      const freshSvc = new EvidenceService(freshDb);
      const stats = freshSvc.getStats();
      assert.equal(stats.pass_rate, 0);
    });
  });
});
