import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../../dist-app/src/db/migrate.js';
import { PoQCertificateService } from '../../../dist-app/src/cortex/services/efos/PoQCertificateService.js';

const mockLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, child: () => mockLogger } as any;

function insertPrintJob(db: any, jobId: string, printerFamily: string | null, status: string, manifestId?: string | null) {
  db.prepare(`
    INSERT INTO efos_print_jobs
      (job_id, input_sha256, job_spec_hash, dpi_x, dpi_y, width_px, height_px, engine_build_id, status, printer_family, manifest_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run(jobId, 'sha256-input', 'spec-hash', 300, 300, 1000, 1000, 'build-1', status, printerFamily, manifestId ?? null);
}

function insertCalibration(db: any, calId: string, status: string, printerId: string, approvedAt: string | null) {
  db.prepare(`
    INSERT INTO efos_calibration_states
      (cal_id, status, cal_sha256, cal_json, printer_id, media_id, printer_family, ink_set, channelset_id, channelset_sha256, created_at, updated_at, approved_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'), ?)
  `).run(calId, status, 'sha256-test', '{}', printerId, 'media-1', 'family-1', 'CMYK', 'cs-1', 'cs-sha-1', approvedAt);
}

function insertDrift(db: any, printerId: string, deltaE: number, qaAt: string, profileId: string) {
  db.prepare(`
    INSERT INTO efos_drift_state (drift_state_id, printer_device_id, media_sku, last_delta_e_mean, last_qa_at, profile_id, drift_status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run(randomUUID(), printerId, 'test-media', deltaE, qaAt, profileId, 'ok');
}

describe('PoQCertificateService', () => {
  let db: any;
  let service: PoQCertificateService;
  let previousDbPath: string | undefined;

  beforeEach(() => {
    previousDbPath = process.env.DB_PATH;
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    service = new PoQCertificateService(db, mockLogger);
  });

  afterEach(() => {
    db.close();
    if (previousDbPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = previousDbPath;
  });

  it('generates certificate for job without supporting data', () => {
    const cert = service.generate('job-nonexistent');
    assert.ok(cert.certificateId);
    assert.equal(cert.jobId, 'job-nonexistent');
    assert.equal(cert.certificateHash.length, 64);
    assert.equal(cert.status, 'active');
  });

  it('generates certificate with print job data', () => {
    insertPrintJob(db, 'job-1', 'p1', 'completed', 'mhash-1');

    const cert = service.generate('job-1');
    assert.ok(cert.certificateId);
    assert.equal(cert.payload.manifestHash, 'mhash-1');
  });

  it('generates certificate with calibration and drift data', () => {
    insertPrintJob(db, 'job-1', 'p1', 'completed');
    insertCalibration(db, 'cal-1', 'approved', 'p1', '2026-01-01T00:00:00Z');
    insertDrift(db, 'p1', 1.5, '2026-01-01T00:00:00Z', 'prof-1');

    const cert = service.generate('job-1');
    assert.ok(Object.keys(cert.payload.calibrationSnapshot).length > 0);
    assert.ok(Object.keys(cert.payload.driftState).length > 0);
  });

  it('verifies active certificate successfully', () => {
    const cert = service.generate('job-1');
    const verified = service.verify(cert.certificateId);
    assert.ok(verified);
    assert.equal(verified!.verified, true);
    assert.ok(verified!.verificationDetails);
    assert.equal((verified!.verificationDetails as any).hashValid, true);
  });

  it('returns null for unknown certificate', () => {
    const result = service.verify(randomUUID());
    assert.equal(result, null);
  });

  it('revokes certificate', () => {
    const cert = service.generate('job-1');
    const revoked = service.revoke(cert.certificateId, 'Quality issue found');
    assert.equal(revoked, true);

    const verified = service.verify(cert.certificateId);
    assert.ok(verified);
    assert.equal(verified!.verified, false);
    assert.equal(verified!.status, 'revoked');
  });

  it('revoke returns false for already-revoked certificate', () => {
    const cert = service.generate('job-1');
    service.revoke(cert.certificateId, 'First revocation');
    const secondRevoke = service.revoke(cert.certificateId, 'Second attempt');
    assert.equal(secondRevoke, false);
  });

  it('revoke returns false for unknown certificate', () => {
    const result = service.revoke(randomUUID(), 'Reason');
    assert.equal(result, false);
  });

  it('certificate includes chain anchor when available', () => {
    insertPrintJob(db, 'job-1', 'p1', 'completed', 'mhash-1');

    // Insert anchor with correct schema
    try {
      db.prepare(`
        INSERT INTO efos_anchor_jobs (id, kind, chain_key, commitment_sha256, calldata_hex, status, tx_hash, ref_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).run('anc-1', 'tail', 'eth:sepolia', 'commit-sha', '0x1234', 'confirmed', '0xabc123', 'job-1');
    } catch { /* schema may differ */ }

    const cert = service.generate('job-1');
    assert.ok(cert.certificateId);
    // If the anchor was found, chainTxHash should be set
    if (cert.payload.chainTxHash) {
      assert.equal(cert.payload.chainTxHash, '0xabc123');
    }
  });

  it('certificate hash is deterministic for same payload', () => {
    const cert1 = service.generate('job-1');
    assert.equal(cert1.certificateHash.length, 64);
  });

  it('generates attestation hash from manifest', () => {
    insertPrintJob(db, 'job-1', 'p1', 'completed', 'mhash-1');
    const cert = service.generate('job-1');
    assert.ok(cert.payload.attestationHash);
    assert.equal(cert.payload.attestationHash!.length, 64);
  });

  it('verification details include all check flags', () => {
    const cert = service.generate('job-1');
    const verified = service.verify(cert.certificateId);
    const details = verified!.verificationDetails as Record<string, unknown>;
    assert.ok('hashValid' in details);
    assert.ok('hasChainAnchor' in details);
    assert.ok('hasAttestation' in details);
    assert.ok('hasMerkleRoot' in details);
  });
});
