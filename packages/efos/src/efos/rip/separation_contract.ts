/**
 * Separation Contract v1
 *
 * Defines the stable interface between:
 *   - The source image (RGB float planes) coming from the colour-managed pipeline
 *   - The N-channel device-space output (Float32 planes) consumed by the RIP screener
 *
 * The separation step converts an RGB pixel buffer into per-channel float planes
 * keyed to the printer's ChannelSet.ordered_channels.
 *
 * Today this is implemented by separation_stub_placeholder.ts using a simple
 * CMY(K) formula.  Future implementations will swap in ICC-based separation
 * without changing the interface.
 */

import type { ChannelKey } from './channelset_types.js';

// ── Input ─────────────────────────────────────────────────────────────────────

export interface SeparationInputRGB {
  /** Tile/strip pixel dimensions */
  w: number;
  h: number;

  /**
   * Interleaved RGB float values in [0, 1].
   * Layout: [R₀,G₀,B₀, R₁,G₁,B₁, …]  length = w * h * 3
   */
  rgb: Float32Array;

  /** Optional SHA-256 of the embedded/applied source ICC profile.
   *  Recorded in diagnostics; will be used for policy enforcement in v2. */
  src_profile_sha256?: string;
}

// ── Output ────────────────────────────────────────────────────────────────────

/** One device-space channel plane: float values in [0, 1] */
export interface SeparatedPlane {
  key:  ChannelKey;
  data: Float32Array;  // length = w * h
}

export type SeparatedPlanes = SeparatedPlane[];

// ── Result ────────────────────────────────────────────────────────────────────

export interface SeparationStubResult {
  /** One plane per channel in ordered_channels order. */
  planes: SeparatedPlanes;

  diagnostics: {
    /** Separation method identifier — stable string for audit logs. */
    method: 'placeholder_linear';

    /** SHA-256 of the ChannelSet JSON that drove the separation. */
    channelset_sha256: string;

    /** Per-channel min/max/mean statistics over the output plane. */
    stats: Record<ChannelKey, { min: number; max: number; mean: number }>;
  };
}
