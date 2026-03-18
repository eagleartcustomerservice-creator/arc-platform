/**
 * EFOS Error-Diffusion Dither — N-Level (full-strip buffer, reference impl)
 *
 * Generalizes the binary dither_error_diffusion.ts to arbitrary N-level
 * output via a precomputed quantization LUT.
 *
 * This is the REFERENCE implementation. The line-buffer variant
 * (dither_error_diffusion_nlevel_linebuf.ts) is the performance path
 * and must produce bit-identical output for the same inputs.
 *
 * Key differences from the binary version:
 *   • Uses QuantizationRuntime.lutU16ToIndex for nearest-level lookup (O(1))
 *   • Output is levelValuesU8[nearestIndex] — any value in 0..255
 *   • Out-of-bounds dy errors are DROPPED (not clamped via mapY).
 *     This matches linebuf behavior and makes them bit-identical.
 *   • x-axis edge handling via mapX is retained.
 *
 * Determinism contract:
 *   same (input, w, h, EdRuntimeN, strip_seed) → identical Uint8Array output
 */

import { makeRng } from './deterministic_rng.js';
import type { EdgeHandling } from './dither_error_diffusion.js';
import type { EdKernel } from './dither_error_diffusion.js';
import {
  type QuantizationRuntime,
  nearestViaLutIndex,
} from './quantization_levels.js';

// ── Types ──────────────────────────────────────────────────────────────────

export type { EdgeHandling };

/**
 * EdRuntimeN — N-level error-diffusion runtime.
 *
 * Extends the binary EdRuntime concept to N-level quantization.
 * `kernel` is optional (weights are already precomputed); it's carried
 * for documentation and instrumentation purposes only.
 */
export interface EdRuntimeN {
  kernel?: EdKernel;
  serpentine: boolean;
  strength: number;           // 0.1..2.0
  noise_enabled: boolean;
  noise_amount: number;       // 0..0.2
  edge_handling: EdgeHandling;
  /** Normalized kernel weights (sum = 1.0) */
  weights: Array<{ dx: number; dy: number; w: number }>;
  /** Precomputed quantization runtime */
  quant: QuantizationRuntime;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function mapX(x: number, w: number, edge: EdgeHandling): number {
  if (x >= 0 && x < w) return x;
  if (edge === 'clamp') return x < 0 ? 0 : w - 1;
  if (edge === 'wrap') return ((x % w) + w) % w;
  // mirror: ...3210123...
  const period = 2 * w - 2;
  if (period <= 0) return 0;
  let t = ((x % period) + period) % period;
  if (t >= w) t = period - t;
  return t;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ── Main dither function ───────────────────────────────────────────────────

/**
 * Deterministic N-level error diffusion — full-strip float buffer.
 *
 * @param input       Float32Array of length w*h, values in [0..1]
 * @param w           Strip width in pixels
 * @param h           Strip height in pixels
 * @param rt          EdRuntimeN (N-level quantization + kernel params)
 * @param strip_seed  Deterministic seed from deriveStripSeed()
 * @returns           Uint8Array of length w*h, values in rt.quant.levelValuesU8
 */
export function ditherErrorDiffusionNLevel(
  input: Float32Array,
  w: number,
  h: number,
  rt: EdRuntimeN,
  strip_seed: number,
): Uint8Array {
  if (input.length !== w * h) {
    throw new Error(`ditherErrorDiffusionNLevel: input size mismatch: expected ${w * h}, got ${input.length}`);
  }

  const { quant, strength, edge_handling, serpentine, noise_enabled, noise_amount } = rt;
  const lut  = quant.lutU16ToIndex;
  const levF = quant.levelValuesF32;
  const levU = quant.levelValuesU8;

  // Full work buffer — accumulates diffused error on top of source values
  const buf = new Float32Array(input.length);
  buf.set(input);

  const out = new Uint8Array(input.length);
  const rng = makeRng(strip_seed);
  const noiseAmt = noise_enabled ? noise_amount : 0;

  for (let y = 0; y < h; y++) {
    const leftToRight = serpentine ? (y % 2 === 0) : true;
    const xStart = leftToRight ? 0 : (w - 1);
    const xEnd   = leftToRight ? w : -1;
    const xStep  = leftToRight ? 1 : -1;

    for (let x = xStart; x !== xEnd; x += xStep) {
      const idx = y * w + x;

      let v = buf[idx];
      if (noiseAmt > 0) {
        v = clamp01(v + (rng.nextFloat() * 2 - 1) * noiseAmt);
      } else {
        v = clamp01(v);
      }

      // Nearest-level quantization via LUT (O(1))
      const qIdx = nearestViaLutIndex(v, lut);
      const q    = levF[qIdx];
      out[idx]   = levU[qIdx];

      // Error × strength, diffused to kernel neighbors
      const err = (v - q) * strength;

      for (const wt of rt.weights) {
        // Mirror dx for right-to-left serpentine pass
        const dx = leftToRight ? wt.dx : -wt.dx;
        const ny = y + wt.dy;
        // Drop out-of-bounds dy (matches linebuf behavior → bit-identical)
        if (ny < 0 || ny >= h) continue;
        const nx   = mapX(x + dx, w, edge_handling);
        const nidx = ny * w + nx;
        buf[nidx] += err * wt.w;
      }
    }
  }

  return out;
}
