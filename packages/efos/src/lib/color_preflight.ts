/**
 * EFOS Color Preflight Engine
 *
 * Validates a color job specification against a governing ColorPolicy before
 * any transform is executed.  Pure functions — no DB dependency, no I/O.
 *
 * Responsibilities
 * ────────────────
 *   • Source color space validation (must be in policy.allowed_source_spaces)
 *   • ICC profile presence & profile-class enforcement
 *   • Bit-depth check (16-bit preferred; 8-bit allowed with warning)
 *   • File type support check
 *   • Pixel dimension / DPI sanity
 *   • Rendering intent / BPC policy check
 *   • Saturation intent guard
 *   • Untagged source guard (deny unless policy.allow_untagged_source)
 *   • TRC sanity (basic: gamma ≥ 1.0 if provided)
 *   • CMM engine version check (must match policy.cmm_engine)
 *
 * The engine returns a PreflightResult with a structured list of gates
 * (pass/fail/warn) rather than throwing.  Callers decide whether to block.
 */

// ── Constants ─────────────────────────────────────────────────────────────────

export const ALLOWED_SOURCE_SPACES = ['sRGB', 'AdobeRGB1998', 'ProPhotoRGB'] as const;
export type SourceColorSpace = (typeof ALLOWED_SOURCE_SPACES)[number];

export const ALLOWED_INTENTS = [
  'perceptual',
  'relative_colorimetric',
  'absolute_colorimetric',
  'saturation',
] as const;
export type RenderingIntent = (typeof ALLOWED_INTENTS)[number];

export const ALLOWED_FILE_TYPES = ['tiff', 'tif', 'psd', 'psb', 'jpg', 'jpeg', 'png', 'dng'] as const;
export type AllowedFileType = (typeof ALLOWED_FILE_TYPES)[number];

export const PREFERRED_BIT_DEPTHS = [16, 32] as const;
export const ACCEPTABLE_BIT_DEPTHS = [8, 16, 32] as const;

// ── Policy snapshot (subset used by preflight) ───────────────────────────────

export interface ColorPolicySnapshot {
  policy_id: string;
  allowed_source_spaces: SourceColorSpace[];
  default_intent: RenderingIntent;
  default_bpc: boolean;
  allowed_intents: RenderingIntent[];
  allow_saturation_intent: boolean;
  allow_untagged_source: boolean;
  default_untagged_source_space: SourceColorSpace | null;
  cmm_engine: string;
}

// ── Input specification ───────────────────────────────────────────────────────

export interface PreflightInput {
  /** File extension (lowercase, no dot) */
  file_type: string;

  /** Bit depth per channel: 8, 16, or 32 */
  bit_depth: number;

  /** Pixel dimensions */
  width_px: number;
  height_px: number;

  /** DPI from file metadata (informational only — not used for scaling) */
  embedded_dpi_x?: number;
  embedded_dpi_y?: number;

  /**
   * Declared source color space.
   * Must match one of ALLOWED_SOURCE_SPACES.
   * NULL triggers the "untagged source" code path.
   */
  source_color_space: string | null;

  /** Whether an embedded ICC profile was detected in the file */
  has_embedded_icc_profile: boolean;

  /** SHA-256 of the embedded profile bytes (if present) */
  embedded_profile_sha256?: string | null;

  /** ICC profile class of the embedded profile, if parsed */
  embedded_profile_class?: string | null;

  /**
   * TRC (Tone Reproduction Curve) gamma value, if parseable.
   * Broken TRCs (gamma < 1.0 or wildly non-standard) are flagged.
   */
  trc_gamma?: number | null;

  /** Desired rendering intent for this job */
  intent: string;

  /** Black Point Compensation flag */
  bpc: boolean;

  /** CMM engine identifier that will execute the transform */
  cmm_engine: string;
}

// ── Output structures ─────────────────────────────────────────────────────────

export type GateSeverity = 'pass' | 'warn' | 'fail';

export interface PreflightGate {
  gate: string;
  severity: GateSeverity;
  message: string;
  /** Additional diagnostic context */
  detail?: Record<string, unknown>;
}

export interface PreflightResult {
  /** True only when no gate has severity='fail' */
  passed: boolean;
  gates: PreflightGate[];
  /** Effective source space resolved (including untagged fallback) */
  resolved_source_space: SourceColorSpace | null;
  /** Resolved intent (may be policy default if input intent was empty) */
  resolved_intent: RenderingIntent;
  /** Resolved BPC */
  resolved_bpc: boolean;
  policy_id: string;
}

// ── Engine ────────────────────────────────────────────────────────────────────

/**
 * Run all preflight gates for `input` against `policy`.
 *
 * Returns a PreflightResult with `passed: true` only when every gate is
 * 'pass' or 'warn'.  Callers may treat 'warn' gates as blocking if desired.
 */
export function runPreflight(
  input: PreflightInput,
  policy: ColorPolicySnapshot,
): PreflightResult {
  const gates: PreflightGate[] = [];

  // ── Gate 1: File type ──────────────────────────────────────────────────────
  const fileType = input.file_type.toLowerCase().replace(/^\./, '');
  if ((ALLOWED_FILE_TYPES as readonly string[]).includes(fileType)) {
    gates.push({ gate: 'file_type', severity: 'pass', message: `File type '${fileType}' is supported.` });
  } else {
    gates.push({
      gate: 'file_type',
      severity: 'fail',
      message: `File type '${fileType}' is not supported. Allowed: ${ALLOWED_FILE_TYPES.join(', ')}.`,
      detail: { provided: fileType, allowed: ALLOWED_FILE_TYPES },
    });
  }

  // ── Gate 2: Bit depth ─────────────────────────────────────────────────────
  if (!(ACCEPTABLE_BIT_DEPTHS as readonly number[]).includes(input.bit_depth)) {
    gates.push({
      gate: 'bit_depth',
      severity: 'fail',
      message: `Bit depth ${input.bit_depth} is not acceptable. Allowed: ${ACCEPTABLE_BIT_DEPTHS.join(', ')}.`,
      detail: { provided: input.bit_depth },
    });
  } else if (!(PREFERRED_BIT_DEPTHS as readonly number[]).includes(input.bit_depth)) {
    gates.push({
      gate: 'bit_depth',
      severity: 'warn',
      message: `Bit depth ${input.bit_depth} is acceptable but not preferred. 16-bit TIFF is recommended for fine art.`,
      detail: { provided: input.bit_depth, preferred: PREFERRED_BIT_DEPTHS },
    });
  } else {
    gates.push({ gate: 'bit_depth', severity: 'pass', message: `Bit depth ${input.bit_depth} is preferred.` });
  }

  // ── Gate 3: Pixel dimensions ──────────────────────────────────────────────
  if (input.width_px <= 0 || input.height_px <= 0) {
    gates.push({
      gate: 'pixel_dimensions',
      severity: 'fail',
      message: 'Pixel dimensions must be positive.',
      detail: { width_px: input.width_px, height_px: input.height_px },
    });
  } else if (input.width_px < 100 || input.height_px < 100) {
    gates.push({
      gate: 'pixel_dimensions',
      severity: 'warn',
      message: `Unusually small image: ${input.width_px}×${input.height_px}px.`,
      detail: { width_px: input.width_px, height_px: input.height_px },
    });
  } else {
    gates.push({
      gate: 'pixel_dimensions',
      severity: 'pass',
      message: `Dimensions ${input.width_px}×${input.height_px}px.`,
    });
  }

  // ── Gate 4: Embedded DPI sanity (informational) ───────────────────────────
  if (input.embedded_dpi_x != null && input.embedded_dpi_y != null) {
    const minDpi = Math.min(input.embedded_dpi_x, input.embedded_dpi_y);
    if (minDpi < 72) {
      gates.push({
        gate: 'embedded_dpi',
        severity: 'warn',
        message: `Embedded DPI metadata is very low (${input.embedded_dpi_x}×${input.embedded_dpi_y}). DPI is informational only — output resolution is set by TransformSpec, not file metadata.`,
        detail: { dpi_x: input.embedded_dpi_x, dpi_y: input.embedded_dpi_y },
      });
    } else {
      gates.push({
        gate: 'embedded_dpi',
        severity: 'pass',
        message: `Embedded DPI: ${input.embedded_dpi_x}×${input.embedded_dpi_y} (informational).`,
      });
    }
  }

  // ── Gate 5: Source color space + untagged source guard ───────────────────
  let resolvedSourceSpace: SourceColorSpace | null = null;

  if (input.source_color_space == null || input.source_color_space === '') {
    // Untagged source
    if (!policy.allow_untagged_source) {
      gates.push({
        gate: 'source_color_space',
        severity: 'fail',
        message: 'Source color space is not declared and policy.allow_untagged_source is false. Embed an ICC profile or declare the source space.',
        detail: { policy_id: policy.policy_id },
      });
    } else {
      resolvedSourceSpace = policy.default_untagged_source_space ?? 'sRGB';
      gates.push({
        gate: 'source_color_space',
        severity: 'warn',
        message: `Untagged source — assuming '${resolvedSourceSpace}' per policy.default_untagged_source_space.`,
        detail: { assumed: resolvedSourceSpace, policy_id: policy.policy_id },
      });
    }
  } else {
    const declared = input.source_color_space as SourceColorSpace;
    if (!policy.allowed_source_spaces.includes(declared)) {
      gates.push({
        gate: 'source_color_space',
        severity: 'fail',
        message: `Source space '${declared}' is not in the policy allowed list.`,
        detail: { declared, allowed: policy.allowed_source_spaces, policy_id: policy.policy_id },
      });
    } else {
      resolvedSourceSpace = declared;
      gates.push({
        gate: 'source_color_space',
        severity: 'pass',
        message: `Source color space '${declared}' is allowed.`,
      });
    }
  }

  // ── Gate 6: Embedded ICC profile presence ────────────────────────────────
  if (!input.has_embedded_icc_profile) {
    if (resolvedSourceSpace == null) {
      gates.push({
        gate: 'embedded_icc_profile',
        severity: 'fail',
        message: 'No embedded ICC profile detected and source space is unknown. Profile is required.',
      });
    } else {
      gates.push({
        gate: 'embedded_icc_profile',
        severity: 'warn',
        message: `No embedded ICC profile detected. Source space '${resolvedSourceSpace}' was declared explicitly — transform engine will use a synthetic profile. Embedding is strongly recommended.`,
      });
    }
  } else {
    gates.push({ gate: 'embedded_icc_profile', severity: 'pass', message: 'Embedded ICC profile detected.' });
  }

  // ── Gate 7: ICC profile class ─────────────────────────────────────────────
  if (input.has_embedded_icc_profile && input.embedded_profile_class != null) {
    const profileClass = input.embedded_profile_class;
    if (profileClass === 'output' || profileClass === 'devicelink') {
      gates.push({
        gate: 'icc_profile_class',
        severity: 'fail',
        message: `Source file has an '${profileClass}' class ICC profile, which is a device output profile. Source files must have an input, display, or colorspace class profile.`,
        detail: { profile_class: profileClass },
      });
    } else if (!['input', 'display', 'colorspace'].includes(profileClass)) {
      gates.push({
        gate: 'icc_profile_class',
        severity: 'warn',
        message: `Unusual ICC profile class '${profileClass}' in source file. Expected: input, display, or colorspace.`,
        detail: { profile_class: profileClass },
      });
    } else {
      gates.push({
        gate: 'icc_profile_class',
        severity: 'pass',
        message: `ICC profile class '${profileClass}' is appropriate for a source file.`,
      });
    }
  }

  // ── Gate 8: TRC sanity ────────────────────────────────────────────────────
  if (input.trc_gamma != null) {
    if (input.trc_gamma < 1.0) {
      gates.push({
        gate: 'trc_gamma',
        severity: 'fail',
        message: `TRC gamma ${input.trc_gamma.toFixed(3)} < 1.0 — this is a broken or inverted tone curve. Reject the file.`,
        detail: { trc_gamma: input.trc_gamma },
      });
    } else if (input.trc_gamma > 4.0) {
      gates.push({
        gate: 'trc_gamma',
        severity: 'warn',
        message: `TRC gamma ${input.trc_gamma.toFixed(3)} > 4.0 — unusually high. Verify the embedded profile is correct.`,
        detail: { trc_gamma: input.trc_gamma },
      });
    } else {
      gates.push({
        gate: 'trc_gamma',
        severity: 'pass',
        message: `TRC gamma ${input.trc_gamma.toFixed(3)} is within normal range.`,
      });
    }
  }

  // ── Gate 9: Rendering intent ──────────────────────────────────────────────
  const rawIntent = input.intent || policy.default_intent;
  let resolvedIntent: RenderingIntent = policy.default_intent;

  if (!(ALLOWED_INTENTS as readonly string[]).includes(rawIntent)) {
    gates.push({
      gate: 'rendering_intent',
      severity: 'fail',
      message: `Unknown rendering intent '${rawIntent}'. Allowed: ${ALLOWED_INTENTS.join(', ')}.`,
      detail: { provided: rawIntent },
    });
  } else {
    const intent = rawIntent as RenderingIntent;
    if (intent === 'saturation' && !policy.allow_saturation_intent) {
      gates.push({
        gate: 'rendering_intent',
        severity: 'fail',
        message: `Rendering intent 'saturation' is not permitted by policy. Policy requires: ${policy.allowed_intents.join(', ')}.`,
        detail: { provided: intent, policy_id: policy.policy_id },
      });
    } else if (!policy.allowed_intents.includes(intent)) {
      gates.push({
        gate: 'rendering_intent',
        severity: 'fail',
        message: `Rendering intent '${intent}' is not in the policy allowed list.`,
        detail: { provided: intent, allowed: policy.allowed_intents, policy_id: policy.policy_id },
      });
    } else {
      resolvedIntent = intent;
      gates.push({
        gate: 'rendering_intent',
        severity: 'pass',
        message: `Rendering intent '${intent}' is permitted.`,
      });
    }
  }

  // ── Gate 10: CMM engine ───────────────────────────────────────────────────
  if (input.cmm_engine && input.cmm_engine !== policy.cmm_engine) {
    gates.push({
      gate: 'cmm_engine',
      severity: 'fail',
      message: `CMM engine '${input.cmm_engine}' does not match policy required engine '${policy.cmm_engine}'.`,
      detail: { provided: input.cmm_engine, required: policy.cmm_engine, policy_id: policy.policy_id },
    });
  } else {
    gates.push({
      gate: 'cmm_engine',
      severity: 'pass',
      message: `CMM engine '${input.cmm_engine || policy.cmm_engine}' matches policy.`,
    });
  }

  const passed = gates.every(g => g.severity !== 'fail');

  return {
    passed,
    gates,
    resolved_source_space: resolvedSourceSpace,
    resolved_intent: resolvedIntent,
    resolved_bpc: input.bpc,
    policy_id: policy.policy_id,
  };
}

/**
 * Convenience: extract a ColorPolicySnapshot from a raw DB row.
 */
export function colorPolicyFromRow(row: Record<string, unknown>): ColorPolicySnapshot {
  const allowedSpaces: SourceColorSpace[] = JSON.parse(
    (row.allowed_source_spaces_json as string | null) ?? '["sRGB","AdobeRGB1998","ProPhotoRGB"]',
  );
  const allowedIntents: RenderingIntent[] = JSON.parse(
    (row.allowed_intents_json as string | null) ?? '["relative_colorimetric","absolute_colorimetric"]',
  );
  return {
    policy_id: row.policy_id as string,
    allowed_source_spaces: allowedSpaces,
    default_intent: (row.default_intent as RenderingIntent) ?? 'relative_colorimetric',
    default_bpc: Boolean(row.default_bpc),
    allowed_intents: allowedIntents,
    allow_saturation_intent: Boolean(row.allow_saturation_intent),
    allow_untagged_source: Boolean(row.allow_untagged_source),
    default_untagged_source_space: (row.default_untagged_source_space as SourceColorSpace | null) ?? null,
    cmm_engine: (row.cmm_engine as string | null) ?? 'littlecms_v2',
  };
}
