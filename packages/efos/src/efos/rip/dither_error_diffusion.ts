/**
 * EFOS Deterministic Error-Diffusion Dither — Grayscale
 *
 * Pure function: Float32 grayscale [0..1] strip → Uint8 binary {0,255}.
 *
 * Determinism contract:
 *   same (input, params, strip_seed) → identical output byte-for-byte.
 *
 * Design choices:
 *   • Serpentine scanning reduces directional banding artifacts
 *   • Optional deterministic noise injection (via strip_seed RNG) breaks worming
 *   • Edge handling (clamp/wrap/mirror) controls error carryover at boundaries
 *   • Output is 8-bit {0,255} — packed-bits optimization is a follow-up
 *   • Multi-channel (CMYK) is per-plane application of this function
 */

import { makeRng } from './deterministic_rng.js';

// ── Types ────────────────────────────────────────────────────────

export type EdgeHandling = 'clamp' | 'wrap' | 'mirror';

export type EdKernel =
  | 'floyd_steinberg'
  | 'cortex_judice_ninke'
  | 'stucki'
  | 'atkinson';

export interface EdRuntime {
  kernel: EdKernel;
  serpentine: boolean;
  strength: number;          // 0.1..2.0
  noise_enabled: boolean;
  noise_amount: number;      // 0..0.2 — additive noise in [-amount, +amount]
  edge_handling: EdgeHandling;
  /** Normalized kernel weights (sum = 1.0). Applied to error * strength. */
  weights: Array<{ dx: number; dy: number; w: number }>;
}

// ── Edge mapping ─────────────────────────────────────────────────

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

function mapY(y: number, h: number, edge: EdgeHandling): number {
  if (y >= 0 && y < h) return y;
  if (edge === 'clamp') return y < 0 ? 0 : h - 1;
  if (edge === 'wrap') return ((y % h) + h) % h;
  const period = 2 * h - 2;
  if (period <= 0) return 0;
  let t = ((y % period) + period) % period;
  if (t >= h) t = period - t;
  return t;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ── Main dither function ─────────────────────────────────────────

/**
 * Deterministic pixel-level error diffusion.
 *
 * @param input   Float32Array of length w*h, values in [0..1] (grayscale)
 * @param w       strip width in pixels
 * @param h       strip height in pixels
 * @param rt      error-diffusion runtime parameters
 * @param strip_seed  deterministic seed from deriveStripSeed()
 * @returns       Uint8Array of length w*h, values {0, 255}
 */
export function ditherErrorDiffusion(
  input: Float32Array,
  w: number,
  h: number,
  rt: EdRuntime,
  strip_seed: number,
): Uint8Array {
  if (input.length !== w * h) {
    throw new Error(`input size mismatch: expected ${w * h}, got ${input.length}`);
  }

  // Work buffer — accumulates error
  const buf = new Float32Array(input.length);
  buf.set(input);

  const out = new Uint8Array(input.length);

  // Deterministic RNG for noise injection
  const rng = makeRng(strip_seed);
  const noiseAmt = rt.noise_enabled ? rt.noise_amount : 0;
  const strength = rt.strength;

  for (let y = 0; y < h; y++) {
    // Serpentine: alternate scan direction per row
    const leftToRight = rt.serpentine ? (y % 2 === 0) : true;
    const xStart = leftToRight ? 0 : (w - 1);
    const xEnd = leftToRight ? w : -1;
    const xStep = leftToRight ? 1 : -1;

    for (let x = xStart; x !== xEnd; x += xStep) {
      const idx = y * w + x;

      // Optional deterministic noise injection to reduce worming
      let v = buf[idx];
      if (noiseAmt > 0) {
        // Uniform noise in [-noiseAmt, +noiseAmt]
        const n = (rng.nextFloat() * 2 - 1) * noiseAmt;
        v = clamp01(v + n);
      }

      // Binary threshold at 0.5
      const q = v >= 0.5 ? 1.0 : 0.0;
      out[idx] = q > 0 ? 255 : 0;

      // Quantization error × strength
      const err = (v - q) * strength;

      // Diffuse error to neighbors via kernel weights
      for (const wt of rt.weights) {
        // Serpentine: mirror dx when scanning right-to-left
        const dx = leftToRight ? wt.dx : -wt.dx;
        const nx = mapX(x + dx, w, rt.edge_handling);
        const ny = mapY(y + wt.dy, h, rt.edge_handling);
        const nidx = ny * w + nx;
        buf[nidx] = buf[nidx] + err * wt.w;
      }
    }
  }

  return out;
}
