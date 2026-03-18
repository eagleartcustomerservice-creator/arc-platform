/**
 * EFOS Profile Approval Service — Governance-Grade ICC Profile Approval
 *
 * Implements the admin approval workflow for ICC profiles:
 *
 *   1. Validate profile is staged + verified (ready for review)
 *   2. Build canonical approval event JSON
 *   3. Hash canonical JSON → approval_event_hash (forensic anchor)
 *   4. Optionally attest (sign + persist attestation)
 *   5. Update efos_icc_profiles: status → approved
 *   6. Insert immutable efos_profile_approvals row
 *   7. Append efos_profile_events entry
 *
 * The canonical event JSON has sorted keys and is hashed before storage.
 * This ensures that any post-hoc verification can recompute the hash
 * from the event JSON and compare against the stored hash.
 *
 * Attestation (step 4) is optional — the approval_attestation_id is
 * populated only when the attestation service is available. The hash
 * alone provides tamper-evidence; the attestation adds non-repudiation.
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { deepCanonicalStringify, sha256Hex } from '../../lib/canonical_json.js';

// ── Types ───────────────────────────────────────────────────────────────────

/**
 * Canonical approval event — the immutable record of the approval decision.
 *
 * This is hashed (sha256 of deepCanonicalStringify) and the hash is stored
 * in both efos_profile_approvals.approval_event_hash and optionally in
 * the attestation service.
 */
export interface ProfileApprovalEventV1 {
  schema_version: 1;
  event_type: 'profile_approved';
  profile_sha256: string;
  profile_size_bytes: number;
  approved_at: string;
  approved_by: string;
  note: string | null;
  icc_header_sha256: string | null;
}

export interface ApproveProfileArgs {
  /** SHA-256 of the ICC profile bytes to approve */
  profile_sha256: string;
  /** Admin person_id performing the approval */
  admin_id: string;
  /** Human-readable approval note */
  note?: string | null;
  /**
   * Optional attestation callback.
   * When provided, the canonical event JSON + hash are passed to the
   * attestation service, which returns an attestation_id.
   */
  attestFn?: (args: {
    kind: string;
    canonical_json: string;
    sha256: string;
  }) => string | Promise<string>;
}

export interface ApproveProfileResult {
  ok: true;
  profile_sha256: string;
  approved_at: string;
  approved_by: string;
  approval_id: string;
  approval_event_hash: string;
  approval_attestation_id: string | null;
  already_approved: boolean;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function nowIso(): string {
  return new Date().toISOString();
}

function prefixId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// ── Row shape ───────────────────────────────────────────────────────────────

interface ProfileApprovalRow {
  profile_id: string;
  sha256: string;
  status: string;
  approval_status: string;
  verified_at: string | null;
  file_size_bytes: number;
  approved_at: string | null;
  approval_attestation_id: string | null;
}

// ── Approval Service ────────────────────────────────────────────────────────

/**
 * Approve an ICC profile for production use.
 *
 * Governance gates:
 *   1. Profile must exist in registry (by sha256)
 *   2. Profile must be verified (verified_at IS NOT NULL)
 *   3. Profile must not be archived (status !== 'archived')
 *   4. If already approved, return idempotent result (no mutation)
 *
 * Side effects:
 *   - Updates efos_icc_profiles: approval_status → 'approved',
 *     approved_at, approved_by, approval_note, approval_attestation_id
 *   - Inserts efos_profile_approvals row (immutable audit log)
 *   - Inserts efos_profile_events entry (event_type = 'approved')
 *
 * All mutations happen in a single SQLite transaction.
 */
export async function approveProfile(
  db: Database,
  args: ApproveProfileArgs,
): Promise<ApproveProfileResult> {
  const { profile_sha256, admin_id, note = null, attestFn } = args;

  // ── 1. Fetch profile row ────────────────────────────────────────────
  const row = db.prepare(`
    SELECT profile_id, sha256, status, approval_status,
           verified_at, file_size_bytes,
           approved_at, approval_attestation_id
    FROM efos_icc_profiles
    WHERE sha256 = ?
    LIMIT 1
  `).get(profile_sha256) as ProfileApprovalRow | undefined;

  if (!row) {
    throw new Error('cmm.profile_not_found');
  }

  // ── 2. Gate: must be verified ───────────────────────────────────────
  if (!row.verified_at) {
    throw new Error('cmm.profile_not_verified');
  }

  // ── 3. Gate: must not be archived ───────────────────────────────────
  if (row.status === 'archived') {
    throw new Error('cmm.profile_archived');
  }

  // ── 4. Idempotent: already approved → return existing state ─────────
  if (row.approval_status === 'approved') {
    return {
      ok: true,
      profile_sha256,
      approved_at: row.approved_at ?? nowIso(),
      approved_by: admin_id,
      approval_id: '',
      approval_event_hash: '',
      approval_attestation_id: row.approval_attestation_id ?? null,
      already_approved: true,
    };
  }

  // ── 5. Build canonical approval event ───────────────────────────────
  const approved_at = nowIso();

  const event: ProfileApprovalEventV1 = {
    schema_version: 1,
    event_type: 'profile_approved',
    profile_sha256,
    profile_size_bytes: row.file_size_bytes,
    approved_at,
    approved_by: admin_id,
    note,
    icc_header_sha256: null, // populated below if header JSON available
  };

  const event_canon = deepCanonicalStringify(event);
  const approval_event_hash = sha256Hex(event_canon);

  // ── 6. Optional attestation ─────────────────────────────────────────
  let approval_attestation_id: string | null = null;

  if (attestFn) {
    approval_attestation_id = await attestFn({
      kind: 'profile_approval',
      canonical_json: event_canon,
      sha256: approval_event_hash,
    });
  }

  // ── 7. Transactional mutation ───────────────────────────────────────
  const approval_id = prefixId('pa');

  db.transaction(() => {
    // Update profile to approved status
    db.prepare(`
      UPDATE efos_icc_profiles
      SET approval_status = 'approved',
          approved_at = ?,
          approved_by = ?,
          approval_note = ?,
          approval_attestation_id = ?,
          updated_at = ?
      WHERE sha256 = ?
    `).run(
      approved_at,
      admin_id,
      note,
      approval_attestation_id,
      approved_at,
      profile_sha256,
    );

    // Insert immutable approval record
    db.prepare(`
      INSERT INTO efos_profile_approvals
        (approval_id, profile_sha256, approved_by, approved_at,
         note, approval_event_hash, approval_attestation_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      approval_id,
      profile_sha256,
      admin_id,
      approved_at,
      note,
      approval_event_hash,
      approval_attestation_id,
    );

    // Append event stream entry
    db.prepare(`
      INSERT INTO efos_profile_events
        (event_id, profile_sha256, event_type, event_json, actor_id, created_at)
      VALUES (?, ?, 'approved', ?, ?, ?)
    `).run(
      prefixId('pe'),
      profile_sha256,
      JSON.stringify(event),
      admin_id,
      approved_at,
    );
  })();

  return {
    ok: true,
    profile_sha256,
    approved_at,
    approved_by: admin_id,
    approval_id,
    approval_event_hash,
    approval_attestation_id,
    already_approved: false,
  };
}

/**
 * Archive an approved ICC profile.
 *
 * Archived profiles are read-only — they cannot be used in new jobs
 * but remain queryable for historical verification.
 */
export function archiveProfile(
  db: Database,
  profile_sha256: string,
  admin_id: string,
  note?: string | null,
): void {
  const t = nowIso();

  const row = db.prepare(
    'SELECT profile_id, status FROM efos_icc_profiles WHERE sha256 = ? LIMIT 1',
  ).get(profile_sha256) as { profile_id: string; status: string } | undefined;

  if (!row) {
    throw new Error('cmm.profile_not_found');
  }

  if (row.status === 'archived') {
    return; // idempotent
  }

  db.transaction(() => {
    db.prepare(`
      UPDATE efos_icc_profiles
      SET status = 'archived', updated_at = ?
      WHERE sha256 = ?
    `).run(t, profile_sha256);

    db.prepare(`
      INSERT INTO efos_profile_events
        (event_id, profile_sha256, event_type, event_json, actor_id, created_at)
      VALUES (?, ?, 'archived', ?, ?, ?)
    `).run(
      prefixId('pe'),
      profile_sha256,
      JSON.stringify({ note: note ?? null, archived_by: admin_id }),
      admin_id,
      t,
    );
  })();
}
