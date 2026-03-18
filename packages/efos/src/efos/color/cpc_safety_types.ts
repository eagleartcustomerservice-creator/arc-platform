/**
 * EFOS CPC Safety Types — Derived Safety Model
 *
 * CPC safety is a DERIVED state — the system recomputes it whenever
 * underlying conditions change (calibration validity, dependency status).
 * Operators cannot set safety directly; it is enforced at job creation.
 *
 * States:
 *   safe   — CPC may be selected for new print jobs
 *   unsafe — CPC is blocked; job creation gate rejects it with actionable reason
 */

// ── Safety States ────────────────────────────────────────────────────────────

export type CpcSafetyStatus = 'safe' | 'unsafe';

// ── Reason Codes ─────────────────────────────────────────────────────────────

/**
 * Machine-readable reason codes for CPC safety evaluation.
 *
 * Each code maps to:
 *   - A human-readable message (via label registry)
 *   - A remediation action (UI deep-link)
 *   - An incident severity (via policy)
 */
export type CpcSafetyReasonCode =
  | 'ok'
  | 'calibration_missing'
  | 'calibration_not_approved'
  | 'calibration_sha_mismatch'
  | 'calibration_invalidated'
  | 'calibration_expired'
  | 'calibration_warning_blocked'
  | 'validity_unknown'
  | 'deps_not_approved';

// ── Incident Severity ────────────────────────────────────────────────────────

export type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';

// ── Safety Policy ────────────────────────────────────────────────────────────

/**
 * CPC Safety Policy — operator-configurable enforcement knobs.
 *
 * Controls which conditions render a CPC unsafe and how incidents
 * are raised when safety transitions occur.
 */
export interface CpcSafetyPolicyV1 {
  schema_version: 1;

  /**
   * Require every approved CPC to have a calibration binding?
   * When true, CPCs with calibration=null are marked unsafe.
   */
  require_calibration: boolean;

  /**
   * Calibration validity threshold — at or worse becomes unsafe.
   *
   * Severity ranking: valid(0) < warning(1) < expired(2) < invalidated(3)
   *
   * Examples:
   *   'invalidated' → only invalidated blocks (expired + warning still safe)
   *   'expired'     → expired + invalidated block (warning still safe)
   *   'warning'     → everything except valid blocks
   */
  block_when_calibration_status_at_or_worse: 'invalidated' | 'expired' | 'warning';

  /**
   * Enforce that all CPC dependencies remain approved?
   * (profiles, channelset, screening preset)
   */
  require_dependencies_approved: boolean;

  /**
   * Raise incident when CPC transitions from safe → unsafe?
   */
  raise_incident_on_transition_to_unsafe: boolean;

  /**
   * Map reason_code → incident severity for auto-incidents.
   * Codes not in the map default to 'high'.
   */
  incident_severity_map: Partial<Record<CpcSafetyReasonCode, IncidentSeverity>>;
}

// ── Default Policy ──────────────────────────────────────────────────────────

export const DEFAULT_CPC_SAFETY_POLICY: CpcSafetyPolicyV1 = {
  schema_version: 1,
  require_calibration: true,
  block_when_calibration_status_at_or_worse: 'expired',
  require_dependencies_approved: true,
  raise_incident_on_transition_to_unsafe: true,
  incident_severity_map: {
    calibration_missing:         'high',
    calibration_not_approved:    'high',
    calibration_sha_mismatch:    'critical',
    calibration_invalidated:     'critical',
    calibration_expired:         'high',
    calibration_warning_blocked: 'medium',
    validity_unknown:            'medium',
    deps_not_approved:           'high',
  },
};

// ── Safety Result ────────────────────────────────────────────────────────────

/**
 * Output of the deterministic safety evaluator.
 * Written to efos_cpc_safety (cache) and efos_cpc_safety_events (transitions).
 */
export interface CpcSafetyResult {
  safety_status:       CpcSafetyStatus;
  reason_code:         CpcSafetyReasonCode;
  reason_json:         Record<string, unknown>;

  // Denormalized references for UI filtering / fast queries
  cal_id:              string | null;
  cal_sha256:          string | null;
  cal_validity_status: string | null;
  printer_id:          string | null;
  media_id:            string | null;
}

// ── Calibration Validity Row (input to evaluator) ────────────────────────────

/**
 * Minimal shape of a calibration validity cache row.
 * The evaluator reads this to determine if the calibration is still valid.
 */
export interface CalValidityRow {
  cal_id:      string;
  status:      string;   // valid | warning | expired | invalidated
  printer_id:  string | null;
  media_id:    string | null;
  reason_json: string | null;
}

// ── Calibration Row (input to evaluator) ─────────────────────────────────────

/**
 * Minimal shape of a calibration state row.
 */
export interface CalRow {
  cal_id:     string;
  status:     string;   // staged | approved | archived
  cal_sha256: string;
  printer_id: string | null;
  media_id:   string | null;
}

// ── CPC Safety Error ─────────────────────────────────────────────────────────

export type CpcSafetyErrorCode =
  | 'color.cpc_safety_unknown'
  | 'color.cpc_unsafe_for_print';

export class CpcSafetyError extends Error {
  readonly code: CpcSafetyErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: CpcSafetyErrorCode, message?: string, details?: Record<string, unknown>) {
    super(message ?? code);
    this.name = 'CpcSafetyError';
    this.code = code;
    this.details = details;
  }
}
