import { randomUUID } from 'crypto';
import { createHash } from 'crypto';
import fs from 'fs/promises';
import { URL } from 'url';
import { assertCapturePrereqsForCertification } from './capturePrereqs.js';
import ObjectStorageService, { computeBufferHashes } from './objectStorage.js';

/**
 * Certification Service
 *
 * Implements EFA Optical Precision Lab Certification:
 * - Fidelity scoring + precision levels
 * - Digest-bound certification payloads
 * - Capture session + calibration context binding
 * - Public verification with provenance chain resolution
 */

const SHA256_PATTERN = /^[a-f0-9]{64}$/i;

type VerificationMethod = 'qr_scan' | 'nfc_tap' | 'web_lookup' | 'api';

export interface CertificationRequest {
  masterId: string;
  captureData: {
    lightTemperature: number; // Kelvin
    colorProfile: string;
    cameraSystem: string;
    lensSpec?: string;
    polarizationApplied: boolean;
    dynamicRangeStops?: number;
    colorAccuracyDeltaE: number; // Delta-E
    resolutionPPI: number;
    sharpnessScore?: number;
    grainPreservationScore?: number;
  };
  technicianPersonId: string;
  printAuthorized?: boolean;
  maxEditionSize?: number;
  commercialLicenseEligible?: boolean;
}

export interface Certification {
  certificateId: string;
  masterId: string;
  certificateNumber: string;
  fidelityScore: number;
  precisionLevel: number;
  captureData: any;
  certifyingTechnician: string;
  certificationDate: string;
  qrCodeHash: string;
  qrPayload: string;
  verificationUrl: string;
  printAuthorized: boolean;
  maxEditionSize?: number;
  binding: {
    assetDigestSha256: string;
    digestSource: string;
    captureSessionId: string;
    captureSessionSnapshot: Record<string, any>;
    calibrationContext: Record<string, any>;
    certificatePayloadHash: string;
  };
}

export class CertificationService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Issue new certification for master asset.
   */
  async issueCertificate(req: CertificationRequest): Promise<Certification> {
    const { masterId, captureData, technicianPersonId } = req;

    const masterAsset = this.db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(masterId);
    if (!masterAsset) {
      throw new Error(`Master asset '${masterId}' not found`);
    }

    const prereqs = assertCapturePrereqsForCertification(this.db, masterId);

    const existing = this.db.prepare('SELECT * FROM optical_certifications WHERE master_id = ?').get(masterId);
    if (existing) {
      throw new Error(`Certification already exists for master asset '${masterId}'`);
    }

    const fidelityScore = this.calculateFidelityScore(captureData);
    const precisionLevel = this.derivePrecisionLevel(fidelityScore);

    const certNumber = await this.generateCertificateNumber();
    const certificateId = randomUUID();
    const now = new Date().toISOString();

    const digestResolution = await this.resolveAssetDigest(masterId);
    this.assertMasterDigestConsistency(masterAsset, digestResolution.digest);

    const captureBinding = this.buildCaptureSessionSnapshot(masterId, prereqs.session_id);
    const calibrationContext = this.buildCalibrationContext(masterId, captureBinding);

    const certificationPayload = {
      certificate_id: certificateId,
      certificate_number: certNumber,
      master_id: masterId,
      issued_at: now,
      technician_person_id: technicianPersonId,
      fidelity_score: fidelityScore,
      precision_level: precisionLevel,
      asset_digest_sha256: digestResolution.digest,
      digest_source: digestResolution.source,
      capture_session_id: prereqs.session_id,
      capture_session_snapshot: captureBinding,
      calibration_context: calibrationContext,
      capture_metrics: captureData,
      issuance_policy: {
        print_authorized: req.printAuthorized !== false,
        max_edition_size: req.maxEditionSize || null,
        commercial_license_eligible: req.commercialLicenseEligible === true,
      },
    };

    const payloadHash = this.hashPayload(certificationPayload);
    const qrHash = this.generateQRHash(certNumber, masterId, payloadHash);
    const verificationUrl = this.resolveVerificationUrl(certNumber);
    const qrPayload = JSON.stringify({
      certificate_number: certNumber,
      qr_code_hash: qrHash,
      asset_digest_sha256: digestResolution.digest,
      certificate_payload_hash: payloadHash,
      verify_url: verificationUrl,
    });

    this.db
      .prepare(
        `
      INSERT INTO optical_certifications (
        certificate_id, master_id, certificate_number, fidelity_score, precision_level,
        light_temperature_k, color_profile, camera_system, lens_spec,
        polarization_applied, dynamic_range_stops,
        color_accuracy_delta_e, resolution_ppi, sharpness_score, grain_preservation_score,
        certifying_technician_person_id, certification_date, qr_code_hash,
        print_authorized, max_edition_size, commercial_license_eligible,
        asset_digest_sha256, digest_source, capture_session_id,
        capture_session_snapshot_json, calibration_context_json,
        certificate_payload_hash, verification_url, qr_payload,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        certificateId,
        masterId,
        certNumber,
        fidelityScore,
        precisionLevel,
        captureData.lightTemperature,
        captureData.colorProfile,
        captureData.cameraSystem,
        captureData.lensSpec || null,
        captureData.polarizationApplied ? 1 : 0,
        captureData.dynamicRangeStops || null,
        captureData.colorAccuracyDeltaE,
        captureData.resolutionPPI,
        captureData.sharpnessScore || null,
        captureData.grainPreservationScore || null,
        technicianPersonId,
        now,
        qrHash,
        req.printAuthorized !== false ? 1 : 0,
        req.maxEditionSize || null,
        req.commercialLicenseEligible ? 1 : 0,
        digestResolution.digest,
        digestResolution.source,
        prereqs.session_id,
        JSON.stringify(captureBinding),
        JSON.stringify(calibrationContext),
        payloadHash,
        verificationUrl,
        qrPayload,
        now,
      );

    this.db
      .prepare(
        `
      UPDATE master_assets
      SET is_certified = 1,
          certification_id = ?,
          asset_digest = ?,
          fingerprint_hash = ?,
          optical_precision_level = ?,
          color_managed = CASE WHEN color_managed = 1 THEN color_managed ELSE ? END,
          updated_at = ?
      WHERE master_id = ?
    `,
      )
      .run(
        certNumber,
        digestResolution.digest,
        digestResolution.digest,
        precisionLevel,
        captureData.colorProfile ? 1 : 0,
        now,
        masterId,
      );

    this.logger.info(
      {
        certificate_id: certificateId,
        certificate_number: certNumber,
        master_id: masterId,
        fidelity_score: fidelityScore,
        precision_level: precisionLevel,
        asset_digest_sha256: digestResolution.digest,
        capture_session_id: prereqs.session_id,
        certificate_payload_hash: payloadHash,
      },
      'Certification issued and bound to capture + digest context',
    );

    return {
      certificateId,
      masterId,
      certificateNumber: certNumber,
      fidelityScore,
      precisionLevel,
      captureData,
      certifyingTechnician: technicianPersonId,
      certificationDate: now,
      qrCodeHash: qrHash,
      qrPayload,
      verificationUrl,
      printAuthorized: req.printAuthorized !== false,
      maxEditionSize: req.maxEditionSize,
      binding: {
        assetDigestSha256: digestResolution.digest,
        digestSource: digestResolution.source,
        captureSessionId: prereqs.session_id,
        captureSessionSnapshot: captureBinding,
        calibrationContext,
        certificatePayloadHash: payloadHash,
      },
    };
  }

  /**
   * Calculate fidelity score (1-100) based on capture metrics.
   */
  calculateFidelityScore(data: CertificationRequest['captureData']): number {
    let score = 100;

    if (data.colorAccuracyDeltaE > 2) {
      score -= (data.colorAccuracyDeltaE - 2) * 5;
    }

    if (data.resolutionPPI < 300) {
      score -= Math.min(15, (300 - data.resolutionPPI) / 10);
    } else if (data.resolutionPPI >= 600) {
      score += 5;
    }

    if (!data.polarizationApplied) {
      score -= 5;
    }

    if (data.dynamicRangeStops && data.dynamicRangeStops >= 14) {
      score += 5;
    }

    if (data.sharpnessScore !== undefined) {
      score = score * 0.7 + data.sharpnessScore * 0.3;
    }

    if (data.grainPreservationScore !== undefined) {
      score = score * 0.8 + data.grainPreservationScore * 0.2;
    }

    return Math.max(50, Math.min(100, Math.round(score)));
  }

  /**
   * Derive precision level (1-5) from fidelity score.
   */
  derivePrecisionLevel(fidelityScore: number): number {
    if (fidelityScore >= 95) return 5;
    if (fidelityScore >= 85) return 4;
    if (fidelityScore >= 75) return 3;
    if (fidelityScore >= 65) return 2;
    return 1;
  }

  /**
   * Generate unique certificate number.
   */
  async generateCertificateNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const yearStart = `${year}-01-01`;
    const yearEnd = `${year + 1}-01-01`;

    const count: any = this.db
      .prepare(
        `
      SELECT COUNT(*) as total
      FROM optical_certifications
      WHERE certification_date >= ? AND certification_date < ?
    `,
      )
      .get(yearStart, yearEnd);

    const sequence = (count.total + 1).toString().padStart(5, '0');
    return `EFA-OPC-${year}-${sequence}`;
  }

  /**
   * Generate QR code hash for verification.
   */
  generateQRHash(certNumber: string, masterId: string, payloadHash: string): string {
    const data = `${certNumber}:${masterId}:${payloadHash}`;
    return createHash('sha256').update(data).digest('hex').substring(0, 32);
  }

  /**
   * Verify certificate by QR hash, certificate number, certificate id, QR payload, or verify URL.
   */
  verifyCertificate(identifier: string, method: VerificationMethod = 'web_lookup', verifierIp?: string): any {
    const cert = this.findCertificateByIdentifier(identifier);
    if (!cert) return null;

    const verificationId = randomUUID();
    this.db
      .prepare(
        `
      INSERT INTO certification_verifications (
        verification_id, certificate_id, verification_method, verifier_ip, verified_at
      ) VALUES (?, ?, ?, ?, ?)
    `,
      )
      .run(verificationId, cert.certificate_id, method, verifierIp || null, new Date().toISOString());

    // If the certificate has been revoked, return invalid status immediately
    // without recording a verification event for revoked certificates.
    if (cert.revoked_at) {
      return {
        valid: false,
        revoked: true,
        certificate_number: cert.certificate_number,
        certificate_id: cert.certificate_id,
        master_id: cert.master_id,
        revoked_at: cert.revoked_at,
        revoked_by: cert.revoked_by,
        revocation_reason: cert.revocation_reason,
        message: 'This certificate has been revoked and is no longer valid.',
      };
    }

    const captureSnapshot = this.parseJsonObject(cert.capture_session_snapshot_json) || {};
    const calibrationContext = this.parseJsonObject(cert.calibration_context_json) || {};

    const resolvedDigest = this.resolveVerificationDigest(cert);
    const provenanceChain = this.buildProvenanceChain(cert.master_id, cert.certificate_id);

    return {
      valid: true,
      revoked: false,
      certificate_number: cert.certificate_number,
      certificate_id: cert.certificate_id,
      master_id: cert.master_id,
      asset_title: cert.asset_title,
      creator_name: cert.creator_name,
      fidelity_score: cert.fidelity_score,
      precision_level: cert.precision_level,
      precision_label: this.getPrecisionLabel(cert.precision_level),
      certification_date: cert.certification_date,
      technician_name: cert.technician_name,
      print_authorized: Boolean(cert.print_authorized),
      commercial_license_eligible: Boolean(cert.commercial_license_eligible),
      verification_url: cert.verification_url || this.resolveVerificationUrl(cert.certificate_number),
      qr_code_hash: cert.qr_code_hash,
      binding: {
        asset_digest_sha256: resolvedDigest.digest,
        digest_source: resolvedDigest.source,
        digest_alignment: resolvedDigest.aligned_with_archive,
        capture_session_id: cert.capture_session_id || null,
        capture_session_snapshot: captureSnapshot,
        calibration_context: calibrationContext,
        certificate_payload_hash: cert.certificate_payload_hash || null,
      },
      provenance_chain: provenanceChain,
    };
  }

  /**
   * Get certification for master asset.
   */
  getCertification(masterId: string): any {
    const cert: any = this.db
      .prepare(
        `
      SELECT
        oc.*,
        ma.title as asset_title,
        ma.asset_digest as master_asset_digest,
        tech.full_name as technician_name
      FROM optical_certifications oc
      LEFT JOIN master_assets ma ON oc.master_id = ma.master_id
      LEFT JOIN people tech ON oc.certifying_technician_person_id = tech.person_id
      WHERE oc.master_id = ?
    `,
      )
      .get(masterId);

    if (!cert) return null;
    return this.hydrateCertification(cert);
  }

  /**
   * Get certification by certificate_id.
   */
  getCertificationById(certificateId: string): any {
    const cert: any = this.db
      .prepare(
        `
      SELECT
        oc.*,
        ma.title as asset_title,
        ma.asset_digest as master_asset_digest,
        ma.creator_person_id,
        creator.full_name as creator_name,
        tech.full_name as technician_name
      FROM optical_certifications oc
      LEFT JOIN master_assets ma ON oc.master_id = ma.master_id
      LEFT JOIN people creator ON ma.creator_person_id = creator.person_id
      LEFT JOIN people tech ON oc.certifying_technician_person_id = tech.person_id
      WHERE oc.certificate_id = ?
    `,
      )
      .get(certificateId);

    if (!cert) return null;
    return this.hydrateCertification(cert);
  }

  /**
   * Get precision level label.
   */
  getPrecisionLabel(level: number): string {
    const labels = ['Unknown', 'Basic', 'Standard', 'Professional', 'Gallery Grade', 'Museum Grade'];
    return labels[level] || 'Unknown';
  }

  /**
   * Mark physical certificate as issued.
   */
  markPhysicalCertificateIssued(certificateId: string, physicalCertNumber?: string): void {
    this.db
      .prepare(
        `
      UPDATE optical_certifications
      SET physical_certificate_issued = 1,
          physical_certificate_number = ?
      WHERE certificate_id = ?
    `,
      )
      .run(physicalCertNumber || null, certificateId);

    this.logger.info(
      {
        certificate_id: certificateId,
        physical_cert_number: physicalCertNumber,
      },
      'Physical certificate issued',
    );
  }

  private findCertificateByIdentifier(identifier: string): any | null {
    const statement = this.db.prepare(`
      SELECT
        oc.*,
        ma.title as asset_title,
        ma.creator_person_id,
        ma.asset_digest as master_asset_digest,
        p.full_name as creator_name,
        tech.full_name as technician_name,
        mas.content_fingerprint as archive_content_fingerprint,
        mas.is_archived as archive_is_archived,
        mas.archived_at as archive_archived_at
      FROM optical_certifications oc
      LEFT JOIN master_assets ma ON oc.master_id = ma.master_id
      LEFT JOIN people p ON ma.creator_person_id = p.person_id
      LEFT JOIN people tech ON oc.certifying_technician_person_id = tech.person_id
      LEFT JOIN master_asset_archive_state mas ON mas.master_id = oc.master_id
      WHERE oc.certificate_id = ?
         OR oc.qr_code_hash = ?
         OR oc.certificate_number = ?
         OR oc.qr_payload = ?
      LIMIT 1
    `);

    const candidates = this.expandIdentifierCandidates(identifier);
    for (const candidate of candidates) {
      const row = statement.get(candidate, candidate, candidate, candidate);
      if (row) return row;
    }

    return null;
  }

  private expandIdentifierCandidates(identifier: string): string[] {
    const trimmed = String(identifier || '').trim();
    const candidates = new Set<string>();
    if (trimmed.length > 0) candidates.add(trimmed);

    try {
      const parsedUrl = new URL(trimmed);
      const certificateNumber = parsedUrl.searchParams.get('certificate_number');
      const qrHash = parsedUrl.searchParams.get('qr_code_hash');
      const nested = parsedUrl.searchParams.get('identifier');
      if (certificateNumber && certificateNumber.trim()) candidates.add(certificateNumber.trim());
      if (qrHash && qrHash.trim()) candidates.add(qrHash.trim());
      if (nested && nested.trim()) candidates.add(nested.trim());
    } catch {
      // Identifier is not a URL.
    }

    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') {
        const certNumber = typeof parsed.certificate_number === 'string' ? parsed.certificate_number.trim() : '';
        const qrHash = typeof parsed.qr_code_hash === 'string' ? parsed.qr_code_hash.trim() : '';
        const certId = typeof parsed.certificate_id === 'string' ? parsed.certificate_id.trim() : '';
        if (certNumber) candidates.add(certNumber);
        if (qrHash) candidates.add(qrHash);
        if (certId) candidates.add(certId);
      }
    } catch {
      // Identifier is not JSON payload.
    }

    return Array.from(candidates);
  }

  private resolveVerificationDigest(cert: any): {
    digest: string | null;
    source: string;
    aligned_with_archive: boolean | null;
  } {
    const certDigest = this.normalizeSha256(cert.asset_digest_sha256);
    const masterDigest = this.normalizeSha256(cert.master_asset_digest);
    const archiveDigest = this.normalizeSha256(cert.archive_content_fingerprint);

    if (certDigest) {
      return {
        digest: certDigest,
        source: cert.digest_source || 'certificate_binding',
        aligned_with_archive: archiveDigest ? archiveDigest === certDigest : null,
      };
    }

    if (archiveDigest) {
      return {
        digest: archiveDigest,
        source: 'archive_fingerprint',
        aligned_with_archive: true,
      };
    }

    if (masterDigest) {
      return {
        digest: masterDigest,
        source: 'master_asset_asset_digest',
        aligned_with_archive: null,
      };
    }

    return {
      digest: null,
      source: 'unresolved',
      aligned_with_archive: null,
    };
  }

  private buildProvenanceChain(masterId: string, certificateId: string) {
    const lifecycleTransitions = this.db
      .prepare(
        `
      SELECT
        transition_id,
        from_state,
        to_state,
        actor_person_id,
        transition_reason,
        transition_metadata,
        created_at
      FROM lifecycle_transitions
      WHERE master_id = ?
      ORDER BY created_at ASC
    `,
      )
      .all(masterId);

    const provenanceEvents = this.db
      .prepare(
        `
      SELECT
        event_id,
        event_type,
        event_date,
        location,
        parties_involved,
        documentation,
        recorded_at,
        recorded_by
      FROM provenance_events
      WHERE master_id = ?
      ORDER BY event_date ASC
    `,
      )
      .all(masterId)
      .map((event: any) => ({
        ...event,
        parties_involved: this.parseJsonArray(event.parties_involved),
      }));

    const auditEvents = this.db
      .prepare(
        `
      SELECT
        event_id,
        timestamp,
        actor_person_id,
        action,
        object_type,
        object_id,
        reason_code,
        note,
        signature_hash
      FROM audit_events
      WHERE (object_type = 'master_asset' AND object_id = ?)
         OR (object_type = 'optical_certification' AND object_id = ?)
      ORDER BY timestamp ASC
      LIMIT 200
    `,
      )
      .all(masterId, certificateId);

    const archiveState = this.db
      .prepare(
        `
      SELECT
        content_fingerprint,
        fingerprint_calculated_at,
        is_archived,
        archived_at,
        archive_notes,
        fingerprint_source_file_id
      FROM master_asset_archive_state
      WHERE master_id = ?
      LIMIT 1
    `,
      )
      .get(masterId);

    return {
      lifecycle_transitions: lifecycleTransitions,
      provenance_events: provenanceEvents,
      audit_events: auditEvents,
      archive_state: archiveState
        ? {
            ...archiveState,
            is_archived: archiveState.is_archived === 1,
          }
        : null,
    };
  }

  private buildCaptureSessionSnapshot(masterId: string, sessionId: string): Record<string, any> {
    const session = this.db
      .prepare(
        `
      SELECT
        session_id,
        master_id,
        photographer_person_id,
        session_type,
        equipment_manifest,
        color_calibration_id,
        raw_file_count,
        processed_file_count,
        status,
        started_at,
        completed_at,
        notes,
        created_at
      FROM capture_sessions_v2
      WHERE session_id = ?
      LIMIT 1
    `,
      )
      .get(sessionId);

    if (!session) {
      return {
        session_id: sessionId,
        master_id: masterId,
        status: 'missing',
      };
    }

    const qcRows = this.db
      .prepare(
        `
      SELECT checkpoint_type, passed, score, notes, created_at
      FROM qc_checkpoints
      WHERE session_id = ?
      ORDER BY created_at ASC
    `,
      )
      .all(sessionId) as Array<any>;

    const passedCount = qcRows.filter((row) => row.passed === 1 || row.passed === true).length;
    const failedCount = qcRows.length - passedCount;
    const scored = qcRows
      .map((row) => (typeof row.score === 'number' ? row.score : null))
      .filter((score) => typeof score === 'number') as number[];

    const averageScore =
      scored.length > 0 ? Number((scored.reduce((sum, value) => sum + value, 0) / scored.length).toFixed(2)) : null;

    return {
      session_id: session.session_id,
      master_id: session.master_id,
      photographer_person_id: session.photographer_person_id,
      session_type: session.session_type,
      color_calibration_id: session.color_calibration_id || null,
      raw_file_count: session.raw_file_count,
      processed_file_count: session.processed_file_count,
      status: session.status,
      started_at: session.started_at,
      completed_at: session.completed_at,
      notes: session.notes || null,
      created_at: session.created_at,
      equipment_manifest: this.parseJsonObject(session.equipment_manifest) || {},
      qc_summary: {
        total_checkpoints: qcRows.length,
        passed_checkpoints: passedCount,
        failed_checkpoints: failedCount,
        average_score: averageScore,
      },
    };
  }

  private buildCalibrationContext(masterId: string, captureSnapshot: Record<string, any>): Record<string, any> {
    const equipmentManifest = captureSnapshot.equipment_manifest || {};

    const targetChart = this.readStringFromAny(
      equipmentManifest.color_checker,
      equipmentManifest.target_chart,
      equipmentManifest.color_target,
      equipmentManifest.calibration_target,
    );

    const profile = this.readStringFromAny(
      equipmentManifest.color_profile,
      equipmentManifest.profile,
      captureSnapshot?.color_profile,
    );

    let opticalSignals: Record<string, any> | null = null;
    try {
      const row = this.db
        .prepare(
          `
        SELECT
          color_target_detected,
          color_target_type,
          calibration_delta_e,
          glare_detected,
          glare_severity,
          illumination_uniformity,
          color_temperature_k,
          analyzed_at
        FROM optical_precision_signals
        WHERE master_id = ?
        ORDER BY analyzed_at DESC
        LIMIT 1
      `,
        )
        .get(masterId);

      if (row) {
        opticalSignals = {
          color_target_detected: row.color_target_detected === 1,
          color_target_type: row.color_target_type || null,
          calibration_delta_e: row.calibration_delta_e,
          glare_detected: row.glare_detected === 1,
          glare_severity: row.glare_severity || null,
          illumination_uniformity: row.illumination_uniformity,
          color_temperature_k: row.color_temperature_k,
          analyzed_at: row.analyzed_at || null,
        };
      }
    } catch {
      opticalSignals = null;
    }

    return {
      color_calibration_id: captureSnapshot.color_calibration_id || null,
      target_chart: targetChart,
      profile,
      equipment_manifest: equipmentManifest,
      optical_signals: opticalSignals,
    };
  }

  private async resolveAssetDigest(masterId: string): Promise<{ digest: string; source: string }> {
    const archiveState = this.db
      .prepare(
        `
      SELECT content_fingerprint
      FROM master_asset_archive_state
      WHERE master_id = ?
      LIMIT 1
    `,
      )
      .get(masterId);

    const archiveDigest = this.normalizeSha256(archiveState?.content_fingerprint);
    if (archiveDigest) {
      return { digest: archiveDigest, source: 'archive_fingerprint' };
    }

    const master = this.db.prepare('SELECT asset_digest FROM master_assets WHERE master_id = ?').get(masterId);
    const masterDigest = this.normalizeSha256(master?.asset_digest);
    if (masterDigest) {
      return { digest: masterDigest, source: 'master_asset_asset_digest' };
    }

    const mediaRow = this.db
      .prepare(
        `
      SELECT
        mf.file_id,
        mf.content_hash_sha256,
        mf.content_hash_sha512,
        mf.object_key,
        mf.file_path
      FROM master_asset_media mam
      JOIN media_files mf ON mf.file_id = mam.file_id
      WHERE mam.master_id = ?
        AND mam.media_role = 'primary'
        AND COALESCE(mf.is_deprecated, 0) = 0
      ORDER BY mam.created_at DESC
      LIMIT 1
    `,
      )
      .get(masterId);

    if (mediaRow) {
      let digest = this.normalizeSha256(mediaRow.content_hash_sha256);
      if (!digest) {
        const storage = ObjectStorageService.fromEnv();
        const buffer = await storage.readObjectBuffer({
          objectKey: mediaRow.object_key || null,
          legacyFilePath: mediaRow.file_path || null,
        });
        const hashes = computeBufferHashes(buffer);
        digest = hashes.sha256;

        this.db
          .prepare(
            `
          UPDATE media_files
          SET content_hash_sha256 = ?,
              content_hash_sha512 = ?,
              last_verified_at = ?
          WHERE file_id = ?
        `,
          )
          .run(hashes.sha256, hashes.sha512, new Date().toISOString(), mediaRow.file_id);
      }

      return {
        digest,
        source: 'media_primary_sha256',
      };
    }

    const assetFileRow = this.db
      .prepare(
        `
      SELECT file_id, content_hash_sha256, file_path
      FROM asset_files
      WHERE master_id = ?
        AND is_deprecated = 0
      ORDER BY
        CASE file_role
          WHEN 'tiff_master' THEN 0
          WHEN 'raw_source' THEN 1
          WHEN 'proof' THEN 2
          ELSE 9
        END,
        uploaded_at DESC
      LIMIT 1
    `,
      )
      .get(masterId);

    if (assetFileRow) {
      let digest = this.normalizeSha256(assetFileRow.content_hash_sha256);
      if (!digest) {
        const fileBuffer = await fs.readFile(assetFileRow.file_path);
        const hashes = computeBufferHashes(fileBuffer);
        digest = hashes.sha256;

        this.db
          .prepare(
            `
          UPDATE asset_files
          SET content_hash_sha256 = ?,
              content_hash_sha512 = ?
          WHERE file_id = ?
        `,
          )
          .run(hashes.sha256, hashes.sha512, assetFileRow.file_id);
      }

      return {
        digest,
        source: 'asset_file_sha256',
      };
    }

    throw {
      statusCode: 400,
      error: 'DIGEST_UNRESOLVED',
      reason: 'Unable to resolve immutable asset digest for certification',
    };
  }

  private assertMasterDigestConsistency(masterAsset: any, resolvedDigest: string) {
    const existingDigest = this.normalizeSha256(masterAsset?.asset_digest);
    if (existingDigest && existingDigest !== resolvedDigest) {
      throw {
        statusCode: 409,
        error: 'MASTER_DIGEST_MISMATCH',
        reason: 'Master asset digest conflicts with resolved certification digest',
      };
    }
  }

  private hashPayload(payload: unknown): string {
    return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  private resolveVerificationUrl(certificateNumber: string): string {
    const base = (
      process.env.PUBLIC_VERIFY_BASE_URL ||
      process.env.FRONTEND_URL ||
      process.env.PUBLIC_BASE_URL ||
      'http://127.0.0.1:3000'
    )
      .trim()
      .replace(/\/+$/, '');

    return `${base}/v1/public/verify-certificate?certificate_number=${encodeURIComponent(certificateNumber)}`;
  }

  private hydrateCertification(cert: any): any {
    const captureSnapshot = this.parseJsonObject(cert.capture_session_snapshot_json) || {};
    const calibrationContext = this.parseJsonObject(cert.calibration_context_json) || {};

    return {
      ...cert,
      precision_label: this.getPrecisionLabel(cert.precision_level),
      polarization_applied: Boolean(cert.polarization_applied),
      physical_certificate_issued: Boolean(cert.physical_certificate_issued),
      print_authorized: Boolean(cert.print_authorized),
      commercial_license_eligible: Boolean(cert.commercial_license_eligible),
      capture_session_snapshot: captureSnapshot,
      calibration_context: calibrationContext,
      binding: {
        asset_digest_sha256: this.normalizeSha256(cert.asset_digest_sha256),
        digest_source: cert.digest_source || null,
        capture_session_id: cert.capture_session_id || null,
        certificate_payload_hash: cert.certificate_payload_hash || null,
        verification_url: cert.verification_url || this.resolveVerificationUrl(cert.certificate_number),
      },
    };
  }

  private normalizeSha256(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const normalized = value.trim().toLowerCase();
    if (!SHA256_PATTERN.test(normalized)) return null;
    return normalized;
  }

  private parseJsonObject(raw: unknown): Record<string, any> | null {
    if (typeof raw !== 'string' || raw.trim().length === 0) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  private parseJsonArray(raw: unknown): string[] {
    if (typeof raw !== 'string' || raw.trim().length === 0) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((entry) => typeof entry === 'string') as string[];
    } catch {
      return [];
    }
  }

  private readStringFromAny(...values: unknown[]): string | null {
    for (const value of values) {
      if (typeof value === 'string' && value.trim().length > 0) {
        return value.trim();
      }
    }
    return null;
  }
}

export default CertificationService;
