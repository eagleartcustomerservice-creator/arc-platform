/**
 * EFOS Dither Stage — Bayer 8×8 Ordered Dithering (RGB16 → RGB8)
 *
 * Stateless, deterministic, position-aware ordered dithering.
 * Unlike Floyd-Steinberg (error diffusion), Bayer dithering is:
 *   • Stateless: no cross-pixel error propagation
 *   • Position-aware: output depends only on (globalX, globalY) + pixel value
 *   • Tile-safe: same pixel at same global position always produces same output
 *
 * This makes it safe for per-tile processing with cache/resume,
 * where tiles can be computed independently and in any order.
 */

// Classic Bayer 8×8 threshold matrix (values 0–63)
const BAYER_8X8: readonly number[] = [
   0, 48, 12, 60,  3, 51, 15, 63,
  32, 16, 44, 28, 35, 19, 47, 31,
   8, 56,  4, 52, 11, 59,  7, 55,
  40, 24, 36, 20, 43, 27, 39, 23,
   2, 50, 14, 62,  1, 49, 13, 61,
  34, 18, 46, 30, 33, 17, 45, 29,
  10, 58,  6, 54,  9, 57,  5, 53,
  42, 26, 38, 22, 41, 25, 37, 21,
];

/**
 * Dither an RGB16 strip to RGB8 using Bayer 8×8 ordered dithering.
 *
 * The threshold matrix is applied using global pixel coordinates so the
 * Bayer pattern aligns correctly across tile boundaries.
 *
 * Algorithm per channel:
 *   bias = ((bayer[y%8][x%8] / 64) - 0.5) × 257
 *   val8 = clamp(0, 255, (val16 + bias) >> 8)
 *
 * @param strip    - Uint16Array of interleaved RGB16 pixels (length = width × height × 3)
 * @param width    - strip width in pixels
 * @param height   - strip height in rows
 * @param globalX0 - x-offset of this strip in the full raster (for Bayer alignment)
 * @param globalY0 - y-offset of this strip in the full raster (for Bayer alignment)
 * @returns Uint8Array of interleaved RGB8 pixels (length = width × height × 3)
 */
export function ditherRgb16ToRgb8Ordered(
  strip: Uint16Array,
  width: number,
  height: number,
  globalX0: number,
  globalY0: number,
): Uint8Array {
  const channels = 3;
  const output = new Uint8Array(width * height * channels);

  for (let row = 0; row < height; row++) {
    const globalY = globalY0 + row;
    const bayerRow = (globalY & 7) << 3; // (globalY % 8) * 8

    for (let col = 0; col < width; col++) {
      const globalX = globalX0 + col;
      const bayerIdx = bayerRow | (globalX & 7); // + (globalX % 8)
      const t = BAYER_8X8[bayerIdx]; // 0..63

      // Bias centered around zero: ((t / 64) - 0.5) × 257 ≈ (t × 257 / 64) - 128.5
      // Multiply by 257 to scale to 16-bit range (257 ≈ 65535/255)
      const bias = (t * 257) / 64 - 128;

      const srcIdx = (row * width + col) * channels;

      for (let c = 0; c < channels; c++) {
        const val16 = strip[srcIdx + c];
        const dithered = (val16 + bias * 257) >> 8;
        // Clamp to 0–255
        output[srcIdx + c] = dithered < 0 ? 0 : dithered > 255 ? 255 : dithered;
      }
    }
  }

  return output;
}
