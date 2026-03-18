/**
 * Spec Validation Service
 *
 * The source-of-truth gate for the Chroma → ARC production chain.
 * Enforces ICC profile, effective PPI, bit depth, border/geometry,
 * and file integrity rules before a master asset can be locked.
 *
 * Process chain:
 *   UPLOAD/INGEST → VALIDATE (hard gate) → REMEDIATE (if needed)
 *   → MASTERING → LOCK MASTER → DERIVATIVE REQUESTS → OUTPUT RENDER
 *
 * Hard rules:
 * - ICC profile must be embedded
 * - Adobe RGB (1998) is the canonical locked master color space
 * - 16-bit depth required for production print pipeline
 * - Effective PPI computed from pixels + print size (never trusts embedded DPI metadata)
 * - Border spec must match a valid preset (B0/B1/B2/CUSTOM)
 */

export type IccProfileStatus =
  | 'adobe_rgb_1998'  // PASS — canonical
  | 'srgb'           // CONDITIONAL — web-only or remediate to AdobeRGB for print
  | 'prophoto_rgb'   // CONDITIONAL — normalize to AdobeRGB at lock time
  | 'cmyk'           // FAIL
  | 'lab'            // FAIL unless operator override
  | 'missing'        // FAIL — remediation required
  | 'unknown_custom' // FAIL unless operator override + documented reason
  ;

export type ValidationStatus = 'PASS' | 'CONDITIONAL_PASS' | 'FAIL';

export type FailureClass =
  | 'profile_failure'
  | 'resolution_failure'
  | 'bit_depth_failure'
  | 'geometry_failure'
  | 'integrity_failure'
  ;

export type BorderPreset = 'B0' | 'B1' | 'B2' | 'CUSTOM';

export interface FileSpec {
  // File identity
  file_id?: string;
  filename?: string;

  // Pixel dimensions
  pixel_width: number;
  pixel_height: number;

  // Color management
  icc_profile_name?: string;    // e.g., "Adobe RGB (1998)", "sRGB IEC61966-2.1"
  icc_profile_hash?: string;    // SHA-256 of embedded ICC bytes
  color_space?: string;         // e.g., "RGB", "CMYK", "Lab"
  embedded_dpi?: number;        // from EXIF/TIFF metadata (NOT trusted for size gating)

  // Tonal integrity
  bit_depth: number;            // 8 or 16

  // Geometry
  border_preset?: BorderPreset; // B0, B1, B2, CUSTOM
  border_inches?: number;       // explicit border width in inches

  // File integrity
  content_hash_sha256?: string;
  file_size_bytes?: number;
  file_format?: string;         // 'tiff', 'psd', 'png', 'jpeg', 'pdf', 'raw', 'dng'
}

export interface PrintSizeSpec {
  print_width_in: number;
  print_height_in: number;
  sku_code?: string;
}

export interface ValidationIssue {
  failure_class: FailureClass;
  severity: 'error' | 'warning' | 'info';
  field: string;
  message: string;
  remediation_hint?: string;
  operator_override_allowed: boolean;
}

export interface EffectivePpiResult {
  effective_ppi: number;
  ppi_status: ValidationStatus;
  ppi_message: string;
  long_edge_in: number;
  min_required_ppi: number;
}

export interface ProfileValidationResult {
  profile_name: string;
  profile_status: IccProfileStatus;
  validation_status: ValidationStatus;
  condition_reason?: string;
  requires_normalization: boolean;
  normalization_target?: 'adobe_rgb_1998';
  operator_override_allowed: boolean;
}

export interface SpecValidationResult {
  file_id?: string;
  overall_status: ValidationStatus;

  // Per-dimension results
  profile_result: ProfileValidationResult;
  ppi_result?: EffectivePpiResult;        // only if print_size provided
  bit_depth_status: ValidationStatus;
  geometry_status: ValidationStatus;

  // Collected issues
  issues: ValidationIssue[];

  // Derived flags
  can_be_locked: boolean;          // true only if overall_status === 'PASS'
  requires_operator_approval: boolean;  // true if CONDITIONAL_PASS
  must_remediate: boolean;         // true if FAIL

  // Metadata
  validated_at: string;
  validator_version: string;
}

// ── ICC Profile Name Normalization ─────────────────────────────────────────

const ADOBE_RGB_ALIASES = new Set([
  'adobe rgb (1998)',
  'adobe rgb 1998',
  'adobergb1998',
  'adobe rgb',
  'adobe rgb (1998) v4',
]);

const SRGB_ALIASES = new Set([
  'srgb',
  'srgb iec61966-2.1',
  'srgb iec 61966-2.1',
  'iec 61966-2.1',
  'srgb built-in',
  'srgb color space profile',
  'srgb v4',
]);

const PROPHOTO_ALIASES = new Set([
  'prophoto rgb',
  'prophoto',
  'romm rgb',
  'kodak prophoto rgb',
]);

function normalizeProfileName(raw: string): IccProfileStatus {
  const lower = raw.toLowerCase().trim();
  if (ADOBE_RGB_ALIASES.has(lower)) return 'adobe_rgb_1998';
  if (SRGB_ALIASES.has(lower)) return 'srgb';
  if (PROPHOTO_ALIASES.has(lower)) return 'prophoto_rgb';
  if (lower.includes('cmyk')) return 'cmyk';
  if (lower === 'lab' || lower.includes('cielab') || lower.includes('cie lab')) return 'lab';
  return 'unknown_custom';
}

// ── PPI Thresholds ─────────────────────────────────────────────────────────

/**
 * Effective PPI thresholds keyed by long-edge upper bound (in inches).
 * Source: Section 1.4 of Print Spec & Validation Policy.
 */
const PPI_THRESHOLDS: Array<{ maxLongEdge: number; minPpi: number; conditionalMin: number }> = [
  { maxLongEdge: 16,   minPpi: 300, conditionalMin: 240 },
  { maxLongEdge: 24,   minPpi: 240, conditionalMin: 200 },
  { maxLongEdge: 40,   minPpi: 200, conditionalMin: 180 },
  { maxLongEdge: Infinity, minPpi: 180, conditionalMin: 150 },
];

function getThresholds(longEdgeIn: number): { minPpi: number; conditionalMin: number } {
  for (const t of PPI_THRESHOLDS) {
    if (longEdgeIn <= t.maxLongEdge) return t;
  }
  return PPI_THRESHOLDS[PPI_THRESHOLDS.length - 1];
}

// ── Core Validation Functions ──────────────────────────────────────────────

export function validateIccProfile(spec: FileSpec): ProfileValidationResult {
  if (!spec.icc_profile_name && !spec.color_space) {
    return {
      profile_name: 'missing',
      profile_status: 'missing',
      validation_status: 'FAIL',
      condition_reason: 'No ICC profile embedded in file',
      requires_normalization: false,
      operator_override_allowed: false,
    };
  }

  const rawName = spec.icc_profile_name || spec.color_space || '';
  const status = normalizeProfileName(rawName);

  switch (status) {
    case 'adobe_rgb_1998':
      return {
        profile_name: rawName,
        profile_status: 'adobe_rgb_1998',
        validation_status: 'PASS',
        requires_normalization: false,
        operator_override_allowed: false,
      };

    case 'srgb':
      return {
        profile_name: rawName,
        profile_status: 'srgb',
        validation_status: 'CONDITIONAL_PASS',
        condition_reason:
          'sRGB profile detected. Acceptable for web-only derivatives. ' +
          'Must normalize to Adobe RGB (1998) before locking as print master.',
        requires_normalization: true,
        normalization_target: 'adobe_rgb_1998',
        operator_override_allowed: true,
      };

    case 'prophoto_rgb':
      return {
        profile_name: rawName,
        profile_status: 'prophoto_rgb',
        validation_status: 'CONDITIONAL_PASS',
        condition_reason:
          'ProPhoto RGB profile detected. Must normalize to Adobe RGB (1998) at lock time ' +
          'using Relative Colorimetric + Black Point Compensation.',
        requires_normalization: true,
        normalization_target: 'adobe_rgb_1998',
        operator_override_allowed: true,
      };

    case 'cmyk':
      return {
        profile_name: rawName,
        profile_status: 'cmyk',
        validation_status: 'FAIL',
        condition_reason:
          'CMYK color space is not accepted in the production pipeline. ' +
          'Convert to Adobe RGB (1998) before submission.',
        requires_normalization: false,
        operator_override_allowed: false,
      };

    case 'lab':
      return {
        profile_name: rawName,
        profile_status: 'lab',
        validation_status: 'FAIL',
        condition_reason:
          'CIE Lab color space requires operator override with documented conversion rationale.',
        requires_normalization: false,
        operator_override_allowed: true,
      };

    default: // unknown_custom
      return {
        profile_name: rawName,
        profile_status: 'unknown_custom',
        validation_status: 'FAIL',
        condition_reason:
          `Unknown/custom ICC profile "${rawName}". Requires operator override and documented reason.`,
        requires_normalization: false,
        operator_override_allowed: true,
      };
  }
}

export function validateEffectivePpi(
  spec: FileSpec,
  printSize: PrintSizeSpec,
): EffectivePpiResult {
  const { pixel_width, pixel_height } = spec;
  const { print_width_in, print_height_in } = printSize;

  if (!pixel_width || !pixel_height || !print_width_in || !print_height_in) {
    return {
      effective_ppi: 0,
      ppi_status: 'FAIL',
      ppi_message: 'Cannot compute effective PPI: missing pixel dimensions or print size',
      long_edge_in: Math.max(print_width_in || 0, print_height_in || 0),
      min_required_ppi: 0,
    };
  }

  // NOTE: We compute from pixels ÷ print inches. Never trust embedded DPI metadata.
  const ppi_x = pixel_width / print_width_in;
  const ppi_y = pixel_height / print_height_in;
  const effective_ppi = Math.min(ppi_x, ppi_y);
  const long_edge_in = Math.max(print_width_in, print_height_in);

  const { minPpi, conditionalMin } = getThresholds(long_edge_in);

  if (effective_ppi >= minPpi) {
    return {
      effective_ppi: Math.round(effective_ppi),
      ppi_status: 'PASS',
      ppi_message: `${Math.round(effective_ppi)} PPI — print-ready for ${print_width_in}×${print_height_in}"`,
      long_edge_in,
      min_required_ppi: minPpi,
    };
  }

  if (effective_ppi >= conditionalMin) {
    return {
      effective_ppi: Math.round(effective_ppi),
      ppi_status: 'CONDITIONAL_PASS',
      ppi_message:
        `${Math.round(effective_ppi)} PPI — acceptable with "Large Format / Viewing Distance" ` +
        `disclaimer. Minimum for this size: ${minPpi} PPI.`,
      long_edge_in,
      min_required_ppi: minPpi,
    };
  }

  return {
    effective_ppi: Math.round(effective_ppi),
    ppi_status: 'FAIL',
    ppi_message:
      `${Math.round(effective_ppi)} PPI is below minimum ${conditionalMin} PPI ` +
      `for ${print_width_in}×${print_height_in}" print. Downsize SKU or rescan.`,
    long_edge_in,
    min_required_ppi: minPpi,
  };
}

export function validateBitDepth(spec: FileSpec): ValidationStatus {
  if (spec.bit_depth === 16) return 'PASS';
  if (spec.bit_depth === 8) return 'CONDITIONAL_PASS'; // requires operator approval
  return 'FAIL';
}

export function validateGeometry(spec: FileSpec): { status: ValidationStatus; message?: string } {
  const validPresets: BorderPreset[] = ['B0', 'B1', 'B2', 'CUSTOM'];

  if (!spec.border_preset) {
    return {
      status: 'CONDITIONAL_PASS',
      message: 'No border preset specified. Defaulting to B1 (1" gallery border) is recommended.',
    };
  }

  if (!validPresets.includes(spec.border_preset)) {
    return {
      status: 'FAIL',
      message: `Invalid border preset "${spec.border_preset}". Must be one of: B0, B1, B2, CUSTOM.`,
    };
  }

  if (spec.border_preset === 'CUSTOM' && spec.border_inches == null) {
    return {
      status: 'FAIL',
      message: 'CUSTOM border preset requires explicit border_inches value.',
    };
  }

  return { status: 'PASS' };
}

// ── Compute Border Dimensions ─────────────────────────────────────────────

export interface BorderDimensions {
  border_inches: number;
  image_area_width_in: number;
  image_area_height_in: number;
  paper_width_in: number;
  paper_height_in: number;
}

export function computeBorderDimensions(
  paper_width_in: number,
  paper_height_in: number,
  border_preset: BorderPreset,
  custom_border_inches?: number,
): BorderDimensions {
  const BORDER_MAP: Record<Exclude<BorderPreset, 'CUSTOM'>, number> = {
    B0: 0,
    B1: 1.0,
    B2: 2.0,
  };

  const border_inches =
    border_preset === 'CUSTOM'
      ? (custom_border_inches ?? 0)
      : BORDER_MAP[border_preset];

  return {
    border_inches,
    image_area_width_in: paper_width_in - 2 * border_inches,
    image_area_height_in: paper_height_in - 2 * border_inches,
    paper_width_in,
    paper_height_in,
  };
}

// ── Accepted File Formats by Role ─────────────────────────────────────────

const LOCKED_MASTER_FORMATS = new Set(['tiff', 'tif', 'psd', 'psb']);
const INBOUND_FORMATS = new Set(['tiff', 'tif', 'psd', 'psb', 'png', 'jpeg', 'jpg', 'pdf', 'raw', 'dng']);

export function validateFileFormat(
  format: string,
  role: 'inbound' | 'locked_master',
): { status: ValidationStatus; message?: string } {
  const fmt = format.toLowerCase().replace(/^\./, '');
  const allowed = role === 'locked_master' ? LOCKED_MASTER_FORMATS : INBOUND_FORMATS;

  if (!allowed.has(fmt)) {
    return {
      status: 'FAIL',
      message: `File format "${fmt}" is not accepted for ${role === 'locked_master' ? 'Locked Master' : 'inbound'} files. Accepted: ${[...allowed].join(', ')}`,
    };
  }

  if (role === 'locked_master' && (fmt === 'psd' || fmt === 'psb')) {
    return {
      status: 'CONDITIONAL_PASS',
      message: 'PSD/PSB is accepted as a companion working file but the production TIFF must exist.',
    };
  }

  return { status: 'PASS' };
}

// ── Full Validation ────────────────────────────────────────────────────────

const VALIDATOR_VERSION = '1.0.0';

export function validateFileSpec(
  spec: FileSpec,
  printSize?: PrintSizeSpec,
  role: 'inbound' | 'locked_master' = 'inbound',
): SpecValidationResult {
  const issues: ValidationIssue[] = [];
  const statusRanks: Record<ValidationStatus, number> = { PASS: 0, CONDITIONAL_PASS: 1, FAIL: 2 };
  // Use a container object so TypeScript doesn't narrow the mutable value to a literal type
  const state = { worst: 'PASS' as ValidationStatus };

  function mergeStatus(s: ValidationStatus) {
    if (statusRanks[s] > statusRanks[state.worst]) state.worst = s;
  }

  // ── Format validation ───────────────────────────────────────────────────
  if (spec.file_format) {
    const { status, message } = validateFileFormat(spec.file_format, role);
    mergeStatus(status);
    if (status !== 'PASS') {
      issues.push({
        failure_class: 'integrity_failure',
        severity: status === 'FAIL' ? 'error' : 'warning',
        field: 'file_format',
        message: message ?? `File format issue (${status})`,
        remediation_hint: 'Convert to TIFF (16-bit, Adobe RGB) before submission.',
        operator_override_allowed: status === 'CONDITIONAL_PASS',
      });
    }
  }

  // ── ICC Profile validation ──────────────────────────────────────────────
  const profileResult = validateIccProfile(spec);
  mergeStatus(profileResult.validation_status);
  if (profileResult.validation_status !== 'PASS') {
    issues.push({
      failure_class: 'profile_failure',
      severity: profileResult.validation_status === 'FAIL' ? 'error' : 'warning',
      field: 'icc_profile',
      message: profileResult.condition_reason ?? 'ICC profile issue',
      remediation_hint: profileResult.requires_normalization
        ? 'Use Relative Colorimetric + Black Point Compensation to convert to Adobe RGB (1998).'
        : 'Embed a valid Adobe RGB (1998) ICC profile.',
      operator_override_allowed: profileResult.operator_override_allowed,
    });
  }

  // ── Bit depth validation ────────────────────────────────────────────────
  const bitDepthStatus = validateBitDepth(spec);
  mergeStatus(bitDepthStatus);
  if (bitDepthStatus !== 'PASS') {
    issues.push({
      failure_class: 'bit_depth_failure',
      severity: bitDepthStatus === 'FAIL' ? 'error' : 'warning',
      field: 'bit_depth',
      message:
        bitDepthStatus === 'CONDITIONAL_PASS'
          ? `8-bit file detected. Accepted for legacy assets with operator approval. 16-bit required for production fine art pipeline.`
          : `Bit depth ${spec.bit_depth} is not supported. Use 16-bit for fine art print.`,
      remediation_hint: 'Rescan or export as 16-bit TIFF.',
      operator_override_allowed: bitDepthStatus === 'CONDITIONAL_PASS',
    });
  }

  // ── Geometry validation ─────────────────────────────────────────────────
  const geo = validateGeometry(spec);
  mergeStatus(geo.status);
  if (geo.status !== 'PASS') {
    issues.push({
      failure_class: 'geometry_failure',
      severity: geo.status === 'FAIL' ? 'error' : 'info',
      field: 'border_preset',
      message: geo.message ?? 'Geometry issue',
      remediation_hint: 'Set border_preset to B0 (borderless), B1 (1" gallery), or B2 (2" exhibit).',
      operator_override_allowed: geo.status === 'CONDITIONAL_PASS',
    });
  }

  // ── PPI validation (only if print size provided) ────────────────────────
  let ppiResult: EffectivePpiResult | undefined;
  if (printSize) {
    ppiResult = validateEffectivePpi(spec, printSize);
    mergeStatus(ppiResult.ppi_status);
    if (ppiResult.ppi_status !== 'PASS') {
      issues.push({
        failure_class: 'resolution_failure',
        severity: ppiResult.ppi_status === 'FAIL' ? 'error' : 'warning',
        field: 'effective_ppi',
        message: ppiResult.ppi_message,
        remediation_hint:
          ppiResult.ppi_status === 'FAIL'
            ? 'Reduce print size or rescan at higher resolution.'
            : 'Add "Large Format / Viewing Distance" disclaimer to order.',
        operator_override_allowed: ppiResult.ppi_status === 'CONDITIONAL_PASS',
      });
    }
  }

  // ── Pixel integrity check ───────────────────────────────────────────────
  if (!spec.pixel_width || !spec.pixel_height || spec.pixel_width < 1 || spec.pixel_height < 1) {
    mergeStatus('FAIL');
    issues.push({
      failure_class: 'integrity_failure',
      severity: 'error',
      field: 'pixel_dimensions',
      message: 'Invalid pixel dimensions. File may be corrupt.',
      remediation_hint: 'Re-export or rescan the source file.',
      operator_override_allowed: false,
    });
  }

  const finalStatus: ValidationStatus = state.worst;
  const can_be_locked = finalStatus === 'PASS';
  const requires_operator_approval = finalStatus === 'CONDITIONAL_PASS';
  const must_remediate = finalStatus === 'FAIL';

  return {
    file_id: spec.file_id,
    overall_status: finalStatus,
    profile_result: profileResult,
    ppi_result: ppiResult,
    bit_depth_status: bitDepthStatus,
    geometry_status: geo.status,
    issues,
    can_be_locked,
    requires_operator_approval,
    must_remediate,
    validated_at: new Date().toISOString(),
    validator_version: VALIDATOR_VERSION,
  };
}

// ── Print Readiness Report ─────────────────────────────────────────────────

export interface PrintReadinessReport {
  file_id?: string;
  master_id?: string;
  sku_code?: string;
  overall_status: ValidationStatus;
  issues_summary: string;
  effective_ppi?: number;
  profile_name: string;
  bit_depth: number;
  pixel_dimensions: string;
  border_preset?: string;
  max_print_size_in?: string;
  generated_at: string;
}

export function generatePrintReadinessReport(
  spec: FileSpec,
  result: SpecValidationResult,
  masterId?: string,
): PrintReadinessReport {
  const issueSummary =
    result.issues.length === 0
      ? 'No issues detected'
      : result.issues.map((i) => `[${i.failure_class.toUpperCase()}] ${i.message}`).join('; ');

  // Estimate max print size (long edge in inches at 200 PPI)
  const longPixels = Math.max(spec.pixel_width, spec.pixel_height);
  const shortPixels = Math.min(spec.pixel_width, spec.pixel_height);
  const maxLongEdge = longPixels / 200;
  const maxShortEdge = shortPixels / 200;

  return {
    file_id: spec.file_id,
    master_id: masterId,
    overall_status: result.overall_status,
    issues_summary: issueSummary,
    effective_ppi: result.ppi_result?.effective_ppi,
    profile_name: result.profile_result.profile_name,
    bit_depth: spec.bit_depth,
    pixel_dimensions: `${spec.pixel_width}×${spec.pixel_height}`,
    border_preset: spec.border_preset,
    max_print_size_in: `${maxShortEdge.toFixed(1)}×${maxLongEdge.toFixed(1)}`,
    generated_at: new Date().toISOString(),
  };
}
