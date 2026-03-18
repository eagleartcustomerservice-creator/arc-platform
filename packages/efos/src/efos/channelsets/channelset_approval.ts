/**
 * EFOS ChannelSet Approval Service — Governance-Grade ChannelSet Approval
 *
 * Implements the admin approval workflow for ChannelSets:
 *
 *   1. Validate channelset exists and is staged (not archived)
 *   2. Parse channelset_json → derive channel_keys + out_channels
 *   3. Build canonical approval event JSON (ChannelSetApprovalEventV1)
 *   4. Hash canonical JSON → approval_event_hash (forensic anchor)
 *   5. Optionally attest (sign + persist attestation)
 *   6. Update efos_channelsets: status → 'approved' + approval fields
 *   7. Insert immutable efos_channelset_approvals row
 *   8. Append efos_channelset_events entry (event_type = 'approved')
 *
 * Idempotent: if already approved, returns existing approval state.
 *
 * The canonical event JSON has deep-sorted keys and is hashed before
 * storage.  Any post-hoc verification can recompute the hash from the
 * event JSON and compare against the stored approval_event_hash.
 *
 * Attestation (step 5) is optional — approval_attestation_id is null
 * when the attestation service is unavailable.  The hash alone provides
 * tamper-evidence; the attestation adds non-repudiation.
 */

import type { Database } from 'better-sqlite3';
import { randomUUID }    from 'node:crypto';
import { deepCanonicalStringify, sha256Hex } from '../../lib/canonical_json.js';

// ── Types ────────────────────────────────────────────────────────────────────

/**
 * Canonical approval event — hashed and stored in efos_channelset_approvals.
 * Must be stable across serializations: use deepCanonicalStringify.
 */
export interface ChannelSetApprovalEventV1 {
  schema_version: 1;
  event_type:     'channelset_approved';
  channelset_id:   string;
  channelset_sha256: string;
  printer_family:  string;
  ink_set:         string;
  out_channels:    number;
  channel_keys:    string[];   // canonical ordered_channels
  approved_at:     string;
  approved_by:     string;
  note:            string | null;
}

export interface ApproveChannelSetArgs {
  /** Primary key of the channelset to approve */
  channelset_id: string;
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
    kind:           string;
    canonical_json: string;
    sha256:         string;
  }) => string | Promise<string>;
}

export interface ApproveChannelSetResult {
  ok:                      true;
  channelset_id:           string;
  channelset_sha256:       string;
  approved_at:             string;
  approved_by:             string;
  approval_id:             string;
  approval_event_hash:     string;
  approval_attestation_id: string | null;
  already_approved:        boolean;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function nowIso(): string {
  return new Date().toISOString();
}

function prefixId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// ── Row shapes ───────────────────────────────────────────────────────────────

interface ChannelSetRow {
  channelset_id:           string;
  status:                  string;
  printer_family:          string;
  ink_set:                 string;
  channelset_sha256:       string;
  channelset_json:         string;
  approved_at:             string | null;
  approved_by:             string | null;
  approval_attestation_id: string | null;
}

// ── Approval Service ─────────────────────────────────────────────────────────

/**
 * Approve a ChannelSet for production use.
 *
 * Governance gates:
 *   1. ChannelSet must exist (by channelset_id)
 *   2. ChannelSet must not be archived (status !== 'archived')
 *   3. If already approved, return idempotent result (no mutation)
 *   4. channelset_json must parse and contain ≥1 ordered_channels
 *
 * Side effects (single transaction):
 *   - Updates efos_channelsets: status → 'approved', approved_at,
 *     approved_by, approval_note, approval_attestation_id, updated_at
 *   - Inserts efos_channelset_approvals row (immutable audit log)
 *   - Inserts efos_channelset_events entry (event_type = 'approved')
 */
export async function approveChannelSet(
  db:   Database,
  args: ApproveChannelSetArgs,
): Promise<ApproveChannelSetResult> {
  const { channelset_id, admin_id, note = null, attestFn } = args;

  // ── 1. Fetch row ────────────────────────────────────────────────────
  const row = db.prepare(`
    SELECT channelset_id, status, printer_family, ink_set,
           channelset_sha256, channelset_json,
           approved_at, approved_by, approval_attestation_id
    FROM efos_channelsets
    WHERE channelset_id = ?
    LIMIT 1
  `).get(channelset_id) as ChannelSetRow | undefined;

  if (!row) {
    throw new Error('rip.channelset_not_found');
  }

  // ── 2. Gate: must not be archived ───────────────────────────────────
  if (row.status === 'archived') {
    throw new Error('rip.channelset_archived');
  }

  // ── 3. Idempotent: already approved ─────────────────────────────────
  if (row.status === 'approved') {
    return {
      ok:                      true,
      channelset_id,
      channelset_sha256:       row.channelset_sha256,
      approved_at:             row.approved_at ?? nowIso(),
      approved_by:             row.approved_by ?? admin_id,
      approval_id:             '',
      approval_event_hash:     '',
      approval_attestation_id: row.approval_attestation_id ?? null,
      already_approved:        true,
    };
  }

  // ── 4. Parse channelset_json → derive channel keys ──────────────────
  let channelsetParsed: { ordered_channels?: string[] };
  try {
    channelsetParsed = JSON.parse(row.channelset_json) as { ordered_channels?: string[] };
  } catch {
    throw new Error('rip.channelset_invalid');
  }

  const channel_keys: string[] = channelsetParsed.ordered_channels ?? [];
  const out_channels = channel_keys.length;
  if (out_channels < 1) {
    throw new Error('rip.channelset_invalid');
  }

  // ── 5. Build canonical approval event ───────────────────────────────
  const approved_at = nowIso();

  const event: ChannelSetApprovalEventV1 = {
    schema_version:    1,
    event_type:        'channelset_approved',
    channelset_id,
    channelset_sha256: row.channelset_sha256,
    printer_family:    row.printer_family,
    ink_set:           row.ink_set,
    out_channels,
    channel_keys,
    approved_at,
    approved_by:       admin_id,
    note,
  };

  const event_canon        = deepCanonicalStringify(event);
  const approval_event_hash = sha256Hex(event_canon);

  // ── 6. Optional attestation ─────────────────────────────────────────
  let approval_attestation_id: string | null = null;

  if (attestFn) {
    approval_attestation_id = await attestFn({
      kind:           'channelset_approval',
      canonical_json: event_canon,
      sha256:         approval_event_hash,
    });
  }

  // ── 7. Transactional mutation ───────────────────────────────────────
  const approval_id = prefixId('ca');

  db.transaction(() => {
    // Mark channelset as approved
    db.prepare(`
      UPDATE efos_channelsets
      SET status                  = 'approved',
          approved_at             = ?,
          approved_by             = ?,
          approval_note           = ?,
          approval_attestation_id = ?,
          updated_at              = ?
      WHERE channelset_id = ?
    `).run(
      approved_at,
      admin_id,
      note,
      approval_attestation_id,
      approved_at,
      channelset_id,
    );

    // Insert immutable approval record
    db.prepare(`
      INSERT INTO efos_channelset_approvals
        (approval_id, channelset_id, channelset_sha256,
         approved_by, approved_at, note,
         approval_event_hash, approval_attestation_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      approval_id,
      channelset_id,
      row.channelset_sha256,
      admin_id,
      approved_at,
      note,
      approval_event_hash,
      approval_attestation_id,
    );

    // Append event stream entry
    db.prepare(`
      INSERT INTO efos_channelset_events
        (event_id, channelset_id, channelset_sha256,
         event_type, event_json, actor_id, created_at)
      VALUES (?, ?, ?, 'approved', ?, ?, ?)
    `).run(
      prefixId('ce'),
      channelset_id,
      row.channelset_sha256,
      JSON.stringify(event),
      admin_id,
      approved_at,
    );
  })();

  return {
    ok:                      true,
    channelset_id,
    channelset_sha256:       row.channelset_sha256,
    approved_at,
    approved_by:             admin_id,
    approval_id,
    approval_event_hash,
    approval_attestation_id,
    already_approved:        false,
  };
}

/**
 * Archive a ChannelSet.
 *
 * Archived channelsets are read-only — they cannot be referenced in
 * new jobs but remain queryable for historical verification.
 * Idempotent: archiving an already-archived channelset is a no-op.
 */
export function archiveChannelSet(
  db:             Database,
  channelset_id:  string,
  admin_id:       string,
  note?:          string | null,
): void {
  const now = nowIso();

  const row = db.prepare(
    `SELECT channelset_id, status, channelset_sha256
     FROM efos_channelsets WHERE channelset_id = ? LIMIT 1`,
  ).get(channelset_id) as { channelset_id: string; status: string; channelset_sha256: string } | undefined;

  if (!row) {
    throw new Error('rip.channelset_not_found');
  }

  if (row.status === 'archived') {
    return; // idempotent
  }

  db.transaction(() => {
    db.prepare(`
      UPDATE efos_channelsets SET status = 'archived', updated_at = ?
      WHERE channelset_id = ?
    `).run(now, channelset_id);

    db.prepare(`
      INSERT INTO efos_channelset_events
        (event_id, channelset_id, channelset_sha256,
         event_type, event_json, actor_id, created_at)
      VALUES (?, ?, ?, 'archived', ?, ?, ?)
    `).run(
      prefixId('ce'),
      channelset_id,
      row.channelset_sha256,
      JSON.stringify({ archived_by: admin_id, note: note ?? null }),
      admin_id,
      now,
    );
  })();
}
