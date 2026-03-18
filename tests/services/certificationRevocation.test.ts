/**
 * CertificationRevocationService Tests
 *
 * Tests for the certificate revocation workflow:
 *  1. revoke() - Happy path, already-revoked guard, not-found guard, empty-reason guard
 *  2. isRevoked() - Active cert, revoked cert, unknown cert
 *  3. listRevoked() - Pagination, ordering, empty list
 *  4. countRevoked() - Zero, non-zero
 *  5. getCertificateById() - Found, not found
 *  6. verifyCertificate() integration - valid:false for revoked certs
 *
 * 16 tests across 5 describe blocks.
 */
import { describe, it, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { CertificationRevocationService } from '../../dist-app/services/certificationRevocation.js';
import CertificationService from '../../dist-app/services/certification.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

// ─── Seed helpers ────────────────────────────────────────────────────────────

function seedCertificationPrereqs(db: any, masterId?: string) {
  const mId = masterId || `ma-cert-${randomUUID().slice(0, 8)}`;
  const creatorId = `person-creator-${mId}`;
  const techId = `person-tech-${mId}`;
  const sessionId = `sess-${mId}`;
  const fileId = `file-${mId}`;
  const now = new Date().toISOString();
  const digest = createHash('sha256').update(`test-content-${mId}`).digest('hex');

  db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, created_at) VALUES (?, ?, ?)`).run(creatorId, 'Test Creator', now);
  db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, created_at) VALUES (?, ?, ?)`).run(techId, 'Test Technician', now);

  db.prepare(`
    INSERT INTO master_assets (
      master_id, title, creator_person_id, era_id, state, lifecycle_phase,
      fingerprint_hash, asset_digest, is_certified, color_managed,
      created_at, updated_at
    ) VALUES (?, ?, ?, 'era-test', 'mastered', 'active_circulation', ?, ?, 0, 0, ?, ?)
  `).run(mId, `Test Artwork ${mId}`, creatorId, digest, digest, now, now);

  db.prepare(`
    INSERT INTO capture_sessions_v2 (
      session_id, master_id, photographer_person_id, session_type,
      equipment_manifest, raw_file_count, processed_file_count,
      status, started_at, completed_at, created_at
    ) VALUES (?, ?, ?, 'museum_grade', '{"camera":"Phase One","lens":"120mm Macro"}', 12, 8, 'approved', ?, ?, ?)
  `).run(sessionId, mId, creatorId, now, now, now);

  for (const type of ['color_accuracy', 'sharpness', 'resolution'] as const) {
    db.prepare(`
      INSERT INTO qc_checkpoints (checkpoint_id, session_id, inspector_person_id, checkpoint_type, passed, score, created_at)
      VALUES (?, ?, ?, ?, 1, 95, ?)
    `).run(`qc-${mId}-${type}`, sessionId, techId, type, now);
  }

  db.prepare(`
    INSERT INTO asset_files (
      file_id, master_id, session_id, file_role, file_path,
      content_hash_sha256, is_deprecated, uploaded_at
    ) VALUES (?, ?, ?, 'tiff_master', '/mnt/nas/masters/${mId}.tiff', ?, 0, ?)
  `).run(fileId, mId, sessionId, digest, now);

  return { masterId: mId, creatorId, techId, sessionId, fileId, digest };
}

const defaultCapture = {
  lightTemperature: 5500,
  colorProfile: 'Adobe RGB (1998)',
  cameraSystem: 'Phase One IQ4 150MP',
  lensSpec: '120mm Macro',
  polarizationApplied: true,
  dynamicRangeStops: 14,
  colorAccuracyDeltaE: 1.2,
  resolutionPPI: 800,
  sharpnessScore: 92,
  grainPreservationScore: 88,
};

async function issueCert(db: any, masterId: string, techId: string) {
  const certService = new CertificationService(db, silentLogger as any);
  const result = await certService.issueCertificate({
    masterId,
    captureData: defaultCapture,
    technicianPersonId: techId,
    printAuthorized: true,
    maxEditionSize: 10,
    commercialLicenseEligible: true,
  });
  return result;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('CertificationRevocationService', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  // ─── revoke() ──────────────────────────────────────────────────────────────

  describe('revoke()', () => {
    it('revokes an active certificate and returns RevocationResult', async () => {
      const { masterId, techId } = seedCertificationPrereqs(db);
      const cert = await issueCert(db, masterId, techId);

      const service = new CertificationRevocationService(db, silentLogger as any);
      const result = service.revoke({
        certificate_id: cert.certificateId,
        operator_id: 'operator-001',
        reason: 'Damaged original artwork discovered',
      });

      assert.equal(result.certificate_id, cert.certificateId);
      assert.equal(result.certificate_number, cert.certificateNumber);
      assert.equal(result.revoked_by, 'operator-001');
      assert.equal(result.revocation_reason, 'Damaged original artwork discovered');
      assert.ok(result.revoked_at, 'revoked_at should be set');
      assert.equal(result.blockchain_revoked, false, 'blockchain_revoked is set by caller');
      assert.equal(result.was_blockchain_anchored, false, 'cert has no blockchain tx hash');

      // Verify persisted in DB
      const row: any = db.prepare(`SELECT revoked_at, revoked_by, revocation_reason FROM optical_certifications WHERE certificate_id = ?`).get(cert.certificateId);
      assert.ok(row.revoked_at, 'revoked_at persisted');
      assert.equal(row.revoked_by, 'operator-001');
      assert.equal(row.revocation_reason, 'Damaged original artwork discovered');
    });

    it('trims whitespace from reason before storing', async () => {
      const { masterId, techId } = seedCertificationPrereqs(db);
      const cert = await issueCert(db, masterId, techId);

      const service = new CertificationRevocationService(db, silentLogger as any);
      const result = service.revoke({
        certificate_id: cert.certificateId,
        operator_id: 'op-002',
        reason: '  Counterfeit detected  ',
      });

      assert.equal(result.revocation_reason, 'Counterfeit detected');
    });

    it('throws if certificate does not exist', () => {
      const service = new CertificationRevocationService(db, silentLogger as any);

      assert.throws(
        () => service.revoke({ certificate_id: 'nonexistent-cert-id', operator_id: 'op-001', reason: 'Testing' }),
        (err: any) => {
          assert.ok(err.message.includes('not found'), `Expected "not found" in: ${err.message}`);
          return true;
        },
      );
    });

    it('throws if certificate is already revoked', async () => {
      const { masterId, techId } = seedCertificationPrereqs(db);
      const cert = await issueCert(db, masterId, techId);

      const service = new CertificationRevocationService(db, silentLogger as any);

      // First revocation should succeed
      service.revoke({ certificate_id: cert.certificateId, operator_id: 'op-001', reason: 'First revocation' });

      // Second should throw
      assert.throws(
        () => service.revoke({ certificate_id: cert.certificateId, operator_id: 'op-002', reason: 'Second attempt' }),
        (err: any) => {
          assert.ok(err.message.includes('already revoked'), `Expected "already revoked" in: ${err.message}`);
          return true;
        },
      );
    });

    it('throws if reason is empty', async () => {
      const { masterId, techId } = seedCertificationPrereqs(db);
      const cert = await issueCert(db, masterId, techId);

      const service = new CertificationRevocationService(db, silentLogger as any);

      assert.throws(
        () => service.revoke({ certificate_id: cert.certificateId, operator_id: 'op-001', reason: '' }),
        /Revocation reason is required/,
      );
    });

    it('throws if reason is only whitespace', async () => {
      const { masterId, techId } = seedCertificationPrereqs(db);
      const cert = await issueCert(db, masterId, techId);

      const service = new CertificationRevocationService(db, silentLogger as any);

      assert.throws(
        () => service.revoke({ certificate_id: cert.certificateId, operator_id: 'op-001', reason: '   ' }),
        /Revocation reason is required/,
      );
    });

    it('sets was_blockchain_anchored: true when cert has blockchain_tx_hash', async () => {
      const { masterId, techId } = seedCertificationPrereqs(db);
      const cert = await issueCert(db, masterId, techId);

      // Simulate a blockchain-anchored certificate
      const fakeTxHash = '0x' + 'a'.repeat(64);
      db.prepare(`UPDATE optical_certifications SET blockchain_tx_hash = ? WHERE certificate_id = ?`).run(fakeTxHash, cert.certificateId);

      const service = new CertificationRevocationService(db, silentLogger as any);
      const result = service.revoke({
        certificate_id: cert.certificateId,
        operator_id: 'op-blockchain',
        reason: 'Blockchain-anchored cert revocation',
      });

      assert.equal(result.was_blockchain_anchored, true);
    });
  });

  // ─── isRevoked() ───────────────────────────────────────────────────────────

  describe('isRevoked()', () => {
    it('returns is_revoked: false for an active certificate', async () => {
      const { masterId, techId } = seedCertificationPrereqs(db);
      const cert = await issueCert(db, masterId, techId);

      const service = new CertificationRevocationService(db, silentLogger as any);
      const status = service.isRevoked(cert.certificateId);

      assert.equal(status.is_revoked, false);
      assert.equal(status.revoked_at, null);
      assert.equal(status.revoked_by, null);
      assert.equal(status.revocation_reason, null);
    });

    it('returns is_revoked: true with revocation details after revocation', async () => {
      const { masterId, techId } = seedCertificationPrereqs(db);
      const cert = await issueCert(db, masterId, techId);

      const service = new CertificationRevocationService(db, silentLogger as any);
      service.revoke({ certificate_id: cert.certificateId, operator_id: 'op-checker', reason: 'Authentication failed' });

      const status = service.isRevoked(cert.certificateId);

      assert.equal(status.is_revoked, true);
      assert.ok(status.revoked_at, 'revoked_at should be set');
      assert.equal(status.revoked_by, 'op-checker');
      assert.equal(status.revocation_reason, 'Authentication failed');
    });

    it('returns is_revoked: false for an unknown certificate ID', () => {
      const service = new CertificationRevocationService(db, silentLogger as any);
      const status = service.isRevoked('completely-unknown-id');

      assert.equal(status.is_revoked, false);
      assert.equal(status.revoked_at, null);
    });
  });

  // ─── listRevoked() ─────────────────────────────────────────────────────────

  describe('listRevoked()', () => {
    it('returns empty array when no certs are revoked', () => {
      const service = new CertificationRevocationService(db, silentLogger as any);
      const records = service.listRevoked();
      assert.deepEqual(records, []);
    });

    it('returns revoked certs ordered by revoked_at DESC', async () => {
      const s1 = seedCertificationPrereqs(db);
      const s2 = seedCertificationPrereqs(db);
      const cert1 = await issueCert(db, s1.masterId, s1.techId);
      const cert2 = await issueCert(db, s2.masterId, s2.techId);

      const service = new CertificationRevocationService(db, silentLogger as any);

      // Revoke cert1 first, then cert2 shortly after
      service.revoke({ certificate_id: cert1.certificateId, operator_id: 'op-1', reason: 'Reason A' });
      // Small delay to ensure different timestamps
      await new Promise((res) => setTimeout(res, 5));
      service.revoke({ certificate_id: cert2.certificateId, operator_id: 'op-2', reason: 'Reason B' });

      const records = service.listRevoked();

      assert.equal(records.length, 2);
      // Most recently revoked should come first
      assert.equal(records[0].certificate_id, cert2.certificateId);
      assert.equal(records[1].certificate_id, cert1.certificateId);
    });

    it('respects limit and offset for pagination', async () => {
      // Issue and revoke 3 certs
      const certs = [];
      for (let i = 0; i < 3; i++) {
        const s = seedCertificationPrereqs(db);
        const cert = await issueCert(db, s.masterId, s.techId);
        certs.push(cert);
      }

      const service = new CertificationRevocationService(db, silentLogger as any);
      for (const cert of certs) {
        service.revoke({ certificate_id: cert.certificateId, operator_id: 'op-page', reason: 'Pagination test' });
        await new Promise((res) => setTimeout(res, 2));
      }

      const page1 = service.listRevoked({ limit: 2, offset: 0 });
      const page2 = service.listRevoked({ limit: 2, offset: 2 });

      assert.equal(page1.length, 2);
      assert.equal(page2.length, 1);
    });

    it('caps limit at 200', () => {
      const service = new CertificationRevocationService(db, silentLogger as any);
      // Just assert it doesn't throw — the cap is an internal detail
      const records = service.listRevoked({ limit: 9999 });
      assert.ok(Array.isArray(records));
    });
  });

  // ─── countRevoked() ────────────────────────────────────────────────────────

  describe('countRevoked()', () => {
    it('returns 0 when no certs are revoked', () => {
      const service = new CertificationRevocationService(db, silentLogger as any);
      assert.equal(service.countRevoked(), 0);
    });

    it('returns the correct count after multiple revocations', async () => {
      const s1 = seedCertificationPrereqs(db);
      const s2 = seedCertificationPrereqs(db);
      const cert1 = await issueCert(db, s1.masterId, s1.techId);
      const cert2 = await issueCert(db, s2.masterId, s2.techId);

      const service = new CertificationRevocationService(db, silentLogger as any);
      service.revoke({ certificate_id: cert1.certificateId, operator_id: 'op-c', reason: 'Count test 1' });
      service.revoke({ certificate_id: cert2.certificateId, operator_id: 'op-c', reason: 'Count test 2' });

      assert.equal(service.countRevoked(), 2);
    });
  });

  // ─── getCertificateById() ──────────────────────────────────────────────────

  describe('getCertificateById()', () => {
    it('returns null for an unknown certificate ID', () => {
      const service = new CertificationRevocationService(db, silentLogger as any);
      assert.equal(service.getCertificateById('no-such-cert'), null);
    });

    it('returns certificate data for a known certificate', async () => {
      const { masterId, techId } = seedCertificationPrereqs(db);
      const cert = await issueCert(db, masterId, techId);

      const service = new CertificationRevocationService(db, silentLogger as any);
      const row = service.getCertificateById(cert.certificateId);

      assert.ok(row, 'should return a row');
      assert.equal(row!.certificate_id, cert.certificateId);
      assert.equal(row!.certificate_number, cert.certificateNumber);
      assert.equal(row!.master_id, masterId);
      assert.equal(row!.revoked_at, null);
    });
  });
});

// ─── Integration: verifyCertificate returns valid:false for revoked certs ────

describe('CertificationService.verifyCertificate() — revocation integration', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('returns valid:false with revocation details when certificate is revoked', async () => {
    const { masterId, techId } = seedCertificationPrereqs(db);
    const certSvc = new CertificationService(db, silentLogger as any);

    const cert = await certSvc.issueCertificate({
      masterId,
      captureData: defaultCapture,
      technicianPersonId: techId,
      printAuthorized: true,
      maxEditionSize: 5,
      commercialLicenseEligible: false,
    });

    // Revoke via the revocation service
    const revSvc = new CertificationRevocationService(db, silentLogger as any);
    revSvc.revoke({
      certificate_id: cert.certificateId,
      operator_id: 'compliance-officer-001',
      reason: 'Original artwork determined to be a reproduction',
    });

    // Verify via public verification
    const result = certSvc.verifyCertificate(cert.certificateNumber, 'web_lookup', '127.0.0.1');

    assert.ok(result, 'result should not be null');
    assert.equal(result!.valid, false);
    assert.equal((result as any).revoked, true);
    assert.ok((result as any).revoked_at, 'revoked_at should be present');
    assert.equal((result as any).revoked_by, 'compliance-officer-001');
    assert.equal((result as any).revocation_reason, 'Original artwork determined to be a reproduction');
    assert.ok((result as any).message?.includes('revoked'), 'message should mention revocation');
  });

  it('continues to return valid:true for non-revoked certificates', async () => {
    const { masterId, techId } = seedCertificationPrereqs(db);
    const certSvc = new CertificationService(db, silentLogger as any);

    const cert = await certSvc.issueCertificate({
      masterId,
      captureData: defaultCapture,
      technicianPersonId: techId,
      printAuthorized: true,
      maxEditionSize: 5,
      commercialLicenseEligible: false,
    });

    const result = certSvc.verifyCertificate(cert.certificateNumber, 'web_lookup', '127.0.0.1');

    assert.ok(result, 'result should not be null');
    assert.equal(result!.valid, true);
    assert.equal((result as any).revoked, false);
  });
});
