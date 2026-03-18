/**
 * Evidence Service
 *
 * Manages passport-scoped evidence bundles:
 *   - evidence_capture_sessions
 *   - calibration_bundles
 *   - evidence_qc_reports
 *
 * Responsibilities:
 *   - CRUD for all three evidence tables
 *   - Produce a stable EvidencePacketV1 from a capture session
 *     (all hashes deterministic via sha256(JCS(...)))
 *   - Consumed by PassportService.issuePassport() + addPassportVersion()
 */

import { computeObjectHash } from './passportHasher.js';
import type { EvidencePacketV1, ISODateTime, Sha256Hex } from '../contracts/passportV1.js';

// ── Row types ────────────────────────────────────────────────────────────────

export interface CaptureSessionRow {
  session_id: string;
  master_asset_id: string;
  operator_id: string | null;
  capture_device_fingerprint: string | null;
  lighting_profile: string | null;       // JSON string
  polarization_profile: string | null;   // JSON string
  notes: string | null;
  started_at: string;
  completed_at: string | null;
  created_at: string;
}

export interface CalibrationBundleRow {
  bundle_id: string;
  session_id: string;
  icc_profile_name: string | null;
  target_chart_id: string | null;
  delta_e_stats: string | null;          // JSON string
  calibrated_at: string;
  calibration_hash: string;
}

export interface QcReportRow {
  report_id: string;
  session_id: string;
  checklist_json: string;                // JSON string
  qc_photos_manifest_hash: string | null;
  qc_result: 'pass' | 'fail' | 'conditional';
  qc_signed_at: string;
  qc_signer_key_id: string | null;
  created_at: string;
}

export interface CreateCaptureSessionOpts {
  masterAssetId: string;
  operatorId?: string;
  captureDeviceFingerprint?: string;
  lightingProfile?: Record<string, unknown>;
  polarizationProfile?: Record<string, unknown>;
  notes?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface CreateCalibrationBundleOpts {
  sessionId: string;
  iccProfileName?: string;
  targetChartId?: string;
  deltaEStats?: Record<string, unknown>;
  calibratedAt?: string;
}

export interface CreateQcReportOpts {
  sessionId: string;
  checklistJson: Record<string, unknown>;
  qcPhotosManifestHash?: string;
  qcResult: 'pass' | 'fail' | 'conditional';
  qcSignedAt?: string;
  qcSignerKeyId?: string;
}

// ── Service ───────────────────────────────────────────────────────────────────

export class EvidenceService {
  constructor(private db: any) {}

  // ── Capture Sessions ────────────────────────────────────────────────────────

  createCaptureSession(opts: CreateCaptureSessionOpts): CaptureSessionRow {
    const now = new Date().toISOString();
    const row: CaptureSessionRow = this.db
      .prepare(
        `INSERT INTO evidence_capture_sessions
           (master_asset_id, operator_id, capture_device_fingerprint,
            lighting_profile, polarization_profile, notes, started_at, completed_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING *`,
      )
      .get(
        opts.masterAssetId,
        opts.operatorId ?? null,
        opts.captureDeviceFingerprint ?? null,
        opts.lightingProfile ? JSON.stringify(opts.lightingProfile) : null,
        opts.polarizationProfile ? JSON.stringify(opts.polarizationProfile) : null,
        opts.notes ?? null,
        opts.startedAt ?? now,
        opts.completedAt ?? null,
        now,
      );

    if (!row) throw new Error('Failed to create evidence_capture_session');
    return row;
  }

  getCaptureSession(sessionId: string): CaptureSessionRow | null {
    return (
      this.db
        .prepare(`SELECT * FROM evidence_capture_sessions WHERE session_id = ?`)
        .get(sessionId) ?? null
    );
  }

  getCaptureSessionForMaster(masterAssetId: string): CaptureSessionRow | null {
    return (
      this.db
        .prepare(
          `SELECT * FROM evidence_capture_sessions
           WHERE master_asset_id = ?
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(masterAssetId) ?? null
    );
  }

  completeCaptureSession(sessionId: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(`UPDATE evidence_capture_sessions SET completed_at = ? WHERE session_id = ?`)
      .run(now, sessionId);
  }

  // ── Calibration Bundles ─────────────────────────────────────────────────────

  createCalibrationBundle(opts: CreateCalibrationBundleOpts): CalibrationBundleRow {
    const now = new Date().toISOString();

    // Compute deterministic calibration_hash from bundle metadata
    const calibrationHash = computeObjectHash({
      session_id: opts.sessionId,
      icc_profile_name: opts.iccProfileName ?? null,
      target_chart_id: opts.targetChartId ?? null,
      delta_e_stats: opts.deltaEStats ?? null,
      calibrated_at: opts.calibratedAt ?? now,
    });

    const row: CalibrationBundleRow = this.db
      .prepare(
        `INSERT INTO calibration_bundles
           (session_id, icc_profile_name, target_chart_id, delta_e_stats, calibrated_at, calibration_hash)
         VALUES (?, ?, ?, ?, ?, ?)
         RETURNING *`,
      )
      .get(
        opts.sessionId,
        opts.iccProfileName ?? null,
        opts.targetChartId ?? null,
        opts.deltaEStats ? JSON.stringify(opts.deltaEStats) : null,
        opts.calibratedAt ?? now,
        calibrationHash,
      );

    if (!row) throw new Error('Failed to create calibration_bundle');
    return row;
  }

  getCalibrationBundle(bundleId: string): CalibrationBundleRow | null {
    return (
      this.db
        .prepare(`SELECT * FROM calibration_bundles WHERE bundle_id = ?`)
        .get(bundleId) ?? null
    );
  }

  getLatestCalibrationForSession(sessionId: string): CalibrationBundleRow | null {
    return (
      this.db
        .prepare(
          `SELECT * FROM calibration_bundles WHERE session_id = ? ORDER BY calibrated_at DESC LIMIT 1`,
        )
        .get(sessionId) ?? null
    );
  }

  // ── QC Reports ──────────────────────────────────────────────────────────────

  createQcReport(opts: CreateQcReportOpts): QcReportRow {
    const now = new Date().toISOString();

    const row: QcReportRow = this.db
      .prepare(
        `INSERT INTO evidence_qc_reports
           (session_id, checklist_json, qc_photos_manifest_hash,
            qc_result, qc_signed_at, qc_signer_key_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         RETURNING *`,
      )
      .get(
        opts.sessionId,
        JSON.stringify(opts.checklistJson),
        opts.qcPhotosManifestHash ?? null,
        opts.qcResult,
        opts.qcSignedAt ?? now,
        opts.qcSignerKeyId ?? null,
        now,
      );

    if (!row) throw new Error('Failed to create evidence_qc_report');
    return row;
  }

  getQcReport(reportId: string): QcReportRow | null {
    return (
      this.db
        .prepare(`SELECT * FROM evidence_qc_reports WHERE report_id = ?`)
        .get(reportId) ?? null
    );
  }

  getLatestQcReportForSession(sessionId: string): QcReportRow | null {
    return (
      this.db
        .prepare(
          `SELECT * FROM evidence_qc_reports WHERE session_id = ? ORDER BY created_at DESC LIMIT 1`,
        )
        .get(sessionId) ?? null
    );
  }

  // ── Evidence Packet Assembly ─────────────────────────────────────────────────

  /**
   * Assemble an EvidencePacketV1 from all available evidence for a master asset.
   * Loads: most recent capture session → most recent calibration bundle → most recent QC report.
   * All hashes computed deterministically via sha256(JCS(row_data)).
   *
   * Returns null if no capture session exists (no evidence to assemble).
   */
  assembleEvidencePacket(masterAssetId: string): EvidencePacketV1 | null {
    const now = new Date().toISOString() as ISODateTime;

    const session = this.getCaptureSessionForMaster(masterAssetId);
    if (!session) return null;

    // Calibration bundle (optional)
    const calibration = this.getLatestCalibrationForSession(session.session_id);

    // QC report (optional)
    const qcReport = this.getLatestQcReportForSession(session.session_id);

    // Compute hashes deterministically
    const captureSessionHash = computeObjectHash({
      session_id: session.session_id,
      master_asset_id: session.master_asset_id,
      operator_id: session.operator_id,
      capture_device_fingerprint: session.capture_device_fingerprint,
      started_at: session.started_at,
      completed_at: session.completed_at,
    }) as unknown as Sha256Hex;

    const calibrationBundleHash: Sha256Hex | undefined = calibration
      ? (calibration.calibration_hash as unknown as Sha256Hex)
      : undefined;

    const qcReportHash: Sha256Hex | undefined = qcReport
      ? (computeObjectHash({
          report_id: qcReport.report_id,
          session_id: qcReport.session_id,
          qc_result: qcReport.qc_result,
          qc_signed_at: qcReport.qc_signed_at,
          checklist_json: qcReport.checklist_json,
          qc_photos_manifest_hash: qcReport.qc_photos_manifest_hash,
        }) as unknown as Sha256Hex)
      : undefined;

    // Artifact manifest from media files
    const mediaRows: any[] = this.db
      .prepare(
        `SELECT mf.file_id, mf.file_size_bytes, mf.mime_type
         FROM media_files mf
         JOIN master_asset_media mam ON mam.file_id = mf.file_id
         WHERE mam.master_id = ?
         ORDER BY mf.uploaded_at DESC LIMIT 5`,
      )
      .all(masterAssetId);

    const artifactManifest = mediaRows.map((m, i) => ({
      file_id: m.file_id,
      role: (i === 0 ? 'primary' : 'derivative') as 'primary' | 'derivative',
      content_hash: computeObjectHash({ file_id: m.file_id, size: m.file_size_bytes }),
      size_bytes: m.file_size_bytes ?? 0,
      mime_type: m.mime_type ?? 'application/octet-stream',
    }));

    const packetId = computeObjectHash({
      master_asset_id: masterAssetId,
      session_id: session.session_id,
      assembled_at: now,
    }) as unknown as string;

    return {
      evidence_packet_id: packetId,
      master_asset_id: masterAssetId,
      capture_session_id: session.session_id,
      capture_session_hash: captureSessionHash,
      calibration_bundle_id: calibration?.bundle_id,
      calibration_bundle_hash: calibrationBundleHash,
      qc_report_id: qcReport?.report_id,
      qc_report_hash: qcReportHash,
      artifact_manifest: artifactManifest,
      assembled_at: now,
    };
  }

  // ── Stats ────────────────────────────────────────────────────────────────────

  getStats(): {
    total_sessions: number;
    total_calibrations: number;
    total_qc_reports: number;
    pass_rate: number;
  } {
    const sessions: any = this.db
      .prepare(`SELECT COUNT(*) as c FROM evidence_capture_sessions`)
      .get();
    const calibrations: any = this.db
      .prepare(`SELECT COUNT(*) as c FROM calibration_bundles`)
      .get();
    const qcTotal: any = this.db
      .prepare(`SELECT COUNT(*) as c FROM evidence_qc_reports`)
      .get();
    const qcPass: any = this.db
      .prepare(`SELECT COUNT(*) as c FROM evidence_qc_reports WHERE qc_result = 'pass'`)
      .get();

    const totalQc = qcTotal?.c ?? 0;
    const passCount = qcPass?.c ?? 0;

    return {
      total_sessions: sessions?.c ?? 0,
      total_calibrations: calibrations?.c ?? 0,
      total_qc_reports: totalQc,
      pass_rate: totalQc > 0 ? Math.round((passCount / totalQc) * 1000) / 1000 : 0,
    };
  }
}
