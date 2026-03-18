/**
 * Eagle Aqueous & Solvent Print Orchestrator — TypeScript types
 *
 * Single source of truth for the eagle_* aqueous/solvent print subsystem (AQ + SOL lanes).
 * NOT for sublimation — see sublimation types for dye-sub workflows.
 * Mirrors the 6 database tables from migration 095 exactly.
 */

// ═══════════════════════════════════════════════════════════════
// Status enum + state machine
// ═══════════════════════════════════════════════════════════════

export type EaglePrintJobStatus =
  | 'DRAFT'
  | 'COMMITTED'
  | 'IMPOSED'
  | 'RENDERED'
  | 'SUBMITTED'
  | 'SPOOLING'
  | 'PRINTING'
  | 'QC'
  | 'CLOSED'
  | 'FAILED'
  | 'CANCELED';

/** Allowed transitions: from → [to, ...] */
export const EAGLE_STATUS_TRANSITIONS: Record<EaglePrintJobStatus, EaglePrintJobStatus[]> = {
  DRAFT:     ['COMMITTED', 'CANCELED'],
  COMMITTED: ['IMPOSED', 'FAILED', 'CANCELED'],
  IMPOSED:   ['RENDERED', 'FAILED', 'CANCELED'],
  RENDERED:  ['SUBMITTED', 'FAILED', 'CANCELED'],
  SUBMITTED: ['SPOOLING', 'FAILED', 'CANCELED'],
  SPOOLING:  ['PRINTING', 'FAILED', 'CANCELED'],
  PRINTING:  ['QC', 'FAILED', 'CANCELED'],
  QC:        ['CLOSED', 'FAILED'],
  CLOSED:    [],
  FAILED:    ['DRAFT'],  // retry path: reset to DRAFT for re-work
  CANCELED:  [],
};

// ═══════════════════════════════════════════════════════════════
// Enums
// ═══════════════════════════════════════════════════════════════

export type RollWidthIn = 24 | 36 | 44;
export type QualityMode = 'DRAFT' | 'NORMAL' | 'HQ' | 'MAX';
export type RenderIntent = 'RELATIVE' | 'PERCEPTUAL' | 'ABSOLUTE' | 'SATURATION';
export type BorderMode = 'NONE' | 'UNIFORM' | 'CUSTOM';
export type AgentEventType = 'SPOOL' | 'PRINT_START' | 'PRINT_END' | 'ERROR';

// ═══════════════════════════════════════════════════════════════
// Row types (mirror DB tables)
// ═══════════════════════════════════════════════════════════════

export interface EagleIccProfile {
  icc_profile_id: string;
  vendor: string;
  paper_name: string;
  printer_model: string;
  profile_version: string;
  file_sha256: string;
  notes: string | null;
  created_at: string;
}

export interface EaglePrintPreset {
  preset_id: string;
  printer_model: string;
  paper_vendor: string;
  paper_name: string;
  gsm: number | null;
  roll_widths_csv: string;
  quality_mode: QualityMode;
  resolution_dpi: number;
  rendering_intent: RenderIntent;
  black_point_comp: 0 | 1;
  printable_margin_each_side_in: number;
  icc_profile_id: string;
  hotfolder_key: string;
  is_active: 0 | 1;
  created_at: string;
}

export interface EaglePrintJob {
  eagle_print_job_id: string;
  status: EaglePrintJobStatus;
  priority: number;
  printer_id: string;
  roll_width_in: RollWidthIn;
  preset_id: string;
  // Layout policy
  allow_rotate_90: 0 | 1;
  gutter_in: number;
  // Derived snapshot from preset.printable_margin_each_side_in
  edge_margin_in: number;
  // Marks/labels
  crop_marks_required: 1;
  labels_required: 1;
  label_font: string;
  label_font_size_pt: number;
  label_zone_h_in: number;
  // Rendering
  output_format: 'TIFF';
  render_dpi: number;
  // Header strip
  include_header_strip: 0 | 1;
  header_strip_h_in: number;
  // Determinism / audit
  idempotency_key: string;
  layout_hash: string | null;
  output_hash: string | null;
  layout_plan_json: string | null;
  created_by: string | null;
  claimed_by: string | null;
  created_at: string;
  claimed_at: string | null;
  updated_at: string;
}

export interface EaglePrintJobItem {
  eagle_print_job_item_id: string;
  eagle_print_job_id: string;
  artist_id: string | null;
  artwork_id: string | null;
  master_asset_id: string | null;
  derivative_asset_id: string;
  derivative_sha256: string;
  qty: number;
  final_w_in: number;
  final_h_in: number;
  border_mode: BorderMode;
  border_l_in: number;
  border_r_in: number;
  border_t_in: number;
  border_b_in: number;
  border_color_hex: string;
  derivative_spec?: {
    spec_id: string;
    pixel_width: number | null;
    pixel_height: number | null;
    icc_profile_tag: string | null;
  };
  sku: string | null;
  title: string | null;
  notes: string | null;
  created_at: string;
}

export interface EaglePrintOutput {
  eagle_print_output_id: string;
  eagle_print_job_id: string;
  version: number;
  output_path: string;
  output_sha256: string;
  roll_length_in: number;
  waste_percent: number;
  num_tiles: number;
  estimated_cuts: number;
  created_at: string;
}

export interface EaglePrintEvent {
  eagle_print_event_id: string;
  eagle_print_job_id: string;
  event_type: string;
  actor: string | null;
  event_payload_json: string | null;
  created_at: string;
}

// ═══════════════════════════════════════════════════════════════
// Layout plan types (stored as layout_plan_json, hashed for determinism)
// ═══════════════════════════════════════════════════════════════

export interface LayoutTileV1 {
  tile_id: string;
  print_job_item_id: string;
  derivative_asset_id: string;
  derivative_sha256: string;
  qty_index: number;

  rotation_deg: 0 | 90;
  x_in: number; // absolute (includes edge margin + header offset)
  y_in: number;

  trim_w_in: number;
  trim_h_in: number;

  pack_box_in: { w_in: number; h_in: number };

  label: {
    text: string;
    x_in: number;
    y_in: number;
    w_in: number;
    h_in: number;
  };

  crop_marks: {
    style: 'corner';
    mark_len_in: number;
    stroke_pt: number;
    offset_in: number;
  };
}

export interface LayoutPlanV1 {
  layout_plan_version: '1.0';
  impose_algo_version: string;

  print_job_id: string;
  printer_id: string;
  roll_width_in: number;
  preset_id: string;

  policy: {
    allow_rotate_90: boolean;
    gutter_in: number;
    printable_margin_each_side_in: number;
    render_dpi: number;
    crop_marks_required: true;
    labels_required: true;
    label_zone_h_in: number;
    include_header_strip: boolean;
    header_strip_h_in: number;
  };

  computed: {
    content_width_in: number;
    roll_length_in: number;
    used_height_in: number;
    waste_percent: number;
    estimated_cuts: number;
    layout_hash: string;
  };

  tiles: LayoutTileV1[];
}

// ═══════════════════════════════════════════════════════════════
// Input types (route request bodies)
// ═══════════════════════════════════════════════════════════════

export interface CreateJobInput {
  printer_id: string;
  roll_width_in: RollWidthIn;
  preset_id: string;
  allow_rotate_90?: boolean;
  gutter_in?: number;
  label_font?: string;
  label_font_size_pt?: number;
  label_zone_h_in?: number;
  render_dpi?: number;
  include_header_strip?: boolean;
  header_strip_h_in?: number;
  priority?: number;
}

export interface ManualItemInput {
  derivative_asset_id: string;
  derivative_sha256: string;
  final_w_in: number;
  final_h_in: number;
  qty?: number;
  artist_id?: string;
  artwork_id?: string;
  master_asset_id?: string;
  sku?: string;
  title?: string;
  notes?: string;
}

export interface AddItemsInput {
  items: ManualItemInput[];
}

export interface CommitJobInput {
  confirm_loaded_roll_width_in?: RollWidthIn;
}

export interface ImposeInput {
  algorithm: 'MAXRECTS_BSSF';
  improve_passes?: number;
}

export interface SubmitInput {
  target_print_server: string;
  confirm_roll_width_in: RollWidthIn;
  confirm_paper_loaded: boolean;
  override_roll_mismatch?: boolean;
  override_reason?: string;
  efos_job_version?: number;
  sensed_media_id?: string;
  calibration_age_hours?: number;
  require_device_sensed_media?: boolean;
}

export interface AgentEventInput {
  type: AgentEventType;
  ts: string;
  payload?: Record<string, unknown>;
}

export interface AgentEventsInput {
  eagle_print_job_id: string;
  efos_job_version?: number;
  events: AgentEventInput[];
}

export interface CreatePresetInput {
  preset_id: string;
  printer_model: string;
  paper_vendor: string;
  paper_name: string;
  gsm?: number;
  roll_widths_csv: string;
  quality_mode: QualityMode;
  resolution_dpi: number;
  rendering_intent: RenderIntent;
  black_point_comp?: boolean;
  printable_margin_each_side_in?: number;
  icc_profile_id: string;
  hotfolder_key: string;
}

export interface CreateIccProfileInput {
  icc_profile_id: string;
  vendor: string;
  paper_name: string;
  printer_model: string;
  profile_version: string;
  file_sha256: string;
  notes?: string;
}
