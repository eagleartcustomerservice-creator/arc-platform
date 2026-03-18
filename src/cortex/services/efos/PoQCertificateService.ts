import { randomUUID, createHash } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';

export interface PoQCertificatePayload {
  jobId: string;
  cmsSessionId: string | null;
  renderFingerprint: string | null;
  manifestHash: string | null;
  calibrationSnapshot: Record<string, unknown>;
  driftState: Record<string, unknown>;
  stageChecksums: Record<string, unknown>;
  attestationHash: string | null;
  merkleRoot: string | null;
  chainTxHash: string | null;
}

export interface PoQCertificate {
  certificateId: string;
  jobId: string;
  certificateHash: string;
  payload: PoQCertificatePayload;
  status: 'active' | 'revoked' | 'expired';
  createdAt: string;
  verified?: boolean;
  verificationDetails?: Record<string, unknown>;
}

export class PoQCertificateService {
  constructor(
    private readonly db: Database,
    private readonly logger: FastifyBaseLogger,
  ) {}

  generate(jobId: string): PoQCertificate {
    const certificateId = randomUUID();
    const createdAt = new Date().toISOString();

    // Gather print job data
    let printJob: { job_id: string; printer_family: string | null; status: string; manifest_id: string | null } | undefined;
    try {
      printJob = this.db.prepare(`
        SELECT job_id, printer_family, status, manifest_id
        FROM efos_print_jobs
        WHERE job_id = ?
      `).get(jobId) as typeof printJob;
    } catch { /* table schema mismatch */ }

    const printerId = printJob?.printer_family ?? null;

    // Gather CMS session data (schema: id, asset_id, input_object_key, ...)
    let cmsSessionId: string | null = null;
    let cpcSnapshot: string | null = null;
    try {
      const cms = this.db.prepare(`
        SELECT id, cpc_snapshot_json, cpc_snapshot_sha256
        FROM cms_sessions
        ORDER BY created_at DESC
        LIMIT 1
      `).get() as { id: string; cpc_snapshot_json: string | null; cpc_snapshot_sha256: string | null } | undefined;
      if (cms) {
        cmsSessionId = cms.id;
        cpcSnapshot = cms.cpc_snapshot_sha256;
      }
    } catch { /* table may not exist or have different schema */ }

    // Gather calibration state for the printer
    let calibrationSnapshot: Record<string, unknown> = {};
    if (printerId) {
      try {
        const cal = this.db.prepare(`
          SELECT cal_id, status, approved_at, created_at
          FROM efos_calibration_states
          WHERE printer_id = ?
          ORDER BY created_at DESC
          LIMIT 1
        `).get(printerId) as { cal_id: string; status: string; approved_at: string | null; created_at: string } | undefined;
        if (cal) {
          calibrationSnapshot = { calibrationId: cal.cal_id, status: cal.status, calibratedAt: cal.approved_at ?? cal.created_at };
        }
      } catch { /* schema mismatch */ }
    }

    // Gather drift state
    let driftState: Record<string, unknown> = {};
    if (printerId) {
      try {
        const drift = this.db.prepare(`
          SELECT last_delta_e_mean, last_qa_at, profile_id
          FROM efos_drift_state
          WHERE printer_device_id = ?
          ORDER BY last_qa_at DESC
          LIMIT 1
        `).get(printerId) as { last_delta_e_mean: number; last_qa_at: string; profile_id: string } | undefined;
        if (drift) {
          driftState = { driftDeltaE: drift.last_delta_e_mean, lastMeasuredAt: drift.last_qa_at, profileId: drift.profile_id };
        }
      } catch { /* schema mismatch */ }
    }

    // Gather stage checksums from print job manifest
    let stageChecksums: Record<string, unknown> = {};
    try {
      const manifest = this.db.prepare(`
        SELECT raster_manifest_json
        FROM efos_print_jobs
        WHERE job_id = ? AND raster_manifest_json IS NOT NULL
        LIMIT 1
      `).get(jobId) as { raster_manifest_json: string } | undefined;
      if (manifest?.raster_manifest_json) {
        try { stageChecksums = JSON.parse(manifest.raster_manifest_json); } catch { /* ignore */ }
      }
    } catch { /* schema mismatch */ }

    // Gather chain anchor
    let chainTxHash: string | null = null;
    let merkleRoot: string | null = null;
    try {
      const anchor = this.db.prepare(`
        SELECT tx_hash, commitment_sha256
        FROM efos_anchor_jobs
        WHERE ref_id = ? AND tx_hash IS NOT NULL
        ORDER BY created_at DESC
        LIMIT 1
      `).get(jobId) as { tx_hash: string; commitment_sha256: string } | undefined;
      if (anchor) {
        chainTxHash = anchor.tx_hash;
        merkleRoot = anchor.commitment_sha256;
      }
    } catch { /* schema mismatch */ }

    const manifestHash = printJob?.manifest_id ?? null;
    const attestationHash = manifestHash
      ? createHash('sha256').update(manifestHash, 'utf8').digest('hex')
      : (cpcSnapshot ? createHash('sha256').update(cpcSnapshot, 'utf8').digest('hex') : null);

    const payload: PoQCertificatePayload = {
      jobId,
      cmsSessionId,
      renderFingerprint: null,
      manifestHash,
      calibrationSnapshot,
      driftState,
      stageChecksums,
      attestationHash,
      merkleRoot,
      chainTxHash,
    };

    const payloadStr = JSON.stringify(payload, Object.keys(payload).sort());
    const certificateHash = createHash('sha256').update(payloadStr, 'utf8').digest('hex');

    this.db.prepare(`
      INSERT INTO cortex_poq_certificates
        (certificate_id, job_id, cms_session_id, render_fingerprint, manifest_hash,
         calibration_snapshot_json, drift_state_json, stage_checksums_json,
         attestation_hash, merkle_root, chain_tx_hash, certificate_hash, payload_json,
         status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
    `).run(
      certificateId,
      jobId,
      payload.cmsSessionId,
      payload.renderFingerprint,
      payload.manifestHash,
      JSON.stringify(calibrationSnapshot),
      JSON.stringify(driftState),
      JSON.stringify(stageChecksums),
      attestationHash,
      merkleRoot,
      chainTxHash,
      certificateHash,
      JSON.stringify(payload),
      createdAt,
    );

    this.logger.info({ certificateId, jobId }, 'Generated PoQ certificate');

    return {
      certificateId,
      jobId,
      certificateHash,
      payload,
      status: 'active',
      createdAt,
    };
  }

  verify(certificateId: string): PoQCertificate | null {
    const row = this.db.prepare(`
      SELECT certificate_id, job_id, certificate_hash, payload_json, status,
             created_at, revoked_at, revocation_reason
      FROM cortex_poq_certificates
      WHERE certificate_id = ?
    `).get(certificateId) as {
      certificate_id: string;
      job_id: string;
      certificate_hash: string;
      payload_json: string;
      status: string;
      created_at: string;
      revoked_at: string | null;
      revocation_reason: string | null;
    } | undefined;

    if (!row) return null;

    const payload: PoQCertificatePayload = JSON.parse(row.payload_json);

    // Re-hash payload to verify integrity
    const recomputedStr = JSON.stringify(payload, Object.keys(payload).sort());
    const recomputedHash = createHash('sha256').update(recomputedStr, 'utf8').digest('hex');
    const hashValid = recomputedHash === row.certificate_hash;

    const verificationDetails: Record<string, unknown> = {
      hashValid,
      storedHash: row.certificate_hash,
      recomputedHash,
      statusAtVerification: row.status,
      hasChainAnchor: !!payload.chainTxHash,
      hasAttestation: !!payload.attestationHash,
      hasMerkleRoot: !!payload.merkleRoot,
    };

    if (row.status === 'revoked') {
      verificationDetails.revokedAt = row.revoked_at;
      verificationDetails.revocationReason = row.revocation_reason;
    }

    return {
      certificateId: row.certificate_id,
      jobId: row.job_id,
      certificateHash: row.certificate_hash,
      payload,
      status: row.status as PoQCertificate['status'],
      createdAt: row.created_at,
      verified: hashValid && row.status === 'active',
      verificationDetails,
    };
  }

  revoke(certificateId: string, reason: string): boolean {
    const result = this.db.prepare(`
      UPDATE cortex_poq_certificates
      SET status = 'revoked', revoked_at = datetime('now'), revocation_reason = ?
      WHERE certificate_id = ? AND status = 'active'
    `).run(reason, certificateId);

    return result.changes > 0;
  }
}
