/**
 * EFOS Quantization Levels — N-level output mapping for ED screening
 *
 * Generalizes the binary (0/255) threshold used in the existing ED dither
 * to an arbitrary N-level output. Supports 2..256 levels.
 *
 * Design:
 *   QuantizationSpec    → human-authored (e.g. { levels: 4, curve: 'linear' })
 *   QuantizationRuntime → precomputed; consumed per pixel at high frequency
 *
 * Runtime precomputes a 65536-entry LUT so per-pixel nearest-level lookup
 * is O(1) (array[index]) with no branch / loop at pixel rate.
 *
 * Determinism contract:
 *   buildQuantizationRuntime(spec) is a pure function.
 *   Same spec → identical Runtime → identical per-pixel outputs.
 */

// ── Spec (human-authored) ─────────────────────────────────────────────────

export type QuantizationCurve = 'linear'; // extendable: 'gamma', 'perceptual', etc.

export interface QuantizationSpec {
  schema_version: 1;
  levels: number;           // 2..256 inclusive
  curve: QuantizationCurve;
}

// ── Runtime (precomputed, hot path) ───────────────────────────────────────

export interface QuantizationRuntime {
  levels: number;
  /** Float 0..1 value for each level index (length = levels) */
  levelValuesF32: Float32Array;
  /** U8 0..255 value for each level index (length = levels) */
  levelValuesU8: Uint8Array;
  /**
   * LUT: u16 sample index (0..65535) → nearest level index (0..levels-1).
   * Input v ∈ [0..1] maps to i = round(v * 65535), clamped to [0, 65535].
   */
  lutU16ToIndex: Uint16Array;
}

// ── Builder ────────────────────────────────────────────────────────────────

/**
 * Build a QuantizationRuntime from a QuantizationSpec.
 *
 * For `curve='linear'`, N evenly-spaced levels at positions:
 *   level[i] = i / (N - 1),   i = 0..N-1
 *
 * LUT construction is O(65536 * levels) but called once per job,
 * not per pixel.
 */
export function buildQuantizationRuntime(spec: QuantizationSpec): QuantizationRuntime {
  const { levels, curve } = spec;

  if (levels < 2 || levels > 256 || !Number.isInteger(levels)) {
    throw new Error(`quantization levels must be an integer in [2..256], got ${levels}`);
  }
  if (curve !== 'linear') {
    throw new Error(`unsupported quantization curve: "${curve}"`);
  }

  // ── Level values ───────────────────────────────────────────────────────
  const levelValuesF32 = new Float32Array(levels);
  const levelValuesU8  = new Uint8Array(levels);

  for (let i = 0; i < levels; i++) {
    const f = levels === 1 ? 0 : i / (levels - 1);
    levelValuesF32[i] = f;
    levelValuesU8[i]  = Math.round(f * 255);
  }

  // ── 65536-entry LUT ────────────────────────────────────────────────────
  // For 'linear' with N levels, the decision boundary between level i and i+1
  // is at (i + 0.5) / (N-1) in float space.
  // Equivalent: nearestIndex = round(f * (N-1)) clamped to [0, N-1].
  // We still build the explicit LUT so the hot-path remains a pure array read
  // and extension to non-linear curves requires no changes to downstream code.

  const lutU16ToIndex = new Uint16Array(65536);
  const nMinus1 = levels - 1;

  for (let i = 0; i <= 65535; i++) {
    const f = i / 65535;
    // Nearest level index for linear spacing
    let idx = Math.round(f * nMinus1);
    if (idx < 0) idx = 0;
    else if (idx > nMinus1) idx = nMinus1;
    lutU16ToIndex[i] = idx;
  }

  return { levels, levelValuesF32, levelValuesU8, lutU16ToIndex };
}

// ── Per-pixel lookup (hot path) ────────────────────────────────────────────

/**
 * O(1) nearest-level index lookup for a float value v ∈ [0..1].
 *
 * @param v     Input value, clamped to [0, 1] internally.
 * @param lut   lutU16ToIndex from QuantizationRuntime.
 * @returns     Level index (0..levels-1).
 */
export function nearestViaLutIndex(v: number, lut: Uint16Array): number {
  // Map float → u16 index; clamp to valid range
  let i = Math.round(v * 65535);
  if (i < 0) i = 0;
  else if (i > 65535) i = 65535;
  return lut[i];
}
