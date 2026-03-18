import type { AsShotWbMultipliers, RawLinear16Image, Working16Image } from './types.js';
import { buildPerChannelLuts, type PerChannelCurveLuts } from './curvesLut.js';

const U16_MAX = 65535;
const EPS = 1e-6;

type RecipeWb = {
  mode?: 'as_shot' | 'temp_tint' | 'multipliers';
  temp_k?: number | null;
  tint?: number | null;
  multipliers?: number[] | null;
};

type RecipeTone = {
  exposure_ev?: number;
  exposure_gamma?: number;
  contrast?: number;
  highlights?: number;
  shadows?: number;
  curve?: {
    mode?: 'linear' | 's_curve' | 'custom_points';
    points?: Array<[number, number]> | null;
    r_points?: Array<[number, number]> | null;
    g_points?: Array<[number, number]> | null;
    b_points?: Array<[number, number]> | null;
    version?: 'v1' | 'v2';
  };
};

type RecipeLevels = {
  black_point?: number; // 0-255
  white_point?: number; // 0-255
  midtone?: number;     // gamma 0.1-10
  black_out?: number;   // 0-1
  white_out?: number;   // 0-1
};

type RecipeSaturation = {
  amount?: number; // -100 to 100
};

type RecipeHsl = {
  channels?: Array<{
    hue_shift?: number;     // -180 to 180 degrees
    saturation?: number;    // -100 to 100
    lightness?: number;     // -100 to 100
  }>;
};

type RecipeSharpen = {
  amount?: number;  // 0 to 200
  radius?: number;  // 0.1 to 5 pixels
};

type RecipeClarity = {
  amount?: number; // -100 to 100
};

type RecipeTransform = {
  rotate_deg?: number;
  flip_x?: boolean;
  flip_y?: boolean;
  crop?: {
    mode?: 'none' | 'rect_norm';
    rect_norm?: {
      x: number;
      y: number;
      w: number;
      h: number;
    } | null;
  };
};

type RecipeLike = {
  ops?: {
    wb?: RecipeWb;
    tone?: RecipeTone;
    levels?: RecipeLevels;
    saturation?: RecipeSaturation;
    hsl?: RecipeHsl;
    sharpen?: RecipeSharpen;
    clarity?: RecipeClarity;
    transform?: RecipeTransform;
  };
};

type RecipeExecutorMetadata = {
  as_shot_wb?: AsShotWbMultipliers;
};

function clampU16(x: number): number {
  if (x < 0) return 0;
  if (x > U16_MAX) return U16_MAX;
  return Math.round(x);
}

function mulU16(v: number, gain: number): number {
  return clampU16(v * gain);
}

function assertImageShape(img: RawLinear16Image): void {
  if (!Number.isInteger(img.width) || !Number.isInteger(img.height) || img.width <= 0 || img.height <= 0) {
    throw Object.assign(new Error('Invalid linear image geometry'), {
      code: 'executeRecipe.bad_geometry',
      detail: { width: img.width, height: img.height },
    });
  }
  if (img.channels !== 3 && img.channels !== 4) {
    throw Object.assign(new Error('Unsupported input channels'), {
      code: 'executeRecipe.bad_channels',
      detail: { channels: img.channels },
    });
  }
  const expected = img.width * img.height * img.channels;
  if (img.pixels.length !== expected) {
    throw Object.assign(new Error('Linear image length mismatch'), {
      code: 'executeRecipe.length_mismatch',
      detail: { expected_samples: expected, actual_samples: img.pixels.length },
    });
  }
}

function rectNormToPixels(
  w: number,
  h: number,
  rect: { x: number; y: number; w: number; h: number },
): { x0: number; y0: number; x1: number; y1: number; cw: number; ch: number } {
  const x0 = Math.max(0, Math.min(w - 1, Math.floor(rect.x * w)));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(rect.y * h)));
  const x1 = Math.max(x0 + 1, Math.min(w, Math.floor((rect.x + rect.w) * w)));
  const y1 = Math.max(y0 + 1, Math.min(h, Math.floor((rect.y + rect.h) * h)));
  return { x0, y0, x1, y1, cw: x1 - x0, ch: y1 - y0 };
}

function applyContrastMid(v: number, contrast: number): number {
  const slope = 1 + contrast / 100;
  const x = v / 65535;
  const y = (x - 0.5) * slope + 0.5;
  return clampU16(y * 65535);
}

function applyExposureGamma(v: number, gamma: number): number {
  const g = Math.max(0.01, gamma);
  if (Math.abs(g - 1) < EPS) return v;
  const x = v / 65535;
  return clampU16(Math.pow(Math.max(0, Math.min(1, x)), 1 / g) * 65535);
}

function tempTintToMultipliers(tempK: number, tint: number): { mR: number; mG: number; mB: number } {
  const t0 = Math.max(2000, Math.min(12000, tempK));
  const t = ((t0 - 2000) / (12000 - 2000)) * 2 - 1;

  const mR = 1 + 0.2 * t;
  const mB = 1 - 0.2 * t;

  const tn = Math.max(-200, Math.min(200, tint)) / 200;
  const mG = 1 - 0.1 * tn;

  const norm = Math.abs(mG) < EPS ? 1 : 1 / mG;
  return { mR: mR * norm, mG: 1.0, mB: mB * norm };
}

function applyHighlightsShadows(v: number, highlights: number, shadows: number): number {
  let x = v / 65535;

  const hi = Math.max(-100, Math.min(100, highlights)) / 100;
  const sh = Math.max(-100, Math.min(100, shadows)) / 100;

  if (sh !== 0) {
    const t = Math.max(0, Math.min(1, (0.35 - x) / 0.35));
    const lift = Math.sqrt(x);
    const crush = x * x;
    const target = sh > 0 ? lift : crush;
    const amt = Math.abs(sh) * (t * t);
    x = x + (target - x) * amt;
  }

  if (hi !== 0) {
    const t = Math.max(0, Math.min(1, (x - 0.65) / 0.35));
    const reduce = 1 - Math.sqrt(Math.max(0, 1 - x));
    const boost = 1 - Math.pow(Math.max(0, 1 - x), 2);
    const target = hi < 0 ? reduce : boost;
    const amt = Math.abs(hi) * (t * t);
    x = x + (target - x) * amt;
  }

  return clampU16(x * 65535);
}

// ── Levels (black point / white point / midtone gamma) ───────────────────

function applyLevels(
  src: Uint16Array,
  channels: 3 | 4,
  blackPoint: number,
  whitePoint: number,
  midtone: number,
  blackOut: number,
  whiteOut: number,
): Uint16Array {
  // Convert 0-255 range to 0-1 normalized
  const bp = Math.max(0, Math.min(1, blackPoint / 255));
  const wp = Math.max(bp + 0.001, Math.min(1, whitePoint / 255));
  const gamma = Math.max(0.01, Math.min(10, midtone));
  const bo = Math.max(0, Math.min(1, blackOut));
  const wo = Math.max(bo + 0.0001, Math.min(1, whiteOut));

  const lut = new Uint16Array(65536);
  for (let i = 0; i < 65536; i += 1) {
    const x = i / 65535;
    // Remap to [blackPoint, whitePoint] range
    const remapped = Math.max(0, Math.min(1, (x - bp) / (wp - bp)));
    // Apply gamma
    const y = Math.pow(remapped, 1 / gamma);
    const yOut = bo + y * (wo - bo);
    lut[i] = clampU16(yOut * 65535);
  }

  const out = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i += channels) {
    out[i] = lut[src[i]];
    out[i + 1] = lut[src[i + 1]];
    out[i + 2] = lut[src[i + 2]];
    if (channels === 4) out[i + 3] = src[i + 3];
  }
  return out;
}

// ── Saturation ─────────────────────────────────────────────────────────

function applySaturation(
  src: Uint16Array,
  channels: 3 | 4,
  amount: number,
): Uint16Array {
  // amount: -100 (full desat) to +100 (2x sat), 0 = neutral
  const factor = 1 + amount / 100;
  const out = new Uint16Array(src.length);

  for (let i = 0; i < src.length; i += channels) {
    const r = src[i] / 65535;
    const g = src[i + 1] / 65535;
    const b = src[i + 2] / 65535;

    // BT.709 luminance (matches GPU shader)
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

    out[i] = clampU16((lum + (r - lum) * factor) * 65535);
    out[i + 1] = clampU16((lum + (g - lum) * factor) * 65535);
    out[i + 2] = clampU16((lum + (b - lum) * factor) * 65535);
    if (channels === 4) out[i + 3] = src[i + 3];
  }
  return out;
}

// ── HSL per-channel ────────────────────────────────────────────────────

// 8 hue bands: red, orange, yellow, green, aqua, blue, purple, magenta
const HSL_HUE_CENTERS = [0, 30, 60, 120, 180, 240, 280, 320]; // degrees
const HSL_HUE_WIDTH = 30; // degrees on each side of center

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = 0;
  if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (mx === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l, l, l];
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)];
}

function hueWeight(hueDeg: number, centerDeg: number): number {
  let diff = Math.abs(hueDeg - centerDeg);
  if (diff > 180) diff = 360 - diff;
  if (diff >= HSL_HUE_WIDTH) return 0;
  return 1 - diff / HSL_HUE_WIDTH;
}

function applyHsl(
  src: Uint16Array,
  channels: 3 | 4,
  hslChannels: Array<{ hue_shift?: number; saturation?: number; lightness?: number }>,
): Uint16Array {
  const out = new Uint16Array(src.length);

  for (let i = 0; i < src.length; i += channels) {
    const r = src[i] / 65535;
    const g = src[i + 1] / 65535;
    const b = src[i + 2] / 65535;

    let [h, s, l] = rgbToHsl(r, g, b);
    const hueDeg = h * 360;

    let hShift = 0;
    let sShift = 0;
    let lShift = 0;

    for (let ch = 0; ch < Math.min(hslChannels.length, 8); ch += 1) {
      const w = hueWeight(hueDeg, HSL_HUE_CENTERS[ch]);
      if (w <= 0) continue;
      const adj = hslChannels[ch];
      hShift += w * (adj.hue_shift ?? 0) / 360;
      sShift += w * (adj.saturation ?? 0) / 100;
      lShift += w * (adj.lightness ?? 0) / 100;
    }

    h = ((h + hShift) % 1 + 1) % 1;
    s = Math.max(0, Math.min(1, s + sShift));
    l = Math.max(0, Math.min(1, l + lShift));

    const [rr, gg, bb] = hslToRgb(h, s, l);
    out[i] = clampU16(rr * 65535);
    out[i + 1] = clampU16(gg * 65535);
    out[i + 2] = clampU16(bb * 65535);
    if (channels === 4) out[i + 3] = src[i + 3];
  }
  return out;
}

// ── Sharpen (unsharp mask) ─────────────────────────────────────────────

function applySharpen(
  pixels: Uint16Array,
  width: number,
  height: number,
  channels: 3 | 4,
  amount: number,
  radius: number,
): Uint16Array {
  // amount: 0-200 (percentage), radius: 0.1-5 (pixels)
  const strength = Math.max(0, Math.min(2, amount / 100));
  const rad = Math.max(1, Math.min(5, Math.ceil(radius)));

  // Build 1D Gaussian kernel
  const sigma = radius / 2;
  const kSize = rad * 2 + 1;
  const kernel = new Float32Array(kSize);
  let kSum = 0;
  for (let k = -rad; k <= rad; k += 1) {
    const w = Math.exp(-(k * k) / (2 * sigma * sigma));
    kernel[k + rad] = w;
    kSum += w;
  }
  for (let k = 0; k < kSize; k += 1) kernel[k] /= kSum;

  // Separable blur: horizontal pass
  const tmp = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let rr = 0, gg = 0, bb = 0;
      for (let k = -rad; k <= rad; k += 1) {
        const sx = Math.max(0, Math.min(width - 1, x + k));
        const idx = (y * width + sx) * channels;
        const w = kernel[k + rad];
        rr += pixels[idx] * w;
        gg += pixels[idx + 1] * w;
        bb += pixels[idx + 2] * w;
      }
      const tidx = (y * width + x) * 3;
      tmp[tidx] = rr;
      tmp[tidx + 1] = gg;
      tmp[tidx + 2] = bb;
    }
  }

  // Vertical pass
  const blurred = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let rr = 0, gg = 0, bb = 0;
      for (let k = -rad; k <= rad; k += 1) {
        const sy = Math.max(0, Math.min(height - 1, y + k));
        const tidx = (sy * width + x) * 3;
        const w = kernel[k + rad];
        rr += tmp[tidx] * w;
        gg += tmp[tidx + 1] * w;
        bb += tmp[tidx + 2] * w;
      }
      const bidx = (y * width + x) * 3;
      blurred[bidx] = rr;
      blurred[bidx + 1] = gg;
      blurred[bidx + 2] = bb;
    }
  }

  // Unsharp mask: output = original + strength * (original - blurred)
  const out = new Uint16Array(pixels.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * channels;
      const bidx = (y * width + x) * 3;
      out[idx] = clampU16(pixels[idx] + strength * (pixels[idx] - blurred[bidx]));
      out[idx + 1] = clampU16(pixels[idx + 1] + strength * (pixels[idx + 1] - blurred[bidx + 1]));
      out[idx + 2] = clampU16(pixels[idx + 2] + strength * (pixels[idx + 2] - blurred[bidx + 2]));
      if (channels === 4) out[idx + 3] = pixels[idx + 3];
    }
  }
  return out;
}

// ── Clarity (large-radius unsharp mask on luminance) ───────────────────

function applyClarity(
  pixels: Uint16Array,
  width: number,
  height: number,
  channels: 3 | 4,
  amount: number,
): Uint16Array {
  // Clarity = unsharp mask at large radius (8px), applied to luminance only
  // amount: -100 to +100
  const strength = amount / 100;
  const rad = 8;
  const sigma = 4;

  // Build kernel
  const kSize = rad * 2 + 1;
  const kernel = new Float32Array(kSize);
  let kSum = 0;
  for (let k = -rad; k <= rad; k += 1) {
    const w = Math.exp(-(k * k) / (2 * sigma * sigma));
    kernel[k + rad] = w;
    kSum += w;
  }
  for (let k = 0; k < kSize; k += 1) kernel[k] /= kSum;

  // Compute luminance channel
  const lum = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * channels;
      lum[y * width + x] = (0.2126 * pixels[idx] + 0.7152 * pixels[idx + 1] + 0.0722 * pixels[idx + 2]) / 65535;
    }
  }

  // Separable blur on luminance
  const tmpLum = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let v = 0;
      for (let k = -rad; k <= rad; k += 1) {
        const sx = Math.max(0, Math.min(width - 1, x + k));
        v += lum[y * width + sx] * kernel[k + rad];
      }
      tmpLum[y * width + x] = v;
    }
  }

  const blurredLum = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let v = 0;
      for (let k = -rad; k <= rad; k += 1) {
        const sy = Math.max(0, Math.min(height - 1, y + k));
        v += tmpLum[sy * width + x] * kernel[k + rad];
      }
      blurredLum[y * width + x] = v;
    }
  }

  // Apply: boost/reduce local contrast via luminance difference
  const out = new Uint16Array(pixels.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * channels;
      const li = y * width + x;
      const detail = (lum[li] - blurredLum[li]) * strength * 2;

      out[idx] = clampU16(pixels[idx] + detail * 65535);
      out[idx + 1] = clampU16(pixels[idx + 1] + detail * 65535);
      out[idx + 2] = clampU16(pixels[idx + 2] + detail * 65535);
      if (channels === 4) out[idx + 3] = pixels[idx + 3];
    }
  }
  return out;
}

function cropRectNorm(
  width: number,
  height: number,
  channels: 3 | 4,
  pixels: Uint16Array,
  rect: { x: number; y: number; w: number; h: number },
): { width: number; height: number; channels: 3 | 4; pixels: Uint16Array } {
  const { x0, y0, cw: w, ch: h } = rectNormToPixels(width, height, rect);
  const out = new Uint16Array(w * h * channels);

  for (let y = 0; y < h; y += 1) {
    const srcY = y0 + y;
    const srcBase = (srcY * width + x0) * channels;
    const dstBase = (y * w) * channels;
    out.set(pixels.subarray(srcBase, srcBase + w * channels), dstBase);
  }

  return { width: w, height: h, channels, pixels: out };
}

function flipHorizontal(
  width: number,
  height: number,
  channels: 3 | 4,
  pixels: Uint16Array,
): Uint16Array {
  const out = new Uint16Array(pixels.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const srcX = width - 1 - x;
      const src = (y * width + srcX) * channels;
      const dst = (y * width + x) * channels;
      for (let c = 0; c < channels; c += 1) out[dst + c] = pixels[src + c];
    }
  }
  return out;
}

function flipVertical(
  width: number,
  height: number,
  channels: 3 | 4,
  pixels: Uint16Array,
): Uint16Array {
  const out = new Uint16Array(pixels.length);
  for (let y = 0; y < height; y += 1) {
    const srcY = height - 1 - y;
    for (let x = 0; x < width; x += 1) {
      const src = (srcY * width + x) * channels;
      const dst = (y * width + x) * channels;
      for (let c = 0; c < channels; c += 1) out[dst + c] = pixels[src + c];
    }
  }
  return out;
}

function rotateImage(
  width: number,
  height: number,
  channels: 3 | 4,
  pixels: Uint16Array,
  deg: 0 | 90 | 180 | 270,
): { width: number; height: number; channels: 3 | 4; pixels: Uint16Array } {
  if (deg === 0) return { width, height, channels, pixels };

  if (deg === 180) {
    const out = new Uint16Array(pixels.length);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const src = (y * width + x) * channels;
        const dx = width - 1 - x;
        const dy = height - 1 - y;
        const dst = (dy * width + dx) * channels;
        for (let c = 0; c < channels; c += 1) out[dst + c] = pixels[src + c];
      }
    }
    return { width, height, channels, pixels: out };
  }

  const outW = height;
  const outH = width;
  const out = new Uint16Array(outW * outH * channels);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const src = (y * width + x) * channels;
      let dx = 0;
      let dy = 0;

      if (deg === 90) {
        dx = height - 1 - y;
        dy = x;
      } else {
        // 270
        dx = y;
        dy = width - 1 - x;
      }

      const dst = (dy * outW + dx) * channels;
      for (let c = 0; c < channels; c += 1) out[dst + c] = pixels[src + c];
    }
  }

  return { width: outW, height: outH, channels, pixels: out };
}

function snapRotateDeg(v: number | undefined): 0 | 90 | 180 | 270 {
  const deg = Number.isFinite(v) ? Number(v) : 0;
  const snap = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  if (snap === 90) return 90;
  if (snap === 180) return 180;
  if (snap === 270) return 270;
  return 0;
}

function resolveWbMultipliers(
  wb: RecipeWb | undefined,
  metadata?: RecipeExecutorMetadata,
): { mR: number; mG: number; mB: number } {
  const mode = wb?.mode ?? 'as_shot';

  if (mode === 'multipliers' && Array.isArray(wb?.multipliers)) {
    return {
      mR: Number.isFinite(wb.multipliers[0]) ? Number(wb.multipliers[0]) : 1,
      mG: Number.isFinite(wb.multipliers[1]) ? Number(wb.multipliers[1]) : 1,
      mB: Number.isFinite(wb.multipliers[2]) ? Number(wb.multipliers[2]) : 1,
    };
  }

  if (mode === 'temp_tint') {
    return tempTintToMultipliers(
      Number.isFinite(wb?.temp_k) ? Number(wb?.temp_k) : 5500,
      Number.isFinite(wb?.tint) ? Number(wb?.tint) : 0,
    );
  }

  const asShot = metadata?.as_shot_wb;
  if (asShot) {
    const mR = Number(asShot.mR);
    const mG = Number(asShot.mG);
    const mB = Number(asShot.mB);
    if (Number.isFinite(mR) && mR > 0 && Number.isFinite(mG) && mG > 0 && Number.isFinite(mB) && mB > 0) {
      return { mR, mG, mB };
    }
  }

  // Missing or invalid as-shot metadata falls back to neutral multipliers.
  return { mR: 1.0, mG: 1.0, mB: 1.0 };
}

function applyToneAndCurve(
  src: Uint16Array,
  channels: 3 | 4,
  gains: { r: number; g: number; b: number },
  exposureGamma: number,
  highlights: number,
  shadows: number,
  contrast: number,
  curveLuts: PerChannelCurveLuts,
): Uint16Array {
  const out = new Uint16Array(src.length);
  const lutR = curveLuts.r ?? curveLuts.master;
  const lutG = curveLuts.g ?? curveLuts.master;
  const lutB = curveLuts.b ?? curveLuts.master;

  for (let i = 0; i < src.length; i += channels) {
    let rr = mulU16(src[i], gains.r);
    let gg = mulU16(src[i + 1], gains.g);
    let bb = mulU16(src[i + 2], gains.b);

    rr = applyExposureGamma(rr, exposureGamma);
    gg = applyExposureGamma(gg, exposureGamma);
    bb = applyExposureGamma(bb, exposureGamma);

    rr = applyHighlightsShadows(rr, highlights, shadows);
    gg = applyHighlightsShadows(gg, highlights, shadows);
    bb = applyHighlightsShadows(bb, highlights, shadows);

    rr = applyContrastMid(rr, contrast);
    gg = applyContrastMid(gg, contrast);
    bb = applyContrastMid(bb, contrast);

    out[i] = lutR[rr];
    out[i + 1] = lutG[gg];
    out[i + 2] = lutB[bb];

    if (channels === 4) {
      out[i + 3] = src[i + 3];
    }
  }

  return out;
}

export async function applyRecipeToLinear16(
  linear: RawLinear16Image,
  recipeObj: unknown,
  metadata?: RecipeExecutorMetadata,
): Promise<Working16Image> {
  assertImageShape(linear);

  const recipe = (recipeObj ?? {}) as RecipeLike;
  const wb = recipe.ops?.wb;
  const tone = recipe.ops?.tone;
  const transform = recipe.ops?.transform;

  let width = linear.width;
  let height = linear.height;
  const channels = linear.channels;
  let pixels = linear.pixels;

  // Crop first to reduce work.
  const cropMode = transform?.crop?.mode ?? 'none';
  if (cropMode === 'rect_norm' && transform?.crop?.rect_norm) {
    const cropped = cropRectNorm(width, height, channels, pixels, transform.crop.rect_norm);
    width = cropped.width;
    height = cropped.height;
    pixels = cropped.pixels;
  }

  // Deterministic geometric ops: snap to nearest 90-degree rotation.
  const rotateDeg = snapRotateDeg(transform?.rotate_deg);
  if (rotateDeg !== 0) {
    const rotated = rotateImage(width, height, channels, pixels, rotateDeg);
    width = rotated.width;
    height = rotated.height;
    pixels = rotated.pixels;
  }

  if (transform?.flip_x) {
    pixels = flipHorizontal(width, height, channels, pixels);
  }
  if (transform?.flip_y) {
    pixels = flipVertical(width, height, channels, pixels);
  }

  const wbMetadata = metadata ?? (linear.metadata ? { as_shot_wb: linear.metadata.as_shot_wb } : undefined);
  const wbMul = resolveWbMultipliers(wb, wbMetadata);
  const exposureEv = Number.isFinite(tone?.exposure_ev) ? Number(tone?.exposure_ev) : 0;
  const exposureGamma = Number.isFinite(tone?.exposure_gamma) ? Number(tone?.exposure_gamma) : 1;
  const exposureGain = Math.pow(2, exposureEv);

  const highlights = Number.isFinite(tone?.highlights) ? Number(tone?.highlights) : 0;
  const shadows = Number.isFinite(tone?.shadows) ? Number(tone?.shadows) : 0;
  const contrast = Number.isFinite(tone?.contrast) ? Number(tone?.contrast) : 0;

  const curve = tone?.curve ?? { mode: 'linear', points: null };
  const curveLuts = buildPerChannelLuts({
    mode: curve.mode ?? 'linear',
    points: curve.points?.map(([x, y]) => ({ x, y })) ?? null,
    r_points: curve.r_points?.map(([x, y]) => ({ x, y })) ?? null,
    g_points: curve.g_points?.map(([x, y]) => ({ x, y })) ?? null,
    b_points: curve.b_points?.map(([x, y]) => ({ x, y })) ?? null,
    version: curve.version,
  });

  pixels = applyToneAndCurve(
    pixels,
    channels,
    {
      r: wbMul.mR * exposureGain,
      g: wbMul.mG * exposureGain,
      b: wbMul.mB * exposureGain,
    },
    exposureGamma,
    highlights,
    shadows,
    contrast,
    curveLuts,
  );

  // ── Levels (black point / white point / midtone gamma) ──────────────
  const levelsOp = recipe.ops?.levels;
  if (levelsOp) {
    const bp = Number.isFinite(levelsOp.black_point) ? Number(levelsOp.black_point) : 0;
    const wp = Number.isFinite(levelsOp.white_point) ? Number(levelsOp.white_point) : 255;
    const mt = Number.isFinite(levelsOp.midtone) ? Number(levelsOp.midtone) : 1;
    const boRaw = Number.isFinite(levelsOp.black_out) ? Number(levelsOp.black_out) : 0;
    const woRaw = Number.isFinite(levelsOp.white_out) ? Number(levelsOp.white_out) : 1;
    const bo = boRaw > 1 ? boRaw / 255 : boRaw;
    const wo = woRaw > 1 ? woRaw / 255 : woRaw;
    if (bp !== 0 || wp !== 255 || mt !== 1 || bo !== 0 || wo !== 1) {
      pixels = applyLevels(pixels, channels, bp, wp, mt, bo, wo);
    }
  }

  // ── Saturation ──────────────────────────────────────────────────────
  const satOp = recipe.ops?.saturation;
  if (satOp) {
    const satAmount = Number.isFinite(satOp.amount) ? Number(satOp.amount) : 0;
    if (satAmount !== 0) {
      pixels = applySaturation(pixels, channels, satAmount);
    }
  }

  // ── HSL per-channel ─────────────────────────────────────────────────
  const hslOp = recipe.ops?.hsl;
  if (hslOp && Array.isArray(hslOp.channels) && hslOp.channels.length > 0) {
    const hasAdjustment = hslOp.channels.some((ch) =>
      (ch.hue_shift ?? 0) !== 0 || (ch.saturation ?? 0) !== 0 || (ch.lightness ?? 0) !== 0
    );
    if (hasAdjustment) {
      pixels = applyHsl(pixels, channels, hslOp.channels);
    }
  }

  // ── Clarity (before sharpen — larger radius, luminance-only) ────────
  const clarityOp = recipe.ops?.clarity;
  if (clarityOp) {
    const clarityAmount = Number.isFinite(clarityOp.amount) ? Number(clarityOp.amount) : 0;
    if (clarityAmount !== 0) {
      pixels = applyClarity(pixels, width, height, channels, clarityAmount);
    }
  }

  // ── Sharpen (detail-level USM) ──────────────────────────────────────
  const sharpenOp = recipe.ops?.sharpen;
  if (sharpenOp) {
    const sharpAmount = Number.isFinite(sharpenOp.amount) ? Number(sharpenOp.amount) : 0;
    const sharpRadius = Number.isFinite(sharpenOp.radius) ? Number(sharpenOp.radius) : 1;
    if (sharpAmount > 0) {
      pixels = applySharpen(pixels, width, height, channels, sharpAmount, sharpRadius);
    }
  }

  return { width, height, channels, pixels };
}
