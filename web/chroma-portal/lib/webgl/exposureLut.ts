/**
 * Deterministic 16-bit Exposure LUT builder (browser-safe).
 *
 * Identical algorithm to src/cms/kernel/exposureLut.ts — ensures
 * GPU preview and server proof produce the same exposure mapping.
 *
 * Mapping (linear-light domain):
 *   1. y_ev = clamp(x * 2^ev, 0, 1)
 *   2. y    = y_ev^(1/gamma)
 *   3. Tonal range adjustments (whites, highlights, midtones, shadows, blacks)
 *      applied as smooth Gaussian-weighted offsets on specific luminance bands.
 *
 * ev = 0, gamma = 1, all ranges = 0 → identity.
 */

const U16_MAX = 65535;

function clamp01(v: number): number {
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

export type ExposureParams = {
  ev: number;
  gamma: number;
  whites: number;     // -100..+100
  blacks: number;     // -100..+100
  highlights: number; // -100..+100
  midtones: number;   // -100..+100
  shadows: number;    // -100..+100
};

/**
 * Gaussian bell curve centered at `center` with standard deviation `sigma`.
 */
function gaussian(x: number, center: number, sigma: number): number {
  const d = (x - center) / sigma;
  return Math.exp(-0.5 * d * d);
}

/**
 * Apply tonal-range offsets to a luminance value.
 *
 * Whites and Blacks use proportional weighting so they affect all tones
 * scaled by how bright/dark each pixel already is (like Lightroom):
 *   Whites  → weight = y²        (brighter pixels get more lift)
 *   Blacks  → weight = (1 - y)²  (darker pixels get more push)
 *
 * Highlights, Midtones, Shadows use wide Gaussian bands:
 *   Highlights → center 0.75, σ 0.20
 *   Midtones   → center 0.50, σ 0.25
 *   Shadows    → center 0.25, σ 0.20
 *
 * Slider value ±100 maps to ±0.30 max luminance shift.
 */
function applyTonalRanges(
  y: number,
  whites: number,
  highlights: number,
  midtones: number,
  shadows: number,
  blacks: number,
): number {
  const scale = 0.30 / 100; // ±100 → ±0.30
  let offset = 0;
  offset += whites      * scale * (y * y);
  offset += blacks      * scale * ((1 - y) * (1 - y));
  offset += highlights  * scale * gaussian(y, 0.75, 0.20);
  offset += midtones    * scale * gaussian(y, 0.50, 0.25);
  offset += shadows     * scale * gaussian(y, 0.25, 0.20);
  return clamp01(y + offset);
}

export function buildExposureLut16(p: Partial<ExposureParams>): Uint16Array {
  const ev = Number(p.ev ?? 0);
  const gamma = Number(p.gamma ?? 1);
  const whites = Number(p.whites ?? 0);
  const blacks = Number(p.blacks ?? 0);
  const highlights = Number(p.highlights ?? 0);
  const midtones = Number(p.midtones ?? 0);
  const shadows = Number(p.shadows ?? 0);

  const mult = Math.pow(2, ev);
  const invGamma = 1 / gamma;
  const hasRanges = whites !== 0 || blacks !== 0 || highlights !== 0 || midtones !== 0 || shadows !== 0;

  const lut = new Uint16Array(U16_MAX + 1);

  if (ev === 0 && gamma === 1 && !hasRanges) {
    for (let i = 0; i <= U16_MAX; i++) lut[i] = i;
    return lut;
  }

  for (let i = 0; i <= U16_MAX; i++) {
    const x = i / U16_MAX;
    let y = clamp01(x * mult);
    if (gamma !== 1) y = Math.pow(y, invGamma);
    if (hasRanges) y = applyTonalRanges(y, whites, highlights, midtones, shadows, blacks);
    lut[i] = Math.round(clamp01(y) * U16_MAX);
  }

  return lut;
}

export function isExposureIdentity(p: Partial<ExposureParams>): boolean {
  return (
    Number(p.ev ?? 0) === 0 &&
    Number(p.gamma ?? 1) === 1 &&
    Number(p.whites ?? 0) === 0 &&
    Number(p.blacks ?? 0) === 0 &&
    Number(p.highlights ?? 0) === 0 &&
    Number(p.midtones ?? 0) === 0 &&
    Number(p.shadows ?? 0) === 0
  );
}
