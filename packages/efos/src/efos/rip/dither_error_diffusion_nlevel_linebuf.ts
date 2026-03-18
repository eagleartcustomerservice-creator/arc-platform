/**
 * EFOS Error-Diffusion Dither — N-Level, Line-Buffer (performance path)
 *
 * Optimization: instead of allocating a full-strip Float32Array work buffer,
 * maintains a ring buffer of (maxDy + 1) lines.
 *
 *   Memory usage: O(w * (maxDy + 1))  vs  O(w * h) for the full-strip version
 *   maxDy = max(weights.dy) — for FS/Atkinson: 2; for Stucki/JJN: 2
 *
 * BIT-IDENTICAL to ditherErrorDiffusionNLevel for the same inputs:
 *   • Same kernel, same scan order, same error diffusion math
 *   • Out-of-bounds dy errors are DROPPED in both variants
 *   • x-axis edge handling via mapX is identical in both
 *
 * To adopt safely:
 *   1. Run both implementations on the same input/params/seed
 *   2. Assert sha256(fullbuf_output) === sha256(linebuf_output)
 *   3. Only then use linebuf in production
 *
 * Ring buffer invariant:
 *   After processing row y, slot (y % ring) is reused for row (y + ring).
 *   We initialize that slot with source data immediately after processing y,
 *   so subsequent rows y+1..y+maxDy can diffuse their errors into it correctly.
 *
 * Supports maxDy up to 2 (covers all standard ED kernels).
 */

import { makeRng } from './deterministic_rng.js';
import type { EdRuntimeN } from './dither_error_diffusion_nlevel.js';
import type { EdgeHandling } from './dither_error_diffusion.js';
import { nearestViaLutIndex } from './quantization_levels.js';

// ── Helpers ────────────────────────────────────────────────────────────────

function mapX(x: number, w: number, edge: EdgeHandling): number {
  if (x >= 0 && x < w) return x;
  if (edge === 'clamp') return x < 0 ? 0 : w - 1;
  if (edge === 'wrap') return ((x % w) + w) % w;
  const period = 2 * w - 2;
  if (period <= 0) return 0;
  let t = ((x % period) + period) % period;
  if (t >= w) t = period - t;
  return t;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ── Line-buffer N-level ED ─────────────────────────────────────────────────

/**
 * Deterministic N-level error diffusion — line-buffer variant.
 *
 * Requires: max(weights.dy) ≤ 2.
 * This covers Floyd-Steinberg (maxDy=1), Stucki/JJN/Atkinson (maxDy=2).
 *
 * @param input       Float32Array of length w*h, values in [0..1]
 * @param w           Strip width in pixels
 * @param h           Strip height in pixels
 * @param rt          EdRuntimeN (same as full-buffer variant)
 * @param strip_seed  Deterministic seed from deriveStripSeed()
 * @returns           Uint8Array of length w*h, values in rt.quant.levelValuesU8
 */
export function ditherEDNLevelLineBuf(
  input: Float32Array,
  w: number,
  h: number,
  rt: EdRuntimeN,
  strip_seed: number,
): Uint8Array {
  if (input.length !== w * h) {
    throw new Error(`ditherEDNLevelLineBuf: input size mismatch: expected ${w * h}, got ${input.length}`);
  }

  const { quant, strength, edge_handling, serpentine, noise_enabled, noise_amount } = rt;
  const lut  = quant.lutU16ToIndex;
  const levF = quant.levelValuesF32;
  const levU = quant.levelValuesU8;

  const rng      = makeRng(strip_seed);
  const noiseAmt = noise_enabled ? noise_amount : 0;

  // ── Determine ring size ───────────────────────────────────────────────

  let maxDy = 0;
  for (const wt of rt.weights) {
    if (wt.dy > maxDy) maxDy = wt.dy;
  }
  if (maxDy > 2) {
    throw new Error(`ditherEDNLevelLineBuf: maxDy=${maxDy} not supported (max 2)`);
  }

  const ringSize = maxDy + 1;  // e.g. 2 for FS (dy=1), 3 for Stucki (dy=2)

  // ── Ring buffer init ─────────────────────────────────────────────────

  // Allocate (maxDy+1) float lines; each is w floats
  const lines: Float32Array[] = Array.from({ length: ringSize }, () => new Float32Array(w));

  // Seed the ring with the first (maxDy+1) source rows.
  // Subsequent rows will accumulate their initial source data lazily
  // (written after the earliest conflicting row is processed).
  for (let y = 0; y < Math.min(h, ringSize); y++) {
    const srcOff = y * w;
    lines[y % ringSize].set(input.subarray(srcOff, srcOff + w));
  }

  // ── Main scan loop ────────────────────────────────────────────────────

  const out = new Uint8Array(w * h);

  for (let y = 0; y < h; y++) {
    const head    = y % ringSize;
    const curLine = lines[head];

    const leftToRight = serpentine ? (y % 2 === 0) : true;
    const xStart = leftToRight ? 0 : (w - 1);
    const xEnd   = leftToRight ? w : -1;
    const xStep  = leftToRight ? 1 : -1;

    for (let x = xStart; x !== xEnd; x += xStep) {
      let v = curLine[x];
      if (noiseAmt > 0) {
        v = clamp01(v + (rng.nextFloat() * 2 - 1) * noiseAmt);
      } else {
        v = clamp01(v);
      }

      // Nearest-level quantization via LUT (O(1))
      const qIdx = nearestViaLutIndex(v, lut);
      const q    = levF[qIdx];
      out[y * w + x] = levU[qIdx];

      // Error diffusion
      const err = (v - q) * strength;

      for (const wt of rt.weights) {
        const dx = leftToRight ? wt.dx : -wt.dx;
        const ny = y + wt.dy;
        // Drop out-of-bounds (matches full-buffer behavior → bit-identical)
        if (ny < 0 || ny >= h) continue;

        const nx  = mapX(x + dx, w, edge_handling);
        const tgt = lines[ny % ringSize];
        tgt[nx] += err * wt.w;
      }
    }

    // After processing row y, the slot (y % ringSize) is now free.
    // Reuse it for row (y + ringSize) by loading its source data.
    // Errors from rows y+1..y+maxDy will be diffused into it before
    // we reach row (y + ringSize), so they will accumulate correctly.
    const nextSrcY = y + ringSize;
    if (nextSrcY < h) {
      const slot    = lines[nextSrcY % ringSize]; // same slot as head
      const srcOff  = nextSrcY * w;
      slot.set(input.subarray(srcOff, srcOff + w));
      // Note: any errors already diffused into this slot (from rows
      // y+1..y+maxDy with dy large enough) are OVERWRITTEN here.
      // This is intentional: nextSrcY is always ahead of all current
      // pending diffusion targets (dy ≤ maxDy < ringSize), so the
      // slot contains no valid accumulated error yet at this point.
      // Proof: the last error written to slot head by row y goes to
      // row y + wt.dy ≤ y + maxDy < y + ringSize = nextSrcY.
      // Rows y+1..y+maxDy haven't been processed yet, so they haven't
      // written to slot head. The slot is "clean" except for the now-
      // consumed row y data. ✓
    }
  }

  return out;
}
