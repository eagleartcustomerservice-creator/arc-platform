/**
 * EFOS Proofing Types — Proofing Specification V1
 *
 * Defines the contract for soft-proofing and hard-proofing hooks
 * in the CMM pipeline. Proofing hooks run after ICC separation
 * and before per-channel screening to:
 *
 *   1. Compute colour accuracy metrics (dE2000, dE76)
 *   2. Detect out-of-gamut pixels
 *   3. Generate gamut warning overlays
 *   4. Log proofing diagnostics to the job snapshot
 *
 * ProofingSpecV1 is stored as part of the job configuration and
 * its sha256 is included in the job snapshot for forensic tracing.
 */

import type { IccProfileRef, RenderingIntent } from './types.js';

// ── Gamut Warning Configuration ─────────────────────────────────────────────

/**
 * Configuration for out-of-gamut pixel detection and warning overlays.
 */
export interface GamutWarningConfig {
  /** Enable gamut boundary detection */
  enabled: boolean;

  /**
   * dE2000 threshold above which a pixel is considered out-of-gamut.
   * Common values: 2.0 (strict), 3.0 (standard), 5.0 (relaxed).
   */
  delta_e_threshold: number;

  /**
   * Warning overlay colour as [R, G, B] in [0, 255].
   * Default: [255, 0, 255] (magenta) — maximally visible on most images.
   */
  overlay_rgb: [number, number, number];

  /**
   * Fraction of strip pixels that may be out-of-gamut before the
   * proofing hook escalates from 'warn' to 'fail'.
   * Range: 0.0 (any OOG pixel = fail) to 1.0 (never fail).
   */
  fail_threshold_fraction: number;
}

// ── Proofing Spec V1 ────────────────────────────────────────────────────────

/**
 * Immutable proofing configuration for a job.
 *
 * If `enabled` is false, the proofing hook is skipped entirely and
 * no metrics are computed (zero overhead).
 */
export interface ProofingSpecV1 {
  schema_version: 1;

  /** Master switch — if false, proofing is skipped */
  enabled: boolean;

  /**
   * Proofing mode:
   *   - 'soft'  — compute metrics only (no overlay), log to diagnostics
   *   - 'hard'  — compute metrics + generate gamut warning overlay
   *   - 'audit' — compute metrics, log, but never fail (advisory only)
   */
  mode: 'soft' | 'hard' | 'audit';

  /**
   * The proofing (simulation) profile — the target device being simulated.
   * For soft-proofing, this is the same as the device profile.
   * For cross-rendering, this may be a different device.
   */
  simulation_profile: IccProfileRef;

  /** Rendering intent for the proofing transform */
  proofing_intent: RenderingIntent;

  /** Black point compensation for the proofing transform */
  proofing_bpc: boolean;

  /** Gamut warning configuration */
  gamut_warning: GamutWarningConfig;

  /**
   * Sampling rate for per-pixel dE computation.
   * 1.0 = every pixel (accurate but slow).
   * 0.1 = 10% of pixels (fast approximation).
   * 0.0 = skip per-pixel dE, only compute gamut boundary stats.
   */
  sampling_rate: number;

  /**
   * dE formula to use for accuracy metrics.
   * 'cie2000' is recommended (perceptually uniform).
   * 'cie76' is faster but less accurate for large differences.
   */
  delta_e_formula: 'cie2000' | 'cie76';
}

// ── Default Proofing Config ─────────────────────────────────────────────────

/**
 * Factory for a disabled proofing spec (no-op in the pipeline).
 */
export function createDisabledProofingSpec(): ProofingSpecV1 {
  return {
    schema_version: 1,
    enabled: false,
    mode: 'soft',
    simulation_profile: {
      profile_id: '',
      sha256: '',
      description: 'none',
    },
    proofing_intent: 'perceptual',
    proofing_bpc: true,
    gamut_warning: {
      enabled: false,
      delta_e_threshold: 3.0,
      overlay_rgb: [255, 0, 255],
      fail_threshold_fraction: 0.05,
    },
    sampling_rate: 0.0,
    delta_e_formula: 'cie2000',
  };
}

/**
 * Factory for a standard soft-proofing spec.
 */
export function createSoftProofingSpec(
  simulation_profile: IccProfileRef,
): ProofingSpecV1 {
  return {
    schema_version: 1,
    enabled: true,
    mode: 'soft',
    simulation_profile,
    proofing_intent: 'relative_colorimetric',
    proofing_bpc: true,
    gamut_warning: {
      enabled: true,
      delta_e_threshold: 3.0,
      overlay_rgb: [255, 0, 255],
      fail_threshold_fraction: 0.05,
    },
    sampling_rate: 0.1,
    delta_e_formula: 'cie2000',
  };
}
