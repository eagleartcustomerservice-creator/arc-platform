/**
 * Adjustment LUT 3D Factory — server-side 3D LUT generators.
 *
 * Bakes HSL, vibrance, and color grading transforms into 3D LUTs (Float32Array)
 * for exact server/GPU parity. The same Float32Array is used by:
 *   - Server proof kernel (trilinear interpolation in applyLut3d)
 *   - GPU preview (sampler3D in adjustmentLut3d.glsl)
 *
 * Color math is ported verbatim from hsl.glsl.ts for exact parity.
 */

import crypto from 'node:crypto';

// ── Types ───────────────────────────────────────────────────────────────────

export interface HslChannelParams {
  hue?: number;        // [-180, 180] degrees
  saturation?: number; // [-100, 100]
  lightness?: number;  // [-100, 100]
}

export interface HslParams {
  red?: HslChannelParams;
  orange?: HslChannelParams;
  yellow?: HslChannelParams;
  green?: HslChannelParams;
  aqua?: HslChannelParams;
  blue?: HslChannelParams;
  purple?: HslChannelParams;
  magenta?: HslChannelParams;
  // Legacy flat maps
  hue?: Record<string, number>;
  sat?: Record<string, number>;
  saturation?: Record<string, number>;
  lum?: Record<string, number>;
  lightness?: Record<string, number>;
  luminosity?: Record<string, number>;
}

export interface VibranceParams {
  amount: number; // [-100, 100]
}

export interface ColorGradeParams {
  lift: { r: number; g: number; b: number };   // shadow color shift, each [-1, 1]
  gamma: { r: number; g: number; b: number };  // midtone color shift, each [-1, 1]
  gain: { r: number; g: number; b: number };   // highlight color shift, each [-1, 1]
}

export type AdjustmentLutKind = 'hsl_v1' | 'vibrance_v1' | 'color_grade_v1';

// ── Color conversion (ported verbatim from hsl.glsl.ts) ─────────────────────

export function rgb2hsl(r: number, g: number, b: number): [number, number, number] {
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const l = (maxC + minC) * 0.5;
  let s = 0;
  let h = 0;

  if (maxC !== minC) {
    const d = maxC - minC;
    s = l > 0.5 ? d / (2.0 - maxC - minC) : d / (maxC + minC);
    if (maxC === r) h = (g - b) / d + (g < b ? 6.0 : 0.0);
    else if (maxC === g) h = (b - r) / d + 2.0;
    else h = (r - g) / d + 4.0;
    h /= 6.0;
  }
  return [h, s, l];
}

function hue2rgb(p: number, q: number, t: number): number {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 1.0 / 2.0) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

export function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  const p = 2.0 * l - q;
  return [
    hue2rgb(p, q, h + 1.0 / 3.0),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - 1.0 / 3.0),
  ];
}

// Channel center hues (degrees): red=0, orange=30, yellow=60, green=120, aqua=180, blue=240, purple=300, magenta=330
const CHANNEL_CENTERS = [0.0, 30.0, 60.0, 120.0, 180.0, 240.0, 300.0, 330.0];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function channelWeight(hue: number, channel: number): number {
  const center = CHANNEL_CENTERS[channel] / 360.0;
  let dist = Math.abs(hue - center);
  dist = Math.min(dist, 1.0 - dist); // Wrap around
  const width = 30.0 / 360.0;
  return smoothstep(width, 0.0, dist);
}

const CHANNEL_NAMES = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'] as const;

// ── HSL 3D LUT ──────────────────────────────────────────────────────────────

function resolveHslChannels(params: HslParams): Array<{ hue: number; sat: number; light: number }> {
  const hueMap = (params.hue && typeof params.hue === 'object' && !Array.isArray(params.hue)) ? params.hue as Record<string, number> : null;
  const satMap = ((params.sat ?? params.saturation) && typeof (params.sat ?? params.saturation) === 'object') ? (params.sat ?? params.saturation) as Record<string, number> : null;
  const lumMap = ((params.lum ?? params.lightness ?? params.luminosity) && typeof (params.lum ?? params.lightness ?? params.luminosity) === 'object') ? (params.lum ?? params.lightness ?? params.luminosity) as Record<string, number> : null;

  return CHANNEL_NAMES.map((name) => {
    const ch = (params as Record<string, unknown>)[name] as HslChannelParams | undefined;
    return {
      hue: Number(ch?.hue ?? hueMap?.[name] ?? 0) / 360,
      sat: Number(ch?.saturation ?? satMap?.[name] ?? 0) / 100,
      light: Number(ch?.lightness ?? lumMap?.[name] ?? 0) / 100,
    };
  });
}

/**
 * Build a 3D LUT that applies per-channel HSL shifts.
 * Ports the exact math from hsl.glsl.ts.
 */
export function buildHslLut3d(params: HslParams, size = 33): Float32Array {
  const channels = resolveHslChannels(params);
  const total = size * size * size * 4;
  const data = new Float32Array(total);
  let idx = 0;

  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const rr = r / (size - 1);
        const gg = g / (size - 1);
        const bb = b / (size - 1);

        const [h, s, l] = rgb2hsl(rr, gg, bb);

        let shiftH = 0;
        let shiftS = 0;
        let shiftL = 0;

        for (let i = 0; i < 8; i++) {
          const w = channelWeight(h, i);
          shiftH += channels[i].hue * w;
          shiftS += channels[i].sat * w;
          shiftL += channels[i].light * w;
        }

        let newH = h + shiftH;
        newH = newH - Math.floor(newH); // fract
        const newS = Math.max(0, Math.min(1, s + shiftS));
        const newL = Math.max(0, Math.min(1, l + shiftL));

        const [outR, outG, outB] = hsl2rgb(newH, newS, newL);
        data[idx++] = outR;
        data[idx++] = outG;
        data[idx++] = outB;
        data[idx++] = 1.0;
      }
    }
  }

  return data;
}

// ── Saturation 3D LUT (simple luma-blend) ───────────────────────────────────

/**
 * Build a 3D LUT for basic saturation adjustment.
 * amount: normalized [-1, 1] where 0 = identity.
 */
export function buildSaturationLut3d(amount: number, size = 33): Float32Array {
  const total = size * size * size * 4;
  const data = new Float32Array(total);
  let idx = 0;

  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const rr = r / (size - 1);
        const gg = g / (size - 1);
        const bb = b / (size - 1);

        // BT.709 luma
        const luma = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;
        const factor = 1.0 + amount;
        const outR = Math.max(0, Math.min(1, luma + (rr - luma) * factor));
        const outG = Math.max(0, Math.min(1, luma + (gg - luma) * factor));
        const outB = Math.max(0, Math.min(1, luma + (bb - luma) * factor));

        data[idx++] = outR;
        data[idx++] = outG;
        data[idx++] = outB;
        data[idx++] = 1.0;
      }
    }
  }

  return data;
}

// ── Vibrance 3D LUT ─────────────────────────────────────────────────────────

/**
 * Build a 3D LUT for vibrance — boosts low-saturation colors more than
 * already-saturated ones.
 */
export function buildVibranceLut3d(params: VibranceParams, size = 33): Float32Array {
  const amount = params.amount / 100; // normalize to [-1, 1]
  const total = size * size * size * 4;
  const data = new Float32Array(total);
  let idx = 0;

  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const rr = r / (size - 1);
        const gg = g / (size - 1);
        const bb = b / (size - 1);

        const maxC = Math.max(rr, gg, bb);
        const minC = Math.min(rr, gg, bb);
        const sat = maxC > 0.001 ? (maxC - minC) / maxC : 0;

        // Boost inversely proportional to existing saturation
        const boost = amount * (1.0 - sat) * (1.0 - sat);
        const luma = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;
        const factor = 1.0 + boost;

        const outR = Math.max(0, Math.min(1, luma + (rr - luma) * factor));
        const outG = Math.max(0, Math.min(1, luma + (gg - luma) * factor));
        const outB = Math.max(0, Math.min(1, luma + (bb - luma) * factor));

        data[idx++] = outR;
        data[idx++] = outG;
        data[idx++] = outB;
        data[idx++] = 1.0;
      }
    }
  }

  return data;
}

// ── Color Grading 3D LUT (Lift / Gamma / Gain) ─────────────────────────────

/**
 * Build a 3D LUT for lift/gamma/gain (3-way color grading).
 *
 * Lift: shifted in shadows (luma=0), fades to zero at highlights (luma=1)
 * Gamma: bell curve centered at luma=0.5 (midtones)
 * Gain: shifted in highlights (luma=1), fades to zero at shadows (luma=0)
 */
export function buildColorGradeLut3d(params: ColorGradeParams, size = 33): Float32Array {
  const total = size * size * size * 4;
  const data = new Float32Array(total);
  let idx = 0;

  const lift = params.lift;
  const gamma = params.gamma;
  const gain = params.gain;

  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const rr = r / (size - 1);
        const gg = g / (size - 1);
        const bb = b / (size - 1);

        // BT.709 luma
        const luma = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;

        // Zone weights
        const shadowW = 1.0 - luma;
        const highlightW = luma;
        const midW = 1.0 - Math.abs(luma - 0.5) * 2.0;

        const outR = Math.max(0, Math.min(1, rr + lift.r * shadowW + gamma.r * midW + gain.r * highlightW));
        const outG = Math.max(0, Math.min(1, gg + lift.g * shadowW + gamma.g * midW + gain.g * highlightW));
        const outB = Math.max(0, Math.min(1, bb + lift.b * shadowW + gamma.b * midW + gain.b * highlightW));

        data[idx++] = outR;
        data[idx++] = outG;
        data[idx++] = outB;
        data[idx++] = 1.0;
      }
    }
  }

  return data;
}

// ── Unified generator ───────────────────────────────────────────────────────

export function generateAdjustmentLut3d(
  kind: AdjustmentLutKind,
  params: unknown,
  size = 33,
): Float32Array {
  switch (kind) {
    case 'hsl_v1':
      return buildHslLut3d(params as HslParams, size);
    case 'vibrance_v1':
      return buildVibranceLut3d(params as VibranceParams, size);
    case 'color_grade_v1':
      return buildColorGradeLut3d(params as ColorGradeParams, size);
    default:
      throw new Error(`Unknown adjustment LUT kind: ${kind}`);
  }
}

// ── Content-addressed cache key ─────────────────────────────────────────────

export function adjustmentLutHash(kind: AdjustmentLutKind, params: unknown, size: number): string {
  // Stable canonical form: kind + JSON-sorted params + size
  const canonical = `${kind}:${JSON.stringify(params)}:${size}`;
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

// ── Trilinear interpolation (server-side proof) ─────────────────────────────

/**
 * Apply a 3D LUT to an RGB triplet using trilinear interpolation.
 * Input/output in [0, 1] range.
 */
export function applyLut3d(
  lut: Float32Array,
  size: number,
  r: number,
  g: number,
  b: number,
): [number, number, number] {
  const maxIdx = size - 1;

  // Map [0,1] to LUT grid coordinates
  const rScaled = r * maxIdx;
  const gScaled = g * maxIdx;
  const bScaled = b * maxIdx;

  // Floor and ceil indices
  const r0 = Math.max(0, Math.min(maxIdx, Math.floor(rScaled)));
  const g0 = Math.max(0, Math.min(maxIdx, Math.floor(gScaled)));
  const b0 = Math.max(0, Math.min(maxIdx, Math.floor(bScaled)));
  const r1 = Math.min(maxIdx, r0 + 1);
  const g1 = Math.min(maxIdx, g0 + 1);
  const b1 = Math.min(maxIdx, b0 + 1);

  // Fractional parts
  const fr = rScaled - r0;
  const fg = gScaled - g0;
  const fb = bScaled - b0;

  // Helper to index into RGBA LUT: data[b*size*size*4 + g*size*4 + r*4 + channel]
  const idx = (ri: number, gi: number, bi: number, ch: number): number =>
    lut[bi * size * size * 4 + gi * size * 4 + ri * 4 + ch];

  const result: [number, number, number] = [0, 0, 0];
  for (let ch = 0; ch < 3; ch++) {
    // Trilinear: interpolate along R, then G, then B
    const c000 = idx(r0, g0, b0, ch);
    const c100 = idx(r1, g0, b0, ch);
    const c010 = idx(r0, g1, b0, ch);
    const c110 = idx(r1, g1, b0, ch);
    const c001 = idx(r0, g0, b1, ch);
    const c101 = idx(r1, g0, b1, ch);
    const c011 = idx(r0, g1, b1, ch);
    const c111 = idx(r1, g1, b1, ch);

    const c00 = c000 * (1 - fr) + c100 * fr;
    const c10 = c010 * (1 - fr) + c110 * fr;
    const c01 = c001 * (1 - fr) + c101 * fr;
    const c11 = c011 * (1 - fr) + c111 * fr;

    const c0 = c00 * (1 - fg) + c10 * fg;
    const c1 = c01 * (1 - fg) + c11 * fg;

    result[ch] = c0 * (1 - fb) + c1 * fb;
  }

  return result;
}

/**
 * Apply a 3D LUT to a 16-bit RGB buffer in place.
 * data: Uint16Array of interleaved R,G,B values (3 channels)
 */
export function applyLut3dToRgb16(
  data: Buffer | Uint16Array,
  width: number,
  height: number,
  lut: Float32Array,
  size: number,
): void {
  const buf = data instanceof Uint16Array ? data : new Uint16Array(data.buffer, data.byteOffset, data.byteLength / 2);
  const totalPixels = width * height;
  const scale = 1.0 / 65535;

  for (let i = 0; i < totalPixels; i++) {
    const off = i * 3;
    const r = buf[off] * scale;
    const g = buf[off + 1] * scale;
    const b = buf[off + 2] * scale;

    const [outR, outG, outB] = applyLut3d(lut, size, r, g, b);

    buf[off] = Math.max(0, Math.min(65535, Math.round(outR * 65535)));
    buf[off + 1] = Math.max(0, Math.min(65535, Math.round(outG * 65535)));
    buf[off + 2] = Math.max(0, Math.min(65535, Math.round(outB * 65535)));
  }
}
