/**
 * EFOS Derivative Resize Planner — Pure Math
 *
 * Deterministic resize planner with locked DPI. Computes pixel-exact
 * resize specifications from physical size targets.
 *
 * Hard invariant gates:
 *  1. DPI locked — same before / after
 *  2. Upscale only — scale >= 1.0
 *  3. Aspect ratio invariant — |scale_x - scale_y| / max < 1e-6
 *  4. No crop — target pixels == round(source * scale)
 *  5. No stretch / no squeeze
 *
 * Zero DB or IO dependency. Pure function.
 */

import { stableStringify, sha256Hex } from './efosUtil.js';
import type {
  DerivativeResizeSpecV1,
  ResampleKernel,
  PixelTypeU16,
  ResizePlanSourceInput,
  ResizePlanTargetInput,
  BuildResizePlanOutcome,
} from '../types/efosDerivativeResize.js';

// ── EFOS Policy Defaults ─────────────────────────────────────

export const DEFAULT_KERNEL: ResampleKernel = 'bilinear';
export const DEFAULT_TILE_SIZE = 512;
export const DEFAULT_PIXEL_TYPE: PixelTypeU16 = 'u16_rgb';
export const ASPECT_RATIO_TOLERANCE = 1e-6;

// ── Planner ──────────────────────────────────────────────────

/**
 * Build a deterministic resize plan from source metadata and a physical
 * size target. Returns either { ok: true, plan } or { ok: false, code, message }.
 *
 * The plan_hash is the SHA-256 of the canonical JSON of the spec (excluding
 * the plan_hash field itself). Deterministic: same inputs → same plan_hash.
 */
export function buildResizePlanV1(
  source: ResizePlanSourceInput,
  target: ResizePlanTargetInput,
): BuildResizePlanOutcome {
  // ── Gate 1: Source dimensions ──────────────────────────────
  if (source.width_px <= 0 || source.height_px <= 0) {
    return {
      ok: false,
      code: 'resize.source_dimensions_invalid',
      message: 'Source dimensions must be > 0',
    };
  }

  if (source.ppm <= 0) {
    return {
      ok: false,
      code: 'resize.source_ppm_invalid',
      message: 'Source ppm must be > 0',
    };
  }

  // ── Gate 2: Target physical dimensions ─────────────────────
  if (target.physical_width_m <= 0 || target.physical_height_m <= 0) {
    return {
      ok: false,
      code: 'resize.target_dimensions_invalid',
      message: 'Target physical dimensions must be > 0',
    };
  }

  // ── Compute target pixel dimensions (DPI locked) ───────────
  // target_px = round(target_physical_m × source_ppm)
  const target_width_px = Math.round(target.physical_width_m * source.ppm);
  const target_height_px = Math.round(target.physical_height_m * source.ppm);

  if (target_width_px <= 0 || target_height_px <= 0) {
    return {
      ok: false,
      code: 'resize.target_pixels_zero',
      message: 'Target pixel dimensions compute to zero',
    };
  }

  // ── Compute scale factors ──────────────────────────────────
  const scale_x = target_width_px / source.width_px;
  const scale_y = target_height_px / source.height_px;

  // ── Gate 3: Aspect ratio invariant ─────────────────────────
  // |scale_x - scale_y| / max(scale_x, scale_y) < 1e-6
  const ppmDiff = Math.abs(scale_x - scale_y) / Math.max(scale_x, scale_y);
  if (ppmDiff >= ASPECT_RATIO_TOLERANCE) {
    return {
      ok: false,
      code: 'resize.aspect_ratio_mismatch',
      message: `Aspect ratio would change: scale_x=${scale_x}, scale_y=${scale_y}, diff=${ppmDiff}`,
    };
  }

  // ── Gate 4: Upscale only ───────────────────────────────────
  if (scale_x < 1.0 || scale_y < 1.0) {
    return {
      ok: false,
      code: 'resize.downscale_rejected',
      message: `Only upscale is allowed. scale_x=${scale_x}, scale_y=${scale_y}`,
    };
  }

  // ── Gate 5: No crop ────────────────────────────────────────
  const expectedW = Math.round(source.width_px * scale_x);
  const expectedH = Math.round(source.height_px * scale_y);
  if (expectedW !== target_width_px || expectedH !== target_height_px) {
    return {
      ok: false,
      code: 'resize.crop_detected',
      message: `No-crop constraint violated. expected=${expectedW}x${expectedH}, got=${target_width_px}x${target_height_px}`,
    };
  }

  // ── Build spec (without plan_hash first) ───────────────────
  const kernel = target.kernel ?? DEFAULT_KERNEL;
  const tile_size = target.tile_size ?? DEFAULT_TILE_SIZE;

  const specWithoutHash: Omit<DerivativeResizeSpecV1, 'plan_hash'> = {
    spec_version: 'resize.v1',
    source_master_id: source.master_id,
    source_width_px: source.width_px,
    source_height_px: source.height_px,
    source_ppm: source.ppm,
    target_physical_width_m: target.physical_width_m,
    target_physical_height_m: target.physical_height_m,
    target_width_px,
    target_height_px,
    scale_x,
    scale_y,
    kernel,
    tile_size,
    pixel_type: DEFAULT_PIXEL_TYPE,
  };

  // ── Compute plan_hash ──────────────────────────────────────
  const plan_hash = sha256Hex(stableStringify(specWithoutHash));

  const plan: DerivativeResizeSpecV1 = { ...specWithoutHash, plan_hash };

  return { ok: true, plan };
}
