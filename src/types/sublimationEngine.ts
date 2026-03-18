/* ── EFOS Sublimation Engine — Type Definitions ──────────────────────────── */

// ── Device Profiles ────────────────────────────────────────────────────

export interface SublimationDeviceProfile {
  device_profile_id: string;
  printer_model: string;
  device_type: 'sublimation';
  ink_channels: string;
  transfer_mode: 'thermal_sublimation';
  mirror_required: number; // 0 | 1 (SQLite boolean)
  max_width_inches: number | null;
  max_height_inches: number | null;
  supported_dpi: string | null; // JSON array e.g. '[300, 360, 600]'
  driver_config_json: string | null;
  profile_hash: string;
  status: 'draft' | 'active' | 'deprecated' | 'revoked';
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ── Materials ──────────────────────────────────────────────────────────

export type SubstrateSurface =
  | 'gloss_white'
  | 'matte_white'
  | 'clear_aluminum'
  | 'brushed_aluminum';

export type ThermalAbsorption = 'low' | 'medium' | 'high';

export interface SublimationMaterial {
  material_id: string;
  material_name: string;
  material_mode: 'transfer_print';
  transfer_paper: string;
  final_substrate: string;
  substrate_surface: SubstrateSurface | null;
  transfer_icc_profile_id: string | null;
  substrate_icc_profile_id: string | null;
  dot_gain_factor: number | null;
  thermal_absorption: ThermalAbsorption | null;
  release_rate: number | null;
  status: 'active' | 'deprecated';
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ── Press Profiles ─────────────────────────────────────────────────────

export type PressPressure = 'light' | 'medium' | 'heavy';

export interface SublimationPressProfile {
  press_profile_id: string;
  profile_name: string;
  material_id: string;
  press_temp_f: number;
  press_time_seconds: number;
  press_pressure: PressPressure;
  cooling_time_seconds: number | null;
  thermal_shift_r: number;
  thermal_shift_g: number;
  thermal_shift_b: number;
  gamma_correction: number;
  saturation_boost: number;
  thermal_profile_version: number | null;
  status: 'active' | 'calibrating' | 'deprecated';
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ── Production State Machine ───────────────────────────────────────────

export type SublimationProductionState =
  | 'queued'
  | 'transfer_printing'
  | 'heat_press'
  | 'cooling'
  | 'inspection'
  | 'authentication'
  | 'completed'
  | 'failed';

// ── Sublimation Jobs ───────────────────────────────────────────────────

export interface SublimationJob {
  sublimation_job_id: string;
  print_job_id: string;
  device_profile_id: string;
  material_id: string;
  press_profile_id: string;
  mirror_applied: number; // 0 | 1
  thermal_compensation_applied: number; // 0 | 1
  thermal_profile_version_used: number | null;
  production_state: SublimationProductionState;
  press_temp_actual_f: number | null;
  press_time_actual_seconds: number | null;
  delta_e_measured: number | null;
  ink_batch_id: string | null;
  substrate_batch_id: string | null;
  retry_count: number;
  reprint_reason: string | null;
  created_at: string;
  updated_at: string;
}

// ── Pipeline Routing ───────────────────────────────────────────────────

export type MaterialMode = 'direct_print' | 'transfer_print';

// ── Sublimation Job Ticket Extension ───────────────────────────────────

export interface SublimationJobTicket {
  device_profile_id: string;
  material_id: string;
  press_profile_id: string;
  transfer_paper: string;
  final_substrate: string;
  mirror_required: boolean;
  press_temp_f: number;
  press_time_seconds: number;
  press_pressure: PressPressure;
  cooling_time_seconds: number;
  thermal_profile_id: string | null; // null until Step 2 STCC
}

// ── Driver Config (parsed from driver_config_json) ─────────────────────

export interface SublimationDriverConfig {
  ink_limit_pct: number;
  drying_enabled: boolean;
  media_type: string;
  paper_feed: string;
  high_speed?: boolean;
}

// ── Valid state transitions ────────────────────────────────────────────

export const SUBLIMATION_STATE_TRANSITIONS: Record<SublimationProductionState, SublimationProductionState[]> = {
  queued:            ['transfer_printing', 'failed'],
  transfer_printing: ['heat_press', 'failed'],
  heat_press:        ['cooling', 'failed'],
  cooling:           ['inspection', 'failed'],
  inspection:        ['authentication', 'failed'],
  authentication:    ['completed', 'failed'],
  completed:         [],
  failed:            ['queued'], // allow retry
};
