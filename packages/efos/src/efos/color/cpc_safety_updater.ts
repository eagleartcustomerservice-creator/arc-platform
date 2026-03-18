/**
 * EFOS CPC Safety Updater — Persist Safety + Emit Events + Incidents
 *
 * Orchestrates the CPC safety lifecycle:
 *
 *   1. Loads pre-requisite data (cal row, cal validity, dependency status)
 *   2. Calls the pure evaluator (evaluateCpcSafety)
 *   3. Upserts efos_cpc_safety cache row
 *   4. If safety_status changed → insert efos_cpc_safety_events
 *   5. If transition is safe→unsafe → optionally raise incident
 *
 * Two entry points:
 *   updateCpcSafety()      — evaluate + persist for a single CPC
 *   updateCpcSafetyBatch() — re-evaluate all approved CPCs (scheduler tick)
 */

import type { Database } from 'better-sqlite3';
import { randomUUID }    from 'node:crypto';
import { canonicalStringify } from '../../lib/canonical_json.js';
import { raiseIncidentIfNeeded } from '../../lib/incidents_raise.js';

import { evaluateCpcSafety } from './cpc_safety_evaluator.js';
import type {
  CpcSafetyPolicyV1,
  CpcSafetyResult,
  CalRow,
  CalValidityRow,
  CpcSafetyReasonCode,
  IncidentSeverity,
} from './cpc_safety_types.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

function nowIso(): string {
  return new Date().toISOString();
}

function id(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// ── Row Shapes ───────────────────────────────────────────────────────────────

interface CpcSafetyCacheRow {
  safety_status: string;
  reason_code:   string;
  reason_json:   string;
}

interface ApprovedCpcRow {
  cpc_id:     string;
  cpc_sha256: string;
  cpc_json:   string;
  calibration_json: string | null;
}

// ── Single CPC Update ────────────────────────────────────────────────────────

export interface UpdateCpcSafetyArgs {
  db:     Database;
  policy: CpcSafetyPolicyV1;

  /** CPC ID to evaluate */
  cpc_id:     string;
  /** CPC functional payload SHA-256 */
  cpc_sha256: string;

  /** Parsed calibration ref from CPC functional payload */
  calibration_ref: { cal_id: string; cal_sha256: string } | null;

  /** Whether all CPC dependencies (profiles, channelset, screening) are approved */
  deps_ok: boolean;

  /** Pre-loaded cal row, or null if not found / no calibration */
  cal_row: CalRow | null;

  /** Pre-loaded cal validity row, or null if not computed */
  cal_validity: CalValidityRow | null;
}

/**
 * Evaluate safety for a single CPC and persist the result.
 *
 * Returns the CpcSafetyResult. Raises an incident if the CPC transitioned
 * to unsafe and the policy requires it.
 */
export function updateCpcSafety(args: UpdateCpcSafetyArgs): CpcSafetyResult {
  const { db, policy } = args;
  const now = nowIso();

  // ── 1. Load previous safety state ────────────────────────────────────
  const prev = db.prepare(`
    SELECT safety_status, reason_code, reason_json
    FROM efos_cpc_safety
    WHERE cpc_id = ?
    LIMIT 1
  `).get(args.cpc_id) as CpcSafetyCacheRow | undefined;

  // ── 2. Evaluate ──────────────────────────────────────────────────────
  const result = evaluateCpcSafety({
    policy,
    cpc_id:          args.cpc_id,
    cpc_sha256:      args.cpc_sha256,
    calibration_ref: args.calibration_ref,
    cal_row:         args.cal_row,
    cal_validity:    args.cal_validity,
    deps_ok:         args.deps_ok,
  });

  // ── 3. Upsert cache row ──────────────────────────────────────────────
  const reasonJsonStr = canonicalStringify(result.reason_json);

  db.prepare(`
    INSERT INTO efos_cpc_safety
      (cpc_id, cpc_sha256, safety_status, reason_code, reason_json,
       last_evaluated_at, cal_id, cal_sha256, cal_validity_status,
       printer_id, media_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(cpc_id) DO UPDATE SET
      cpc_sha256          = excluded.cpc_sha256,
      safety_status       = excluded.safety_status,
      reason_code         = excluded.reason_code,
      reason_json         = excluded.reason_json,
      last_evaluated_at   = excluded.last_evaluated_at,
      cal_id              = excluded.cal_id,
      cal_sha256          = excluded.cal_sha256,
      cal_validity_status = excluded.cal_validity_status,
      printer_id          = excluded.printer_id,
      media_id            = excluded.media_id
  `).run(
    args.cpc_id,
    args.cpc_sha256,
    result.safety_status,
    result.reason_code,
    reasonJsonStr,
    now,
    result.cal_id,
    result.cal_sha256,
    result.cal_validity_status,
    result.printer_id,
    result.media_id,
  );

  // ── 4. Emit transition event if status changed ───────────────────────
  const prevStatus = prev?.safety_status ?? null;
  if (prevStatus !== null && prevStatus !== result.safety_status) {
    db.prepare(`
      INSERT INTO efos_cpc_safety_events
        (event_id, cpc_id, cpc_sha256, from_status, to_status,
         reason_code, reason_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id('cse'),
      args.cpc_id,
      args.cpc_sha256,
      prevStatus,
      result.safety_status,
      result.reason_code,
      reasonJsonStr,
      now,
    );

    // ── 5. Raise incident on transition to unsafe ──────────────────────
    if (
      result.safety_status === 'unsafe' &&
      policy.raise_incident_on_transition_to_unsafe
    ) {
      const severity = resolveSeverity(policy, result.reason_code);

      raiseIncidentIfNeeded(db, {
        incident_key: `cpc_safety:${args.cpc_id}:${result.reason_code}`,
        kind:         'cpc_safety_unsafe',
        severity,
        job_id:       args.cpc_id,  // CPC-level incident — cpc_id as reference
        message:      `CPC ${args.cpc_id} became unsafe: ${result.reason_code}`,
        details_json: JSON.stringify({
          cpc_id:      args.cpc_id,
          cpc_sha256:  args.cpc_sha256,
          reason_code: result.reason_code,
          reason_json: result.reason_json,
          cal_id:      result.cal_id,
          printer_id:  result.printer_id,
          media_id:    result.media_id,
        }),
        drilldown_href: `/admin/color/pipelines/${encodeURIComponent(args.cpc_id)}?tab=safety`,
      });
    }
  }

  return result;
}

// ── Batch Update ─────────────────────────────────────────────────────────────

/**
 * Re-evaluate safety for ALL approved CPCs.
 *
 * Intended to run on a periodic scheduler (every 10–15 minutes) or
 * after a calibration validity refresh.
 *
 * Returns a summary of { total, safe, unsafe, changed }.
 */
export function updateCpcSafetyBatch(
  db: Database,
  policy: CpcSafetyPolicyV1,
): { total: number; safe: number; unsafe: number; changed: number } {
  // Load all approved CPCs
  const cpcs = db.prepare(`
    SELECT cpc_id, cpc_sha256, cpc_json, calibration_json
    FROM efos_color_pipeline_configs
    WHERE status = 'approved'
  `).all() as ApprovedCpcRow[];

  let safe = 0;
  let unsafe = 0;
  let changed = 0;

  for (const cpc of cpcs) {
    // Parse calibration ref from CPC
    const calRef = parseCalRef(cpc.calibration_json);

    // Load cal row + validity if calibration is referenced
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

    // Check dependency status
    const depsOk = checkDependenciesApproved(db, cpc.cpc_json);

    // Load previous state for change detection
    const prev = db.prepare(`
      SELECT safety_status FROM efos_cpc_safety WHERE cpc_id = ? LIMIT 1
    `).get(cpc.cpc_id) as { safety_status: string } | undefined;

    const result = updateCpcSafety({
      db,
      policy,
      cpc_id:          cpc.cpc_id,
      cpc_sha256:      cpc.cpc_sha256,
      calibration_ref: calRef,
      deps_ok:         depsOk,
      cal_row:         calRow,
      cal_validity:    calValidity,
    });

    if (result.safety_status === 'safe') safe++;
    else unsafe++;

    if (prev && prev.safety_status !== result.safety_status) changed++;
  }

  return { total: cpcs.length, safe, unsafe, changed };
}

// ── Dependency Check ─────────────────────────────────────────────────────────

/**
 * Check whether all CPC dependencies are still approved.
 *
 * Parses CPC JSON to extract profile SHAs + channelset_id, then
 * verifies each is still in an approved state.
 */
function checkDependenciesApproved(db: Database, cpc_json: string): boolean {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cpc_json) as Record<string, unknown>;
  } catch {
    return false;
  }

  const transform = parsed.transform as Record<string, unknown> | undefined;
  if (!transform) return false;

  // Check profiles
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

  // Check channelset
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

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Parse calibration_json column into a typed ref, or null. */
function parseCalRef(
  calibration_json: string | null,
): { cal_id: string; cal_sha256: string } | null {
  if (!calibration_json) return null;
  try {
    const parsed = JSON.parse(calibration_json) as { cal_id?: string; cal_sha256?: string };
    if (parsed.cal_id && parsed.cal_sha256) return parsed as { cal_id: string; cal_sha256: string };
    return null;
  } catch {
    return null;
  }
}

/** Resolve incident severity from policy map, defaulting to 'high'. */
function resolveSeverity(
  policy: CpcSafetyPolicyV1,
  reason_code: CpcSafetyReasonCode,
): 'warning' | 'critical' | 'severe' {
  const raw: IncidentSeverity = policy.incident_severity_map[reason_code] ?? 'high';

  // Map policy severity → incident severity (raiseIncidentIfNeeded uses warning|critical|severe)
  switch (raw) {
    case 'low':      return 'warning';
    case 'medium':   return 'warning';
    case 'high':     return 'critical';
    case 'critical': return 'severe';
    default:         return 'critical';
  }
}
