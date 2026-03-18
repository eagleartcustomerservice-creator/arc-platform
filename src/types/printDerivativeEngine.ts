/* ── Print Derivative Engine — Type Definitions ──────────────────────────── */

// ── Policies ────────────────────────────────────────────────────────────

export type BorderPolicy = 'none' | 'white_border' | 'bleed';
export type CropMode = 'fit' | 'fill';
export type Anchor = 'center' | 'top' | 'bottom' | 'left' | 'right';
export type ColorPolicy = 'engine_managed' | 'rip_managed';
export type RenderingIntent = 'perceptual' | 'relative';

// ── Status ──────────────────────────────────────────────────────────────

export type PrintDerivativeStatus =
  | 'queued'
  | 'rendering'
  | 'qa'
  | 'ready'
  | 'failed';

// ── PrintSpec v1 Contract ───────────────────────────────────────────────

export interface PrintSpecV1 {
  spec_version: 'printspec.v1';
  asset_id: string;
  master_sha256: string;
  media_id: string;
  printer_id: string;
  final_size_in: { w: number; h: number };
  ppi_target: number;
  border_policy: { mode: BorderPolicy; inches?: number };
  crop_policy: { mode: CropMode; anchor: Anchor };
  color_policy: ColorPolicy;
  render_intent: RenderingIntent;
  black_point_comp: boolean;
  output_format: 'tiff16';
  output_profile_ref: string | null;
  preset_bundle_hash: string;
  renderer_version: string;
}

// ── Job Payload (lean — worker loads spec from DB) ──────────────────────

export interface PrintJobPayload {
  order_id: string;
  asset_id: string;
}

// ── Render Result ───────────────────────────────────────────────────────

export interface PrintRenderResult {
  object_key: string;
  manifest_key: string;
  artifact_sha256: string;
  width_px: number;
  height_px: number;
  bytes: number;
  profile_name: string;
  profile_hash: string;
  duration_ms: number;
}

// ── Manifest v1 ─────────────────────────────────────────────────────────

export interface PrintManifestV1 {
  print_spec: PrintSpecV1;
  master_sha256: string;
  artifact_sha256: string;
  width_px: number;
  height_px: number;
  bytes: number;
  profile_name: string;
  profile_hash: string;
  renderer_version: string;
  created_at: string;
}

// ── QA Gate ─────────────────────────────────────────────────────────────

export interface PrintQACheck {
  name: string;
  passed: boolean;
  expected: string | number;
  actual: string | number;
  tolerance?: string;
}

export interface PrintQAReport {
  passed: boolean;
  checks: PrintQACheck[];
  geometry_ok: boolean;
  profile_ok: boolean;
  border_ok: boolean;
  hash_recorded: boolean;
  failure_reason: string | null;
}

// ── RIP Handoff ─────────────────────────────────────────────────────────

export interface RipEnqueueResult {
  rip_job_id: string | null;
}

export interface RipJobRow {
  rip_job_id: string;
  order_id: string;
  vendor: string | null;
  status: 'queued' | 'sent' | 'printing' | 'done' | 'failed';
  error_code: string | null;
  error_detail: string | null;
  created_at: string;
  updated_at: string;
}

// ── DB Row ──────────────────────────────────────────────────────────────

export interface OrderPrintDerivativeRow {
  order_id: string;
  asset_id: string;
  master_sha256: string;
  print_spec_json: string;
  print_spec_hash: string;
  renderer_version: string;
  status: PrintDerivativeStatus;
  object_key: string | null;
  manifest_key: string | null;
  artifact_sha256: string | null;
  width_px: number | null;
  height_px: number | null;
  bytes: number | null;
  profile_name: string | null;
  profile_hash: string | null;
  error_code: string | null;
  error_detail: string | null;
  created_at: string;
  updated_at: string;
}
