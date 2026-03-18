/**
 * EFOS Proofing Hook — Post-Separation Proofing Interface
 *
 * The proofing hook runs after CMM separation and before per-channel
 * screening. It inspects the device-space output planes and the
 * original RGB input to compute colour accuracy metrics.
 *
 * Interface:
 *   ProofingHook.evaluate(input, output, spec) → ProofingMetrics
 *
 * The metrics are logged to the strip event for forensic tracing
 * and can trigger operator alerts if gamut violations exceed
 * configured thresholds.
 *
 * Implementations:
 *   - NoOpProofingHook  — returns empty metrics (when spec.enabled = false)
 *   - DeltaEProofingHook (future) — computes real dE2000 via Lab conversion
 */

import type { ChannelKey } from '../rip/channelset_types.js';
import type { CmmOutputPlane } from './types.js';
import type { ProofingSpecV1 } from './proofing_types.js';

// ── Proofing Metrics ────────────────────────────────────────────────────────

/**
 * Per-strip proofing metrics computed by the proofing hook.
 */
export interface ProofingMetrics {
  /** Whether proofing was actually evaluated (false if spec.enabled = false) */
  evaluated: boolean;

  /** Number of pixels sampled for dE computation */
  pixels_sampled: number;

  /** Total pixels in the strip */
  pixels_total: number;

  /**
   * Delta-E statistics over sampled pixels.
   * Null if no pixels were sampled (proofing disabled or sampling_rate = 0).
   */
  delta_e: {
    /** Mean dE across sampled pixels */
    mean: number;
    /** Maximum dE found */
    max: number;
    /** 95th percentile dE */
    p95: number;
    /** 99th percentile dE */
    p99: number;
    /** Fraction of sampled pixels above gamut_warning.delta_e_threshold */
    out_of_gamut_fraction: number;
  } | null;

  /**
   * Proofing verdict for this strip:
   *   - 'pass'    — all metrics within thresholds
   *   - 'warn'    — some OOG pixels but below fail threshold
   *   - 'fail'    — OOG fraction exceeds fail_threshold_fraction
   *   - 'skipped' — proofing was disabled
   */
  verdict: 'pass' | 'warn' | 'fail' | 'skipped';

  /** Wall-clock time for proofing evaluation in milliseconds */
  t_proofing_ms: number;

  /** The dE formula used */
  formula: 'cie2000' | 'cie76' | 'none';
}

// ── Proofing Hook Input ─────────────────────────────────────────────────────

/**
 * The RGB input strip that was fed to the CMM (for back-reference
 * during dE computation).
 */
export interface ProofingInputRGB {
  w: number;
  h: number;
  rgb: Float32Array;  // interleaved [R,G,B,...], length = w*h*3
}

/**
 * The device-space output from the CMM (the planes being proofed).
 */
export interface ProofingOutputPlanes {
  planes: CmmOutputPlane[];
  stats: Record<ChannelKey, { min: number; max: number; mean: number }>;
}

// ── ProofingHook Interface ──────────────────────────────────────────────────

/**
 * Proofing hook interface.
 *
 * Implementations run post-separation, pre-screening. The evaluate()
 * call is expected to be fast (< 5ms for a 256-row strip at 10%
 * sampling). Expensive operations (Lab conversion, dE2000) should
 * only process sampled pixels.
 */
export interface ProofingHook {
  /**
   * Evaluate proofing metrics for a single strip.
   *
   * If spec.enabled is false, implementations should return immediately
   * with verdict='skipped' and zero cost.
   *
   * @param input  — the original RGB strip fed to the CMM
   * @param output — the device-space output from the CMM
   * @param spec   — the proofing configuration for this job
   * @returns ProofingMetrics with accuracy stats and verdict
   */
  evaluate(
    input: ProofingInputRGB,
    output: ProofingOutputPlanes,
    spec: ProofingSpecV1,
  ): Promise<ProofingMetrics>;
}

// ── No-Op Proofing Hook ─────────────────────────────────────────────────────

/**
 * No-op proofing hook — returns skipped metrics with zero cost.
 *
 * Used when proofing is disabled or as a placeholder until the
 * real dE2000 hook is implemented.
 */
export class NoOpProofingHook implements ProofingHook {
  async evaluate(
    input: ProofingInputRGB,
    _output: ProofingOutputPlanes,
    spec: ProofingSpecV1,
  ): Promise<ProofingMetrics> {
    const pixels_total = input.w * input.h;
    return {
      evaluated: false,
      pixels_sampled: 0,
      pixels_total,
      delta_e: null,
      verdict: spec.enabled ? 'pass' : 'skipped',
      t_proofing_ms: 0,
      formula: 'none',
    };
  }
}
