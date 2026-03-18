/**
 * Deterministic 16-bit Exposure LUT builder.
 *
 * Replaces the floating-point `img.linear(2^ev, 0)` Sharp call with a
 * deterministic 65536-entry lookup table, eliminating platform-dependent
 * rounding drift between server proof and GPU preview.
 *
 * Mapping (linear-light domain):
 *   1. y_ev = clamp(x * 2^ev, 0, 1)
 *   2. y    = y_ev^(1/gamma)
 *   3. Tonal range adjustments (whites, highlights, midtones, shadows, blacks)
 *      applied as smooth Gaussian-weighted offsets on specific luminance bands.
 *
 * ev = 0, gamma = 1, all ranges = 0 → identity.
 *
 * Shared between CMS proof kernel (server) and GPU preview (client).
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

function gaussian(x: number, center: number, sigma: number): number {
  const d = (x - center) / sigma;
  return Math.exp(-0.5 * d * d);
}

function applyTonalRanges(
  y: number,
  whites: number,
  highlights: number,
  midtones: number,
  shadows: number,
  blacks: number,
): number {
  const scale = 0.30 / 100;
  let offset = 0;
  offset += whites      * scale * (y * y);
  offset += blacks      * scale * ((1 - y) * (1 - y));
  offset += highlights  * scale * gaussian(y, 0.75, 0.20);
  offset += midtones    * scale * gaussian(y, 0.50, 0.25);
  offset += shadows     * scale * gaussian(y, 0.25, 0.20);
  return clamp01(y + offset);
}

/**
 * Build a deterministic 16-bit Exposure LUT.
 *
 * Returns a Uint16Array[65536] mapping each input code to output code.
 * All-default params produce an identity LUT.
 */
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

  // Identity shortcut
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

/**
 * Check if exposure params are at identity (no-op) values.
 */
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

/**
 * Apply an exposure LUT to a raw 16-bit RGB buffer in-place.
 *
 * Same LUT applied to all three channels.
 * Buffer is interleaved RGB16 (6 bytes per pixel).
 */
export function applyExposureLutToRgb16(
  buf: Buffer,
  width: number,
  height: number,
  lut: Uint16Array,
): void {
  const u16 = new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2);
  const pixelCount = width * height;

  for (let p = 0; p < pixelCount; p++) {
    const base = p * 3;
    u16[base]     = lut[u16[base]];
    u16[base + 1] = lut[u16[base + 1]];
    u16[base + 2] = lut[u16[base + 2]];
  }
}
