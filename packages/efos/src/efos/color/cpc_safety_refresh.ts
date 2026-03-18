/**
 * EFOS CPC Safety Refresh — Targeted Batch Re-evaluation
 *
 * Re-evaluates CPC safety for a specific set of CPC IDs.
 *
 * Unlike updateCpcSafetyBatch() (which processes ALL approved CPCs),
 * this function:
 *   - Takes an explicit list of cpc_ids
 *   - Loads bindings from efos_cpc_bindings (not just CPC.calibration_json)
 *   - Returns per-CPC results for UI update
 *
 * Used after multi-bind operations to deterministically refresh
 * the dashboard.
 */

import type { Database } from 'better-sqlite3';

import { updateCpcSafety } from './cpc_safety_updater.js';
import type { CpcSafetyPolicyV1, CpcSafetyResult } from './cpc_safety_types.js';
import { DEFAULT_CPC_SAFETY_POLICY } from './cpc_safety_types.js';

// ── Types ────────────────────────────────────────────────────────────────────

export interface SafetyRefreshItem {
  cpc_id: string;
  safety_status: string;
  reason_code: string;
}

export interface SafetyRefreshResult {
  refreshed: number;
  results: SafetyRefreshItem[];
}

export interface RefreshSafetyArgs {
  db: Database;
  cpc_ids: string[];
  policy?: CpcSafetyPolicyV1;
}

// ── Row shapes ───────────────────────────────────────────────────────────────

interface CpcRow {
  cpc_id: string;
  cpc_sha256: string;
  cpc_json: string;
  calibration_json: string | null;
}

interface BindingRow {
  cpc_id: string;
  cal_id: string | null;
  cal_sha256: string | null;
  status: string;
}

interface CalRow {
  cal_id: string;
  status: string;
  cal_sha256: string;
  printer_id: string | null;
  media_id: string | null;
}

interface CalValidityRow {
  cal_id: string;
  status: string;
  printer_id: string | null;
  media_id: string | null;
  reason_json: string | null;
}

// ── Main function ────────────────────────────────────────────────────────────

/**
 * Re-evaluate CPC safety for a specific set of CPC IDs.
 *
 * Loads CPC row + binding + calibration for each, then calls
 * updateCpcSafety() which upserts cache + emits events.
 */
export function refreshCpcSafety(args: RefreshSafetyArgs): SafetyRefreshResult {
  const { db, cpc_ids } = args;
  const policy = args.policy ?? DEFAULT_CPC_SAFETY_POLICY;

  const results: SafetyRefreshItem[] = [];

  for (const cpc_id of cpc_ids) {
    // Load CPC
    const cpc = db.prepare(`
      SELECT cpc_id, cpc_sha256, cpc_json, calibration_json
      FROM efos_color_pipeline_configs
      WHERE cpc_id = ? AND status = 'approved'
      LIMIT 1
    `).get(cpc_id) as CpcRow | undefined;

    if (!cpc) continue; // skip non-approved or missing

    // Resolve calibration ref: prefer binding, fall back to CPC.calibration_json
    let calRef: { cal_id: string; cal_sha256: string } | null = null;

    const binding = db.prepare(`
      SELECT cpc_id, cal_id, cal_sha256, status
      FROM efos_cpc_bindings
      WHERE cpc_id = ? AND status = 'active'
      LIMIT 1
    `).get(cpc_id) as BindingRow | undefined;

    if (binding?.cal_id && binding?.cal_sha256) {
      calRef = { cal_id: binding.cal_id, cal_sha256: binding.cal_sha256 };
    } else if (cpc.calibration_json) {
      try {
        const parsed = JSON.parse(cpc.calibration_json) as { cal_id?: string; cal_sha256?: string };
        if (parsed.cal_id && parsed.cal_sha256) {
          calRef = { cal_id: parsed.cal_id, cal_sha256: parsed.cal_sha256 };
        }
      } catch { /* ignore */ }
    }

    // Load cal row + validity
    let calRow: CalRow | null = null;
    let calValidity: CalValidityRow | null = null;

    if (calRef) {
      calRow = db.prepare(`
        SELECT cal_id, status, cal_sha256, printer_id, media_id
        FROM efos_calibration_states
        WHERE cal_id = ?
        LIMIT 1
      `).get(calRef.cal_id) as CalRow | null;

      calValidity = db.prepare(`
        SELECT cal_id, status, printer_id, media_id, reason_json
        FROM efos_calibration_validity
        WHERE cal_id = ?
        LIMIT 1
      `).get(calRef.cal_id) as CalValidityRow | null;
    }

    // Check dependencies
    const depsOk = checkDependenciesApproved(db, cpc.cpc_json);

    // Evaluate
    const result: CpcSafetyResult = updateCpcSafety({
      db,
      policy,
      cpc_id: cpc.cpc_id,
      cpc_sha256: cpc.cpc_sha256,
      calibration_ref: calRef,
      deps_ok: depsOk,
      cal_row: calRow,
      cal_validity: calValidity,
    });

    results.push({
      cpc_id: cpc.cpc_id,
      safety_status: result.safety_status,
      reason_code: result.reason_code,
    });
  }

  return { refreshed: results.length, results };
}

// ── Dependency check (duplicated from updater for isolation) ─────────────────

function checkDependenciesApproved(db: Database, cpc_json: string): boolean {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cpc_json) as Record<string, unknown>;
  } catch {
    return false;
  }

  const transform = parsed.transform as Record<string, unknown> | undefined;
  if (!transform) return false;

  const profileShas = [
    transform.source_profile_sha256,
    transform.device_profile_sha256,
    transform.device_link_profile_sha256,
  ].filter((s): s is string => typeof s === 'string' && s.length > 0);

  for (const sha of profileShas) {
    const row = db.prepare(`
      SELECT approval_status FROM efos_icc_profiles
      WHERE sha256 = ? LIMIT 1
    `).get(sha) as { approval_status: string } | undefined;

    if (!row || row.approval_status !== 'approved') return false;
  }

  const csRef = transform.channelset_ref as Record<string, unknown> | undefined;
  if (csRef?.channelset_id) {
    const cs = db.prepare(`
      SELECT status FROM efos_channelsets
      WHERE channelset_id = ? LIMIT 1
    `).get(csRef.channelset_id as string) as { status: string } | undefined;

    if (!cs || cs.status !== 'approved') return false;
  }

  return true;
}
