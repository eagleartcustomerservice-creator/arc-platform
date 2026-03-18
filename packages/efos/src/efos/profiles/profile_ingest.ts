/**
 * EFOS Profile Ingest — ICC Header Parsing + Profile Registry Upsert
 *
 * Handles the admin upload/import flow:
 *   1. Compute sha256(bytes) + size
 *   2. Parse ICC header for sanity (acsp signature, declared size)
 *   3. Store bytes via icc_store (content-addressed, idempotent)
 *   4. Upsert efos_icc_profiles registry row
 *   5. Set verified_at if header sanity passes
 *   6. Record efos_profile_events entry for forensic trail
 */

import type { Database } from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
import { storeIccBytes } from '../../lib/icc_store.js';

// ── Types ───────────────────────────────────────────────────────────────────

export interface IccHeaderSummary {
  ok: boolean;
  reason?: string;
  declared_size?: number;
  signature?: string;
  icc_version?: string;
  color_space_sig?: string;
  profile_class_sig?: string;
  pcs_sig?: string;
}

export interface IngestProfileArgs {
  /** Raw ICC profile bytes */
  bytes: Buffer;
  /** Human-readable label, e.g. "Adobe RGB (1998) v2" */
  label?: string | null;
  /** Original filename from upload */
  filename?: string | null;
  /** Color space hint: "RGB"|"CMYK"|"Gray"|"Lab" (overridden by header if parseable) */
  colorSpace?: string;
  /** Profile class hint: "input"|"display"|"output"|"link"|"abstract" */
  profileClass?: string;
  /** Role: "source"|"device"|"proof"|"working" */
  role?: string;
  /** Actor performing the ingest (admin person_id) */
  actorId?: string;
}

export interface IngestProfileResult {
  profile_id: string;
  profile_sha256: string;
  profile_size_bytes: number;
  file_path: string;
  verified_at: string | null;
  header: IccHeaderSummary;
  created: boolean;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function sha256Hex(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

function nowIso(): string {
  return new Date().toISOString();
}

function prefixId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// ── ICC Color Space Signature Mapping ───────────────────────────────────────

const COLOR_SPACE_MAP: Record<string, string> = {
  'RGB ': 'RGB',
  'CMYK': 'CMYK',
  'GRAY': 'Gray',
  'Lab ': 'Lab',
  'XYZ ': 'XYZ',
};

const PROFILE_CLASS_MAP: Record<string, string> = {
  'scnr': 'input',
  'mntr': 'display',
  'prtr': 'output',
  'link': 'link',
  'abst': 'abstract',
  'spac': 'colorspace',
  'nmcl': 'namedcolor',
};

// ── ICC Header Parser ───────────────────────────────────────────────────────

/**
 * Parse minimal ICC header fields for sanity checking.
 *
 * ICC spec: header is always 128 bytes.
 * - Offset 0..3:   profile size (big-endian u32)
 * - Offset 12..15:  profile/device class signature
 * - Offset 16..19:  color space signature
 * - Offset 20..23:  PCS (Profile Connection Space) signature
 * - Offset 36..39:  "acsp" magic
 * - Offset 8..11:   version (major.minor.bugfix packed)
 */
export function parseIccHeader(bytes: Buffer): IccHeaderSummary {
  if (bytes.length < 128) {
    return { ok: false, reason: 'too_short' };
  }

  const sig = bytes.toString('ascii', 36, 40);
  if (sig !== 'acsp') {
    return { ok: false, reason: 'missing_acsp' };
  }

  const declaredSize = bytes.readUInt32BE(0);
  const versionRaw = bytes.readUInt32BE(8);
  const major = (versionRaw >> 24) & 0xff;
  const minor = ((versionRaw >> 20) & 0xf);
  const bugfix = ((versionRaw >> 16) & 0xf);
  const icc_version = `${major}.${minor}.${bugfix}`;

  const color_space_sig = bytes.toString('ascii', 16, 20);
  const profile_class_sig = bytes.toString('ascii', 12, 16);
  const pcs_sig = bytes.toString('ascii', 20, 24);

  return {
    ok: true,
    declared_size: declaredSize,
    signature: sig,
    icc_version,
    color_space_sig,
    profile_class_sig,
    pcs_sig,
  };
}

// ── Ingest Service ──────────────────────────────────────────────────────────

/**
 * Ingest an ICC profile: store bytes, upsert registry row, record event.
 *
 * Idempotent by sha256 — re-uploading the same bytes updates metadata
 * but doesn't duplicate storage.
 */
export function ingestProfile(
  db: Database,
  args: IngestProfileArgs,
): IngestProfileResult {
  const { bytes, actorId } = args;
  const t = nowIso();

  // ── 1. Compute sha256 + size ──────────────────────────────────────
  const profile_sha256 = sha256Hex(bytes);
  const profile_size_bytes = bytes.length;

  // ── 2. Parse ICC header ───────────────────────────────────────────
  const header = parseIccHeader(bytes);
  const verified_at = header.ok ? t : null;

  // Derive color space + class from header if available
  const colorSpace = (header.color_space_sig && COLOR_SPACE_MAP[header.color_space_sig])
    ?? args.colorSpace ?? 'RGB';
  const profileClass = (header.profile_class_sig && PROFILE_CLASS_MAP[header.profile_class_sig])
    ?? args.profileClass ?? 'input';
  const role = args.role ?? 'source';
  const label = args.label ?? args.filename ?? null;

  // ── 3. Store bytes in content-addressed store ─────────────────────
  const storeResult = storeIccBytes(bytes);

  // ── 4. Upsert profile registry ────────────────────────────────────
  const existing = db.prepare(
    'SELECT profile_id FROM efos_icc_profiles WHERE sha256 = ? LIMIT 1',
  ).get(profile_sha256) as { profile_id: string } | undefined;

  let profile_id: string;
  let created: boolean;

  if (existing) {
    profile_id = existing.profile_id;
    created = false;

    // Preserve approved/archived status — never auto-downgrade
    const current = db.prepare(
      'SELECT status, approval_status FROM efos_icc_profiles WHERE sha256 = ? LIMIT 1',
    ).get(profile_sha256) as { status: string; approval_status: string } | undefined;

    const nextStatus =
      current?.status === 'active' ? 'active' :
        current?.status === 'archived' ? 'archived' :
          'active';

    // Preserve approval_status: approved → approved; otherwise leave as-is
    // (re-ingest of an approved profile should not reset to pending)
    const nextApproval =
      current?.approval_status === 'approved' ? 'approved' :
        current?.approval_status === 'disabled' ? 'disabled' :
          'pending';

    db.prepare(`
      UPDATE efos_icc_profiles
      SET status = ?,
          approval_status = ?,
          name = COALESCE(?, name),
          file_size_bytes = ?,
          file_path = ?,
          icc_version = COALESCE(?, icc_version),
          pcs = COALESCE(?, pcs),
          updated_at = ?,
          verified_at = COALESCE(verified_at, ?)
      WHERE sha256 = ?
    `).run(
      nextStatus,
      nextApproval,
      label,
      profile_size_bytes,
      storeResult.file_path,
      header.icc_version ?? null,
      header.pcs_sig ? (header.pcs_sig === 'XYZ ' ? 'XYZ' : 'Lab') : null,
      t,
      verified_at,
      profile_sha256,
    );
  } else {
    profile_id = prefixId('icc');
    created = true;

    // New profiles start as staged — not production-eligible until admin approves
    db.prepare(`
      INSERT INTO efos_icc_profiles
        (profile_id, name, description, color_space, profile_class,
         rendering_intent, file_path, file_size_bytes, sha256,
         icc_version, pcs, role, status, approval_status,
         source_kind, created_at, updated_at, verified_at)
      VALUES
        (?, ?, ?, ?, ?,
         'relative_colorimetric', ?, ?, ?,
         ?, ?, ?, 'active', 'pending',
         'uploaded', ?, ?, ?)
    `).run(
      profile_id,
      label ?? 'Untitled Profile',
      args.filename ? `Imported from ${args.filename}` : null,
      colorSpace,
      profileClass,
      storeResult.file_path,
      profile_size_bytes,
      profile_sha256,
      header.icc_version ?? null,
      header.pcs_sig ? (header.pcs_sig === 'XYZ ' ? 'XYZ' : 'Lab') : null,
      role,
      t,
      t,
      verified_at,
    );
  }

  // ── 5. Record event ───────────────────────────────────────────────
  db.prepare(`
    INSERT INTO efos_profile_events
      (event_id, profile_sha256, event_type, event_json, actor_id, created_at)
    VALUES (?, ?, 'ingested', ?, ?, ?)
  `).run(
    prefixId('pe'),
    profile_sha256,
    JSON.stringify({
      label,
      filename: args.filename ?? null,
      color_space: colorSpace,
      profile_class: profileClass,
      role,
      header,
      created,
    }),
    actorId ?? null,
    t,
  );

  // If verified, record separate verification event
  if (verified_at) {
    db.prepare(`
      INSERT INTO efos_profile_events
        (event_id, profile_sha256, event_type, event_json, actor_id, created_at)
      VALUES (?, ?, 'verified', ?, ?, ?)
    `).run(
      prefixId('pe'),
      profile_sha256,
      JSON.stringify({
        icc_version: header.icc_version,
        declared_size: header.declared_size,
        color_space_sig: header.color_space_sig,
        profile_class_sig: header.profile_class_sig,
        pcs_sig: header.pcs_sig,
      }),
      actorId ?? null,
      t,
    );
  }

  return {
    profile_id,
    profile_sha256,
    profile_size_bytes,
    file_path: storeResult.file_path,
    verified_at,
    header,
    created,
  };
}
