/**
 * Certification Service Tests (Sprint P7)
 *
 * Tests for the EFA Optical Precision Lab Certification workflow:
 *
 *  1. Fidelity score calculation (Delta-E, PPI, polarization, dynamic range)
 *  2. Precision level derivation (score → 1-5)
 *  3. Certificate issuance (prereq enforcement, digest resolution, QR hash)
 *  4. Certificate verification (by cert number, QR hash, URL, JSON payload)
 *  5. Provenance chain building
 *  6. Capture prereq enforcement (approved session, QC checkpoints, asset files)
 *
 * 20 tests across 5 describe blocks.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

// ============================================================
// SEED HELPERS
// ============================================================

/**
 * Seed a complete certification-ready master asset with:
 * - people record (creator + technician)
 * - master_asset with digest
 * - approved capture session
 * - passing QC checkpoints
 * - asset file with SHA-256 hash
 */
function seedCertificationPrereqs(db: any, masterId?: string) {
  const mId = masterId || `ma-cert-${randomUUID().slice(0, 8)}`;
  const creatorId = `person-creator-${mId}`;
  const techId = `person-tech-${mId}`;
  const sessionId = `sess-${mId}`;
  const fileId = `file-${mId}`;
  const now = new Date().toISOString();
  const digest = createHash('sha256').update(`test-content-${mId}`).digest('hex');

  // People
  db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, created_at) VALUES (?, ?, ?)`).run(creatorId, 'Test Creator', now);
  db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, created_at) VALUES (?, ?, ?)`).run(techId, 'Test Technician', now);

  // Master asset
  db.prepare(`
    INSERT INTO master_assets (
      master_id, title, creator_person_id, era_id, state, lifecycle_phase,
      fingerprint_hash, asset_digest, is_certified, color_managed,
      created_at, updated_at
    ) VALUES (?, ?, ?, 'era-test', 'mastered', 'active_circulation', ?, ?, 0, 0, ?, ?)
  `).run(mId, `Test Artwork ${mId}`, creatorId, digest, digest, now, now);

  // Approved capture session
  db.prepare(`
    INSERT INTO capture_sessions_v2 (
      session_id, master_id, photographer_person_id, session_type,
      equipment_manifest, raw_file_count, processed_file_count,
      status, started_at, completed_at, created_at
    ) VALUES (?, ?, ?, 'museum_grade', '{"camera":"Phase One","lens":"120mm Macro"}', 12, 8, 'approved', ?, ?, ?)
  `).run(sessionId, mId, creatorId, now, now, now);

  // Passing QC checkpoints (all 3 required types)
  for (const type of ['color_accuracy', 'sharpness', 'resolution'] as const) {
    db.prepare(`
      INSERT INTO qc_checkpoints (checkpoint_id, session_id, inspector_person_id, checkpoint_type, passed, score, created_at)
      VALUES (?, ?, ?, ?, 1, 95, ?)
    `).run(`qc-${mId}-${type}`, sessionId, techId, type, now);
  }

  // Asset file with SHA-256
  db.prepare(`
    INSERT INTO asset_files (
      file_id, master_id, session_id, file_role, file_path,
      content_hash_sha256, is_deprecated, uploaded_at
    ) VALUES (?, ?, ?, 'tiff_master', '/mnt/nas/masters/${mId}.tiff', ?, 0, ?)
  `).run(fileId, mId, sessionId, digest, now);

  return { masterId: mId, creatorId, techId, sessionId, fileId, digest };
}

function makeCaptureData(overrides: Partial<{
  lightTemperature: number;
  colorProfile: string;
  cameraSystem: string;
  polarizationApplied: boolean;
  colorAccuracyDeltaE: number;
  resolutionPPI: number;
  dynamicRangeStops: number;
  sharpnessScore: number;
  grainPreservationScore: number;
}> = {}) {
  return {
    lightTemperature: overrides.lightTemperature ?? 5200,
    colorProfile: overrides.colorProfile ?? 'Adobe RGB (1998)',
    cameraSystem: overrides.cameraSystem ?? 'Phase One IQ4 150MP',
    polarizationApplied: overrides.polarizationApplied ?? true,
    colorAccuracyDeltaE: overrides.colorAccuracyDeltaE ?? 1.2,
    resolutionPPI: overrides.resolutionPPI ?? 600,
    dynamicRangeStops: overrides.dynamicRangeStops ?? 15,
    sharpnessScore: overrides.sharpnessScore,
    grainPreservationScore: overrides.grainPreservationScore,
  };
}

// ============================================================
// 1. FIDELITY SCORE CALCULATION (4 tests)
// ============================================================
describe('Certification Fidelity Scoring', () => {
  let db: any;
  let CertificationService: any;

  before(async () => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const mod = await import('../../dist-app/services/certification.js');
    CertificationService = mod.CertificationService;
  });

  it('perfect capture yields maximum score', () => {
    const svc = new CertificationService(db, silentLogger);
    const score = svc.calculateFidelityScore({
      lightTemperature: 5200,
      colorProfile: 'Adobe RGB',
      cameraSystem: 'Phase One IQ4',
      polarizationApplied: true,
      colorAccuracyDeltaE: 0.5,      // excellent (< 2)
      resolutionPPI: 600,             // ≥ 600 bonus
      dynamicRangeStops: 15,          // ≥ 14 bonus
    });
    // 100 + 5 (≥600 PPI) + 5 (≥14 DR) = 110 → capped at 100
    assert.equal(score, 100);
  });

  it('high Delta-E reduces score', () => {
    const svc = new CertificationService(db, silentLogger);
    const score = svc.calculateFidelityScore({
      lightTemperature: 5200,
      colorProfile: 'sRGB',
      cameraSystem: 'Canon R5',
      polarizationApplied: true,
      colorAccuracyDeltaE: 6,         // 4 over threshold → -20
      resolutionPPI: 300,
      dynamicRangeStops: 12,
    });
    // 100 - 20 (Delta-E penalty) = 80
    assert.equal(score, 80);
  });

  it('low PPI and no polarization reduce score', () => {
    const svc = new CertificationService(db, silentLogger);
    const score = svc.calculateFidelityScore({
      lightTemperature: 4000,
      colorProfile: 'sRGB',
      cameraSystem: 'iPhone 15',
      polarizationApplied: false,     // -5
      colorAccuracyDeltaE: 3,         // -5 (1 over threshold)
      resolutionPPI: 150,             // -15 (150 below 300)
    });
    // 100 - 5 (Delta-E) - 15 (PPI) - 5 (no polarization) = 75
    assert.equal(score, 75);
  });

  it('score is clamped to [50, 100]', () => {
    const svc = new CertificationService(db, silentLogger);
    // Extremely bad capture that would go negative
    const score = svc.calculateFidelityScore({
      lightTemperature: 2000,
      colorProfile: 'sRGB',
      cameraSystem: 'phone',
      polarizationApplied: false,      // -5
      colorAccuracyDeltaE: 20,         // -90 (18 over threshold × 5)
      resolutionPPI: 72,               // -15 max penalty
    });
    // Would be negative but clamped to 50
    assert.equal(score, 50);
  });
});

// ============================================================
// 2. PRECISION LEVEL DERIVATION (3 tests)
// ============================================================
describe('Certification Precision Levels', () => {
  let db: any;
  let CertificationService: any;

  before(async () => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const mod = await import('../../dist-app/services/certification.js');
    CertificationService = mod.CertificationService;
  });

  it('maps fidelity scores to correct precision levels', () => {
    const svc = new CertificationService(db, silentLogger);
    assert.equal(svc.derivePrecisionLevel(100), 5, 'Museum Grade');
    assert.equal(svc.derivePrecisionLevel(95), 5, 'Museum Grade');
    assert.equal(svc.derivePrecisionLevel(90), 4, 'Gallery Grade');
    assert.equal(svc.derivePrecisionLevel(85), 4, 'Gallery Grade');
    assert.equal(svc.derivePrecisionLevel(80), 3, 'Professional');
    assert.equal(svc.derivePrecisionLevel(75), 3, 'Professional');
    assert.equal(svc.derivePrecisionLevel(70), 2, 'Standard');
    assert.equal(svc.derivePrecisionLevel(65), 2, 'Standard');
    assert.equal(svc.derivePrecisionLevel(60), 1, 'Basic');
    assert.equal(svc.derivePrecisionLevel(50), 1, 'Basic');
  });

  it('provides human-readable precision labels', () => {
    const svc = new CertificationService(db, silentLogger);
    assert.equal(svc.getPrecisionLabel(5), 'Museum Grade');
    assert.equal(svc.getPrecisionLabel(4), 'Gallery Grade');
    assert.equal(svc.getPrecisionLabel(3), 'Professional');
    assert.equal(svc.getPrecisionLabel(2), 'Standard');
    assert.equal(svc.getPrecisionLabel(1), 'Basic');
    assert.equal(svc.getPrecisionLabel(0), 'Unknown');
  });

  it('sharpness and grain scores blend into fidelity', () => {
    const svc = new CertificationService(db, silentLogger);
    // Score accumulates BEFORE blending:
    // 100 + 5 (PPI ≥600) + 5 (DR ≥14) = 110
    // sharpness blend: 110*0.7 + 90*0.3 = 77+27 = 104
    // grain blend: 104*0.8 + 85*0.2 = 83.2+17 = 100.2 → round = 100
    // clamp: max(50, min(100, 100)) = 100
    const scoreHigh = svc.calculateFidelityScore({
      lightTemperature: 5200,
      colorProfile: 'Adobe RGB',
      cameraSystem: 'Phase One',
      polarizationApplied: true,
      colorAccuracyDeltaE: 1.0,
      resolutionPPI: 600,
      dynamicRangeStops: 15,
      sharpnessScore: 90,
      grainPreservationScore: 85,
    });
    assert.equal(scoreHigh, 100);

    // Now test with lower base score where blending matters more
    // 100 - 5 (no polarization) - 10 (Delta-E 4 → 2 over × 5) = 85
    // sharpness blend: 85*0.7 + 70*0.3 = 59.5+21 = 80.5
    // grain blend: 80.5*0.8 + 60*0.2 = 64.4+12 = 76.4 → round = 76
    const scoreLow = svc.calculateFidelityScore({
      lightTemperature: 5200,
      colorProfile: 'Adobe RGB',
      cameraSystem: 'Canon R5',
      polarizationApplied: false,
      colorAccuracyDeltaE: 4,
      resolutionPPI: 300,
      sharpnessScore: 70,
      grainPreservationScore: 60,
    });
    assert.equal(scoreLow, 76);
  });
});

// ============================================================
// 3. CERTIFICATE ISSUANCE (5 tests)
// ============================================================
describe('Certification Issuance', () => {
  let db: any;
  let CertificationService: any;

  before(async () => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const mod = await import('../../dist-app/services/certification.js');
    CertificationService = mod.CertificationService;
  });

  it('issues certificate for properly prepared master asset', async () => {
    const seed = seedCertificationPrereqs(db, 'ma-issue-1');
    const svc = new CertificationService(db, silentLogger);
    const cert = await svc.issueCertificate({
      masterId: seed.masterId,
      captureData: makeCaptureData(),
      technicianPersonId: seed.techId,
    });

    assert.ok(cert.certificateId, 'Should have certificate ID');
    assert.match(cert.certificateNumber, /^EFA-OPC-\d{4}-\d{5}$/, 'Certificate number format');
    assert.ok(cert.fidelityScore >= 50 && cert.fidelityScore <= 100, 'Fidelity in range');
    assert.ok(cert.precisionLevel >= 1 && cert.precisionLevel <= 5, 'Precision in range');
    assert.ok(cert.qrCodeHash.length > 0, 'Should have QR hash');
    assert.ok(cert.verificationUrl.includes(cert.certificateNumber), 'Verify URL includes cert number');
    assert.equal(cert.printAuthorized, true, 'Print authorized by default');
    assert.ok(cert.binding.assetDigestSha256.length === 64, 'Should have 64-char hex digest');
    assert.equal(cert.binding.captureSessionId, seed.sessionId);
  });

  it('updates master_assets with certification data', async () => {
    const seed = seedCertificationPrereqs(db, 'ma-update-1');
    const svc = new CertificationService(db, silentLogger);
    await svc.issueCertificate({
      masterId: seed.masterId,
      captureData: makeCaptureData(),
      technicianPersonId: seed.techId,
    });

    const master: any = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(seed.masterId);
    assert.equal(master.is_certified, 1);
    assert.ok(master.certification_id, 'Should have certification_id on master');
    assert.ok(master.optical_precision_level >= 1, 'Should have precision level');
  });

  it('rejects duplicate certification for same master', async () => {
    const seed = seedCertificationPrereqs(db, 'ma-dup-1');
    const svc = new CertificationService(db, silentLogger);
    await svc.issueCertificate({
      masterId: seed.masterId,
      captureData: makeCaptureData(),
      technicianPersonId: seed.techId,
    });

    await assert.rejects(
      () => svc.issueCertificate({
        masterId: seed.masterId,
        captureData: makeCaptureData(),
        technicianPersonId: seed.techId,
      }),
      /already exists/
    );
  });

  it('rejects certification without approved capture session', async () => {
    const mId = `ma-no-session-${randomUUID().slice(0, 8)}`;
    const creatorId = `person-no-sess-${mId}`;
    const now = new Date().toISOString();
    const digest = createHash('sha256').update(`test-${mId}`).digest('hex');

    db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, created_at) VALUES (?, ?, ?)`).run(creatorId, 'Creator', now);
    db.prepare(`
      INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
      VALUES (?, 'No Session Art', ?, 'era-1', 'mastered', 'active_circulation', ?, ?, ?)
    `).run(mId, creatorId, digest, now, now);

    const svc = new CertificationService(db, silentLogger);
    try {
      await svc.issueCertificate({
        masterId: mId,
        captureData: makeCaptureData(),
        technicianPersonId: creatorId,
      });
      assert.fail('Should have thrown');
    } catch (err: any) {
      assert.equal(err.error, 'CAPTURE_PREREQS_REQUIRED');
    }
  });

  it('generates sequential certificate numbers based on DB count', async () => {
    const svc = new CertificationService(db, silentLogger);
    const n1 = await svc.generateCertificateNumber();
    assert.match(n1, /^EFA-OPC-\d{4}-\d{5}$/, 'Certificate number format');

    // After issuing a new cert, the next number should increment
    const seed = seedCertificationPrereqs(db, `ma-seqnum-${randomUUID().slice(0, 8)}`);
    await svc.issueCertificate({
      masterId: seed.masterId,
      captureData: makeCaptureData(),
      technicianPersonId: seed.techId,
    });
    const n2 = await svc.generateCertificateNumber();
    assert.match(n2, /^EFA-OPC-\d{4}-\d{5}$/);
    // n2 should be one higher than what was assigned to the just-issued cert
    const seq1 = parseInt(n1.split('-').pop()!);
    const seq2 = parseInt(n2.split('-').pop()!);
    assert.ok(seq2 > seq1, 'Sequence should increment after issuance');
  });
});

// ============================================================
// 4. CERTIFICATE VERIFICATION (5 tests)
// ============================================================
describe('Certification Verification', () => {
  let db: any;
  let CertificationService: any;
  let issuedCert: any;

  before(async () => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const mod = await import('../../dist-app/services/certification.js');
    CertificationService = mod.CertificationService;

    // Issue a certificate for verification tests
    const seed = seedCertificationPrereqs(db, 'ma-verify-1');
    const svc = new CertificationService(db, silentLogger);
    issuedCert = await svc.issueCertificate({
      masterId: seed.masterId,
      captureData: makeCaptureData({ colorAccuracyDeltaE: 0.8 }),
      technicianPersonId: seed.techId,
      printAuthorized: true,
      commercialLicenseEligible: true,
    });
  });

  it('verifies by certificate number', () => {
    const svc = new CertificationService(db, silentLogger);
    const result = svc.verifyCertificate(issuedCert.certificateNumber);
    assert.ok(result, 'Should return verification result');
    assert.equal(result.valid, true);
    assert.equal(result.certificate_number, issuedCert.certificateNumber);
    assert.equal(result.certificate_id, issuedCert.certificateId);
    assert.ok(result.fidelity_score >= 50);
    assert.ok(result.precision_label.length > 0);
    assert.equal(result.print_authorized, true);
    assert.equal(result.commercial_license_eligible, true);
  });

  it('verifies by QR code hash', () => {
    const svc = new CertificationService(db, silentLogger);
    const result = svc.verifyCertificate(issuedCert.qrCodeHash);
    assert.ok(result);
    assert.equal(result.valid, true);
    assert.equal(result.certificate_id, issuedCert.certificateId);
  });

  it('verifies by certificate ID', () => {
    const svc = new CertificationService(db, silentLogger);
    const result = svc.verifyCertificate(issuedCert.certificateId);
    assert.ok(result);
    assert.equal(result.valid, true);
  });

  it('records verification event in certification_verifications table', () => {
    const svc = new CertificationService(db, silentLogger);
    svc.verifyCertificate(issuedCert.certificateNumber, 'qr_scan', '10.0.0.1');

    const verifications: any[] = db.prepare(
      `SELECT * FROM certification_verifications WHERE certificate_id = ?`
    ).all(issuedCert.certificateId);

    assert.ok(verifications.length >= 1, 'Should record verification event');
    const latest = verifications[verifications.length - 1];
    assert.equal(latest.verification_method, 'qr_scan');
    assert.equal(latest.verifier_ip, '10.0.0.1');
  });

  it('returns null for unknown identifier', () => {
    const svc = new CertificationService(db, silentLogger);
    const result = svc.verifyCertificate('NONEXISTENT-CERT-000');
    assert.equal(result, null);
  });
});

// ============================================================
// 5. CAPTURE PREREQS + PROVENANCE (3 tests)
// ============================================================
describe('Certification Prereqs & Provenance', () => {
  let db: any;
  let CertificationService: any;

  before(async () => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    const mod = await import('../../dist-app/services/certification.js');
    CertificationService = mod.CertificationService;
  });

  it('rejects certification when QC checkpoint failed', async () => {
    const mId = `ma-qc-fail-${randomUUID().slice(0, 8)}`;
    const personId = `person-${mId}`;
    const sessionId = `sess-${mId}`;
    const now = new Date().toISOString();
    const digest = createHash('sha256').update(`test-${mId}`).digest('hex');

    db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, created_at) VALUES (?, ?, ?)`).run(personId, 'Creator', now);
    db.prepare(`
      INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
      VALUES (?, 'QC Fail Art', ?, 'era-1', 'mastered', 'active_circulation', ?, ?, ?)
    `).run(mId, personId, digest, now, now);

    db.prepare(`
      INSERT INTO capture_sessions_v2 (session_id, master_id, photographer_person_id, session_type, raw_file_count, processed_file_count, status, started_at, created_at)
      VALUES (?, ?, ?, 'museum_grade', 5, 3, 'approved', ?, ?)
    `).run(sessionId, mId, personId, now, now);

    // One passed + one FAILED QC checkpoint
    db.prepare(`INSERT INTO qc_checkpoints (checkpoint_id, session_id, inspector_person_id, checkpoint_type, passed, score, created_at) VALUES (?, ?, ?, 'color_accuracy', 1, 90, ?)`).run(`qc-pass-${mId}`, sessionId, personId, now);
    db.prepare(`INSERT INTO qc_checkpoints (checkpoint_id, session_id, inspector_person_id, checkpoint_type, passed, score, created_at) VALUES (?, ?, ?, 'sharpness', 0, 40, ?)`).run(`qc-fail-${mId}`, sessionId, personId, now);

    // Asset file
    db.prepare(`INSERT INTO asset_files (file_id, master_id, session_id, file_role, file_path, content_hash_sha256, is_deprecated, uploaded_at) VALUES (?, ?, ?, 'tiff_master', '/test.tiff', ?, 0, ?)`).run(`file-${mId}`, mId, sessionId, digest, now);

    const svc = new CertificationService(db, silentLogger);
    try {
      await svc.issueCertificate({
        masterId: mId,
        captureData: makeCaptureData(),
        technicianPersonId: personId,
      });
      assert.fail('Should have thrown');
    } catch (err: any) {
      assert.equal(err.error, 'CAPTURE_PREREQS_REQUIRED');
      assert.ok(err.reason.includes('QC'), 'Error should mention QC');
    }
  });

  it('builds provenance chain with lifecycle and audit events', async () => {
    const seed = seedCertificationPrereqs(db, 'ma-prov-1');
    const svc = new CertificationService(db, silentLogger);
    const cert = await svc.issueCertificate({
      masterId: seed.masterId,
      captureData: makeCaptureData(),
      technicianPersonId: seed.techId,
    });

    // Verify via cert number — the verify method builds provenance chain
    const verification = svc.verifyCertificate(cert.certificateNumber);
    assert.ok(verification.provenance_chain, 'Should include provenance chain');
    assert.ok(Array.isArray(verification.provenance_chain.lifecycle_transitions));
    assert.ok(Array.isArray(verification.provenance_chain.provenance_events));
    assert.ok(Array.isArray(verification.provenance_chain.audit_events));
  });

  it('marks physical certificate as issued', async () => {
    const seed = seedCertificationPrereqs(db, 'ma-phys-1');
    const svc = new CertificationService(db, silentLogger);
    const cert = await svc.issueCertificate({
      masterId: seed.masterId,
      captureData: makeCaptureData(),
      technicianPersonId: seed.techId,
    });

    svc.markPhysicalCertificateIssued(cert.certificateId, 'PHYS-001');

    const row: any = db.prepare(
      `SELECT physical_certificate_issued, physical_certificate_number FROM optical_certifications WHERE certificate_id = ?`
    ).get(cert.certificateId);

    assert.equal(row.physical_certificate_issued, 1);
    assert.equal(row.physical_certificate_number, 'PHYS-001');
  });
});
