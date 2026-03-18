/**
 * Deterministic 16-bit Levels LUT builder.
 *
 * Replaces the Sharp .linear() + .gamma() approximation with a pure
 * 65536-entry LUT that is byte-stable across runs and platform-independent.
 *
 * The LUT is applied in linear-light space (proof kernel) but levels
 * adjustments are perceptual, so we sandwich the math with sRGB encode/decode:
 *   linear → sRGB encode → levels remap → sRGB decode → linear
 *
 * Levels remap (in sRGB/perceptual space):
 *   t = clamp((x_srgb - black_in) / (white_in - black_in), 0, 1)
 *   t = t^(1/gamma)
 *   y_srgb = black_out + t * (white_out - black_out)
 *
 * Input/output are normalized [0..1] mapped to uint16 [0..65535].
 *
 * Shared between CMS proof kernel (server) and GPU preview (client).
 */

const U16_MAX = 65535;

function clamp01(v: number): number {
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

/** Linear → sRGB transfer function (IEC 61966-2-1) */
function linearToSrgb(c: number): number {
  if (c <= 0.0031308) return c * 12.92;
  return 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/** sRGB → Linear transfer function (IEC 61966-2-1) */
function srgbToLinear(c: number): number {
  if (c <= 0.04045) return c / 12.92;
  return Math.pow((c + 0.055) / 1.055, 2.4);
}

export type LevelsParams = {
  black_in: number;   // 0..1
  white_in: number;   // 0..1
  gamma: number;      // >0
  black_out: number;  // 0..1
  white_out: number;  // 0..1
};

/**
 * Build a deterministic 16-bit Levels LUT.
 *
 * Returns a Uint16Array[65536] mapping each input code to output code.
 * All parameters default to identity (passthrough) values.
 */
export function buildLevelsLut16(p: Partial<LevelsParams>): Uint16Array {
  const blackIn  = clamp01(Number(p.black_in ?? 0));
  const whiteIn  = clamp01(Number(p.white_in ?? 1));
  const gamma    = Math.max(0.01, Number(p.gamma ?? 1));
  const blackOut = clamp01(Number(p.black_out ?? 0));
  const whiteOut = clamp01(Number(p.white_out ?? 1));

  const inDen = Math.max(1e-9, whiteIn - blackIn);
  const outRange = whiteOut - blackOut;

  const lut = new Uint16Array(U16_MAX + 1);

  for (let i = 0; i <= U16_MAX; i++) {
    const xLin = i / U16_MAX;

    // Step 1: convert linear input to sRGB (perceptual) space
    const xSrgb = linearToSrgb(clamp01(xLin));

    // Step 2: remap input range (in sRGB space)
    let t = (xSrgb - blackIn) / inDen;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;

    // Step 3: gamma/midtone correction
    if (gamma !== 1) {
      t = Math.pow(t, 1 / gamma);
    }

    // Step 4: remap to output range (still in sRGB space)
    const ySrgb = clamp01(blackOut + t * outRange);

    // Step 5: convert back to linear for the pipeline
    const yLin = srgbToLinear(ySrgb);

    lut[i] = Math.round(clamp01(yLin) * U16_MAX);
  }

  return lut;
}

/**
 * Check if levels params are at identity (no-op) values.
 */
export function isLevelsIdentity(p: Partial<LevelsParams>): boolean {
  const blackIn  = Number(p.black_in ?? 0);
  const whiteIn  = Number(p.white_in ?? 1);
  const gamma    = Number(p.gamma ?? 1);
  const blackOut = Number(p.black_out ?? 0);
  const whiteOut = Number(p.white_out ?? 1);

  return blackIn === 0 && whiteIn === 1 && gamma === 1 && blackOut === 0 && whiteOut === 1;
}

/**
 * Apply a levels LUT to a raw 16-bit RGB buffer in-place.
 *
 * Same LUT applied to all three channels (levels is channel-uniform).
 * Buffer is interleaved RGB16 (6 bytes per pixel).
 */
export function applyLevelsLutToRgb16(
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
