/**
 * Trust Gate Service — Provenance Classification + Policy Engine
 *
 * Standalone export:
 *   assertAllowed(db, assetId, action) — the enforcement function
 *
 * Class:
 *   TrustGateService — assign provenance, manage capture sessions, verify artists
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'crypto';
import {
  PROVENANCE_POLICY_MATRIX,
  type ProvenanceClass,
  type TrustGateAction,
  type BadgeCode,
  type AssertAllowedResult,
  type ArcAssetProvenance,
  type ArcChromaCaptureSession,
  type ArcArtistVerification,
  type AssignProvenanceInput,
  type CreateChromaCaptureSessionInput,
  type VerifyArtistInput,
} from '../types/trustGate.js';

// ═══════════════════════════════════════════════════════════════
// assertAllowed — Standalone Policy Engine
// ═══════════════════════════════════════════════════════════════

/**
 * The enforcement function. Called at every commerce gate.
 *
 * 1. Queries arc_asset_provenance for the asset's provenance class
 * 2. Applies the PROVENANCE_POLICY_MATRIX
 * 3. Returns { allowed, reason, provenance_class, badges }
 */
export function assertAllowed(
  db: Database,
  masterAssetId: string,
  action: TrustGateAction,
): AssertAllowedResult {
  const row = db.prepare(
    `SELECT provenance_class, badge_codes FROM arc_asset_provenance WHERE master_asset_id = ?`,
  ).get(masterAssetId) as { provenance_class: ProvenanceClass; badge_codes: string } | undefined;

  if (!row) {
    return {
      allowed: false,
      reason: 'No provenance assigned to this asset',
      provenance_class: null,
      badges: [],
    };
  }

  const provenanceClass = row.provenance_class;
  const allowedActions = PROVENANCE_POLICY_MATRIX[provenanceClass] ?? [];
  const badges: BadgeCode[] = safeParseBadges(row.badge_codes);

  if (!allowedActions.includes(action)) {
    return {
      allowed: false,
      reason: `Provenance class '${provenanceClass}' does not allow action '${action}'`,
      provenance_class: provenanceClass,
      badges,
    };
  }

  return {
    allowed: true,
    reason: 'Allowed',
    provenance_class: provenanceClass,
    badges,
  };
}

// ═══════════════════════════════════════════════════════════════
// TrustGateService — Provenance + Capture + Verification
// ═══════════════════════════════════════════════════════════════

export class TrustGateService {
  private db: Database;
  private logger: any;

  constructor(db: Database, logger?: any) {
    this.db = db;
    this.logger = logger ?? console;
  }

  // ── Provenance Assignment ──────────────────────────────────

  /**
   * Assign (or update) provenance classification for a master asset.
   *
   * Validates evidence exists for the claimed class:
   *   CHROMA_CAPTURED → requires valid optical_certifications record
   *   ARTIST_VERIFIED → requires approved arc_artist_verifications record
   *   UNVERIFIED      → no evidence required
   *
   * UPSERTs arc_asset_provenance, computes badge_codes.
   */
  assignProvenance(masterAssetId: string, input: AssignProvenanceInput, assignedBy: string): ArcAssetProvenance {
    // Verify master exists
    const master = this.db.prepare(
      `SELECT master_id FROM master_assets WHERE master_id = ?`,
    ).get(masterAssetId);
    if (!master) {
      throw new Error(`Master asset not found: ${masterAssetId}`);
    }

    // Validate evidence based on provenance class
    if (input.provenance_class === 'CHROMA_CAPTURED') {
      const cert = this.db.prepare(
        `SELECT certificate_id FROM optical_certifications WHERE master_id = ?`,
      ).get(masterAssetId);
      if (!cert) {
        throw new Error(
          `Cannot assign CHROMA_CAPTURED: no optical certification found for asset ${masterAssetId}`,
        );
      }
    } else if (input.provenance_class === 'ARTIST_VERIFIED') {
      // Look up the creator's artist ID
      const asset = this.db.prepare(
        `SELECT creator_person_id FROM master_assets WHERE master_id = ?`,
      ).get(masterAssetId) as { creator_person_id: string } | undefined;
      if (!asset) {
        throw new Error(`Master asset not found: ${masterAssetId}`);
      }
      const verification = this.db.prepare(
        `SELECT verification_id FROM arc_artist_verifications
         WHERE artist_person_id = ? AND status = 'approved'
         ORDER BY created_at DESC LIMIT 1`,
      ).get(asset.creator_person_id);
      if (!verification) {
        throw new Error(
          `Cannot assign ARTIST_VERIFIED: no approved verification found for artist ${asset.creator_person_id}`,
        );
      }
    }
    // UNVERIFIED requires no evidence check

    // Compute badge codes
    const badges = this.computeBadges(masterAssetId, input.provenance_class);
    const badgeCodesJson = JSON.stringify(badges);

    const now = new Date().toISOString();
    const provenanceId = randomUUID();

    // UPSERT: one provenance record per master asset
    this.db.prepare(`
      INSERT INTO arc_asset_provenance (
        provenance_id, master_asset_id, provenance_class, evidence_type,
        evidence_id, badge_codes, assigned_by, assigned_at, notes,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(master_asset_id) DO UPDATE SET
        provenance_class = excluded.provenance_class,
        evidence_type = excluded.evidence_type,
        evidence_id = excluded.evidence_id,
        badge_codes = excluded.badge_codes,
        assigned_by = excluded.assigned_by,
        assigned_at = excluded.assigned_at,
        notes = excluded.notes,
        updated_at = excluded.updated_at
    `).run(
      provenanceId,
      masterAssetId,
      input.provenance_class,
      input.evidence_type,
      input.evidence_id ?? null,
      badgeCodesJson,
      assignedBy,
      now,
      input.notes ?? null,
      now,
      now,
    );

    return this.db.prepare(
      `SELECT * FROM arc_asset_provenance WHERE master_asset_id = ?`,
    ).get(masterAssetId) as ArcAssetProvenance;
  }

  /**
   * Get provenance record for a master asset.
   */
  getProvenance(masterAssetId: string): ArcAssetProvenance | null {
    const row = this.db.prepare(
      `SELECT * FROM arc_asset_provenance WHERE master_asset_id = ?`,
    ).get(masterAssetId) as ArcAssetProvenance | undefined;
    return row ?? null;
  }

  // ── Chroma Capture Sessions ────────────────────────────────

  /**
   * Create a new Chroma capture session.
   */
  createChromaCaptureSession(input: CreateChromaCaptureSessionInput): ArcChromaCaptureSession {
    const sessionId = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO arc_chroma_capture_sessions (
        capture_session_id, operator_person_id, session_type,
        equipment_manifest_json, calibration_profile_id, notes,
        started_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      sessionId,
      input.operator_person_id,
      input.session_type,
      input.equipment_manifest_json ?? null,
      input.calibration_profile_id ?? null,
      input.notes ?? null,
      now,
      now,
      now,
    );

    return this.db.prepare(
      `SELECT * FROM arc_chroma_capture_sessions WHERE capture_session_id = ?`,
    ).get(sessionId) as ArcChromaCaptureSession;
  }

  /**
   * Attach a master asset to a capture session.
   * If the asset has an OPC certification, auto-assigns CHROMA_CAPTURED provenance.
   */
  attachMasterToCaptureSession(sessionId: string, masterAssetId: string, assignedBy: string): ArcChromaCaptureSession {
    // Verify session exists
    const session = this.db.prepare(
      `SELECT capture_session_id, status FROM arc_chroma_capture_sessions WHERE capture_session_id = ?`,
    ).get(sessionId) as { capture_session_id: string; status: string } | undefined;
    if (!session) {
      throw new Error(`Capture session not found: ${sessionId}`);
    }

    // Verify master exists
    const master = this.db.prepare(
      `SELECT master_id FROM master_assets WHERE master_id = ?`,
    ).get(masterAssetId);
    if (!master) {
      throw new Error(`Master asset not found: ${masterAssetId}`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE arc_chroma_capture_sessions
      SET master_asset_id = ?, updated_at = ?
      WHERE capture_session_id = ?
    `).run(masterAssetId, now, sessionId);

    // Auto-assign CHROMA_CAPTURED if OPC certification exists
    const cert = this.db.prepare(
      `SELECT certificate_id FROM optical_certifications WHERE master_id = ?`,
    ).get(masterAssetId) as { certificate_id: string } | undefined;

    if (cert) {
      try {
        this.assignProvenance(masterAssetId, {
          provenance_class: 'CHROMA_CAPTURED',
          evidence_type: 'CAPTURE_SESSION',
          evidence_id: cert.certificate_id,
        }, assignedBy);
        this.logger.info?.({
          msg: 'Auto-assigned CHROMA_CAPTURED provenance',
          master_asset_id: masterAssetId,
          session_id: sessionId,
        });
      } catch (err) {
        this.logger.warn?.({
          msg: 'Could not auto-assign provenance',
          error: (err as Error).message,
        });
      }
    }

    return this.db.prepare(
      `SELECT * FROM arc_chroma_capture_sessions WHERE capture_session_id = ?`,
    ).get(sessionId) as ArcChromaCaptureSession;
  }

  /**
   * Get a capture session by ID.
   */
  getCaptureSession(sessionId: string): ArcChromaCaptureSession | null {
    const row = this.db.prepare(
      `SELECT * FROM arc_chroma_capture_sessions WHERE capture_session_id = ?`,
    ).get(sessionId) as ArcChromaCaptureSession | undefined;
    return row ?? null;
  }

  // ── Artist Verification ────────────────────────────────────

  /**
   * Create an artist verification record.
   */
  verifyArtist(artistPersonId: string, input: VerifyArtistInput, reviewerPersonId?: string): ArcArtistVerification {
    const verificationId = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO arc_artist_verifications (
        verification_id, artist_person_id, verification_method,
        verification_level, evidence_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      verificationId,
      artistPersonId,
      input.verification_method,
      input.verification_level,
      input.evidence_json ?? null,
      now,
      now,
    );

    return this.db.prepare(
      `SELECT * FROM arc_artist_verifications WHERE verification_id = ?`,
    ).get(verificationId) as ArcArtistVerification;
  }

  /**
   * Approve an artist verification.
   */
  approveVerification(verificationId: string, reviewerPersonId: string): ArcArtistVerification {
    const row = this.db.prepare(
      `SELECT * FROM arc_artist_verifications WHERE verification_id = ?`,
    ).get(verificationId) as ArcArtistVerification | undefined;
    if (!row) {
      throw new Error(`Verification not found: ${verificationId}`);
    }
    if (row.status !== 'pending') {
      throw new Error(`Verification ${verificationId} is already ${row.status}`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE arc_artist_verifications
      SET status = 'approved', reviewer_person_id = ?, reviewed_at = ?, updated_at = ?
      WHERE verification_id = ?
    `).run(reviewerPersonId, now, now, verificationId);

    return this.db.prepare(
      `SELECT * FROM arc_artist_verifications WHERE verification_id = ?`,
    ).get(verificationId) as ArcArtistVerification;
  }

  /**
   * Get the latest verification for an artist.
   */
  getArtistVerification(artistPersonId: string): ArcArtistVerification | null {
    const row = this.db.prepare(
      `SELECT * FROM arc_artist_verifications
       WHERE artist_person_id = ?
       ORDER BY created_at DESC LIMIT 1`,
    ).get(artistPersonId) as ArcArtistVerification | undefined;
    return row ?? null;
  }

  // ── Badge Computation ──────────────────────────────────────

  /**
   * Compute badge codes for a master asset based on provenance class
   * and existing OPC certification data.
   */
  computeBadges(masterAssetId: string, provenanceClass: ProvenanceClass): BadgeCode[] {
    const badges: BadgeCode[] = [];

    if (provenanceClass === 'CHROMA_CAPTURED') {
      badges.push('CHROMA_CERTIFIED');

      // Check OPC precision level
      const cert = this.db.prepare(
        `SELECT precision_level FROM optical_certifications WHERE master_id = ?`,
      ).get(masterAssetId) as { precision_level: number } | undefined;

      if (cert) {
        if (cert.precision_level >= 5) {
          badges.push('OPC_LEVEL_5');
        } else if (cert.precision_level >= 4) {
          badges.push('OPC_LEVEL_4');
        }
      }
    }

    if (provenanceClass === 'ARTIST_VERIFIED') {
      badges.push('ARTIST_VERIFIED');
    }

    // PROVENANCE_COMPLETE if provenance is assigned (not UNVERIFIED)
    if (provenanceClass !== 'UNVERIFIED') {
      badges.push('PROVENANCE_COMPLETE');
    }

    return badges;
  }
}

// ═══════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════

function safeParseBadges(badgeCodesJson: string | null): BadgeCode[] {
  if (!badgeCodesJson) return [];
  try {
    const parsed = JSON.parse(badgeCodesJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
