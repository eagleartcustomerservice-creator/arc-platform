/**
 * EtlJobOrchestrator Tests
 *
 * Covers: all 9 named ETL jobs (chroma + ARC domains), idempotency,
 * fan-in gate, dependency_wait, readiness flags, error translation.
 *
 * Jobs tested:
 *   etl.chroma.capture_session.ingest.v1
 *   etl.chroma.master_asset.fingerprint.v1
 *   etl.chroma.master_asset.calibrate.v1
 *   etl.chroma.master_asset.qc.v1
 *   etl.chroma.evidence_packet.build.v1  (fan-in gate)
 *   etl.arc.passport.issue.v1
 *   etl.arc.rights.snapshot.compute.v1
 *   etl.arc.passport.revoke.v1
 *   etl.arc.passport.supersede.v1
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { EtlJobOrchestrator } from '../../dist-app/services/etlJobOrchestrator.js';
import { EtlError } from '../../dist-app/services/etlRunner.js';
import { PassportService } from '../../dist-app/services/passportService.js';

const log: any = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
  child: () => log,
};

describe('EtlJobOrchestrator', () => {
  let db: any;
  let orch: EtlJobOrchestrator;

  const now = new Date().toISOString();
  const PERSON_ID = 'orch-person-1';
  const ISSUER_ORG = 'orch-test-org';

  // Asset IDs for each test group (isolated)
  const MASTER_CAPTURE = 'orch-master-capture';
  const MASTER_FP      = 'orch-master-fp';
  const MASTER_CAL     = 'orch-master-cal';
  const MASTER_QC      = 'orch-master-qc';
  const MASTER_PKT     = 'orch-master-pkt';  // fan-in gate
  const MASTER_ISSUE   = 'orch-master-issue';
  const MASTER_RIGHTS  = 'orch-master-rights';
  const MASTER_REVOKE  = 'orch-master-revoke';
  const MASTER_SUPERS  = 'orch-master-supers';

  function seedMaster(masterId: string, fp: string) {
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, ?, 'era-1', 'mastered', 'active_circulation', ?, ?, ?)`,
    ).run(masterId, PERSON_ID, `Title ${masterId}`, fp, now, now);
  }

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    orch = new EtlJobOrchestrator(db, log);

    // Seed person
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'Orch User', ?, ?)`,
    ).run(PERSON_ID, now, now);

    // Seed all master assets
    for (const [id, fp] of [
      [MASTER_CAPTURE, 'fp-orch-capture'],
      [MASTER_FP,      'fp-orch-fp'],
      [MASTER_CAL,     'fp-orch-cal'],
      [MASTER_QC,      'fp-orch-qc'],
      [MASTER_PKT,     'fp-orch-pkt'],
      [MASTER_ISSUE,   'fp-orch-issue'],
      [MASTER_RIGHTS,  'fp-orch-rights'],
      [MASTER_REVOKE,  'fp-orch-revoke'],
      [MASTER_SUPERS,  'fp-orch-supers'],
    ]) {
      seedMaster(id as string, fp as string);
    }
  });

  // ── etl.chroma.capture_session.ingest.v1 ────────────────────────────────

  describe('capture_session.ingest', () => {
    it('succeeds and returns session_id', async () => {
      const result = await orch.runCaptureSessionIngest({
        masterAssetId: MASTER_CAPTURE,
        operatorId: 'op-1',
        startedAt: now,
      });
      assert.equal(result.status, 'succeeded');
      assert.ok(result.result?.session_id, 'should return session_id');
      assert.equal(result.result?.master_asset_id, MASTER_CAPTURE);
    });

    it('sets has_master_hash readiness flag on success', async () => {
      // Run a second asset to verify flag is set
      const MASTER_CAPTURE2 = 'orch-master-capture2';
      seedMaster(MASTER_CAPTURE2, 'fp-orch-capture2');

      await orch.runCaptureSessionIngest({
        masterAssetId: MASTER_CAPTURE2,
        operatorId: 'op-1',
        startedAt: now,
      });

      const row = db
        .prepare(`SELECT has_master_hash FROM asset_readiness WHERE master_asset_id = ?`)
        .get(MASTER_CAPTURE2) as any;
      assert.ok(row, 'asset_readiness row should exist');
      assert.equal(row.has_master_hash, 1);
    });

    it('returns duplicate on same key (same masterAssetId + operatorId + startedAt)', async () => {
      const r1 = await orch.runCaptureSessionIngest({
        masterAssetId: MASTER_CAPTURE,
        operatorId: 'op-1',
        startedAt: now,
      });
      const r2 = await orch.runCaptureSessionIngest({
        masterAssetId: MASTER_CAPTURE,
        operatorId: 'op-1',
        startedAt: now,
      });
      // First may be succeeded or duplicate depending on prior test
      assert.ok(['succeeded', 'duplicate'].includes(r1.status));
      assert.equal(r2.status, 'duplicate');
    });

    it('stores job in job_runs table', async () => {
      const rows = db
        .prepare(`SELECT * FROM job_runs WHERE job_name = 'etl.chroma.capture_session.ingest.v1'`)
        .all() as any[];
      assert.ok(rows.length >= 1, 'should have at least one job_run entry');
    });
  });

  // ── etl.chroma.master_asset.fingerprint.v1 ──────────────────────────────

  describe('fingerprint.compute', () => {
    it('fails with E_DEP_NOT_READY when no capture session exists', async () => {
      const result = await orch.runFingerprintCompute({
        masterAssetId: MASTER_FP,
        phash: 'abcdef1234567890',
      });
      // No capture session seeded → E_DEP_NOT_READY → failed (retry-eligible)
      assert.equal(result.status, 'failed');
      assert.equal(result.errorCode, 'E_DEP_NOT_READY');
    });

    it('succeeds after capture session exists', async () => {
      // Seed capture session first
      db.prepare(
        `INSERT INTO evidence_capture_sessions
           (master_asset_id, operator_id, started_at, created_at)
         VALUES (?, 'op-1', ?, ?)`,
      ).run(MASTER_FP, now, now);

      const result = await orch.runFingerprintCompute({
        masterAssetId: MASTER_FP,
        phash: 'deadbeefcafe0001',
      });
      assert.equal(result.status, 'succeeded');
      assert.ok(result.result?.fingerprint_id);
      assert.equal(result.result?.phash, 'deadbeefcafe0001');
    });

    it('sets has_fingerprint readiness flag on success', () => {
      const row = db
        .prepare(`SELECT has_fingerprint FROM asset_readiness WHERE master_asset_id = ?`)
        .get(MASTER_FP) as any;
      assert.ok(row, 'readiness row should exist');
      assert.equal(row.has_fingerprint, 1);
    });

    it('returns duplicate on same phash', async () => {
      const r2 = await orch.runFingerprintCompute({
        masterAssetId: MASTER_FP,
        phash: 'deadbeefcafe0001',
      });
      assert.equal(r2.status, 'duplicate');
    });
  });

  // ── etl.chroma.master_asset.calibrate.v1 ────────────────────────────────

  describe('calibration.compute', () => {
    let sessionId: string;

    before(() => {
      // Seed capture session
      const row: any = db
        .prepare(
          `INSERT INTO evidence_capture_sessions
             (master_asset_id, operator_id, started_at, created_at)
           VALUES (?, 'op-1', ?, ?)
           RETURNING session_id`,
        )
        .get(MASTER_CAL, now, now);
      sessionId = row.session_id;
    });

    it('succeeds and returns bundle_id', async () => {
      const result = await orch.runCalibration({
        sessionId,
        masterAssetId: MASTER_CAL,
        iccProfileName: 'AdobeRGB1998',
        calibratedAt: now,
      });
      assert.equal(result.status, 'succeeded');
      assert.ok(result.result?.bundle_id);
      assert.ok(result.result?.calibration_hash);
    });

    it('sets has_calibration readiness flag', () => {
      const row = db
        .prepare(`SELECT has_calibration FROM asset_readiness WHERE master_asset_id = ?`)
        .get(MASTER_CAL) as any;
      assert.ok(row);
      assert.equal(row.has_calibration, 1);
    });

    it('returns duplicate on same session + calibrationHash', async () => {
      const r2 = await orch.runCalibration({
        sessionId,
        masterAssetId: MASTER_CAL,
        iccProfileName: 'AdobeRGB1998',
        calibratedAt: now,
      });
      assert.equal(r2.status, 'duplicate');
    });

    it('fails with E_DEP_NOT_READY for nonexistent session', async () => {
      const result = await orch.runCalibration({
        sessionId: 'nonexistent-session-id',
        masterAssetId: MASTER_CAL,
      });
      assert.equal(result.status, 'failed');
      assert.equal(result.errorCode, 'E_DEP_NOT_READY');
    });
  });

  // ── etl.chroma.master_asset.qc.v1 ───────────────────────────────────────

  describe('qc.report', () => {
    let sessionId: string;

    before(() => {
      const row: any = db
        .prepare(
          `INSERT INTO evidence_capture_sessions
             (master_asset_id, operator_id, started_at, created_at)
           VALUES (?, 'op-1', ?, ?)
           RETURNING session_id`,
        )
        .get(MASTER_QC, now, now);
      sessionId = row.session_id;
    });

    it('succeeds and returns report_id', async () => {
      const result = await orch.runQcReport({
        sessionId,
        masterAssetId: MASTER_QC,
        checklistJson: { lighting: 'pass', color: 'pass' },
        qcResult: 'pass',
        qcPhotosManifestHash: 'manifest-hash-001',
      });
      assert.equal(result.status, 'succeeded');
      assert.ok(result.result?.report_id);
      assert.equal(result.result?.qc_result, 'pass');
    });

    it('sets has_qc readiness flag', () => {
      const row = db
        .prepare(`SELECT has_qc FROM asset_readiness WHERE master_asset_id = ?`)
        .get(MASTER_QC) as any;
      assert.ok(row);
      assert.equal(row.has_qc, 1);
    });

    it('returns duplicate on same session + qcResult + manifestHash', async () => {
      const r2 = await orch.runQcReport({
        sessionId,
        masterAssetId: MASTER_QC,
        checklistJson: { lighting: 'pass', color: 'pass' },
        qcResult: 'pass',
        qcPhotosManifestHash: 'manifest-hash-001',
      });
      assert.equal(r2.status, 'duplicate');
    });

    it('fails with E_DEP_NOT_READY for nonexistent session', async () => {
      const result = await orch.runQcReport({
        sessionId: 'nonexistent-qc-session',
        masterAssetId: MASTER_QC,
        checklistJson: {},
        qcResult: 'fail',
      });
      assert.equal(result.status, 'failed');
      assert.equal(result.errorCode, 'E_DEP_NOT_READY');
    });
  });

  // ── etl.chroma.evidence_packet.build.v1 (fan-in gate) ───────────────────

  describe('evidence_packet.build (fan-in gate)', () => {
    it('throws E_DEP_NOT_READY when flags not all set', async () => {
      // MASTER_PKT has no readiness flags set yet
      await assert.rejects(
        () => orch.runEvidencePacketBuild(MASTER_PKT),
        /E_DEP_NOT_READY|not ready/i,
      );
    });

    it('succeeds when all 4 flags set and session exists', async () => {
      // Seed capture session for MASTER_PKT
      db.prepare(
        `INSERT INTO evidence_capture_sessions
           (master_asset_id, operator_id, started_at, created_at)
         VALUES (?, 'op-1', ?, ?)`,
      ).run(MASTER_PKT, now, now);

      // Set all 4 readiness flags manually (simulating upstream pipeline)
      orch.setReadinessFlag(MASTER_PKT, 'has_master_hash');
      orch.setReadinessFlag(MASTER_PKT, 'has_fingerprint');
      orch.setReadinessFlag(MASTER_PKT, 'has_calibration');
      orch.setReadinessFlag(MASTER_PKT, 'has_qc');

      // Now the gate should pass
      assert.equal(orch.isEvidenceReady(MASTER_PKT), true);

      const result = await orch.runEvidencePacketBuild(MASTER_PKT);
      assert.equal(result.status, 'succeeded');
      assert.ok(result.result?.evidence_packet_id);
      assert.equal(result.result?.master_asset_id, MASTER_PKT);
    });

    it('marks evidence_ready_at in asset_readiness after success', () => {
      const row = db
        .prepare(`SELECT evidence_ready_at, evidence_packet_id FROM asset_readiness WHERE master_asset_id = ?`)
        .get(MASTER_PKT) as any;
      assert.ok(row?.evidence_ready_at, 'evidence_ready_at should be set');
      assert.ok(row?.evidence_packet_id, 'evidence_packet_id should be set');
    });

    it('returns duplicate on re-run with same session anchor', async () => {
      const r2 = await orch.runEvidencePacketBuild(MASTER_PKT);
      assert.equal(r2.status, 'duplicate');
    });
  });

  // ── etl.arc.passport.issue.v1 ────────────────────────────────────────────

  describe('passport.issue', () => {
    before(async () => {
      // Seed capture session for MASTER_ISSUE
      db.prepare(
        `INSERT INTO evidence_capture_sessions
           (master_asset_id, operator_id, started_at, created_at)
         VALUES (?, 'op-1', ?, ?)`,
      ).run(MASTER_ISSUE, now, now);

      // Set all 4 readiness flags (required by the gate check)
      orch.setReadinessFlag(MASTER_ISSUE, 'has_master_hash');
      orch.setReadinessFlag(MASTER_ISSUE, 'has_fingerprint');
      orch.setReadinessFlag(MASTER_ISSUE, 'has_calibration');
      orch.setReadinessFlag(MASTER_ISSUE, 'has_qc');
    });

    it('issues passport and returns passport_id', async () => {
      // Seed signer key for passport issuance
      db.prepare(
        `INSERT OR IGNORE INTO signer_keys (key_id, org_id, kid, alg, public_key, status, created_at)
         VALUES ('sk-orch-1', ?, 'arc-orch-ed25519-1', 'ed25519', 'base64pubkey', 'active', ?)`,
      ).run(ISSUER_ORG, now);

      const result = await orch.runPassportIssue(MASTER_ISSUE, ISSUER_ORG);
      assert.equal(result.status, 'succeeded');
      assert.ok(result.result?.passport_id, 'should return passport_id');
      assert.equal(result.result?.master_asset_id, MASTER_ISSUE);
    });

    it('marks passport_issued_at in asset_readiness', () => {
      const row = db
        .prepare(`SELECT passport_issued_at, passport_id FROM asset_readiness WHERE master_asset_id = ?`)
        .get(MASTER_ISSUE) as any;
      assert.ok(row?.passport_issued_at, 'passport_issued_at should be set');
      assert.ok(row?.passport_id, 'passport_id should be set');
    });

    it('returns duplicate on re-run (same session anchor)', async () => {
      const r2 = await orch.runPassportIssue(MASTER_ISSUE, ISSUER_ORG);
      // Either duplicate (idempotent) or deadletter (conflict because passport already exists)
      assert.ok(
        ['duplicate', 'deadletter'].includes(r2.status),
        `expected duplicate or deadletter, got ${r2.status}`,
      );
    });

    it('deadletters E_DEP_NOT_READY when evidence not ready', async () => {
      // MASTER_FP has no all-4 flags (only has_fingerprint)
      // its readiness flags are only partially set
      const MASTER_NOREADY = 'orch-master-noready';
      seedMaster(MASTER_NOREADY, 'fp-orch-noready');

      const result = await orch.runPassportIssue(MASTER_NOREADY, ISSUER_ORG);
      // E_DEP_NOT_READY is retry-eligible → status: 'failed'
      assert.equal(result.status, 'failed');
      assert.equal(result.errorCode, 'E_DEP_NOT_READY');
    });
  });

  // ── etl.arc.rights.snapshot.compute.v1 ──────────────────────────────────

  describe('rights.snapshot.compute', () => {
    let passportId: string;

    before(() => {
      // Seed capture session + issue passport for MASTER_RIGHTS
      db.prepare(
        `INSERT INTO evidence_capture_sessions
           (master_asset_id, operator_id, started_at, created_at)
         VALUES (?, 'op-1', ?, ?)`,
      ).run(MASTER_RIGHTS, now, now);

      // Issue passport directly via PassportService (bypass ETL for speed)
      db.prepare(
        `INSERT OR IGNORE INTO signer_keys (key_id, org_id, kid, alg, public_key, status, created_at)
         VALUES ('sk-orch-rights', ?, 'arc-orch-rights-1', 'ed25519', 'base64pubkeyR', 'active', ?)`,
      ).run(ISSUER_ORG, now);

      const passportService = new PassportService(db, log);
      const passport = passportService.issuePassport(MASTER_RIGHTS, ISSUER_ORG, { reasonCode: 'initial' });
      passportId = passport.passport_id;
    });

    const testPolicy: any = {
      default_effect: 'deny',
      statements: [
        { principals: [{ type: 'any' }], actions: ['print', 'view'], effect: 'allow' },
      ],
    };

    it('publishes policy + computes snapshot', async () => {
      const result = await orch.runRightsSnapshotCompute(
        passportId,
        MASTER_RIGHTS,
        testPolicy,
        PERSON_ID,
      );
      assert.equal(result.status, 'succeeded');
      assert.ok(result.result?.snapshot_id);
      assert.ok(result.result?.rights_now_hash);
      assert.equal(result.result?.passport_id, passportId);
    });

    it('is idempotent — same policy → duplicate', async () => {
      const r2 = await orch.runRightsSnapshotCompute(
        passportId,
        MASTER_RIGHTS,
        testPolicy,
        PERSON_ID,
      );
      assert.equal(r2.status, 'duplicate');
    });

    it('different policy content → new snapshot (new idempotency key)', async () => {
      const newPolicy: any = {
        default_effect: 'deny',
        statements: [
          { principals: [{ type: 'any' }], actions: ['exhibit'], effect: 'allow' },
        ],
      };
      const r3 = await orch.runRightsSnapshotCompute(
        passportId,
        MASTER_RIGHTS,
        newPolicy,
        PERSON_ID,
      );
      assert.equal(r3.status, 'succeeded');
      assert.ok(r3.result?.snapshot_id);
    });
  });

  // ── etl.arc.passport.revoke.v1 ───────────────────────────────────────────

  describe('passport.revoke', () => {
    let passportId: string;

    before(() => {
      db.prepare(
        `INSERT OR IGNORE INTO signer_keys (key_id, org_id, kid, alg, public_key, status, created_at)
         VALUES ('sk-orch-revoke', ?, 'arc-orch-revoke-1', 'ed25519', 'base64pubkeyRev', 'active', ?)`,
      ).run(ISSUER_ORG, now);

      const passportService = new PassportService(db, log);
      const passport = passportService.issuePassport(MASTER_REVOKE, ISSUER_ORG, { reasonCode: 'initial' });
      passportId = passport.passport_id;
    });

    it('revokes passport and returns passport_id', async () => {
      const result = await orch.runPassportRevoke(
        passportId,
        'owner_request',
        PERSON_ID,
      );
      assert.equal(result.status, 'succeeded');
      assert.equal(result.result?.passport_id, passportId);
      assert.equal(result.result?.reason_code, 'owner_request');
    });

    it('verifies passport status is revoked in DB', () => {
      const row = db
        .prepare(`SELECT status FROM passports WHERE passport_id = ?`)
        .get(passportId) as any;
      assert.equal(row?.status, 'revoked');
    });

    it('returns duplicate on same passport + reason + actor', async () => {
      const r2 = await orch.runPassportRevoke(
        passportId,
        'owner_request',
        PERSON_ID,
      );
      assert.equal(r2.status, 'duplicate');
    });

    it('deadletters on nonexistent passport (E_INPUT_INVALID)', async () => {
      const result = await orch.runPassportRevoke(
        'nonexistent-passport-id',
        'fraud',
        PERSON_ID,
      );
      assert.equal(result.status, 'deadletter');
      assert.equal(result.errorCode, 'E_INPUT_INVALID');
    });
  });

  // ── etl.arc.passport.supersede.v1 ────────────────────────────────────────

  describe('passport.supersede', () => {
    let passportId: string;
    let newPassportId: string;

    before(() => {
      db.prepare(
        `INSERT OR IGNORE INTO signer_keys (key_id, org_id, kid, alg, public_key, status, created_at)
         VALUES ('sk-orch-supers', ?, 'arc-orch-supers-1', 'ed25519', 'base64pubkeyS', 'active', ?)`,
      ).run(ISSUER_ORG, now);

      const passportService = new PassportService(db, log);

      // Issue original passport
      const p1 = passportService.issuePassport(MASTER_SUPERS, ISSUER_ORG, { reasonCode: 'initial' });
      passportId = p1.passport_id;

      // Seed a second master for the replacement passport
      const MASTER_SUPERS2 = 'orch-master-supers2';
      seedMaster(MASTER_SUPERS2, 'fp-orch-supers2');
      db.prepare(
        `INSERT OR IGNORE INTO signer_keys (key_id, org_id, kid, alg, public_key, status, created_at)
         VALUES ('sk-orch-supers2', ?, 'arc-orch-supers-2', 'ed25519', 'base64pubkeyS2', 'active', ?)`,
      ).run(ISSUER_ORG, now);
      const p2 = passportService.issuePassport(MASTER_SUPERS2, ISSUER_ORG, { reasonCode: 'initial' });
      newPassportId = p2.passport_id;
    });

    it('supersedes passport and returns both IDs', async () => {
      const result = await orch.runPassportSupersede(
        passportId,
        newPassportId,
        'correction',
        PERSON_ID,
      );
      assert.equal(result.status, 'succeeded');
      assert.equal(result.result?.passport_id, passportId);
      assert.equal(result.result?.new_passport_id, newPassportId);
      assert.equal(result.result?.reason_code, 'correction');
    });

    it('verifies passport status is superseded in DB', () => {
      const row = db
        .prepare(`SELECT status FROM passports WHERE passport_id = ?`)
        .get(passportId) as any;
      assert.equal(row?.status, 'superseded');
    });

    it('verifies revocation record with superseded_by set', () => {
      const row = db
        .prepare(`SELECT action, superseded_by FROM passport_revocations WHERE passport_id = ? AND action = 'supersede'`)
        .get(passportId) as any;
      assert.ok(row, 'revocation record should exist');
      assert.equal(row.superseded_by, newPassportId);
    });

    it('returns duplicate on same passport + newPassportId + reason', async () => {
      const r2 = await orch.runPassportSupersede(
        passportId,
        newPassportId,
        'correction',
        PERSON_ID,
      );
      assert.equal(r2.status, 'duplicate');
    });
  });

  // ── Full pipeline (happy path end-to-end) ────────────────────────────────

  describe('end-to-end happy path', () => {
    const MASTER_E2E = 'orch-master-e2e';

    before(() => {
      seedMaster(MASTER_E2E, 'fp-orch-e2e');
      db.prepare(
        `INSERT OR IGNORE INTO signer_keys (key_id, org_id, kid, alg, public_key, status, created_at)
         VALUES ('sk-orch-e2e', ?, 'arc-orch-e2e-1', 'ed25519', 'base64pubkeyE2E', 'active', ?)`,
      ).run(ISSUER_ORG, now);
    });

    it('runs full Chroma→ARC pipeline in sequence', async () => {
      // 1. Capture session ingest
      const captureResult = await orch.runCaptureSessionIngest({
        masterAssetId: MASTER_E2E,
        operatorId: 'op-e2e',
        startedAt: now,
      });
      assert.equal(captureResult.status, 'succeeded');
      const { session_id } = captureResult.result!;

      // 2. Fingerprint compute
      const fpResult = await orch.runFingerprintCompute({
        masterAssetId: MASTER_E2E,
        phash: 'e2edeadbeef00001',
      });
      assert.equal(fpResult.status, 'succeeded');

      // 3. Calibration
      const calResult = await orch.runCalibration({
        sessionId: session_id,
        masterAssetId: MASTER_E2E,
        iccProfileName: 'sRGB',
        calibratedAt: now,
      });
      assert.equal(calResult.status, 'succeeded');

      // 4. QC report
      const qcResult = await orch.runQcReport({
        sessionId: session_id,
        masterAssetId: MASTER_E2E,
        checklistJson: { resolution: 'pass' },
        qcResult: 'pass',
        qcPhotosManifestHash: 'e2e-manifest-001',
      });
      assert.equal(qcResult.status, 'succeeded');

      // 5. Evidence packet build (fan-in gate — all 4 flags now set)
      assert.equal(orch.isEvidenceReady(MASTER_E2E), true);
      const pktResult = await orch.runEvidencePacketBuild(MASTER_E2E);
      assert.equal(pktResult.status, 'succeeded');

      // 6. Passport issue (evidence gate passes)
      const issueResult = await orch.runPassportIssue(MASTER_E2E, ISSUER_ORG);
      assert.equal(issueResult.status, 'succeeded');
      assert.ok(issueResult.result?.passport_id);

      // 7. Rights snapshot compute
      const snapshotResult = await orch.runRightsSnapshotCompute(
        issueResult.result!.passport_id,
        MASTER_E2E,
        { default_effect: 'deny', statements: [{ principals: [{ type: 'any' }], actions: ['view'], effect: 'allow' }] } as any,
        PERSON_ID,
      );
      assert.equal(snapshotResult.status, 'succeeded');
      assert.ok(snapshotResult.result?.rights_now_hash);

      // Verify all job_runs exist for this pipeline
      const jobs = db
        .prepare(`SELECT job_name FROM job_runs WHERE entity_id = ? ORDER BY job_name`)
        .all(MASTER_E2E) as any[];
      const jobNames = jobs.map((j: any) => j.job_name);
      assert.ok(jobNames.includes('etl.chroma.capture_session.ingest.v1'));
      assert.ok(jobNames.includes('etl.chroma.master_asset.fingerprint.v1'));
      assert.ok(jobNames.includes('etl.chroma.master_asset.calibrate.v1'));
      assert.ok(jobNames.includes('etl.chroma.master_asset.qc.v1'));
      assert.ok(jobNames.includes('etl.chroma.evidence_packet.build.v1'));
      assert.ok(jobNames.includes('etl.arc.passport.issue.v1'));
    });
  });
});
