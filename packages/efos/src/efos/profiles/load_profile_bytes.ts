/**
 * EFOS Profile Loader — DB-Verified ICC Profile Bytes
 *
 * Provides a deterministic `loadProfileBytes(sha256)` function that:
 *   1. Fetches the efos_icc_profiles row by sha256
 *   2. Enforces approval_status='approved' (governance gate)
 *   3. Enforces verified_at IS NOT NULL (header sanity passed)
 *   4. Reads raw bytes from the ICC content-addressed store
 *   5. Cross-checks sha256 + size against DB values (hard fail on mismatch)
 *
 * This is the function passed to CmmAdapter.buildTransform() as the
 * `loadProfileBytes` callback. It guarantees audit-grade provenance:
 * you can prove exactly which ICC bytes were used for any print job.
 *
 * Governance model:
 *   staged   → ingested but not yet production-eligible
 *   approved → admin-approved, production-eligible (the ONLY status that passes the gate)
 *   archived → read-only historical; blocked unless allowDeprecated=true
 */

import type { Database } from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { readIccBytes } from '../../lib/icc_store.js';

// ── Types ───────────────────────────────────────────────────────────────────

export interface ProfileRow {
  profile_id: string;
  sha256: string;
  file_size_bytes: number;
  file_path: string;
  status: string;
  approval_status: string;
  verified_at: string | null;
  name: string;
  color_space: string;
}

export interface LoadProfileBytesOptions {
  /** If true, skip verified_at check (for migration/testing only) */
  skipVerificationCheck?: boolean;
  /** If true, allow deprecated profiles (for historical job replay) */
  allowDeprecated?: boolean;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function sha256Hex(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

// ── Factory ─────────────────────────────────────────────────────────────────

/**
 * Create a `loadProfileBytes` function bound to a database instance.
 *
 * Usage:
 * ```ts
 * const loadProfileBytes = makeLoadProfileBytes(db);
 * const bytes = await loadProfileBytes(sha256);
 * ```
 */
export function makeLoadProfileBytes(
  db: Database,
  options: LoadProfileBytesOptions = {},
): (profile_sha256: string) => Promise<Uint8Array> {
  const stmtProfile = db.prepare(`
    SELECT profile_id, sha256, file_size_bytes, file_path,
           status, approval_status, verified_at, name, color_space
    FROM efos_icc_profiles
    WHERE sha256 = ?
    LIMIT 1
  `);

  return async function loadProfileBytes(profile_sha256: string): Promise<Uint8Array> {
    // ── 1. Fetch profile row ──────────────────────────────────────────
    const row = stmtProfile.get(profile_sha256) as ProfileRow | undefined;
    if (!row) {
      throw new Error('cmm.profile_not_found');
    }

    // ── 2. Enforce approval governance gate ────────────────────────────
    // Only admin-approved profiles are production-eligible.
    // archived profiles allowed only with allowDeprecated flag (historical replay).
    if (row.approval_status !== 'approved') {
      if (row.approval_status === 'disabled' || row.approval_status === 'pending') {
        throw new Error('cmm.profile_not_approved');
      }
      throw new Error('cmm.profile_not_approved');
    }

    // ── 3. Enforce lifecycle status (archived gate) ──────────────────
    if (row.status !== 'active' && !options.allowDeprecated) {
      throw new Error('cmm.profile_inactive');
    }

    // ── 4. Enforce verification ───────────────────────────────────────
    if (!row.verified_at && !options.skipVerificationCheck) {
      throw new Error('cmm.profile_not_verified');
    }

    // ── 5. Read bytes from content-addressed store ────────────────────
    const buf = readIccBytes(row.sha256);
    if (!buf) {
      throw new Error('cmm.profile_bytes_missing');
    }

    // ── 6. Cross-check sha256 + size ──────────────────────────────────
    if (buf.length !== row.file_size_bytes) {
      throw new Error('cmm.profile_size_mismatch');
    }
    const computedSha = sha256Hex(buf);
    if (computedSha !== row.sha256) {
      throw new Error('cmm.profile_sha_mismatch');
    }

    return new Uint8Array(buf);
  };
}
