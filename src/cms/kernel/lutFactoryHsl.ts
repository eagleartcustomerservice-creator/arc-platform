/**
 * HSL LUT Factory v1 — bakes a 3D HSL adjustment LUT as RGBA8 2D-packed.
 *
 * Layout: RGBA8 buffer, width = size * size, height = size.
 *   Pixel (x, y) where x = r + g * size, y = b maps to grid point (r, g, b).
 *
 * The LUT maps working sRGB domain → adjusted sRGB domain.
 * Content-addressed by SHA-256 of canonical params JSON + algorithm version.
 *
 * v1 uses hard hue-range selection. Future: smooth cosine falloff,
 * luminance-preserving saturation, linear-light domain.
 */

import crypto from 'node:crypto';

// ── Helpers ─────────────────────────────────────────────────────────────────

function sha256Hex(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex');
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Canonical JSON stringify with sorted keys at all depths.
 * Guarantees identical output for semantically identical objects.
 */
function canonicalJsonStringify(obj: unknown): string {
  if (obj === null || obj === undefined) return 'null';
  if (typeof obj === 'number' || typeof obj === 'boolean') return JSON.stringify(obj);
  if (typeof obj === 'string') return JSON.stringify(obj);
  if (Array.isArray(obj)) return '[' + obj.map(canonicalJsonStringify).join(',') + ']';
  if (typeof obj === 'object') {
    const keys = Object.keys(obj as Record<string, unknown>).sort();
    return '{' + keys.map(k =>
      JSON.stringify(k) + ':' + canonicalJsonStringify((obj as Record<string, unknown>)[k]),
    ).join(',') + '}';
  }
  return JSON.stringify(obj);
}

// ── Color conversion ────────────────────────────────────────────────────────

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, l };
}

function hue2rgb(p: number, q: number, t: number): number {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  h = ((h % 360) + 360) % 360;
  s = clamp01(s);
  l = clamp01(l);
  if (s === 0) return { r: l, g: l, b: l };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hk = h / 360;
  return {
    r: hue2rgb(p, q, hk + 1 / 3),
    g: hue2rgb(p, q, hk),
    b: hue2rgb(p, q, hk - 1 / 3),
  };
}

// ── Hue range targeting ─────────────────────────────────────────────────────

/**
 * Check if hue falls within [h0, h1] with wrap support.
 * e.g. h0=345, h1=15 wraps through 0° and covers 345°–360°–0°–15°.
 */
function hueInRange(h: number, h0: number, h1: number): boolean {
  h = ((h % 360) + 360) % 360;
  h0 = ((h0 % 360) + 360) % 360;
  h1 = ((h1 % 360) + 360) % 360;
  if (h0 <= h1) return h >= h0 && h <= h1;
  return h >= h0 || h <= h1; // wrap case
}

/**
 * v1: hard selection (0 or 1). Future: smooth cosine falloff.
 */
function hueWeight(h: number, h0: number, h1: number): number {
  return hueInRange(h, h0, h1) ? 1 : 0;
}

// ── Types ───────────────────────────────────────────────────────────────────

export interface HslRange {
  name?: string;
  h0: number;  // hue range start (degrees)
  h1: number;  // hue range end (degrees)
  dh: number;  // hue shift (degrees)
  ds: number;  // saturation shift (additive, -1..+1)
  dl: number;  // luminance shift (additive, -1..+1)
}

export interface HslLutParams {
  size?: number;            // LUT cube size (default 33)
  hue_shift_deg?: number;   // global hue shift
  sat_scale?: number;       // global saturation scale (multiplicative, default 1.0)
  lum_scale?: number;       // global luminance scale (multiplicative, default 1.0)
  ranges?: HslRange[];      // per-range adjustments
}

export interface HslLutResult {
  kind: 'hsl_lut_v1';
  size: number;
  width: number;            // size * size (2D-packed width)
  height: number;           // size (2D-packed height)
  paramsHash: string;       // SHA-256 of canonical params + algorithm version
  rgba: Buffer;             // RGBA8 2D-packed buffer (width × height × 4 bytes)
}

// ── LUT bake ────────────────────────────────────────────────────────────────

/**
 * Bake a 3D HSL adjustment LUT as RGBA8 2D-packed.
 *
 * Layout: width = size * size, height = size.
 *   Pixel (r + g * size, b) maps to grid point (r, g, b).
 *
 * Process:
 *   1. Convert grid RGB → HSL
 *   2. Apply global hue shift, sat scale, lum scale
 *   3. Apply per-range adjustments (weighted by hue membership)
 *   4. Convert back to RGB, clamp, pack as RGBA8
 */
export function bakeHslLutRGBA8(params: HslLutParams): HslLutResult {
  const size = Math.max(8, Math.min(65, Math.floor(params.size ?? 33)));
  const hueShift = Number(params.hue_shift_deg ?? 0);
  const satScale = Number(params.sat_scale ?? 1);
  const lumScale = Number(params.lum_scale ?? 1);
  const ranges = Array.isArray(params.ranges) ? params.ranges : [];

  // Hash: canonical params + algo version
  const canonical = canonicalJsonStringify({
    algo: 'hsl_lut_v1',
    size,
    hueShift,
    satScale,
    lumScale,
    ranges,
  });
  const paramsHash = sha256Hex(canonical);

  const width = size * size;
  const height = size;
  const rgba = Buffer.alloc(width * height * 4);

  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const rr = r / (size - 1);
        const gg = g / (size - 1);
        const bb = b / (size - 1);

        const hsl = rgbToHsl(rr, gg, bb);

        // Global adjustments
        let h = hsl.h + hueShift;
        let s = hsl.s * satScale;
        let l = hsl.l * lumScale;

        // Per-range adjustments (weighted)
        for (const rg of ranges) {
          const w = hueWeight(hsl.h, Number(rg.h0), Number(rg.h1));
          if (!w) continue;
          h += Number(rg.dh ?? 0) * w;
          s += Number(rg.ds ?? 0) * w;
          l += Number(rg.dl ?? 0) * w;
        }

        const out = hslToRgb(h, s, l);

        // 2D-packed layout: x = r + g * size, y = b
        const x = r + g * size;
        const y = b;
        const idx = (y * width + x) * 4;

        rgba[idx + 0] = Math.round(clamp01(out.r) * 255);
        rgba[idx + 1] = Math.round(clamp01(out.g) * 255);
        rgba[idx + 2] = Math.round(clamp01(out.b) * 255);
        rgba[idx + 3] = 255;
      }
    }
  }

  return { kind: 'hsl_lut_v1', size, width, height, paramsHash, rgba };
}

// ── Object key ──────────────────────────────────────────────────────────────

export function hslLutObjectKey(paramsHash: string, size: number): string {
  return `luts/adjust/hsl_v1/${paramsHash}_${size}.rgba8`;
}

// ── Server-side trilinear sampling of RGBA8 2D-packed LUT ───────────────────

/**
 * Sample a 2D-packed RGBA8 3D LUT via trilinear interpolation.
 *
 * Input: r, g, b in [0, 1].
 * Returns: adjusted [r, g, b] in [0, 1].
 *
 * Layout: pixel (r + g * size, b) = grid point (r, g, b).
 */
export function sampleHslLut3dTrilinear(
  rgba: Buffer,
  size: number,
  r: number,
  g: number,
  b: number,
): [number, number, number] {
  const maxIdx = size - 1;
  const width = size * size;

  const rScaled = r * maxIdx;
  const gScaled = g * maxIdx;
  const bScaled = b * maxIdx;

  const r0 = Math.max(0, Math.min(maxIdx, Math.floor(rScaled)));
  const g0 = Math.max(0, Math.min(maxIdx, Math.floor(gScaled)));
  const b0 = Math.max(0, Math.min(maxIdx, Math.floor(bScaled)));
  const r1 = Math.min(maxIdx, r0 + 1);
  const g1 = Math.min(maxIdx, g0 + 1);
  const b1 = Math.min(maxIdx, b0 + 1);

  const fr = rScaled - r0;
  const fg = gScaled - g0;
  const fb = bScaled - b0;

  // Read a pixel from the 2D-packed layout
  const read = (ri: number, gi: number, bi: number, ch: number): number => {
    const x = ri + gi * size;
    const y = bi;
    return rgba[(y * width + x) * 4 + ch] / 255;
  };

  const result: [number, number, number] = [0, 0, 0];
  for (let ch = 0; ch < 3; ch++) {
    const c000 = read(r0, g0, b0, ch);
    const c100 = read(r1, g0, b0, ch);
    const c010 = read(r0, g1, b0, ch);
    const c110 = read(r1, g1, b0, ch);
    const c001 = read(r0, g0, b1, ch);
    const c101 = read(r1, g0, b1, ch);
    const c011 = read(r0, g1, b1, ch);
    const c111 = read(r1, g1, b1, ch);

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
 * Apply a 2D-packed RGBA8 HSL LUT to a 16-bit RGB buffer in place.
 */
export function applyHslLutToRgb16(
  data: Buffer | Uint16Array,
  width: number,
  height: number,
  rgba: Buffer,
  lutSize: number,
): void {
  const buf = data instanceof Uint16Array
    ? data
    : new Uint16Array(data.buffer, data.byteOffset, data.byteLength / 2);
  const totalPixels = width * height;
  const scale = 1.0 / 65535;

  for (let i = 0; i < totalPixels; i++) {
    const off = i * 3;
    const r = buf[off] * scale;
    const g = buf[off + 1] * scale;
    const b = buf[off + 2] * scale;

    const [outR, outG, outB] = sampleHslLut3dTrilinear(rgba, lutSize, r, g, b);

    buf[off] = Math.max(0, Math.min(65535, Math.round(outR * 65535)));
    buf[off + 1] = Math.max(0, Math.min(65535, Math.round(outG * 65535)));
    buf[off + 2] = Math.max(0, Math.min(65535, Math.round(outB * 65535)));
  }
}

// ── RGBA8 → Float32 3D texture conversion (for GPU upload) ─────────────────

/**
 * Convert RGBA8 2D-packed buffer to Float32Array for 3D texture upload.
 * Output: RGBA32F, size³ × 4 floats, ordered [b][g][r] (OpenGL 3D texture order).
 */
export function rgba8ToFloat32Lut3d(rgba: Buffer, size: number): Float32Array {
  const total = size * size * size * 4;
  const data = new Float32Array(total);
  const width = size * size;
  let idx = 0;

  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const x = r + g * size;
        const y = b;
        const srcIdx = (y * width + x) * 4;
        data[idx++] = rgba[srcIdx + 0] / 255;
        data[idx++] = rgba[srcIdx + 1] / 255;
        data[idx++] = rgba[srcIdx + 2] / 255;
        data[idx++] = rgba[srcIdx + 3] / 255;
      }
    }
  }

  return data;
}

// ── Re-export canonical hash for external use ───────────────────────────────

export { canonicalJsonStringify };
