/* ── Derivative Rendering Engine — Type Definitions ────────────────────────── */

// ── Format Classification ──────────────────────────────────────────────────

export type FormatClass = 'derivative_eligible' | 'archive_only' | 'unsupported';

/** Concrete format identity — what the file actually is, not what it can do. */
export type FormatFamily = 'jpeg' | 'png' | 'tiff' | 'webp' | 'avif' | 'psd' | 'raw' | 'unknown';

/** Structured error codes for analyze failures. */
export type AnalyzeErrorCode = 'spoof_detected' | 'decode_failed' | 'too_large' | 'timeout' | 'io_error';

// ── Job Types ──────────────────────────────────────────────────────────────

export type DerivativeJobType = 'analyze.v1' | 'plan.v1' | 'render.v1' | 'validate.v1' | 'replan.v1' | 'tile.v1' | 'print.v1' | 'fleet.v1';
export type DerivativeJobState = 'pending' | 'processing' | 'completed' | 'failed' | 'abandoned' | 'dead_letter';
export type PriorityClass = 'interactive' | 'standard' | 'backfill';

// ── Spec Catalog ───────────────────────────────────────────────────────────

export type SpecFamily = 'marketplace' | 'proofing' | 'secure_preview' | 'tokenization' | 'tiles';

export interface RenderParams {
  max_width: number;
  max_height: number;
  quality: number;
  format: 'jpeg' | 'png' | 'webp' | 'tiff';
  fit: 'inside' | 'cover' | 'contain';
  sharpen: { sigma: number; m1: number; m2: number } | null;
  watermark: { text: string; opacity: number; position: string } | null;
  icc_profile: 'srgb' | 'adobergb' | 'preserve';
  strip_metadata: boolean;
}

export interface DerivativeSpec {
  spec_key: string;
  spec_version: number;
  display_name: string;
  description: string | null;
  family: SpecFamily;
  render_params: RenderParams;
  render_params_json: string;
  min_source_px: number;
  requires_format_class: string;
  is_active: boolean;
  sort_order: number;
}

// ── Job Payloads ───────────────────────────────────────────────────────────

export interface AnalyzeJobPayload {
  master_id: string;
  file_id: string;
  object_key: string;
  content_hash_sha256: string;
  mime_type: string;
  original_filename: string;
}

export interface PlanJobPayload {
  master_id: string;
  file_id: string;
  content_hash_sha256: string;
  facts: {
    width_px: number;
    height_px: number;
    format_class: FormatClass;
    bit_depth: number | null;
    icc_profile_name: string | null;
  };
  trigger: 'analyze_complete' | 'policy_change' | 'manual';
}

export interface RenderJobPayload {
  master_id: string;
  file_id: string;
  object_key: string;
  content_hash_sha256: string;
  spec_key: string;
  spec_version: number;
  render_params: RenderParams;
}

export interface ValidateJobPayload {
  master_id: string;
  derivative_file_id: string;
  object_key: string;
  expected_sha256: string;
  expected_width: number;
  expected_height: number;
  spec_key: string;
  spec_version: number;
}

// ── Facts Row ──────────────────────────────────────────────────────────────

export interface AssetMasterFacts {
  fact_id: string;
  master_id: string;
  file_id: string;
  sniffed_mime: string;
  sniffed_ext: string;
  declared_mime: string | null;
  spoof_detected: number;
  format_family: FormatFamily;
  width_px: number;
  height_px: number;
  bit_depth: number | null;
  channels: number | null;
  color_space: string | null;
  icc_profile_name: string | null;
  icc_profile_hash: string | null;
  has_alpha: number;
  is_animated: number;
  pixel_density_dpi: number | null;
  total_pixels: number;
  estimated_decode_mb: number | null;
  format_class: FormatClass;
  decode_safe: number;
  decode_error: string | null;
  exif_json: string | null;
  analyze_status: 'pending' | 'complete' | 'failed' | 'skipped';
  analyzed_at: string | null;
  analyze_error: string | null;
  error_code: AnalyzeErrorCode | null;
  analyzer_version: string;
  created_at: string;
  updated_at: string;
}

// ── Queue Row ──────────────────────────────────────────────────────────────

export interface DerivativeJob {
  job_id: string;
  job_type: DerivativeJobType;
  master_id: string;
  priority: number;
  state: DerivativeJobState;
  idempotency_key: string;
  payload_json: string;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  last_attempt_at: string | null;
  next_retry_at: string | null;
  result_json: string | null;
  triggered_by: string | null;
  correlation_id: string | null;
  priority_class: PriorityClass;
  dlq_at: string | null;
  dlq_reason: string | null;
  dlq_resolved_at: string | null;
  dlq_resolved_by: string | null;
  dlq_resolution: 'retried' | 'skipped' | 'manual_fix' | null;
  error_category: 'deterministic' | 'transient' | 'quota_exceeded' | 'integrity_failure' | 'unknown' | null;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  completed_at: string | null;
}

// ── Replan Payload ────────────────────────────────────────────────────────

export interface ReplanJobPayload {
  replan_id: string;
  trigger_type: 'spec_change' | 'watermark_change' | 'policy_change' | 'renderer_upgrade' | 'manual';
  scope_type: 'all' | 'spec' | 'master' | 'spec_and_master';
  scope_spec_key: string | null;
  scope_master_id: string | null;
  selective_fields: ('spec' | 'watermark' | 'policy' | 'renderer')[];
}

// ── Render Result ──────────────────────────────────────────────────────────

export interface RenderResult {
  derivative_file_id: string;
  object_key: string;
  output_sha256: string;
  width: number;
  height: number;
  file_size_bytes: number;
}

// ── Asset Derivatives Registry ─────────────────────────────────────────────

export type DerivativeStatus = 'queued' | 'rendering' | 'validating' | 'ready' | 'failed';

export interface AssetDerivative {
  derivative_id: string;
  master_id: string;
  spec_key: string;
  spec_version: number;
  status: DerivativeStatus;
  source_file_id: string | null;
  source_sha256: string | null;
  output_file_id: string | null;
  object_key: string | null;
  output_sha256: string | null;
  width_px: number | null;
  height_px: number | null;
  file_size_bytes: number | null;
  format: string | null;
  colorspace: string | null;
  error_code: string | null;
  error_detail: string | null;
  render_params_hash: string | null;
  renderer_version: string;
  renderer_commit: string | null;
  watermark_template_hash: string | null;
  policy_hash: string | null;
  derivative_identity_hash: string | null;
  versioned_object_key: string | null;
  is_active: number;
  supersedes_derivative_id: string | null;
  plan_job_id: string | null;
  render_job_id: string | null;
  created_at: string;
  updated_at: string;
  rendered_at: string | null;
  validated_at: string | null;
}

// ── Queue Stats ────────────────────────────────────────────────────────────

export interface DerivativeQueueStats {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  by_type: Record<string, { pending: number; processing: number; completed: number; failed: number }>;
}

// ── Backfill ───────────────────────────────────────────────────────────────

export type BackfillType = 'master_analyze' | 'derivatives_plan';
export type BackfillStatus = 'pending' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';

export interface BackfillProgress {
  backfill_id: string;
  backfill_type: BackfillType;
  status: BackfillStatus;
  cursor_master_id: string | null;
  total_scanned: number;
  total_enqueued: number;
  total_skipped: number;
  total_errors: number;
  batch_size: number;
  delay_between_batches_ms: number;
  max_enqueue_per_run: number;
  started_at: string | null;
  paused_at: string | null;
  completed_at: string | null;
  last_batch_at: string | null;
  error_message: string | null;
  triggered_by: string;
  correlation_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackfillConfig {
  batchSize?: number;
  delayBetweenBatchesMs?: number;
  maxEnqueuePerRun?: number;
  triggeredBy?: string;
}

export interface BackfillResult {
  backfill_id: string;
  backfill_type: BackfillType;
  status: BackfillStatus;
  total_scanned: number;
  total_enqueued: number;
  total_skipped: number;
  total_errors: number;
  cursor_master_id: string | null;
  duration_ms: number;
}

// ── Governance Types ──────────────────────────────────────────────────────

export type ReplanTriggerType = 'spec_change' | 'watermark_change' | 'policy_change' | 'renderer_upgrade' | 'manual';
export type ReplanScopeType = 'all' | 'spec' | 'master' | 'spec_and_master';
export type ReplanStatus = 'pending' | 'analyzing' | 'approved' | 'executing' | 'completed' | 'cancelled';
export type DlqResolution = 'retried' | 'skipped' | 'manual_fix';
export type ErrorCategory = 'deterministic' | 'transient' | 'quota_exceeded' | 'integrity_failure' | 'unknown';

export interface ReplanLogEntry {
  replan_id: string;
  trigger_type: ReplanTriggerType;
  trigger_detail: string | null;
  scope_type: ReplanScopeType;
  scope_spec_key: string | null;
  scope_master_id: string | null;
  impact_total_derivatives: number;
  impact_stale_count: number;
  impact_estimated_cost_usd: number | null;
  status: ReplanStatus;
  approved_by: string | null;
  approved_at: string | null;
  jobs_enqueued: number;
  jobs_completed: number;
  jobs_failed: number;
  error_message: string | null;
  initiated_by: string;
  correlation_id: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface QuotaConfig {
  quota_id: string;
  scope: 'global' | 'priority_class' | 'job_type' | 'master';
  scope_value: string | null;
  max_concurrent: number;
  max_per_hour: number;
  max_per_day: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface ImpactAnalysis {
  replan_id: string;
  total_derivatives: number;
  stale_count: number;
  affected_masters: number;
  affected_specs: string[];
  estimated_render_seconds: number;
  estimated_cost_usd: number;
  breakdown: { spec_key: string; count: number; reason: string }[];
}

export interface DerivativeIdentityInput {
  master_sha256: string;
  spec_key: string;
  spec_version: number;
  renderer_version: string;
  watermark_template_hash: string | null;
  policy_hash: string | null;
}
