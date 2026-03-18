/* ── Dot Diffusion Engine ────────────────────────────────────────────────── */
/* Floyd-Steinberg error diffusion for sublimation density quantization.     */
/* Pure function: operates on 8-bit RGB buffers (3 channels, values 0-255). */

/**
 * Clamp a value to [0, 255].
 */
function clamp(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Quantize a channel value to the nearest of `levels` discrete steps.
 * Default 256 levels = identity (useful for reduced palettes when levels < 256).
 */
export function quantizeChannel(value: number, levels: number = 256): number {
  if (levels <= 1) return 0;
  const step = 255 / (levels - 1);
  return Math.round(Math.round(value / step) * step);
}

/**
 * Apply Floyd-Steinberg error diffusion across an 8-bit RGB buffer.
 *
 * For each pixel (left-to-right, top-to-bottom):
 *   1. Quantize each channel to nearest level
 *   2. Compute error = original - quantized
 *   3. Distribute error to 4 neighbors:
 *      right      → 7/16
 *      bottom-left → 3/16
 *      bottom      → 5/16
 *      bottom-right→ 1/16
 *   4. Clamp all values to [0, 255]
 *
 * Processes on a working copy; returns a new buffer.
 */
export function applyFloydSteinbergDiffusion(
  buffer: Buffer,
  width: number,
  height: number,
  levels: number = 256,
): Buffer {
  // Work on a float copy to accumulate sub-pixel error
  const pixels = new Float64Array(buffer.length);
  for (let i = 0; i < buffer.length; i++) {
    pixels[i] = buffer[i];
  }

  const channels = 3;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;

      for (let c = 0; c < channels; c++) {
        const oldVal = pixels[idx + c];
        const newVal = quantizeChannel(clamp(Math.round(oldVal)), levels);
        pixels[idx + c] = newVal;
        const error = oldVal - newVal;

        // Right neighbor (x+1, y)
        if (x + 1 < width) {
          pixels[idx + channels + c] += error * (7 / 16);
        }
        // Bottom-left (x-1, y+1)
        if (x - 1 >= 0 && y + 1 < height) {
          pixels[((y + 1) * width + (x - 1)) * channels + c] += error * (3 / 16);
        }
        // Bottom (x, y+1)
        if (y + 1 < height) {
          pixels[((y + 1) * width + x) * channels + c] += error * (5 / 16);
        }
        // Bottom-right (x+1, y+1)
        if (x + 1 < width && y + 1 < height) {
          pixels[((y + 1) * width + (x + 1)) * channels + c] += error * (1 / 16);
        }
      }
    }
  }

  // Convert back to Buffer with clamping
  const out = Buffer.alloc(buffer.length);
  for (let i = 0; i < pixels.length; i++) {
    out[i] = clamp(Math.round(pixels[i]));
  }
  return out;
}
