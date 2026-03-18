/**
 * Waveform and RGB parade computation from downscaled RGBA8 pixel data.
 *
 * Operates on the 256×256 analysis buffer from WebGLEngine.readAnalysisPixels().
 *
 * Waveform: for each column x, accumulates a density histogram of luma values.
 *   The output is a width×256 density buffer where density[y * width + x] counts
 *   how many pixels in column x have luma = (255 - y).
 *
 * RGB Parade: three separate density buffers (one per channel), same layout.
 *   Each channel's value maps to the vertical axis independently.
 */

export interface WaveformData {
  /** Density buffer: height=256 rows × width columns */
  density: Uint32Array;
  /** Analysis width (number of columns) */
  width: number;
  /** Maximum density value (for normalization) */
  max: number;
}

export interface RgbParadeData {
  r: WaveformData;
  g: WaveformData;
  b: WaveformData;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Compute a luma waveform from RGBA8 pixel data.
 *
 * For each pixel at (x, y), computes luma and increments
 * density[(255 - luma) * width + x]. This maps luma=255 (white)
 * to the top of the waveform and luma=0 (black) to the bottom.
 *
 * Uses BT.601 luma weights (0.30/0.59/0.11) matching the gamut
 * warning delta metric.
 */
export function computeWaveform(
  pixels: Uint8Array,
  width: number,
  height: number,
): WaveformData {
  const density = new Uint32Array(width * 256);
  let max = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = pixels[i]!;
      const g = pixels[i + 1]!;
      const b = pixels[i + 2]!;
      const l = clamp255(Math.round(0.30 * r + 0.59 * g + 0.11 * b));

      // Map luma to waveform row: luma=255 → row 0 (top), luma=0 → row 255 (bottom)
      const row = 255 - l;
      const idx = row * width + x;
      const v = ++density[idx];
      if (v > max) max = v;
    }
  }

  return { density, width, max };
}

/**
 * Compute an RGB parade from RGBA8 pixel data.
 *
 * Three independent waveforms, one per channel. Each channel's
 * value maps to the vertical axis (255 at top, 0 at bottom).
 */
export function computeRgbParade(
  pixels: Uint8Array,
  width: number,
  height: number,
): RgbParadeData {
  const densR = new Uint32Array(width * 256);
  const densG = new Uint32Array(width * 256);
  const densB = new Uint32Array(width * 256);
  let maxR = 0;
  let maxG = 0;
  let maxB = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = pixels[i]!;
      const g = pixels[i + 1]!;
      const b = pixels[i + 2]!;

      const rowR = 255 - r;
      const rowG = 255 - g;
      const rowB = 255 - b;

      const vR = ++densR[rowR * width + x];
      const vG = ++densG[rowG * width + x];
      const vB = ++densB[rowB * width + x];

      if (vR > maxR) maxR = vR;
      if (vG > maxG) maxG = vG;
      if (vB > maxB) maxB = vB;
    }
  }

  return {
    r: { density: densR, width, max: maxR },
    g: { density: densG, width, max: maxG },
    b: { density: densB, width, max: maxB },
  };
}
