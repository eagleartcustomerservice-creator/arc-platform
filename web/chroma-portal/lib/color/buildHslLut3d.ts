/**
 * Browser-safe 3D LUT builders (HSL, Saturation, Vibrance, Color Grading).
 *
 * Extracted from src/cms/kernel/adjustmentLut3d.ts to avoid pulling
 * `node:crypto` into the webpack client bundle. The math is identical —
 * keep the two in sync if the algorithm changes.
 */

// ── Types ───────────────────────────────────────────────────────────────────

export interface HslChannelParams {
  hue?: number;        // [-180, 180] degrees
  saturation?: number; // [-100, 100]
  lightness?: number;  // [-100, 100]
}

export interface VibranceParams {
  amount: number; // [-100, 100]
}

export interface ColorGradeParams {
  lift: { r: number; g: number; b: number };
  gamma: { r: number; g: number; b: number };
  gain: { r: number; g: number; b: number };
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

// ── Color conversion (ported verbatim from hsl.glsl.ts) ─────────────────────

function rgb2hsl(r: number, g: number, b: number): [number, number, number] {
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

function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  const p = 2.0 * l - q;
  return [
    hue2rgb(p, q, h + 1.0 / 3.0),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - 1.0 / 3.0),
  ];
}

const CHANNEL_CENTERS = [0.0, 30.0, 60.0, 120.0, 180.0, 240.0, 300.0, 330.0];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function channelWeight(hue: number, channel: number): number {
  const center = CHANNEL_CENTERS[channel] / 360.0;
  let dist = Math.abs(hue - center);
  dist = Math.min(dist, 1.0 - dist);
  const width = 30.0 / 360.0;
  return smoothstep(width, 0.0, dist);
}

const CHANNEL_NAMES = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'] as const;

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
        newH = newH - Math.floor(newH);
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

        const luma = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;
        const factor = 1.0 + amount;
        data[idx++] = Math.max(0, Math.min(1, luma + (rr - luma) * factor));
        data[idx++] = Math.max(0, Math.min(1, luma + (gg - luma) * factor));
        data[idx++] = Math.max(0, Math.min(1, luma + (bb - luma) * factor));
        data[idx++] = 1.0;
      }
    }
  }

  return data;
}

export function buildVibranceLut3d(params: VibranceParams, size = 33): Float32Array {
  const amount = params.amount / 100;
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

        const boost = amount * (1.0 - sat) * (1.0 - sat);
        const luma = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;
        const factor = 1.0 + boost;

        data[idx++] = Math.max(0, Math.min(1, luma + (rr - luma) * factor));
        data[idx++] = Math.max(0, Math.min(1, luma + (gg - luma) * factor));
        data[idx++] = Math.max(0, Math.min(1, luma + (bb - luma) * factor));
        data[idx++] = 1.0;
      }
    }
  }

  return data;
}

export function buildColorGradeLut3d(params: ColorGradeParams, size = 33): Float32Array {
  const total = size * size * size * 4;
  const data = new Float32Array(total);
  let idx = 0;

  const { lift, gamma, gain } = params;

  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const rr = r / (size - 1);
        const gg = g / (size - 1);
        const bb = b / (size - 1);

        const luma = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;
        const shadowW = 1.0 - luma;
        const highlightW = luma;
        const midW = 1.0 - Math.abs(luma - 0.5) * 2.0;

        data[idx++] = Math.max(0, Math.min(1, rr + lift.r * shadowW + gamma.r * midW + gain.r * highlightW));
        data[idx++] = Math.max(0, Math.min(1, gg + lift.g * shadowW + gamma.g * midW + gain.g * highlightW));
        data[idx++] = Math.max(0, Math.min(1, bb + lift.b * shadowW + gamma.b * midW + gain.b * highlightW));
        data[idx++] = 1.0;
      }
    }
  }

  return data;
}
