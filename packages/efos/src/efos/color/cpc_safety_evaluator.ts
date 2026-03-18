/**
 * EFOS CPC Safety Evaluator — Pure Deterministic Safety Function
 *
 * This function is PURE — no DB access, no side effects.
 * All inputs are pre-loaded by the caller and passed as arguments.
 *
 * Evaluation order:
 *   1. Policy: require_calibration → calibration_missing if null
 *   2. If calibration exists:
 *      a. Cal row must exist + be approved + SHA match
 *      b. CalValidity must exist + meet threshold
 *   3. Dependency check (profiles, channelset, screening preset)
 *   4. Otherwise → safe
 *
 * The result is a CpcSafetyResult that the updater persists to
 * efos_cpc_safety and uses to emit transition events.
 */

import type {
  CpcSafetyPolicyV1,
  CpcSafetyResult,
  CalRow,
  CalValidityRow,
} from './cpc_safety_types.js';

// ── Calibration Ref Shape (from CPC functional payload) ─────────────────────

interface CalibrationRef {
  cal_id:     string;
  cal_sha256: string;
}

// ── Evaluator Input ─────────────────────────────────────────────────────────

export interface EvaluateCpcSafetyArgs {
  /** CPC safety evaluation policy */
  policy: CpcSafetyPolicyV1;

  /** CPC ID for result attribution */
  cpc_id: string;

  /** CPC functional payload SHA-256 */
  cpc_sha256: string;

  /** Calibration binding from CPC functional payload (null = no cal) */
  calibration_ref: CalibrationRef | null;

  /** Calibration row from efos_calibration_states (null = not found) */
  cal_row: CalRow | null;

  /** Calibration validity from efos_calibration_validity (null = not computed) */
  cal_validity: CalValidityRow | null;

  /** Are all dependencies still approved? (profiles, channelset, screening) */
  deps_ok: boolean;
}

// ── Severity Ranking ────────────────────────────────────────────────────────

/** Ordinal rank for calibration validity status — higher = worse. */
function severityRank(status: string): number {
  switch (status) {
    case 'valid':       return 0;
    case 'warning':     return 1;
    case 'expired':     return 2;
    case 'invalidated': return 3;
    default:            return 99;
  }
}

// ── Evaluator ───────────────────────────────────────────────────────────────

/**
 * Evaluate CPC safety given pre-loaded inputs.
 *
 * Returns a CpcSafetyResult with the derived safety_status and reason.
 * This function has NO side effects — all persistence is done by the updater.
 */
export function evaluateCpcSafety(args: EvaluateCpcSafetyArgs): CpcSafetyResult {
  const { policy, calibration_ref: calRef } = args;

  // ── 1. Require calibration gate ─────────────────────────────────────
  if (policy.require_calibration && !calRef) {
    return unsafe('calibration_missing', { message: 'CPC has no calibration linked' });
  }

  // ── 2. Calibration binding gates ────────────────────────────────────
  if (calRef) {
    // 2a. Cal row must exist
    if (!args.cal_row) {
      return unsafe('calibration_missing', {
        message: 'Calibration ref not found',
        cal_id: calRef.cal_id,
      }, calRef);
    }

    // 2b. Cal must be approved
    if (args.cal_row.status !== 'approved') {
      return unsafe('calibration_not_approved', {
        message: 'Calibration not approved',
        cal_id: calRef.cal_id,
        cal_status: args.cal_row.status,
      }, calRef, args.cal_row);
    }

    // 2c. SHA must match (immutability gate)
    if (args.cal_row.cal_sha256 !== calRef.cal_sha256) {
      return unsafe('calibration_sha_mismatch', {
        message: 'Calibration SHA mismatch',
        expected: calRef.cal_sha256,
        actual: args.cal_row.cal_sha256,
      }, calRef, args.cal_row);
    }

    // 2d. Validity must be available
    if (!args.cal_validity) {
      return unsafe('validity_unknown', {
        message: 'Calibration validity not available',
        cal_id: calRef.cal_id,
      }, calRef, args.cal_row);
    }

    // 2e. Validity threshold gate
    const curRank  = severityRank(args.cal_validity.status);
    const blockAt  = severityRank(policy.block_when_calibration_status_at_or_worse);

    if (curRank >= blockAt) {
      const reasonCode =
        args.cal_validity.status === 'invalidated' ? 'calibration_invalidated' as const :
        args.cal_validity.status === 'expired'     ? 'calibration_expired' as const :
        args.cal_validity.status === 'warning'     ? 'calibration_warning_blocked' as const :
        'calibration_invalidated' as const;

      return {
        safety_status: 'unsafe',
        reason_code: reasonCode,
        reason_json: {
          cal_validity_status: args.cal_validity.status,
          validity_reason: args.cal_validity.reason_json
            ? safeJsonParse(args.cal_validity.reason_json)
            : null,
        },
        cal_id:              calRef.cal_id,
        cal_sha256:          calRef.cal_sha256,
        cal_validity_status: args.cal_validity.status,
        printer_id:          args.cal_validity.printer_id ?? args.cal_row.printer_id ?? null,
        media_id:            args.cal_validity.media_id   ?? args.cal_row.media_id   ?? null,
      };
    }

    // ── 3. Dependency check (after cal passes) ──────────────────────────
    if (policy.require_dependencies_approved && !args.deps_ok) {
      return {
        safety_status: 'unsafe',
        reason_code: 'deps_not_approved',
        reason_json: { message: 'One or more dependencies are no longer approved' },
        cal_id:              calRef.cal_id,
        cal_sha256:          calRef.cal_sha256,
        cal_validity_status: args.cal_validity.status,
        printer_id:          args.cal_validity.printer_id ?? null,
        media_id:            args.cal_validity.media_id   ?? null,
      };
    }

    // All gates passed with calibration present → safe
    return {
      safety_status: 'safe',
      reason_code: 'ok',
      reason_json: { cal_validity_status: args.cal_validity.status },
      cal_id:              calRef.cal_id,
      cal_sha256:          calRef.cal_sha256,
      cal_validity_status: args.cal_validity.status,
      printer_id:          args.cal_validity.printer_id ?? null,
      media_id:            args.cal_validity.media_id   ?? null,
    };
  }

  // ── 4. No calibration, not required ─────────────────────────────────
  if (policy.require_dependencies_approved && !args.deps_ok) {
    return unsafe('deps_not_approved', {
      message: 'One or more dependencies are no longer approved',
    });
  }

  return {
    safety_status: 'safe',
    reason_code: 'ok',
    reason_json: { message: 'No calibration required by policy' },
    cal_id: null, cal_sha256: null, cal_validity_status: null,
    printer_id: null, media_id: null,
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Build an unsafe result with optional cal/device references. */
function unsafe(
  reason_code: CpcSafetyResult['reason_code'],
  reason_json: Record<string, unknown>,
  calRef?: CalibrationRef | null,
  calRow?: CalRow | null,
): CpcSafetyResult {
  return {
    safety_status: 'unsafe',
    reason_code,
    reason_json,
    cal_id:              calRef?.cal_id     ?? null,
    cal_sha256:          calRef?.cal_sha256  ?? null,
    cal_validity_status: null,
    printer_id:          calRow?.printer_id  ?? null,
    media_id:            calRow?.media_id    ?? null,
  };
}

/** Parse JSON safely, returning null on failure. */
function safeJsonParse(s: string): unknown {
  try { return JSON.parse(s); } catch { return null; }
}
