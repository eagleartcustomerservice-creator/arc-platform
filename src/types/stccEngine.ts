/* ── EFOS STCC Engine + Calibration — Type Definitions ───────────────────── */

// ── Color Science ──────────────────────────────────────────────────────

export interface LABColor {
  L: number; // 0-100
  a: number; // -128 to +127
  b: number; // -128 to +127
}

// ── Calibration ────────────────────────────────────────────────────────

export interface CalibrationPatch {
  patch_id: string;
  session_id: string;
  patch_index: number;
  target_L: number;
  target_a: number;
  target_b: number;
  measured_L: number | null;
  measured_a: number | null;
  measured_b: number | null;
  delta_e: number | null;
  created_at: string;
}

export type CalibrationSessionStatus =
  | 'pending_print'
  | 'pending_scan'
  | 'analyzing'
  | 'completed'
  | 'failed';

export interface CalibrationSession {
  session_id: string;
  device_profile_id: string;
  material_id: string;
  press_profile_id: string;
  grid_size: number;
  patch_count: number;
  avg_delta_e: number | null;
  max_delta_e: number | null;
  profile_version_before: number | null;
  profile_version_after: number | null;
  status: CalibrationSessionStatus;
  error_message: string | null;
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DriftVector {
  driftL: number;
  driftA: number;
  driftB: number;
}

export interface TileVerificationResult {
  tileIndex: number;
  avgDeltaE: number;
  maxDeltaE: number;
  driftVector: DriftVector;
}

export interface CalibrationReport {
  sessionId: string;
  avgDeltaE: number;
  maxDeltaE: number;
  patchCount: number;
  passCount: number;
  failCount: number;
  passDeltaEThreshold: number;
  driftVector: DriftVector;
  patches: CalibrationPatch[];
}

// ── Ink Density ────────────────────────────────────────────────────────

export interface InkDensityProfile {
  ink_profile_id: string;
  material_id: string;
  device_profile_id: string | null;
  cyan_limit: number;
  magenta_limit: number;
  yellow_limit: number;
  black_limit: number;
  light_cyan_limit: number;
  light_magenta_limit: number;
  total_ink_limit: number;
  shadow_threshold: number;
  shadow_compression: number;
  status: 'active' | 'deprecated';
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CMYKColor {
  c: number;
  m: number;
  y: number;
  k: number;
}

// ── Calibration State Machine ──────────────────────────────────────────

export const CALIBRATION_STATE_TRANSITIONS: Record<CalibrationSessionStatus, CalibrationSessionStatus[]> = {
  pending_print: ['pending_scan', 'failed'],
  pending_scan:  ['analyzing', 'failed'],
  analyzing:     ['completed', 'failed'],
  completed:     [],
  failed:        ['pending_print'], // retry
};

// ── Default calibration pass threshold ─────────────────────────────────

export const DEFAULT_DELTA_E_THRESHOLD = 2.0;
