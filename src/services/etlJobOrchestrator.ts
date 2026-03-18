/**
 * ETL Job Orchestrator
 *
 * Thin orchestration layer that wires named ETL jobs through EtlRunner.
 * Provides idempotency, retry, deadletter, and observability for every
 * pipeline stage — without modifying the underlying service methods.
 *
 * Named jobs (from the upgrade map spec):
 *
 *  Chroma domain (image processing pipeline):
 *   • etl.chroma.capture_session.ingest.v1
 *   • etl.chroma.master_asset.fingerprint.v1
 *   • etl.chroma.master_asset.calibrate.v1
 *   • etl.chroma.master_asset.qc.v1
 *   • etl.chroma.evidence_packet.build.v1  (fan-in gate)
 *
 *  ARC domain (passport + rights pipeline):
 *   • etl.arc.passport.issue.v1
 *   • etl.arc.passport.verify_cache.build.v1  (owned by VerifyCacheService)
 *   • etl.arc.rights.snapshot.compute.v1
 *   • etl.arc.passport.revoke.v1
 *   • etl.arc.passport.supersede.v1
 *
 *  Eagle domain (print production state machine):
 *   • etl.eagle.print_job.submit.v1           — print_intent_created → print_job_issued
 *   • etl.eagle.print_job.claim.v1            — print_job_issued → claimed
 *   • etl.eagle.print_job.start_printing.v1   — claimed → printing
 *   • etl.eagle.print_job.complete_print.v1   — printing → printed_qc_pending
 *   • etl.eagle.print_job.qc_pass.v1          — printed_qc_pending → qc_passed
 *   • etl.eagle.print_job.qc_fail.v1          — printed_qc_pending → qc_failed
 *   • etl.eagle.print_job.pack.v1             — qc_passed → packed
 *   • etl.eagle.print_job.create_shipment.v1  — packed → shipment_created
 *   • etl.eagle.print_job.ship.v1             — shipment_created → shipped
 *   • etl.eagle.print_job.deliver.v1          — shipped → completed
 *   • etl.eagle.print_job.fail.v1             — any → failed
 *   • etl.eagle.print_job.cancel.v1           — any → cancelled
 *
 * Usage:
 *   const orch = new EtlJobOrchestrator(db, log);
 *   const result = await orch.runCaptureSessionIngest({ masterAssetId, operatorId, ... });
 */

import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import { EtlRunner, EtlError, type EtlRunResult } from './etlRunner.js';
import { EvidenceService, type CreateCaptureSessionOpts, type CreateCalibrationBundleOpts, type CreateQcReportOpts } from './evidenceService.js';
import { FingerprintService, type RegisterFingerprintOpts } from './fingerprintService.js';
import { PassportService } from './passportService.js';
import { RightsEngine } from './rightsEngine.js';
import { PrintOrderStateMachine, type TransitionRequest, type TransitionResult } from './printOrderStateMachine.js';
import type { PrintOrderStatus } from './printWorkflow.js';
import type { RelPolicyV1, RightsEvalContextV1 } from '../contracts/passportV1.js';

// ─── Result Types ─────────────────────────────────────────────────────────────

export interface ChromaCaptureSessionResult {
  session_id: string;
  master_asset_id: string;
}

export interface ChromaFingerprintResult {
  fingerprint_id: string;
  master_asset_id: string;
  phash: string;
}

export interface ChromaCalibrationResult {
  bundle_id: string;
  session_id: string;
  calibration_hash: string;
}

export interface ChromaQcResult {
  report_id: string;
  session_id: string;
  qc_result: string;
}

export interface ChromaEvidencePacketResult {
  evidence_packet_id: string;
  master_asset_id: string;
  capture_session_hash: string;
}

export interface ArcPassportIssueResult {
  passport_id: string;
  master_asset_id: string;
  passport_hash: string;
}

export interface ArcRightsSnapshotResult {
  snapshot_id: string;
  passport_id: string;
  rights_now_hash: string;
}

export interface ArcPassportRevokeResult {
  passport_id: string;
  reason_code: string;
}

export interface ArcPassportSupersedeResult {
  passport_id: string;
  new_passport_id: string;
  reason_code: string;
}

export interface EaglePrintJobTransitionResult {
  order_id: string;
  from_status: PrintOrderStatus;
  to_status: PrintOrderStatus;
  job_name: string;
}

// ─── Orchestrator ────────────────────────────────────────────────────────────

export class EtlJobOrchestrator {
  private readonly runner: EtlRunner;
  private readonly evidenceService: EvidenceService;
  private readonly fingerprintService: FingerprintService;
  private readonly passportService: PassportService;
  private readonly rightsEngine: RightsEngine;
  private readonly printStateMachine: PrintOrderStateMachine;

  constructor(
    private readonly db: Database,
    private readonly log: FastifyBaseLogger,
  ) {
    this.runner = new EtlRunner(db, log);
    this.evidenceService = new EvidenceService(db);
    this.fingerprintService = new FingerprintService(db);
    this.passportService = new PassportService(db, log);
    this.rightsEngine = new RightsEngine(db);
    this.printStateMachine = new PrintOrderStateMachine(db, log);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // Chroma Domain — Image Processing Pipeline
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * etl.chroma.capture_session.ingest.v1
   *
   * Idempotency key: master_asset_id + operator_id + startedAt
   * So re-submitting the same capture session for the same asset at the same
   * time produces a duplicate (no double-insert).
   */
  async runCaptureSessionIngest(
    opts: CreateCaptureSessionOpts & { correlationId?: string },
  ): Promise<EtlRunResult<ChromaCaptureSessionResult>> {
    const startedAt = opts.startedAt ?? new Date().toISOString();
    const operatorKey = opts.operatorId ?? 'anon';
    const idempotencyKey =
      `etl.chroma.capture_session.ingest.v1|master_asset:${opts.masterAssetId}|op:${operatorKey}|at:${startedAt}|v1`;

    const result = await this.runner.run<ChromaCaptureSessionResult>({
      jobName: 'etl.chroma.capture_session.ingest.v1',
      entityType: 'master_asset',
      entityId: opts.masterAssetId,
      idempotencyKey,
      retryPolicy: 'default',
      correlationId: opts.correlationId,
      handler: async () => {
        const session = this.evidenceService.createCaptureSession({
          ...opts,
          startedAt,
        });

        // Mark master hash flag (Chroma confirms hash at capture time)
        this.runner.setReadinessFlag(opts.masterAssetId, 'has_master_hash');

        return {
          session_id: session.session_id,
          master_asset_id: session.master_asset_id,
        };
      },
    });

    return result;
  }

  /**
   * etl.chroma.master_asset.fingerprint.v1
   *
   * Idempotency key: master_asset_id + phash
   * Uses upsertFingerprint so re-runs with same phash are safe.
   * After success, sets has_fingerprint readiness flag.
   */
  async runFingerprintCompute(
    opts: RegisterFingerprintOpts & { correlationId?: string },
  ): Promise<EtlRunResult<ChromaFingerprintResult>> {
    const idempotencyKey =
      `etl.chroma.master_asset.fingerprint.v1|master_asset:${opts.masterAssetId}|phash:${opts.phash}|v1`;

    const result = await this.runner.run<ChromaFingerprintResult>({
      jobName: 'etl.chroma.master_asset.fingerprint.v1',
      entityType: 'master_asset',
      entityId: opts.masterAssetId,
      idempotencyKey,
      retryPolicy: 'dependency_wait',
      correlationId: opts.correlationId,
      handler: async () => {
        // Check upstream capture session exists
        const session = this.evidenceService.getCaptureSessionForMaster(opts.masterAssetId);
        if (!session) {
          throw new EtlError(
            'E_DEP_NOT_READY',
            `No capture session found for master_asset_id=${opts.masterAssetId}`,
          );
        }

        // Upsert (safe to re-run)
        const fp = this.fingerprintService.upsertFingerprint(opts);

        // Set readiness flag
        this.runner.setReadinessFlag(opts.masterAssetId, 'has_fingerprint');

        return {
          fingerprint_id: fp.fingerprint_id,
          master_asset_id: fp.master_asset_id,
          phash: fp.phash,
        };
      },
    });

    return result;
  }

  /**
   * etl.chroma.master_asset.calibrate.v1
   *
   * Idempotency key: session_id + calibration_hash (deterministic from bundle contents)
   * After success, sets has_calibration readiness flag.
   */
  async runCalibration(
    opts: CreateCalibrationBundleOpts & { masterAssetId: string; correlationId?: string },
  ): Promise<EtlRunResult<ChromaCalibrationResult>> {
    // Pre-compute the deterministic hash to use in the idempotency key
    // (mirrors what evidenceService.createCalibrationBundle does internally)
    const { createHash } = await import('crypto');
    const hashInput = JSON.stringify({
      session_id: opts.sessionId,
      icc_profile_name: opts.iccProfileName ?? null,
      target_chart_id: opts.targetChartId ?? null,
      delta_e_stats: opts.deltaEStats ?? null,
      calibrated_at: opts.calibratedAt ?? null,
    });
    const calibrationHashPreview = createHash('sha256').update(hashInput).digest('hex');

    const idempotencyKey =
      `etl.chroma.master_asset.calibrate.v1|session:${opts.sessionId}|hash:${calibrationHashPreview}|v1`;

    const result = await this.runner.run<ChromaCalibrationResult>({
      jobName: 'etl.chroma.master_asset.calibrate.v1',
      entityType: 'master_asset',
      entityId: opts.masterAssetId,
      idempotencyKey,
      retryPolicy: 'dependency_wait',
      correlationId: opts.correlationId,
      handler: async () => {
        // Check upstream session exists
        const session = this.evidenceService.getCaptureSession(opts.sessionId);
        if (!session) {
          throw new EtlError(
            'E_DEP_NOT_READY',
            `Capture session ${opts.sessionId} not found`,
          );
        }

        const bundle = this.evidenceService.createCalibrationBundle(opts);

        // Set readiness flag
        this.runner.setReadinessFlag(opts.masterAssetId, 'has_calibration');

        return {
          bundle_id: bundle.bundle_id,
          session_id: bundle.session_id,
          calibration_hash: bundle.calibration_hash,
        };
      },
    });

    return result;
  }

  /**
   * etl.chroma.master_asset.qc.v1
   *
   * Idempotency key: session_id + qc_result + qc_photos_manifest_hash
   * After success, sets has_qc readiness flag.
   */
  async runQcReport(
    opts: CreateQcReportOpts & { masterAssetId: string; correlationId?: string },
  ): Promise<EtlRunResult<ChromaQcResult>> {
    const manifestKey = opts.qcPhotosManifestHash ?? 'none';
    const idempotencyKey =
      `etl.chroma.master_asset.qc.v1|session:${opts.sessionId}|result:${opts.qcResult}|manifest:${manifestKey}|v1`;

    const result = await this.runner.run<ChromaQcResult>({
      jobName: 'etl.chroma.master_asset.qc.v1',
      entityType: 'master_asset',
      entityId: opts.masterAssetId,
      idempotencyKey,
      retryPolicy: 'dependency_wait',
      correlationId: opts.correlationId,
      handler: async () => {
        // Check upstream session exists
        const session = this.evidenceService.getCaptureSession(opts.sessionId);
        if (!session) {
          throw new EtlError(
            'E_DEP_NOT_READY',
            `Capture session ${opts.sessionId} not found`,
          );
        }

        const report = this.evidenceService.createQcReport(opts);

        // Set readiness flag
        this.runner.setReadinessFlag(opts.masterAssetId, 'has_qc');

        return {
          report_id: report.report_id,
          session_id: report.session_id,
          qc_result: report.qc_result,
        };
      },
    });

    return result;
  }

  /**
   * etl.chroma.evidence_packet.build.v1
   *
   * Fan-in gate: only fires when all 4 readiness flags are set.
   * Assembles the deterministic EvidencePacketV1 from existing evidence records.
   * After success, calls markEvidenceReady() on asset_readiness.
   *
   * Idempotency key anchored on capture session hash (deterministic from session data).
   */
  async runEvidencePacketBuild(
    masterAssetId: string,
    opts?: { correlationId?: string },
  ): Promise<EtlRunResult<ChromaEvidencePacketResult>> {
    // Fan-in gate check — must be called after all 4 flags are set
    if (!this.runner.isEvidenceReady(masterAssetId)) {
      throw new EtlError(
        'E_DEP_NOT_READY',
        `Evidence not ready for master_asset_id=${masterAssetId} — not all readiness flags are set`,
      );
    }

    // Pre-compute session hash to anchor idempotency key
    const session = this.evidenceService.getCaptureSessionForMaster(masterAssetId);
    if (!session) {
      throw new EtlError(
        'E_DEP_NOT_READY',
        `No capture session found for master_asset_id=${masterAssetId}`,
      );
    }

    // Use session_id as the idempotency anchor (stable, ties packet to session)
    const idempotencyKey =
      `etl.chroma.evidence_packet.build.v1|master_asset:${masterAssetId}|session:${session.session_id}|v1`;

    const result = await this.runner.run<ChromaEvidencePacketResult>({
      jobName: 'etl.chroma.evidence_packet.build.v1',
      entityType: 'master_asset',
      entityId: masterAssetId,
      idempotencyKey,
      retryPolicy: 'dependency_wait',
      correlationId: opts?.correlationId,
      handler: async () => {
        const packet = this.evidenceService.assembleEvidencePacket(masterAssetId);
        if (!packet) {
          throw new EtlError(
            'E_DEP_NOT_READY',
            `assembleEvidencePacket returned null for master_asset_id=${masterAssetId}`,
          );
        }

        // Mark evidence ready in asset_readiness table
        this.runner.markEvidenceReady(masterAssetId, packet.evidence_packet_id as string);

        return {
          evidence_packet_id: packet.evidence_packet_id as string,
          master_asset_id: packet.master_asset_id as string,
          capture_session_hash: packet.capture_session_hash as string,
        };
      },
    });

    return result;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ARC Domain — Passport + Rights Pipeline
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * etl.arc.passport.issue.v1
   *
   * Issues a passport for a master asset. Requires evidence to be ready
   * (checked via isEvidenceReady gate).
   *
   * Idempotency key: master_asset_id + issuer_org_id + session_id
   * Because PassportService.issuePassport throws if a passport already exists,
   * idempotency prevents double-issue: the second call returns 'duplicate'.
   */
  async runPassportIssue(
    masterAssetId: string,
    issuerOrgId: string,
    opts?: { signerKeyId?: string; correlationId?: string },
  ): Promise<EtlRunResult<ArcPassportIssueResult>> {
    // Anchor idempotency key on evidence state
    const session = this.evidenceService.getCaptureSessionForMaster(masterAssetId);
    const sessionAnchor = session?.session_id ?? masterAssetId;

    const idempotencyKey =
      `etl.arc.passport.issue.v1|master_asset:${masterAssetId}|org:${issuerOrgId}|session:${sessionAnchor}|v1`;

    const result = await this.runner.run<ArcPassportIssueResult>({
      jobName: 'etl.arc.passport.issue.v1',
      entityType: 'master_asset',
      entityId: masterAssetId,
      idempotencyKey,
      retryPolicy: 'dependency_wait',
      correlationId: opts?.correlationId,
      handler: async () => {
        // Gate: evidence must be ready
        if (!this.runner.isEvidenceReady(masterAssetId)) {
          throw new EtlError(
            'E_DEP_NOT_READY',
            `Evidence not ready for master_asset_id=${masterAssetId}`,
          );
        }

        let passport;
        try {
          passport = this.passportService.issuePassport(masterAssetId, issuerOrgId, {
            signerKeyId: opts?.signerKeyId,
            reasonCode: 'initial',
            includeEvidence: true,
          });
        } catch (err: any) {
          // Passport already exists — treat as conflict (idempotent)
          if (err.message?.includes('already exists') || err.message?.includes('UNIQUE')) {
            throw new EtlError('E_CONFLICT', `Passport already exists for master_asset_id=${masterAssetId}`);
          }
          throw new EtlError('E_BUG', `issuePassport failed: ${err.message}`);
        }

        // Get the passport_id from what was stored
        const stored = this.passportService.getPassportByMaster(masterAssetId);
        const passportId = stored?.meta.passport_id ?? passport.passport_id;
        const passportHash = stored?.meta.current_version_id
          ? (this.db.prepare(
              `SELECT passport_hash FROM passport_versions WHERE version_id = ?`
            ).get(stored.meta.current_version_id) as any)?.passport_hash ?? ''
          : '';

        // Mark passport issued in asset_readiness
        if (passportId) {
          this.runner.markPassportIssued(masterAssetId, passportId);
        }

        return {
          passport_id: passportId,
          master_asset_id: masterAssetId,
          passport_hash: passportHash,
        };
      },
    });

    return result;
  }

  /**
   * etl.arc.rights.snapshot.compute.v1
   *
   * Triggered after a rights policy is published.
   * Evaluates the policy and stores a deterministic snapshot in rights_snapshots.
   *
   * Idempotency key: passport_id + policy_hash
   * Same policy content → same rights_now_hash → duplicate (no re-insert).
   */
  async runRightsSnapshotCompute(
    passportId: string,
    masterAssetId: string,
    policyJson: RelPolicyV1,
    createdBy: string,
    opts?: { context?: Partial<RightsEvalContextV1>; correlationId?: string },
  ): Promise<EtlRunResult<ArcRightsSnapshotResult>> {
    // Publish policy first (outside ETL run — publishPolicy is its own atomic op)
    const policyId = this.rightsEngine.publishPolicy(masterAssetId, policyJson, createdBy);

    // Hash the policy for idempotency key
    const { createHash } = await import('crypto');
    const policyHash = createHash('sha256')
      .update(JSON.stringify(policyJson))
      .digest('hex')
      .slice(0, 16); // first 16 hex chars sufficient for key

    const idempotencyKey =
      `etl.arc.rights.snapshot.compute.v1|passport:${passportId}|policy_hash:${policyHash}|v1`;

    const result = await this.runner.run<ArcRightsSnapshotResult>({
      jobName: 'etl.arc.rights.snapshot.compute.v1',
      entityType: 'passport',
      entityId: passportId,
      idempotencyKey,
      retryPolicy: 'default',
      correlationId: opts?.correlationId,
      handler: async () => {
        const snapshot = this.rightsEngine.computeSnapshot(
          passportId,
          masterAssetId,
          opts?.context,
        );

        if (!snapshot) {
          throw new EtlError(
            'E_DEP_NOT_READY',
            `No active policy found for master_asset_id=${masterAssetId} (policy_id=${policyId})`,
          );
        }

        return {
          snapshot_id: snapshot.snapshot_id,
          passport_id: snapshot.passport_id,
          rights_now_hash: snapshot.rights_now_hash,
        };
      },
    });

    return result;
  }

  /**
   * etl.arc.passport.revoke.v1
   *
   * Idempotency key: passport_id + reason_code + actor_id
   * Prevents double-revocations by the same actor for the same reason.
   */
  async runPassportRevoke(
    passportId: string,
    reasonCode: string,
    actorId: string,
    notes?: string,
    opts?: { correlationId?: string },
  ): Promise<EtlRunResult<ArcPassportRevokeResult>> {
    const idempotencyKey =
      `etl.arc.passport.revoke.v1|passport:${passportId}|reason:${reasonCode}|actor:${actorId}|v1`;

    const result = await this.runner.run<ArcPassportRevokeResult>({
      jobName: 'etl.arc.passport.revoke.v1',
      entityType: 'passport',
      entityId: passportId,
      idempotencyKey,
      retryPolicy: 'default',
      correlationId: opts?.correlationId,
      handler: async () => {
        try {
          this.passportService.revokePassport(passportId, reasonCode, actorId, notes);
        } catch (err: any) {
          if (err.message?.includes('not found')) {
            throw new EtlError('E_INPUT_INVALID', `Passport not found: ${passportId}`);
          }
          throw new EtlError('E_BUG', `revokePassport failed: ${err.message}`);
        }

        return { passport_id: passportId, reason_code: reasonCode };
      },
    });

    return result;
  }

  /**
   * etl.arc.passport.supersede.v1
   *
   * Idempotency key: passport_id + new_passport_id + reason_code
   * A specific supersession (to a specific new passport) is idempotent.
   */
  async runPassportSupersede(
    passportId: string,
    newPassportId: string,
    reasonCode: string,
    actorId: string,
    notes?: string,
    opts?: { correlationId?: string },
  ): Promise<EtlRunResult<ArcPassportSupersedeResult>> {
    const idempotencyKey =
      `etl.arc.passport.supersede.v1|passport:${passportId}|new:${newPassportId}|reason:${reasonCode}|v1`;

    const result = await this.runner.run<ArcPassportSupersedeResult>({
      jobName: 'etl.arc.passport.supersede.v1',
      entityType: 'passport',
      entityId: passportId,
      idempotencyKey,
      retryPolicy: 'default',
      correlationId: opts?.correlationId,
      handler: async () => {
        try {
          this.passportService.supersedePassport(
            passportId,
            newPassportId,
            reasonCode,
            actorId,
            notes,
          );
        } catch (err: any) {
          throw new EtlError('E_BUG', `supersedePassport failed: ${err.message}`);
        }

        return {
          passport_id: passportId,
          new_passport_id: newPassportId,
          reason_code: reasonCode,
        };
      },
    });

    return result;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // Eagle Domain — Print Production State Machine
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Core helper: wraps a PrintOrderStateMachine.transition() call in an
   * idempotent ETL job. Idempotency key = jobName + orderId + toStatus so
   * the same transition is never applied twice under the same ETL context.
   *
   * On invalid transition (state machine rejects): returns E_CONFLICT → deadletter.
   * On order not found: returns E_INPUT_INVALID → deadletter.
   */
  private async runPrintTransition(
    jobName: string,
    orderId: string,
    toStatus: PrintOrderStatus,
    extra?: Omit<TransitionRequest, 'orderId' | 'toStatus' | 'source'>,
    opts?: { correlationId?: string },
  ): Promise<EtlRunResult<EaglePrintJobTransitionResult>> {
    const idempotencyKey = `${jobName}|order:${orderId}|to:${toStatus}|v1`;

    return this.runner.run<EaglePrintJobTransitionResult>({
      jobName,
      entityType: 'print_order',
      entityId: orderId,
      idempotencyKey,
      retryPolicy: 'default',
      correlationId: opts?.correlationId,
      handler: async () => {
        const result: TransitionResult = this.printStateMachine.transition({
          orderId,
          toStatus,
          source: 'internal_print_api',
          ...extra,
        });

        if (!result.success) {
          // Distinguish state conflict vs missing order
          if (result.error?.includes('not found')) {
            throw new EtlError('E_INPUT_INVALID', result.error);
          }
          // Invalid transition = state machine conflict (deadletter immediately)
          throw new EtlError('E_CONFLICT', result.error ?? `Cannot transition to '${toStatus}'`);
        }

        return {
          order_id: result.orderId,
          from_status: result.fromStatus,
          to_status: result.toStatus,
          job_name: jobName,
        };
      },
    });
  }

  /**
   * etl.eagle.print_job.submit.v1
   * print_intent_created → print_job_issued
   * First transition: print job enters the Eagle production queue.
   */
  async runPrintJobSubmit(
    orderId: string,
    opts?: { actorPersonId?: string; note?: string; correlationId?: string },
  ): Promise<EtlRunResult<EaglePrintJobTransitionResult>> {
    return this.runPrintTransition(
      'etl.eagle.print_job.submit.v1',
      orderId,
      'print_job_issued',
      { actorPersonId: opts?.actorPersonId, note: opts?.note },
      opts,
    );
  }

  /**
   * etl.eagle.print_job.claim.v1
   * print_job_issued → claimed
   * Lab operator claims the job for production.
   */
  async runPrintJobClaim(
    orderId: string,
    assignedTo: string,
    opts?: { actorPersonId?: string; correlationId?: string },
  ): Promise<EtlRunResult<EaglePrintJobTransitionResult>> {
    return this.runPrintTransition(
      'etl.eagle.print_job.claim.v1',
      orderId,
      'claimed',
      { assignedTo, actorPersonId: opts?.actorPersonId },
      opts,
    );
  }

  /**
   * etl.eagle.print_job.start_printing.v1
   * claimed → printing
   * Physical print production begins.
   */
  async runPrintJobStartPrinting(
    orderId: string,
    opts?: { actorPersonId?: string; correlationId?: string },
  ): Promise<EtlRunResult<EaglePrintJobTransitionResult>> {
    return this.runPrintTransition(
      'etl.eagle.print_job.start_printing.v1',
      orderId,
      'printing',
      { actorPersonId: opts?.actorPersonId },
      opts,
    );
  }

  /**
   * etl.eagle.print_job.complete_print.v1
   * printing → printed_qc_pending
   * Physical printing done; awaiting QC inspection.
   */
  async runPrintJobCompletePrint(
    orderId: string,
    opts?: { actorPersonId?: string; note?: string; correlationId?: string },
  ): Promise<EtlRunResult<EaglePrintJobTransitionResult>> {
    return this.runPrintTransition(
      'etl.eagle.print_job.complete_print.v1',
      orderId,
      'printed_qc_pending',
      { actorPersonId: opts?.actorPersonId, note: opts?.note },
      opts,
    );
  }

  /**
   * etl.eagle.print_job.qc_pass.v1
   * printed_qc_pending → qc_passed
   * QC inspection passed; ready for packing.
   */
  async runPrintJobQcPass(
    orderId: string,
    opts?: { actorPersonId?: string; note?: string; correlationId?: string },
  ): Promise<EtlRunResult<EaglePrintJobTransitionResult>> {
    return this.runPrintTransition(
      'etl.eagle.print_job.qc_pass.v1',
      orderId,
      'qc_passed',
      { actorPersonId: opts?.actorPersonId, note: opts?.note },
      opts,
    );
  }

  /**
   * etl.eagle.print_job.qc_fail.v1
   * printed_qc_pending → qc_failed
   * QC inspection failed; order re-enters the queue (state machine allows
   * qc_failed → print_job_issued for re-issue).
   */
  async runPrintJobQcFail(
    orderId: string,
    opts?: { actorPersonId?: string; reasonCode?: string; note?: string; correlationId?: string },
  ): Promise<EtlRunResult<EaglePrintJobTransitionResult>> {
    return this.runPrintTransition(
      'etl.eagle.print_job.qc_fail.v1',
      orderId,
      'qc_failed',
      { actorPersonId: opts?.actorPersonId, reasonCode: opts?.reasonCode, note: opts?.note },
      opts,
    );
  }

  /**
   * etl.eagle.print_job.pack.v1
   * qc_passed → packed
   * Print packed and ready for shipment creation.
   */
  async runPrintJobPack(
    orderId: string,
    opts?: { actorPersonId?: string; correlationId?: string },
  ): Promise<EtlRunResult<EaglePrintJobTransitionResult>> {
    return this.runPrintTransition(
      'etl.eagle.print_job.pack.v1',
      orderId,
      'packed',
      { actorPersonId: opts?.actorPersonId },
      opts,
    );
  }

  /**
   * etl.eagle.print_job.create_shipment.v1
   * packed → shipment_created
   * Shipping label / carrier booking confirmed.
   */
  async runPrintJobCreateShipment(
    orderId: string,
    shipmentId: string,
    opts?: { actorPersonId?: string; correlationId?: string },
  ): Promise<EtlRunResult<EaglePrintJobTransitionResult>> {
    return this.runPrintTransition(
      'etl.eagle.print_job.create_shipment.v1',
      orderId,
      'shipment_created',
      { shipmentId, actorPersonId: opts?.actorPersonId },
      opts,
    );
  }

  /**
   * etl.eagle.print_job.ship.v1
   * shipment_created → shipped
   * Package handed to carrier; tracking number recorded.
   */
  async runPrintJobShip(
    orderId: string,
    trackingNumber: string,
    opts?: { actorPersonId?: string; correlationId?: string },
  ): Promise<EtlRunResult<EaglePrintJobTransitionResult>> {
    return this.runPrintTransition(
      'etl.eagle.print_job.ship.v1',
      orderId,
      'shipped',
      { trackingNumber, actorPersonId: opts?.actorPersonId },
      opts,
    );
  }

  /**
   * etl.eagle.print_job.deliver.v1
   * shipped → completed
   * Delivery confirmed; order complete.
   */
  async runPrintJobDeliver(
    orderId: string,
    opts?: { actorPersonId?: string; note?: string; correlationId?: string },
  ): Promise<EtlRunResult<EaglePrintJobTransitionResult>> {
    return this.runPrintTransition(
      'etl.eagle.print_job.deliver.v1',
      orderId,
      'completed',
      { actorPersonId: opts?.actorPersonId, note: opts?.note },
      opts,
    );
  }

  /**
   * etl.eagle.print_job.fail.v1
   * any → failed (from: print_job_issued, claimed, printing, qc_passed, packed, shipment_created, shipped)
   * Records an unrecoverable production failure.
   */
  async runPrintJobFail(
    orderId: string,
    reasonCode: string,
    opts?: { actorPersonId?: string; note?: string; correlationId?: string },
  ): Promise<EtlRunResult<EaglePrintJobTransitionResult>> {
    // Idempotency key includes reasonCode so different failure reasons produce separate jobs
    const idempotencyKey = `etl.eagle.print_job.fail.v1|order:${orderId}|reason:${reasonCode}|v1`;
    return this.runner.run<EaglePrintJobTransitionResult>({
      jobName: 'etl.eagle.print_job.fail.v1',
      entityType: 'print_order',
      entityId: orderId,
      idempotencyKey,
      retryPolicy: 'default',
      correlationId: opts?.correlationId,
      handler: async () => {
        const result = this.printStateMachine.transition({
          orderId,
          toStatus: 'failed',
          source: 'internal_print_api',
          reasonCode,
          actorPersonId: opts?.actorPersonId,
          note: opts?.note,
        });
        if (!result.success) {
          if (result.error?.includes('not found')) throw new EtlError('E_INPUT_INVALID', result.error);
          throw new EtlError('E_CONFLICT', result.error ?? `Cannot fail order '${orderId}'`);
        }
        return {
          order_id: result.orderId,
          from_status: result.fromStatus,
          to_status: result.toStatus,
          job_name: 'etl.eagle.print_job.fail.v1',
        };
      },
    });
  }

  /**
   * etl.eagle.print_job.cancel.v1
   * any → cancelled (from: print_intent_created, print_job_issued, claimed, qc_failed)
   * Customer or admin cancels the order.
   */
  async runPrintJobCancel(
    orderId: string,
    reasonCode: string,
    opts?: { actorPersonId?: string; note?: string; correlationId?: string },
  ): Promise<EtlRunResult<EaglePrintJobTransitionResult>> {
    const idempotencyKey = `etl.eagle.print_job.cancel.v1|order:${orderId}|reason:${reasonCode}|v1`;
    return this.runner.run<EaglePrintJobTransitionResult>({
      jobName: 'etl.eagle.print_job.cancel.v1',
      entityType: 'print_order',
      entityId: orderId,
      idempotencyKey,
      retryPolicy: 'default',
      correlationId: opts?.correlationId,
      handler: async () => {
        const result = this.printStateMachine.transition({
          orderId,
          toStatus: 'cancelled',
          source: 'internal_print_api',
          reasonCode,
          actorPersonId: opts?.actorPersonId,
          note: opts?.note,
        });
        if (!result.success) {
          if (result.error?.includes('not found')) throw new EtlError('E_INPUT_INVALID', result.error);
          throw new EtlError('E_CONFLICT', result.error ?? `Cannot cancel order '${orderId}'`);
        }
        return {
          order_id: result.orderId,
          from_status: result.fromStatus,
          to_status: result.toStatus,
          job_name: 'etl.eagle.print_job.cancel.v1',
        };
      },
    });
  }

  // ─── Delegated getters (for callers that need runner internals) ────────────

  /** Expose runner.isEvidenceReady for route-level checks. */
  isEvidenceReady(masterAssetId: string): boolean {
    return this.runner.isEvidenceReady(masterAssetId);
  }

  /** Expose runner.setReadinessFlag for external pipeline stages (e.g. Chroma webhook). */
  setReadinessFlag(
    masterAssetId: string,
    flag: 'has_master_hash' | 'has_fingerprint' | 'has_calibration' | 'has_qc',
  ): void {
    this.runner.setReadinessFlag(masterAssetId, flag);
  }

  /** Return underlying EtlRunner for admin/observability access. */
  getRunner(): EtlRunner {
    return this.runner;
  }
}
