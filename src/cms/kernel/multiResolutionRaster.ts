/* ── Multi-Resolution Raster Engine ──────────────────────────────────────── */
/* Adaptive smoothing: reduces banding in low-frequency areas while          */
/* preserving edges. Pure function on 8-bit RGB buffers.                     */

/**
 * Clamp a value to [0, 255].
 */
function clamp(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Compute local frequency at (x, y) using Laplacian edge detection.
 * Returns |4*center - left - right - up - down| averaged across RGB channels.
 * Border pixels return 0 (no neighbors to compare).
 */
export function computeLocalFrequency(
  buffer: Buffer,
  width: number,
  x: number,
  y: number,
): number {
  const height = buffer.length / (width * 3);
  if (x <= 0 || x >= width - 1 || y <= 0 || y >= height - 1) return 0;

  const channels = 3;
  let totalFreq = 0;

  for (let c = 0; c < channels; c++) {
    const center = buffer[(y * width + x) * channels + c];
    const left   = buffer[(y * width + (x - 1)) * channels + c];
    const right  = buffer[(y * width + (x + 1)) * channels + c];
    const up     = buffer[((y - 1) * width + x) * channels + c];
    const down   = buffer[((y + 1) * width + x) * channels + c];

    totalFreq += Math.abs(4 * center - left - right - up - down);
  }

  return totalFreq / channels;
}

/**
 * Unconditional 4-neighbor smoothing.
 * Each interior pixel is blended: (1 - blendFactor) * original + blendFactor * avg(neighbors).
 * Border pixels pass through unchanged. Default blendFactor = 0.3.
 */
export function applyMultiResolutionSmoothing(
  buffer: Buffer,
  width: number,
  height: number,
  blendFactor: number = 0.3,
): Buffer {
  const channels = 3;
  const out = Buffer.from(buffer);

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * channels;
      for (let c = 0; c < channels; c++) {
        const left  = buffer[(y * width + (x - 1)) * channels + c];
        const right = buffer[(y * width + (x + 1)) * channels + c];
        const up    = buffer[((y - 1) * width + x) * channels + c];
        const down  = buffer[((y + 1) * width + x) * channels + c];

        const avg = (left + right + up + down) / 4;
        const original = buffer[idx + c];
        out[idx + c] = clamp(Math.round((1 - blendFactor) * original + blendFactor * avg));
      }
    }
  }

  return out;
}

/**
 * Adaptive smoothing — only smooths pixels where local frequency is below threshold.
 * High-frequency (edge) pixels pass through unchanged, preserving detail.
 * Default threshold = 30, blendFactor = 0.3.
 */
export function applyAdaptiveSmoothing(
  buffer: Buffer,
  width: number,
  height: number,
  threshold: number = 30,
  blendFactor: number = 0.3,
): Buffer {
  const channels = 3;
  const out = Buffer.from(buffer);

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const freq = computeLocalFrequency(buffer, width, x, y);
      if (freq >= threshold) continue; // preserve edges

      const idx = (y * width + x) * channels;
      for (let c = 0; c < channels; c++) {
        const left  = buffer[(y * width + (x - 1)) * channels + c];
        const right = buffer[(y * width + (x + 1)) * channels + c];
        const up    = buffer[((y - 1) * width + x) * channels + c];
        const down  = buffer[((y + 1) * width + x) * channels + c];

        const avg = (left + right + up + down) / 4;
        const original = buffer[idx + c];
        out[idx + c] = clamp(Math.round((1 - blendFactor) * original + blendFactor * avg));
      }
    }
  }

  return out;
}
