/* ── Adaptive Halftone Engine ────────────────────────────────────────────── */
/* Substrate-aware tone adjustment compensating for sublimation dot          */
/* expansion. Pure function on 8-bit RGB buffers.                            */

/**
 * Clamp a value to [0, 255].
 */
function clamp(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Halftone profile describing substrate-specific tone bias and dot expansion.
 */
export interface HalftoneProfile {
  shadowBias: number;         // default 0.95
  midtoneBias: number;        // default 1.02
  highlightBias: number;      // default 1.08
  dotExpansionFactor: number; // default 1.3 for ChromaLuxe
}

/**
 * Default ChromaLuxe metal substrate halftone profile.
 */
export const CHROMALUXE_HALFTONE_PROFILE: HalftoneProfile = {
  shadowBias: 0.95,
  midtoneBias: 1.02,
  highlightBias: 1.08,
  dotExpansionFactor: 1.3,
};

/**
 * Compute BT.709 luminance from 8-bit RGB.
 * Returns normalized value in [0, 1].
 */
export function computeLuminance(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/**
 * Classify tone based on luminance:
 *   0 = shadow   (luminance < 0.25)
 *   1 = midtone  (0.25 <= luminance < 0.75)
 *   2 = highlight (luminance >= 0.75)
 */
export function classifyTone(luminance: number): 0 | 1 | 2 {
  if (luminance < 0.25) return 0;
  if (luminance < 0.75) return 1;
  return 2;
}

/**
 * Get the threshold bias for a given tone zone from the halftone profile.
 */
export function getThreshold(tone: 0 | 1 | 2, profile: HalftoneProfile): number {
  if (tone === 0) return profile.shadowBias;
  if (tone === 1) return profile.midtoneBias;
  return profile.highlightBias;
}

/**
 * Apply adaptive halftone to an 8-bit RGB buffer.
 *
 * Per pixel:
 *   1. Compute luminance (BT.709)
 *   2. Classify tone zone (shadow / midtone / highlight)
 *   3. Get threshold bias from profile
 *   4. Apply: channel = 255 * (channel/255) ^ (threshold * dotExpansionFactor)
 *
 * Shadows compressed (bias < 1 prevents blocking).
 * Highlights expanded (bias > 1 preserves detail).
 */
export function applyAdaptiveHalftone(
  buffer: Buffer,
  width: number,
  height: number,
  profile: HalftoneProfile = CHROMALUXE_HALFTONE_PROFILE,
): Buffer {
  const channels = 3;
  const out = Buffer.alloc(buffer.length);
  const totalPixels = width * height;

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * channels;
    const r = buffer[idx];
    const g = buffer[idx + 1];
    const b = buffer[idx + 2];

    const luminance = computeLuminance(r, g, b);
    const tone = classifyTone(luminance);
    const threshold = getThreshold(tone, profile);
    const exponent = threshold * profile.dotExpansionFactor;

    out[idx]     = clamp(Math.round(255 * Math.pow(r / 255, exponent)));
    out[idx + 1] = clamp(Math.round(255 * Math.pow(g / 255, exponent)));
    out[idx + 2] = clamp(Math.round(255 * Math.pow(b / 255, exponent)));
  }

  return out;
}
