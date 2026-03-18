/**
 * EFOS Profile Snapshot — Audit-Grade Profile References for Job Snapshots
 *
 * At job create time, before computing transform_spec_sha256, the pipeline
 * loads profile metadata for each referenced SHA and attaches it to the
 * snapshot. This creates an immutable provenance chain:
 *
 *   job_snapshot.source_profile → {sha256, size, label, verified_at,
 *                                   approved_at, approved_by,
 *                                   approval_attestation_id}
 *   job_snapshot.device_profile → { ... same ... }
 *   job_snapshot.device_link_profile → { ... same ... } (optional)
 *
 * These fields are write-once at snapshot creation. Any discrepancy between
 * the snapshot's profile metadata and the registry's current state is
 * detectable forensically — the profile bytes are immutable (content-
 * addressed by sha256) but registry metadata may evolve (rename, archive).
 *
 * Governance model:
 *   - Only APPROVED profiles can be referenced in job snapshots.
 *   - verified_at, approved_at, approved_by are all required.
 *   - approval_attestation_id pins the immutable canonical-JSON approval
 *     event hash for forensic verification.
 */

import type { Database } from 'better-sqlite3';

// ── Types ───────────────────────────────────────────────────────────────────

/**
 * Profile metadata snapshot frozen at job create time.
 *
 * This is a read-only reference: it records the registry state at the
 * moment the job was sealed, ensuring reproducibility even if the
 * profile is later renamed or archived.
 */
export interface SnapshotProfileRef {
  /** SHA-256 hex digest of the raw ICC profile bytes (immutability anchor) */
  profile_sha256: string;

  /** Byte count of the raw ICC file at snapshot time */
  profile_size_bytes: number;

  /** Human-readable label from efos_icc_profiles.name at snapshot time */
  profile_label: string | null;

  /** ISO timestamp of ICC header verification (acsp sanity check) */
  verified_at: string;

  /** ISO timestamp of admin approval — governance provenance */
  approved_at: string;

  /** Admin person_id who approved this profile — governance provenance */
  approved_by: string;

  /** Link to the immutable approval attestation event, or null if not yet attested */
  approval_attestation_id: string | null;
}

/**
 * Complete profile provenance block for a job snapshot.
 *
 * Embedded in the job's snapshot JSON alongside transform_spec_sha256,
 * channelset_sha256, and screening params.
 */
export interface SnapshotProfileBlock {
  /** Source (input) profile — always required */
  source_profile: SnapshotProfileRef;

  /** Device (output) profile — always required */
  device_profile: SnapshotProfileRef;

  /** Device-link profile — optional, null if no link in the chain */
  device_link_profile: SnapshotProfileRef | null;
}

// ── Errors ──────────────────────────────────────────────────────────────────

/**
 * Error codes for profile snapshot operations.
 */
export type SnapshotProfileErrorCode =
  | 'profile_not_found'
  | 'profile_not_active'
  | 'profile_not_approved'
  | 'profile_not_verified'
  | 'profile_approval_missing';

export class SnapshotProfileError extends Error {
  readonly code: SnapshotProfileErrorCode;
  readonly sha256: string;

  constructor(code: SnapshotProfileErrorCode, sha256: string) {
    super(`snapshot.${code}: ${sha256}`);
    this.name = 'SnapshotProfileError';
    this.code = code;
    this.sha256 = sha256;
  }
}

// ── Row shape ───────────────────────────────────────────────────────────────

interface ProfileMetaRow {
  profile_id: string;
  sha256: string;
  name: string | null;
  file_size_bytes: number;
  status: string;
  approval_status: string;
  verified_at: string | null;
  approved_at: string | null;
  approved_by: string | null;
  approval_attestation_id: string | null;
}

// ── Loader ──────────────────────────────────────────────────────────────────

/**
 * Load and validate profile metadata for snapshot embedding.
 *
 * Enforces the governance gates required for production job creation:
 *
 * Gates enforced:
 *   1. Row exists in efos_icc_profiles (by sha256)
 *   2. approval_status = 'approved' (governance gate — primary)
 *   3. verified_at IS NOT NULL (ICC header sanity passed)
 *   4. approved_at + approved_by are present (approval provenance complete)
 *
 * Does NOT read file bytes — only metadata from the registry row.
 * This is cheaper and sufficient for snapshot creation (bytes are loaded
 * later at transform build time by loadProfileBytes).
 *
 * Throws SnapshotProfileError on any gate failure.
 */
export function loadProfileMeta(
  db: Database,
  sha256: string,
): SnapshotProfileRef {
  const row = db.prepare(`
    SELECT profile_id, sha256, name, file_size_bytes,
           status, approval_status, verified_at,
           approved_at, approved_by, approval_attestation_id
    FROM efos_icc_profiles
    WHERE sha256 = ?
    LIMIT 1
  `).get(sha256) as ProfileMetaRow | undefined;

  if (!row) {
    throw new SnapshotProfileError('profile_not_found', sha256);
  }

  // Primary governance gate: only approved profiles are production-eligible
  if (row.approval_status !== 'approved') {
    throw new SnapshotProfileError('profile_not_approved', sha256);
  }

  // Lifecycle gate: archived profiles are read-only
  if (row.status !== 'active') {
    throw new SnapshotProfileError('profile_not_active', sha256);
  }

  // Verification gate: ICC header sanity must have passed
  if (!row.verified_at) {
    throw new SnapshotProfileError('profile_not_verified', sha256);
  }

  // Approval provenance gate: admin approval metadata must be complete
  if (!row.approved_at || !row.approved_by) {
    throw new SnapshotProfileError('profile_approval_missing', sha256);
  }

  return {
    profile_sha256: row.sha256,
    profile_size_bytes: row.file_size_bytes,
    profile_label: row.name ?? null,
    verified_at: row.verified_at,
    approved_at: row.approved_at,
    approved_by: row.approved_by,
    approval_attestation_id: row.approval_attestation_id ?? null,
  };
}

/**
 * Build a complete profile provenance block for job snapshot embedding.
 *
 * Loads metadata for source, device, and optional device-link profiles,
 * enforcing all governance gates on each.
 *
 * Usage:
 * ```ts
 * const block = buildSnapshotProfileBlock(db, {
 *   source_sha256: spec.source_profile.sha256,
 *   device_sha256: spec.device_profile.sha256,
 *   device_link_sha256: null,
 * });
 * // → embed block in job snapshot JSON
 * ```
 */
export function buildSnapshotProfileBlock(
  db: Database,
  refs: {
    source_sha256: string;
    device_sha256: string;
    device_link_sha256?: string | null;
  },
): SnapshotProfileBlock {
  const source_profile = loadProfileMeta(db, refs.source_sha256);
  const device_profile = loadProfileMeta(db, refs.device_sha256);
  const device_link_profile = refs.device_link_sha256
    ? loadProfileMeta(db, refs.device_link_sha256)
    : null;

  return {
    source_profile,
    device_profile,
    device_link_profile,
  };
}
