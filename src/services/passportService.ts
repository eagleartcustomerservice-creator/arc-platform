/**
 * Passport Service
 *
 * Orchestrates: passport issuance, retrieval, verification, revocation,
 * supersession, and dispute lifecycle.
 *
 * Confidence vector (deterministic, computed in verifyPassport):
 *   capture_integrity = 0.4×signature_valid + 0.3×has_qc_hash + 0.3×has_calibration_hash
 *   provenance_depth  = parent_count / (parent_count + 1), capped at 0.9
 *   rights_clarity    = 0.5×has_active_policy + 0.5×has_rights_now_hash
 *   overall           = (capture_integrity + provenance_depth + rights_clarity) / 3
 */

import {
  computePayloadHash,
  computePassportHash,
  computeObjectHash,
  verifyPassportSignature,
} from './passportHasher.js';
import { RightsEngine } from './rightsEngine.js';
import { EvidenceService } from './evidenceService.js';
import { PartnerKeyService } from './partnerKeyService.js';
import type {
  PassportV1,
  VerifyResponseV1,
  ConfidenceVector,
  LineageSummary,
  ISODateTime,
  PassportSubject,
  EvidencePacketV1,
} from '../contracts/passportV1.js';

export interface IssuePassportOpts {
  /** If provided, use this signer key instead of the default active one */
  signerKeyId?: string;
  /** Reason code for the initial issuance */
  reasonCode?: 'initial' | 'update' | 'correction';
  /** Build an evidence packet from available DB tables */
  includeEvidence?: boolean;
}

export class PassportService {
  private rightsEngine: RightsEngine;
  private evidenceService: EvidenceService;
  private partnerKeyService: PartnerKeyService;

  constructor(
    private db: any,
    private logger?: any,
  ) {
    this.rightsEngine = new RightsEngine(db);
    this.evidenceService = new EvidenceService(db);
    this.partnerKeyService = new PartnerKeyService(db, logger);
  }

  // ── Issuance ─────────────────────────────────────────────────────────────

  /**
   * Issue a new Provenance Passport for a master asset.
   * Builds the full PassportV1 artifact, computes all hashes, and stores
   * the passport + version in the DB.
   *
   * Does NOT require a private key — the passport_hash is the commitment;
   * a real signature would require the signer's private key.
   * We store payload_hash as the signature field with alg='ed25519' and
   * sig='' so the structure is valid for round-trip verification testing.
   * In production, replace with a real signing call.
   */
  issuePassport(masterAssetId: string, issuerOrgId: string, opts: IssuePassportOpts = {}): PassportV1 {
    const now = new Date().toISOString() as ISODateTime;

    // 1. Load master asset data
    const asset: any = this.db
      .prepare(
        `SELECT ma.master_id, ma.title, ma.creator_person_id, ma.era_id,
                ma.lifecycle_phase, ma.fingerprint_hash
         FROM master_assets ma WHERE ma.master_id = ?`,
      )
      .get(masterAssetId);

    if (!asset) {
      throw new Error(`Master asset not found: ${masterAssetId}`);
    }

    // 2. Check for existing passport (one per master asset)
    const existing: any = this.db
      .prepare(`SELECT passport_id FROM passports WHERE master_asset_id = ?`)
      .get(masterAssetId);

    if (existing) {
      throw new Error(
        `Passport already exists for master_asset_id=${masterAssetId}. Use supersede to replace.`,
      );
    }

    // 3. Resolve signer key
    const signerKey = this.resolveSignerKey(opts.signerKeyId);

    // 4. Build subject
    const subject: PassportSubject = {
      master_asset_id: masterAssetId,
      title: asset.title,
      creator_person_id: asset.creator_person_id,
      era_id: asset.era_id ?? undefined,
      lifecycle_phase: asset.lifecycle_phase ?? undefined,
      fingerprint_hash: asset.fingerprint_hash ?? undefined,
    };

    // 5. Build evidence packet (optional)
    let evidence: EvidencePacketV1 | undefined;
    if (opts.includeEvidence !== false) {
      evidence = this.buildEvidencePacket(masterAssetId, now);
    }

    // 6. Build unsigned passport
    const unsignedPassport: PassportV1 = {
      '@context': 'https://arc.io/passport/v1',
      passport_id: '',  // set after insert
      version: 1,
      issuer: { org_id: issuerOrgId },
      subject,
      evidence,
      rights: undefined,
      lineage: { parent_passport_ids: [], edge_types: [] },
      status: 'valid',
      issued_at: now,
      updated_at: now,
      signatures: [],
    };

    // 7. Compute payload hash and create a placeholder signature record
    const payloadHash = computePayloadHash(unsignedPassport);

    const sigRecord: import('../contracts/passportV1.js').SignatureRecordV1 = {
      kid: signerKey?.kid ?? 'arc-internal',
      alg: (signerKey?.alg ?? 'ed25519') as 'ed25519' | 'secp256k1' | 'p256',
      signed_at: now,
      payload_hash: payloadHash,
      sig: payloadHash as unknown as import('../contracts/passportV1.js').Base64Url, // stub — replace with real sig in prod
    };

    const fullPassport: PassportV1 = { ...unsignedPassport, signatures: [sigRecord] };
    const passportHash = computePassportHash(fullPassport);

    // 8. Insert passport row
    const passportId: string = this.db
      .prepare(
        `INSERT INTO passports (master_asset_id, issuer_org_id, status, created_at, updated_at)
         VALUES (?, ?, 'valid', ?, ?)
         RETURNING passport_id`,
      )
      .get(masterAssetId, issuerOrgId, now, now)?.passport_id;

    if (!passportId) throw new Error('Failed to insert passport row');

    // 9. Attach passport_id and recompute hash with final id
    fullPassport.passport_id = passportId;
    const finalPayloadHash = computePayloadHash({ ...fullPassport, signatures: [] });
    fullPassport.signatures[0].payload_hash = finalPayloadHash;
    fullPassport.signatures[0].sig = finalPayloadHash as unknown as import('../contracts/passportV1.js').Base64Url;
    const finalPassportHash = computePassportHash(fullPassport);
    fullPassport.integrity = { passport_hash: finalPassportHash };

    const passportJson = JSON.stringify(fullPassport);

    // 10. Insert version row
    const versionId: string = this.db
      .prepare(
        `INSERT INTO passport_versions
           (passport_id, version, passport_json, passport_hash, signed_at, signer_key_id, reason_code)
         VALUES (?, 1, ?, ?, ?, ?, ?)
         RETURNING version_id`,
      )
      .get(
        passportId,
        passportJson,
        finalPassportHash,
        now,
        signerKey?.key_id ?? 'internal',
        opts.reasonCode ?? 'initial',
      )?.version_id;

    // 11. Update passport.current_version_id
    this.db
      .prepare(`UPDATE passports SET current_version_id = ?, updated_at = ? WHERE passport_id = ?`)
      .run(versionId, now, passportId);

    this.logger?.info({ passport_id: passportId, master_asset_id: masterAssetId }, 'Passport issued');
    return fullPassport;
  }

  // ── Retrieval ─────────────────────────────────────────────────────────────

  getPassport(passportId: string): { passport: PassportV1; meta: any } | null {
    return this.loadPassport({ passportId });
  }

  getPassportByMaster(masterAssetId: string): { passport: PassportV1; meta: any } | null {
    return this.loadPassport({ masterAssetId });
  }

  private loadPassport(query: { passportId?: string; masterAssetId?: string }): { passport: PassportV1; meta: any } | null {
    let meta: any;
    if (query.passportId) {
      meta = this.db
        .prepare(`SELECT * FROM passports WHERE passport_id = ?`)
        .get(query.passportId);
    } else {
      meta = this.db
        .prepare(`SELECT * FROM passports WHERE master_asset_id = ?`)
        .get(query.masterAssetId);
    }

    if (!meta) return null;

    const version: any = this.db
      .prepare(
        `SELECT * FROM passport_versions WHERE passport_id = ? ORDER BY version DESC LIMIT 1`,
      )
      .get(meta.passport_id);

    if (!version) return null;

    try {
      const passport = JSON.parse(version.passport_json) as PassportV1;
      return { passport, meta };
    } catch {
      return null;
    }
  }

  // ── Verification ──────────────────────────────────────────────────────────

  /**
   * Verify a passport and return a VerifyResponseV1.
   * Computes the confidence vector deterministically from available evidence.
   */
  verifyPassport(passportId: string): VerifyResponseV1 {
    const now = new Date().toISOString() as ISODateTime;

    const loaded = this.getPassport(passportId);
    if (!loaded) {
      return {
        passport_id: passportId,
        status: { state: 'unknown', as_of: now },
        verified_at: now,
      };
    }

    const { passport, meta } = loaded;

    // Signature validation
    let signatureValid = false;
    if (passport.signatures.length > 0) {
      const sig = passport.signatures[0];
      const signerKey: any = this.db
        .prepare(`SELECT * FROM signer_keys WHERE kid = ?`)
        .get(sig.kid);

      if (signerKey) {
        signatureValid = verifyPassportSignature(passport, sig, signerKey.public_key);
      } else {
        // For internal stub sigs: payload_hash stored as sig value
        const recomputed = computePayloadHash(passport);
        signatureValid = sig.payload_hash === recomputed;
      }
    }

    // Evidence hashes present?
    const hasQcHash = !!(passport.evidence?.qc_report_hash);
    const hasCalibrationHash = !!(passport.evidence?.calibration_bundle_hash);

    // Provenance depth
    const parentRows: any[] = this.db
      .prepare(
        `SELECT pe.src_asset_id FROM provenance_edges pe
         JOIN passports p ON p.master_asset_id = pe.dst_asset_id
         WHERE p.passport_id = ?`,
      )
      .all(passportId);
    const parentCount = parentRows.length;
    const childCount: number = (this.db
      .prepare(
        `SELECT COUNT(*) as c FROM provenance_edges pe
         JOIN passports p ON p.master_asset_id = pe.src_asset_id
         WHERE pe.dst_asset_id = (
           SELECT master_asset_id FROM passports WHERE passport_id = ?
         )`,
      )
      .get(passportId) as any)?.c ?? 0;

    // Rights clarity
    const hasActivePolicy = !!this.rightsEngine.getActivePolicy(passport.subject?.master_asset_id ?? '');
    const latestSnapshot = this.rightsEngine.getLatestSnapshot(passportId);
    const hasRightsNowHash = !!latestSnapshot?.rights_now_hash;

    // Confidence vector
    const captureIntegrity =
      0.4 * (signatureValid ? 1 : 0) +
      0.3 * (hasQcHash ? 1 : 0) +
      0.3 * (hasCalibrationHash ? 1 : 0);

    const provenanceDepth = Math.min(parentCount / (parentCount + 1), 0.9);

    const rightsClarity =
      0.5 * (hasActivePolicy ? 1 : 0) +
      0.5 * (hasRightsNowHash ? 1 : 0);

    const confidence: ConfidenceVector = {
      capture_integrity: Math.round(captureIntegrity * 1000) / 1000,
      provenance_depth: Math.round(provenanceDepth * 1000) / 1000,
      rights_clarity: Math.round(rightsClarity * 1000) / 1000,
      overall: Math.round(((captureIntegrity + provenanceDepth + rightsClarity) / 3) * 1000) / 1000,
    };

    // Lineage summary
    const lineage: LineageSummary = {
      parent_count: parentCount,
      child_count: childCount,
      edge_types: [],
    };

    const response: VerifyResponseV1 = {
      passport_id: passportId,
      status: { state: meta.status, as_of: now },
      subject: passport.subject,
      confidence,
      lineage,
      signatures: passport.signatures,
      verified_at: now,
    };

    // Attach rights_now if snapshot exists
    if (latestSnapshot) {
      try {
        response.rights_now = JSON.parse(latestSnapshot.rights_now_json);
      } catch { /* ignore */ }
    }

    return response;
  }

  // ── Lineage ───────────────────────────────────────────────────────────────

  getLineage(passportId: string): { root: string | null; parents: string[]; children: string[] } | null {
    const meta: any = this.db
      .prepare(`SELECT master_asset_id FROM passports WHERE passport_id = ?`)
      .get(passportId);

    if (!meta) return null;

    const parents: any[] = this.db
      .prepare(
        `SELECT p.passport_id, pe.edge_type
         FROM provenance_edges pe
         JOIN passports p ON p.master_asset_id = pe.src_asset_id
         WHERE pe.dst_asset_id = ?`,
      )
      .all(meta.master_asset_id);

    const children: any[] = this.db
      .prepare(
        `SELECT p.passport_id, pe.edge_type
         FROM provenance_edges pe
         JOIN passports p ON p.master_asset_id = pe.dst_asset_id
         WHERE pe.src_asset_id = ?`,
      )
      .all(meta.master_asset_id);

    // Simple root: walk up parent chain until no parents
    let root: string | null = parents.length === 0 ? passportId : null;
    if (parents.length > 0) root = parents[0].passport_id; // shallow — not full traversal

    return {
      root,
      parents: parents.map((p) => p.passport_id),
      children: children.map((c) => c.passport_id),
    };
  }

  // ── Revocation / Supersession ─────────────────────────────────────────────

  revokePassport(passportId: string, reasonCode: string, actorId: string, notes?: string): void {
    const now = new Date().toISOString();

    const meta: any = this.db
      .prepare(`SELECT status FROM passports WHERE passport_id = ?`)
      .get(passportId);

    if (!meta) throw new Error(`Passport not found: ${passportId}`);

    this.db
      .prepare(
        `UPDATE passports SET status = 'revoked', updated_at = ? WHERE passport_id = ?`,
      )
      .run(now, passportId);

    this.db
      .prepare(
        `INSERT INTO passport_revocations
           (passport_id, action, reason_code, notes, effective_at, created_by)
         VALUES (?, 'revoke', ?, ?, ?, ?)`,
      )
      .run(passportId, reasonCode, notes ?? null, now, actorId);

    this.logger?.info({ passport_id: passportId, reason_code: reasonCode }, 'Passport revoked');

    // Dispatch partner webhooks (non-fatal)
    try {
      this.partnerKeyService.dispatchPassportEvent('passport.revoked', passportId, {
        reason_code: reasonCode, actor_id: actorId, revoked_at: now,
      });
    } catch { /* non-fatal */ }
  }

  supersedePassport(
    passportId: string,
    newPassportId: string,
    reasonCode: string,
    actorId: string,
    notes?: string,
  ): void {
    const now = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE passports SET status = 'superseded', updated_at = ? WHERE passport_id = ?`,
      )
      .run(now, passportId);

    this.db
      .prepare(
        `INSERT INTO passport_revocations
           (passport_id, action, reason_code, notes, superseded_by, effective_at, created_by)
         VALUES (?, 'supersede', ?, ?, ?, ?, ?)`,
      )
      .run(passportId, reasonCode, notes ?? null, newPassportId, now, actorId);

    this.logger?.info(
      { passport_id: passportId, new_passport_id: newPassportId },
      'Passport superseded',
    );

    // Dispatch partner webhooks (non-fatal)
    try {
      this.partnerKeyService.dispatchPassportEvent('passport.superseded', passportId, {
        reason_code: reasonCode, superseded_by: newPassportId, actor_id: actorId, superseded_at: now,
      });
    } catch { /* non-fatal */ }
  }

  // ── Disputes ──────────────────────────────────────────────────────────────

  openDispute(passportId: string, openedBy: string, disputeType: string): string {
    const now = new Date().toISOString();

    const meta: any = this.db
      .prepare(`SELECT status FROM passports WHERE passport_id = ?`)
      .get(passportId);

    if (!meta) throw new Error(`Passport not found: ${passportId}`);

    const disputeId: string = this.db
      .prepare(
        `INSERT INTO passport_disputes
           (passport_id, opened_by, dispute_type, status, opened_at)
         VALUES (?, ?, ?, 'open', ?)
         RETURNING dispute_id`,
      )
      .get(passportId, openedBy, disputeType, now)?.dispute_id;

    // Move passport to disputed state
    this.db
      .prepare(`UPDATE passports SET status = 'disputed', updated_at = ? WHERE passport_id = ?`)
      .run(now, passportId);

    this.logger?.info({ dispute_id: disputeId, passport_id: passportId }, 'Dispute opened');

    // Dispatch partner webhooks (non-fatal)
    try {
      this.partnerKeyService.dispatchPassportEvent('passport.disputed', passportId, {
        dispute_id: disputeId, dispute_type: disputeType, opened_by: openedBy, opened_at: now,
      });
    } catch { /* non-fatal */ }

    return disputeId;
  }

  resolveDispute(disputeId: string, outcome: 'resolved' | 'rejected', resolutionCode: string): void {
    const now = new Date().toISOString();

    const dispute: any = this.db
      .prepare(`SELECT passport_id FROM passport_disputes WHERE dispute_id = ?`)
      .get(disputeId);

    if (!dispute) throw new Error(`Dispute not found: ${disputeId}`);

    this.db
      .prepare(
        `UPDATE passport_disputes SET status = ?, resolved_at = ?, resolution_code = ?
         WHERE dispute_id = ?`,
      )
      .run(outcome, now, resolutionCode, disputeId);

    // Restore passport status based on outcome
    const newStatus = outcome === 'rejected' ? 'valid' : 'revoked';
    this.db
      .prepare(`UPDATE passports SET status = ?, updated_at = ? WHERE passport_id = ?`)
      .run(newStatus, now, dispute.passport_id);

    this.logger?.info(
      { dispute_id: disputeId, outcome, passport_id: dispute.passport_id },
      'Dispute resolved',
    );
  }

  // ── Signer Keys ───────────────────────────────────────────────────────────

  registerSignerKey(orgId: string, kid: string, alg: string, publicKey: string): string {
    const now = new Date().toISOString();

    const keyId: string = this.db
      .prepare(
        `INSERT INTO signer_keys (org_id, kid, alg, public_key, status, created_at)
         VALUES (?, ?, ?, ?, 'active', ?)
         RETURNING key_id`,
      )
      .get(orgId, kid, alg, publicKey, now)?.key_id;

    if (!keyId) throw new Error('Failed to insert signer_key');
    return keyId;
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private resolveSignerKey(keyId?: string): any {
    if (keyId) {
      return this.db
        .prepare(`SELECT * FROM signer_keys WHERE key_id = ? AND status = 'active'`)
        .get(keyId);
    }
    // Fallback: first active key
    return (
      this.db
        .prepare(`SELECT * FROM signer_keys WHERE status = 'active' ORDER BY created_at ASC LIMIT 1`)
        .get() ?? null
    );
  }

  private buildEvidencePacket(masterAssetId: string, now: ISODateTime): EvidencePacketV1 {
    // Prefer evidence from the dedicated evidence tables (Sprint 2)
    const evidencePacket = this.evidenceService.assembleEvidencePacket(masterAssetId);
    if (evidencePacket) return evidencePacket;

    // Fallback: minimal packet from media files only (no capture session seeded yet)
    const mediaRows: any[] = this.db
      .prepare(
        `SELECT mf.file_id, mf.file_size_bytes, mf.mime_type
         FROM media_files mf
         JOIN master_asset_media mam ON mam.file_id = mf.file_id
         WHERE mam.master_id = ?
         ORDER BY mf.uploaded_at DESC LIMIT 5`,
      )
      .all(masterAssetId);

    const manifest = mediaRows.map((m, i) => ({
      file_id: m.file_id,
      role: (i === 0 ? 'primary' : 'derivative') as 'primary' | 'derivative',
      content_hash: computeObjectHash({ file_id: m.file_id, size: m.file_size_bytes }),
      size_bytes: m.file_size_bytes ?? 0,
      mime_type: m.mime_type ?? 'application/octet-stream',
    }));

    return {
      evidence_packet_id: computeObjectHash({ master_asset_id: masterAssetId, assembled_at: now }),
      master_asset_id: masterAssetId,
      artifact_manifest: manifest,
      assembled_at: now,
    };
  }
}
