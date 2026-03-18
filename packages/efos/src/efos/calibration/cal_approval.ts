/**
 * EFOS Calibration State Approval Service
 *
 * Governance gates for CalibrationState lifecycle transitions:
 *
 *   approveCalibration()  — staged → approved with hard policy gates:
 *     1. Record exists
 *     2. Not archived
 *     3. Idempotent if already approved
 *     4. Parse + cal_sha256 re-verification
 *     5. Referenced channelset must be approved
 *     6. Referenced device_profile (if set) must be approved
 *     Writes: UPDATE efos_calibration_states + INSERT efos_calibration_approvals
 *             + INSERT efos_calibration_events + ops ledger event
 *
 *   archiveCalibration()  — any-status → archived (idempotent)
 *
 * Approval event is hashed with deepCanonicalStringify for forensic verifiability.
 */

import type { Database }   from 'better-sqlite3';
import { randomUUID }      from 'node:crypto';
import {
  deepCanonicalStringify,
  sha256Hex,
}                          from '../../lib/canonical_json.js';
import type {
  CalibrationFunctionalPayloadV1,
  CalibrationApprovalEventV1,
}                          from '../cmm/types.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

function nowIso(): string {
  return new Date().toISOString();
}

function prefixId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// ── Row shapes ───────────────────────────────────────────────────────────────

interface CalRow {
  cal_id:                 string;
  status:                 string;
  cal_sha256:             string;
  cal_json:               string;
  printer_id:             string;
  media_id:               string;
  printer_family:         string;
  ink_set:                string;
  channelset_id:          string;
  channelset_sha256:      string;
  device_profile_sha256:  string | null;
  approved_at:            string | null;
  approved_by:            string | null;
  approval_attestation_id: string | null;
}

// ── Public interface ──────────────────────────────────────────────────────────

export interface ApproveCalibrationArgs {
  cal_id:   string;
  admin_id: string;
  note?:    string | null;
  attestFn?: (args: {
    kind:           string;
    canonical_json: string;
    sha256:         string;
  }) => string | Promise<string>;
}

export interface ApproveCalibrationResult {
  ok:                      true;
  cal_id:                  string;
  cal_sha256:              string;
  approved_at:             string;
  approved_by:             string;
  approval_id:             string;
  approval_event_hash:     string;
  approval_attestation_id: string | null;
  already_approved:        boolean;
}

// ── Approval Service ─────────────────────────────────────────────────────────

/**
 * Approve a CalibrationState for production use.
 *
 * Hard policy gates (all must pass):
 *   1. CalibrationState must exist
 *   2. Must not be archived
 *   3. Idempotent if already approved
 *   4. cal_json must parse + cal_sha256 must match functional payload hash
 *   5. Referenced channelset must be approved
 *   6. Referenced device_profile (if set) must be approved
 *
 * After all gates pass:
 *   - Updates status → 'approved' + approval columns
 *   - Inserts efos_calibration_approvals row (immutable audit)
 *   - Inserts efos_calibration_events row (event_type = 'approved')
 *
 * @throws 'calibration.not_found'             — record not found
 * @throws 'calibration.archived'              — cannot approve archived record
 * @throws 'calibration.json_invalid'          — cal_json is not valid JSON
 * @throws 'calibration.sha256_mismatch'       — stored cal_sha256 doesn't match recomputed
 * @throws 'calibration.channelset_not_found'  — channelset missing
 * @throws 'calibration.channelset_not_approved' — channelset not yet approved
 * @throws 'calibration.device_profile_not_found' — device profile missing
 * @throws 'calibration.device_profile_not_approved' — device profile not approved
 */
export async function approveCalibration(
  db:   Database,
  args: ApproveCalibrationArgs,
): Promise<ApproveCalibrationResult> {
  const { cal_id, admin_id, note = null, attestFn } = args;

  // ── Gate 1: Fetch row ───────────────────────────────────────────────
  const row = db.prepare(`
    SELECT cal_id, status, cal_sha256, cal_json,
           printer_id, media_id, printer_family, ink_set,
           channelset_id, channelset_sha256, device_profile_sha256,
           approved_at, approved_by, approval_attestation_id
    FROM efos_calibration_states
    WHERE cal_id = ?
    LIMIT 1
  `).get(cal_id) as CalRow | undefined;

  if (!row) {
    throw new Error('calibration.not_found');
  }

  // ── Gate 2: Not archived ─────────────────────────────────────────────
  if (row.status === 'archived') {
    throw new Error('calibration.archived');
  }

  // ── Gate 3: Idempotent if already approved ───────────────────────────
  if (row.status === 'approved') {
    return {
      ok:                      true,
      cal_id,
      cal_sha256:              row.cal_sha256,
      approved_at:             row.approved_at ?? nowIso(),
      approved_by:             row.approved_by ?? admin_id,
      approval_id:             '',
      approval_event_hash:     '',
      approval_attestation_id: row.approval_attestation_id ?? null,
      already_approved:        true,
    };
  }

  // ── Gate 4: Parse cal_json + verify cal_sha256 ───────────────────────
  let storedJson: { functional?: CalibrationFunctionalPayloadV1 };
  try {
    storedJson = JSON.parse(row.cal_json) as { functional?: CalibrationFunctionalPayloadV1 };
  } catch {
    throw new Error('calibration.json_invalid');
  }

  if (!storedJson.functional) {
    throw new Error('calibration.json_invalid');
  }

  const recomputedSha = sha256Hex(deepCanonicalStringify(storedJson.functional));
  if (recomputedSha !== row.cal_sha256) {
    throw new Error('calibration.sha256_mismatch');
  }

  // ── Gate 5: ChannelSet must be approved ──────────────────────────────
  const channelset = db.prepare(`
    SELECT channelset_id, status
    FROM efos_channelsets
    WHERE channelset_id = ?
    LIMIT 1
  `).get(row.channelset_id) as { channelset_id: string; status: string } | undefined;

  if (!channelset) {
    throw new Error('calibration.channelset_not_found');
  }
  if (channelset.status !== 'approved') {
    throw new Error(`calibration.channelset_not_approved:${channelset.channelset_id}`);
  }

  // ── Gate 6: Device profile (if set) must be approved ─────────────────
  if (row.device_profile_sha256) {
    const devProfile = db.prepare(`
      SELECT profile_id, approval_status
      FROM efos_icc_profiles
      WHERE profile_sha256 = ?
      LIMIT 1
    `).get(row.device_profile_sha256) as { profile_id: string; approval_status: string } | undefined;

    if (!devProfile) {
      throw new Error('calibration.device_profile_not_found');
    }
    if (devProfile.approval_status !== 'approved') {
      throw new Error(`calibration.device_profile_not_approved:${devProfile.profile_id}`);
    }
  }

  // ── Build canonical approval event ───────────────────────────────────
  const approved_at = nowIso();

  const event: CalibrationApprovalEventV1 = {
    schema_version: 1,
    event_type:     'calibration_approved',
    cal_id,
    cal_sha256:     row.cal_sha256,
    approved_at,
    approved_by:    admin_id,
    note,
    deps: {
      printer_id:            row.printer_id,
      media_id:              row.media_id,
      printer_family:        row.printer_family,
      ink_set:               row.ink_set,
      channelset_id:         row.channelset_id,
      channelset_sha256:     row.channelset_sha256,
      device_profile_sha256: row.device_profile_sha256 ?? null,
    },
  };

  const event_canon        = deepCanonicalStringify(event);
  const approval_event_hash = sha256Hex(event_canon);

  // ── Optional attestation ─────────────────────────────────────────────
  let approval_attestation_id: string | null = null;

  if (attestFn) {
    try {
      approval_attestation_id = await attestFn({
        kind:           'calibration_approval',
        canonical_json: event_canon,
        sha256:         approval_event_hash,
      });
    } catch {
      // Non-blocking — hash alone provides tamper-evidence
    }
  }

  // ── Transactional mutation ────────────────────────────────────────────
  const approval_id = prefixId('cala');

  db.transaction(() => {
    db.prepare(`
      UPDATE efos_calibration_states
      SET status                  = 'approved',
          approved_at             = ?,
          approved_by             = ?,
          approval_note           = ?,
          approval_attestation_id = ?,
          updated_at              = ?
      WHERE cal_id = ?
    `).run(approved_at, admin_id, note, approval_attestation_id, approved_at, cal_id);

    db.prepare(`
      INSERT INTO efos_calibration_approvals
        (approval_id, cal_id, cal_sha256,
         approved_by, approved_at, note,
         approval_event_hash, approval_attestation_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      approval_id,
      cal_id,
      row.cal_sha256,
      admin_id,
      approved_at,
      note,
      approval_event_hash,
      approval_attestation_id,
    );

    db.prepare(`
      INSERT INTO efos_calibration_events
        (event_id, cal_id, cal_sha256,
         event_type, event_json, actor_id, created_at)
      VALUES (?, ?, ?, 'approved', ?, ?, ?)
    `).run(
      prefixId('cale'),
      cal_id,
      row.cal_sha256,
      JSON.stringify(event),
      admin_id,
      approved_at,
    );
  })();

  return {
    ok:                      true,
    cal_id,
    cal_sha256:              row.cal_sha256,
    approved_at,
    approved_by:             admin_id,
    approval_id,
    approval_event_hash,
    approval_attestation_id,
    already_approved:        false,
  };
}

/**
 * Archive a CalibrationState.
 *
 * Archived calibrations are read-only — they cannot be referenced in new
 * CPCs but remain queryable for historical verification.
 * Idempotent: archiving an already-archived record is a no-op.
 */
export function archiveCalibration(
  db:       Database,
  cal_id:   string,
  admin_id: string,
  note?:    string | null,
): void {
  const now = nowIso();

  const row = db.prepare(
    `SELECT cal_id, status, cal_sha256 FROM efos_calibration_states WHERE cal_id = ? LIMIT 1`,
  ).get(cal_id) as { cal_id: string; status: string; cal_sha256: string } | undefined;

  if (!row) {
    throw new Error('calibration.not_found');
  }

  if (row.status === 'archived') {
    return; // idempotent
  }

  db.transaction(() => {
    db.prepare(`
      UPDATE efos_calibration_states
      SET status = 'archived', updated_at = ?
      WHERE cal_id = ?
    `).run(now, cal_id);

    db.prepare(`
      INSERT INTO efos_calibration_events
        (event_id, cal_id, cal_sha256,
         event_type, event_json, actor_id, created_at)
      VALUES (?, ?, ?, 'archived', ?, ?, ?)
    `).run(
      prefixId('cale'),
      cal_id,
      row.cal_sha256,
      JSON.stringify({ archived_by: admin_id, note: note ?? null }),
      admin_id,
      now,
    );
  })();
}
