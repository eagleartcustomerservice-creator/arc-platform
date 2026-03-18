/**
 * EFOS Color Pipeline Config (CPC) Approval Service
 *
 * Implements the admin approval workflow for CPCs with 8 governance gates:
 *
 *   1. CPC exists
 *   2. CPC not archived
 *   3. Idempotent if already approved
 *   4. CPC JSON parses and functional payload is internally consistent
 *   5. source_profile_sha256 → efos_icc_profiles.approval_status = 'approved'
 *   6. device_profile_sha256 → efos_icc_profiles.approval_status = 'approved'
 *   7. device_link_profile_sha256 (if set) → approval_status = 'approved'
 *   8. channelset_id → efos_channelsets.status = 'approved'
 *      + screening preset_sha256 consistency check
 *
 * Side effects (single transaction):
 *   - Updates efos_color_pipeline_configs: status → 'approved' + approval cols
 *   - Inserts efos_cpc_approvals row (immutable audit log)
 *   - Inserts efos_cpc_events entry (event_type = 'approved')
 *
 * Approval event is hashed with deepCanonicalStringify for forensic verifiability.
 */

import type { Database } from 'better-sqlite3';
import { randomUUID }    from 'node:crypto';
import { deepCanonicalStringify, sha256Hex } from '../../lib/canonical_json.js';
import type {
  CpcFunctionalPayloadV1,
  CpcApprovalEventV1,
} from '../cmm/types.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

function nowIso(): string {
  return new Date().toISOString();
}

function prefixId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// ── Row shapes ───────────────────────────────────────────────────────────────

interface CpcRow {
  cpc_id:                      string;
  status:                      string;
  cpc_sha256:                  string;
  cpc_json:                    string;
  source_profile_sha256:       string;
  device_profile_sha256:       string;
  device_link_profile_sha256:  string | null;
  channelset_id:                string;
  channelset_sha256:            string;
  screening_preset_id:          string;
  screening_preset_sha256:      string;
  approved_at:                  string | null;
  approved_by:                  string | null;
  approval_attestation_id:      string | null;
}

// ── Public interface ──────────────────────────────────────────────────────────

export interface ApproveCpcArgs {
  cpc_id:   string;
  admin_id: string;
  note?:    string | null;
  attestFn?: (args: {
    kind:           string;
    canonical_json: string;
    sha256:         string;
  }) => string | Promise<string>;
}

export interface ApproveCpcResult {
  ok:                      true;
  cpc_id:                  string;
  cpc_sha256:              string;
  approved_at:             string;
  approved_by:             string;
  approval_id:             string;
  approval_event_hash:     string;
  approval_attestation_id: string | null;
  already_approved:        boolean;
}

// ── Approval Service ─────────────────────────────────────────────────────────

/**
 * Approve a Color Pipeline Config for production use.
 *
 * Hard policy gates (all must pass):
 *   - CPC must exist and not be archived
 *   - All referenced ICC profiles (source, device, device_link if set)
 *     must have approval_status = 'approved'
 *   - Referenced channelset must have status = 'approved'
 *   - Screening preset_sha256 must match sha256(canonical({dither_mode,params_json}))
 */
export async function approveCpc(
  db:   Database,
  args: ApproveCpcArgs,
): Promise<ApproveCpcResult> {
  const { cpc_id, admin_id, note = null, attestFn } = args;

  // ── Gate 1: Fetch row ───────────────────────────────────────────────
  const row = db.prepare(`
    SELECT cpc_id, status, cpc_sha256, cpc_json,
           source_profile_sha256, device_profile_sha256, device_link_profile_sha256,
           channelset_id, channelset_sha256,
           screening_preset_id, screening_preset_sha256,
           approved_at, approved_by, approval_attestation_id
    FROM efos_color_pipeline_configs
    WHERE cpc_id = ?
    LIMIT 1
  `).get(cpc_id) as CpcRow | undefined;

  if (!row) {
    throw new Error('color.cpc_not_found');
  }

  // ── Gate 2: Not archived ────────────────────────────────────────────
  if (row.status === 'archived') {
    throw new Error('color.cpc_archived');
  }

  // ── Gate 3: Idempotent if already approved ──────────────────────────
  if (row.status === 'approved') {
    return {
      ok:                      true,
      cpc_id,
      cpc_sha256:              row.cpc_sha256,
      approved_at:             row.approved_at ?? nowIso(),
      approved_by:             row.approved_by ?? admin_id,
      approval_id:             '',
      approval_event_hash:     '',
      approval_attestation_id: row.approval_attestation_id ?? null,
      already_approved:        true,
    };
  }

  // ── Gate 4: Parse + validate functional payload ─────────────────────
  let payload: CpcFunctionalPayloadV1;
  try {
    payload = JSON.parse(row.cpc_json) as CpcFunctionalPayloadV1;
  } catch {
    throw new Error('color.cpc_json_invalid');
  }

  // Verify cpc_sha256 is consistent with stored JSON
  const recomputedSha = sha256Hex(deepCanonicalStringify(payload));
  if (recomputedSha !== row.cpc_sha256) {
    throw new Error('color.cpc_sha256_mismatch');
  }

  // Verify screening preset_sha256 consistency
  const screeningContent = deepCanonicalStringify({
    dither_mode: payload.screening.dither_mode,
    params_json: payload.screening.params_json,
  });
  const expectedPresetSha = sha256Hex(screeningContent);
  if (expectedPresetSha !== row.screening_preset_sha256) {
    throw new Error('color.cpc_screening_sha_mismatch');
  }

  // ── Gate 5: Source ICC profile must be approved ─────────────────────
  const sourceProfile = db.prepare(`
    SELECT profile_id, approval_status, label
    FROM efos_icc_profiles
    WHERE profile_sha256 = ?
    LIMIT 1
  `).get(row.source_profile_sha256) as { profile_id: string; approval_status: string; label: string } | undefined;

  if (!sourceProfile) {
    throw new Error('color.cpc_source_profile_not_found');
  }
  if (sourceProfile.approval_status !== 'approved') {
    throw new Error(`color.cpc_source_profile_not_approved:${sourceProfile.profile_id}`);
  }

  // ── Gate 6: Device ICC profile must be approved ─────────────────────
  const deviceProfile = db.prepare(`
    SELECT profile_id, approval_status, label
    FROM efos_icc_profiles
    WHERE profile_sha256 = ?
    LIMIT 1
  `).get(row.device_profile_sha256) as { profile_id: string; approval_status: string; label: string } | undefined;

  if (!deviceProfile) {
    throw new Error('color.cpc_device_profile_not_found');
  }
  if (deviceProfile.approval_status !== 'approved') {
    throw new Error(`color.cpc_device_profile_not_approved:${deviceProfile.profile_id}`);
  }

  // ── Gate 7: Device-link profile (if set) must be approved ──────────
  if (row.device_link_profile_sha256) {
    const dlProfile = db.prepare(`
      SELECT profile_id, approval_status
      FROM efos_icc_profiles
      WHERE profile_sha256 = ?
      LIMIT 1
    `).get(row.device_link_profile_sha256) as { profile_id: string; approval_status: string } | undefined;

    if (!dlProfile) {
      throw new Error('color.cpc_device_link_profile_not_found');
    }
    if (dlProfile.approval_status !== 'approved') {
      throw new Error(`color.cpc_device_link_profile_not_approved:${dlProfile.profile_id}`);
    }
  }

  // ── Gate 8: ChannelSet must be approved ────────────────────────────
  const channelset = db.prepare(`
    SELECT channelset_id, status
    FROM efos_channelsets
    WHERE channelset_id = ?
    LIMIT 1
  `).get(row.channelset_id) as { channelset_id: string; status: string } | undefined;

  if (!channelset) {
    throw new Error('color.cpc_channelset_not_found');
  }
  if (channelset.status !== 'approved') {
    throw new Error(`color.cpc_channelset_not_approved:${channelset.channelset_id}`);
  }

  // ── Gate 9: Calibration (if set) must be approved ──────────────────
  //    Parse calibration binding from the functional payload and verify
  //    the referenced CalibrationState is approved.
  if (payload.calibration?.cal_id) {
    const calRow = db.prepare(`
      SELECT cal_id, status, cal_sha256
      FROM efos_calibration_states
      WHERE cal_id = ?
      LIMIT 1
    `).get(payload.calibration.cal_id) as { cal_id: string; status: string; cal_sha256: string } | undefined;

    if (!calRow) {
      throw new Error(`color.cpc_calibration_not_found:${payload.calibration.cal_id}`);
    }
    if (calRow.status !== 'approved') {
      throw new Error(`color.cpc_calibration_not_approved:${calRow.cal_id}`);
    }
    // Verify cal_sha256 in the functional payload matches the DB record
    if (calRow.cal_sha256 !== payload.calibration.cal_sha256) {
      throw new Error(`color.cpc_calibration_sha256_mismatch:${calRow.cal_id}`);
    }
  }

  // ── Build canonical approval event ──────────────────────────────────
  const approved_at = nowIso();

  const event: CpcApprovalEventV1 = {
    schema_version: 1,
    event_type:     'cpc_approved',
    cpc_id,
    cpc_sha256:     row.cpc_sha256,
    approved_at,
    approved_by:    admin_id,
    note,
    deps: {
      source_profile_sha256:         row.source_profile_sha256,
      device_profile_sha256:         row.device_profile_sha256,
      device_link_profile_sha256:    row.device_link_profile_sha256 ?? null,
      channelset_id:                 row.channelset_id,
      channelset_sha256:             row.channelset_sha256,
      screening_preset_id:           row.screening_preset_id,
      screening_preset_sha256:       row.screening_preset_sha256,
      cal_id:                        payload.calibration?.cal_id ?? null,
      cal_sha256:                    payload.calibration?.cal_sha256 ?? null,
    },
  };

  const event_canon        = deepCanonicalStringify(event);
  const approval_event_hash = sha256Hex(event_canon);

  // ── Optional attestation ─────────────────────────────────────────────
  let approval_attestation_id: string | null = null;

  if (attestFn) {
    try {
      approval_attestation_id = await attestFn({
        kind:           'cpc_approval',
        canonical_json: event_canon,
        sha256:         approval_event_hash,
      });
    } catch {
      // Attestation failure is non-blocking — hash alone provides tamper-evidence
    }
  }

  // ── Transactional mutation ────────────────────────────────────────────
  const approval_id = prefixId('cpa');

  db.transaction(() => {
    db.prepare(`
      UPDATE efos_color_pipeline_configs
      SET status                  = 'approved',
          approved_at             = ?,
          approved_by             = ?,
          approval_note           = ?,
          approval_attestation_id = ?,
          updated_at              = ?
      WHERE cpc_id = ?
    `).run(approved_at, admin_id, note, approval_attestation_id, approved_at, cpc_id);

    db.prepare(`
      INSERT INTO efos_cpc_approvals
        (approval_id, cpc_id, cpc_sha256,
         approved_by, approved_at, note,
         approval_event_hash, approval_attestation_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      approval_id,
      cpc_id,
      row.cpc_sha256,
      admin_id,
      approved_at,
      note,
      approval_event_hash,
      approval_attestation_id,
    );

    db.prepare(`
      INSERT INTO efos_cpc_events
        (event_id, cpc_id, cpc_sha256,
         event_type, event_json, actor_id, created_at)
      VALUES (?, ?, ?, 'approved', ?, ?, ?)
    `).run(
      prefixId('ce'),
      cpc_id,
      row.cpc_sha256,
      JSON.stringify(event),
      admin_id,
      approved_at,
    );
  })();

  return {
    ok:                      true,
    cpc_id,
    cpc_sha256:              row.cpc_sha256,
    approved_at,
    approved_by:             admin_id,
    approval_id,
    approval_event_hash,
    approval_attestation_id,
    already_approved:        false,
  };
}

/**
 * Archive a Color Pipeline Config.
 *
 * Archived CPCs are read-only — they cannot be used in new job creation
 * but remain queryable for historical verification.
 * Idempotent: archiving an already-archived CPC is a no-op.
 */
export function archiveCpc(
  db:       Database,
  cpc_id:   string,
  admin_id: string,
  note?:    string | null,
): void {
  const now = nowIso();

  const row = db.prepare(
    `SELECT cpc_id, status, cpc_sha256 FROM efos_color_pipeline_configs WHERE cpc_id = ? LIMIT 1`,
  ).get(cpc_id) as { cpc_id: string; status: string; cpc_sha256: string } | undefined;

  if (!row) {
    throw new Error('color.cpc_not_found');
  }

  if (row.status === 'archived') {
    return; // idempotent
  }

  db.transaction(() => {
    db.prepare(`
      UPDATE efos_color_pipeline_configs
      SET status = 'archived', updated_at = ?
      WHERE cpc_id = ?
    `).run(now, cpc_id);

    db.prepare(`
      INSERT INTO efos_cpc_events
        (event_id, cpc_id, cpc_sha256,
         event_type, event_json, actor_id, created_at)
      VALUES (?, ?, ?, 'archived', ?, ?, ?)
    `).run(
      prefixId('ce'),
      cpc_id,
      row.cpc_sha256,
      JSON.stringify({ archived_by: admin_id, note: note ?? null }),
      admin_id,
      now,
    );
  })();
}
