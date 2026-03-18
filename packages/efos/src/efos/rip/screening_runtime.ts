/**
 * EFOS Screening Runtime v1 — Normalized execution contract
 *
 * This is the ONLY shape the RIP screening code consumes.
 * All policy JSON → runtime conversion happens in screening_normalize.ts.
 *
 * Principles:
 *   • No undefined — defaults are explicit in the normalized object
 *   • Clamping is strict — operators cannot push nonsense ranges
 *   • Derived values are precomputed — execution is fast + consistent
 *   • params_sha256 is an audit primitive for per-strip events
 */

import type { QuantizationRuntime } from './quantization_levels.js';

// ── Mode union ──────────────────────────────────────────────────

export type ScreeningMode = 'ordered' | 'error_diffusion' | 'stochastic';

// ── Ordered runtime block ───────────────────────────────────────

export interface OrderedRuntime {
  matrix: 'bayer' | 'clustered_dot';
  size: 4 | 8 | 16 | 32;
  strength: number;
  rotate_degrees: number;
  highlight_clip: number;
  shadow_clip: number;

  /** Precomputed threshold LUT — 0..65535 in deterministic order */
  matrix_lut: Uint16Array;
}

// ── Error diffusion runtime block ───────────────────────────────

export interface ErrorDiffusionWeight {
  dx: number;
  dy: number;
  w: number;
}

export interface ErrorDiffusionRuntime {
  kernel: 'floyd_steinberg' | 'cortex_judice_ninke' | 'stucki' | 'atkinson';
  serpentine: boolean;
  strength: number;
  noise_enabled: boolean;
  noise_amount: number;
  edge_handling: 'clamp' | 'wrap' | 'mirror';

  /** Precomputed kernel weights — sum of w = 1.0 */
  weights: ErrorDiffusionWeight[];

  /** Precomputed N-level quantization runtime (levels + LUT) */
  quant: QuantizationRuntime;
}

// ── Stochastic runtime block ────────────────────────────────────

export interface StochasticRuntime {
  grain_px: number;
  threshold_jitter: number;
  blue_noise: boolean;
  highlight_protect: number;

  /** Internal mapping for threshold jitter scale */
  jitter_scale: number;
}

// ── Top-level runtime contract ──────────────────────────────────

export interface ScreeningRuntimeV1 {
  runtime_version: 1;
  mode: ScreeningMode;

  // Determinism
  seed_base: number;           // from TransformSpec.screening.seed
  seed_salt: string;           // engine + algo salt (pins behavior across versions)
  params_sha256: string;       // sha256(canonical(normalized params))

  // Exactly one of these is populated based on mode
  ordered?: OrderedRuntime;
  error_diffusion?: ErrorDiffusionRuntime;
  stochastic?: StochasticRuntime;
}
