/**
 * EFOS CPC Expansion — Job-Create CPC → Snapshot v2 Expansion
 *
 * At job creation time, the client sends a single `cpc_id`.
 * This module:
 *
 *   1. Loads the approved CPC via loadApprovedCpc() (governance gate)
 *   2. Loads the channelset row (with approval metadata from governance columns)
 *   3. Builds ColorTransformInputsV1 from CPC transform block + channelset
 *      (populating channelset_ref.approved_at/by/attestation_id, out_channels,
 *       channel_keys)
 *   4. Loads profile snapshot metadata via loadProfileMeta() for provenance
 *   5. Computes transform_spec_sha256 = sha256(deepCanonical(transform_inputs))
 *   6. Returns CpcExpansionResult with the complete snapshot payload
 *
 * The worker will re-derive transform_spec_sha256 on every strip-process call
 * and abort if it doesn't match — so the snapshot is the immutability anchor.
 */

import type { Database } from 'better-sqlite3';
import { deepCanonicalStringify, sha256Hex } from '../../lib/canonical_json.js';
import type { ColorTransformInputsV1 } from '../cmm/types.js';
import { loadApprovedCpc } from './cpc_service.js';
import type { CpcRow } from './cpc_service.js';
import { buildSnapshotProfileBlock } from './profile_snapshot.js';
import type { SnapshotProfileBlock } from './profile_snapshot.js';
import { CpcError } from './cpc_types.js';
import { CpcSafetyError } from '../color/cpc_safety_types.js';

// ── Row shapes ───────────────────────────────────────────────────────────────

interface SafetyRow {
  safety_status: string;
  reason_code: string;
  reason_json: string;
  printer_id: string | null;
  media_id: string | null;
}

interface ChannelSetRow {
  channelset_id: string;
  status: string;
  channelset_sha256: string;
  channelset_json: string;
  approved_at: string | null;
  approved_by: string | null;
  approval_attestation_id: string | null;
}

// ── Expansion Result ─────────────────────────────────────────────────────────

/**
 * Complete expansion of a CPC for job snapshot embedding.
 *
 * Contains everything the worker needs to build and verify the color pipeline:
 *   - color_transform_inputs: the ColorTransformInputsV1 snapshot
 *   - transform_spec_sha256:  immutability anchor (re-verified by worker)
 *   - profile_block:          audit-grade profile provenance
 *   - screening:              screening preset reference from CPC
 *   - cpc_provenance:         CPC identity + hash for job audit trail
 */
export interface CpcExpansionResult {
  /** ColorTransformInputsV1 snapshot — stored as color_transform_inputs_json */
  color_transform_inputs: ColorTransformInputsV1;

  /** sha256(deepCanonical(color_transform_inputs)) — immutability anchor */
  transform_spec_sha256: string;

  /** Audit-grade profile provenance (source, device, device-link) */
  profile_block: SnapshotProfileBlock;

  /** Screening preset from CPC — stored in job snapshot for worker */
  screening: {
    preset_id: string;
    preset_sha256: string;
  };

  /** CPC identity for job audit trail */
  cpc_provenance: {
    cpc_id: string;
    cpc_sha256: string;
    name: string;
    approved_at: string;
    approved_by: string;
    approval_attestation_id: string | null;
  };
}

// ── Expansion ────────────────────────────────────────────────────────────────

/**
 * Expand an approved CPC into a full job snapshot.
 *
 * Governance gates enforced:
 *   1. CPC must be approved (loadApprovedCpc gate)
 *   2. All referenced profiles must be approved (buildSnapshotProfileBlock gates)
 *   3. ChannelSet must exist and have approval metadata
 *
 * Returns a CpcExpansionResult ready for job row insertion.
 */
export function expandCpc(
  db: Database,
  cpc_id: string,
): CpcExpansionResult {
  // ── 1. Load approved CPC ────────────────────────────────────────────
  const cpc: CpcRow = loadApprovedCpc(db, cpc_id);

  // ── 1b. Safety gate — reject if CPC is marked unsafe ──────────────
  const safety = db.prepare(`
    SELECT safety_status, reason_code, reason_json, printer_id, media_id
    FROM efos_cpc_safety
    WHERE cpc_id = ?
    LIMIT 1
  `).get(cpc_id) as SafetyRow | undefined;

  if (safety && safety.safety_status !== 'safe') {
    const reasonData = (() => {
      try { return JSON.parse(safety.reason_json); } catch { return {}; }
    })();

    // Build remediation deep-link
    const remediation_href = safety.reason_code.startsWith('calibration')
      ? `/admin/calibrations/new?printer_id=${encodeURIComponent(safety.printer_id ?? '')}&media_id=${encodeURIComponent(safety.media_id ?? '')}&from_cpc=${encodeURIComponent(cpc_id)}`
      : `/admin/color/pipelines/${encodeURIComponent(cpc_id)}?tab=safety`;

    throw new CpcSafetyError('color.cpc_unsafe_for_print', `CPC ${cpc_id} is unsafe: ${safety.reason_code}`, {
      cpc_id,
      reason_code: safety.reason_code,
      reason_json: reasonData,
      remediation_href,
    });
  }

  // ── 2. Load channelset row with approval metadata ───────────────────
  const cs = db.prepare(`
    SELECT channelset_id, status, channelset_sha256, channelset_json,
           approved_at, approved_by, approval_attestation_id
    FROM efos_channelsets
    WHERE channelset_id = ?
    LIMIT 1
  `).get(cpc.channelset_id) as ChannelSetRow | undefined;

  if (!cs) {
    throw new CpcError('color.channelset_not_found');
  }
  if (cs.status !== 'approved') {
    throw new CpcError('color.channelset_not_active');
  }
  if (!cs.approved_at || !cs.approved_by) {
    throw new CpcError('color.channelset_not_active');
  }

  // Parse channelset JSON for ordered_channels
  let ordered_channels: string[];
  try {
    const parsed = JSON.parse(cs.channelset_json) as { ordered_channels?: string[] };
    ordered_channels = parsed.ordered_channels ?? [];
  } catch {
    throw new CpcError('color.channelset_not_active');
  }

  if (ordered_channels.length < 1) {
    throw new CpcError('color.channelset_not_active');
  }

  // ── 3. Build ColorTransformInputsV1 ─────────────────────────────────
  const color_transform_inputs: ColorTransformInputsV1 = {
    schema_version: 1,

    source_profile_sha256: cpc.source_profile_sha256,
    device_profile_sha256: cpc.device_profile_sha256,
    device_link_profile_sha256: cpc.device_link_profile_sha256,

    intent: cpc.intent as ColorTransformInputsV1['intent'],
    black_point_compensation: cpc.bpc === 1,
    white_point_adaptation: cpc.adaptation as ColorTransformInputsV1['white_point_adaptation'],

    channelset_ref: {
      channelset_id: cs.channelset_id,
      channelset_sha256: cs.channelset_sha256,
      approved_at: cs.approved_at,
      approved_by: cs.approved_by,
      approval_attestation_id: cs.approval_attestation_id ?? null,
    },

    out_channels: ordered_channels.length,
    channel_keys: ordered_channels,
  };

  // ── 4. Compute transform_spec_sha256 ────────────────────────────────
  const transform_spec_sha256 = sha256Hex(
    deepCanonicalStringify(color_transform_inputs),
  );

  // ── 5. Build profile provenance block ───────────────────────────────
  const profile_block = buildSnapshotProfileBlock(db, {
    source_sha256: cpc.source_profile_sha256,
    device_sha256: cpc.device_profile_sha256,
    device_link_sha256: cpc.device_link_profile_sha256,
  });

  // ── 6. Return complete expansion ────────────────────────────────────
  return {
    color_transform_inputs,
    transform_spec_sha256,
    profile_block,
    screening: {
      preset_id: cpc.screening_preset_id,
      preset_sha256: cpc.screening_preset_sha256,
    },
    cpc_provenance: {
      cpc_id: cpc.cpc_id,
      cpc_sha256: cpc.cpc_sha256,
      name: cpc.name,
      approved_at: cpc.approved_at!,
      approved_by: cpc.approved_by!,
      approval_attestation_id: cpc.approval_attestation_id ?? null,
    },
  };
}
