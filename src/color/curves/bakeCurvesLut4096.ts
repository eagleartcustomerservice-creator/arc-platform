/**
 * Curves LUT v1 — deterministic 4096-sample PCHIP bake.
 *
 * Format: uint16[4096 * 3] (R, G, B interleaved), little-endian.
 * Code space: [0..65535] linear (same domain as the tonal pipeline stage).
 *
 * Process: master RGB curve → per-channel R/G/B curves (composed).
 * Content-addressed via SHA-256 of the baked bytes.
 *
 * This module is used by:
 *   - Commit flow: bake + store LUT bytes in object storage
 *   - Server proof render: load LUT bytes + apply per-pixel
 *   - Golden vector tests: verify determinism + accuracy
 */

import crypto from 'node:crypto';

const N = 4096;
const U16_MAX = 65535;

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

// ── PCHIP (monotone cubic Hermite) ──────────────────────────────────

function pchipSlopes(xs: number[], ys: number[]): number[] {
  const n = xs.length;
  const h = new Array<number>(n - 1);
  const d = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) {
    h[i] = xs[i + 1] - xs[i];
    d[i] = h[i] > 0 ? (ys[i + 1] - ys[i]) / h[i] : 0;
  }

  const m = new Array<number>(n).fill(0);

  if (n === 2) {
    m[0] = d[0];
    m[1] = d[0];
    return m;
  }

  // Fritsch–Carlson endpoints
  m[0] = d[0];
  m[n - 1] = d[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] === 0 || d[i] === 0 || (d[i - 1] > 0) !== (d[i] > 0)) {
      m[i] = 0;
    } else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }

  return m;
}

function pchipEval(xs: number[], ys: number[], m: number[], x: number): number {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];

  let i = 0;
  while (i < n - 2 && x > xs[i + 1]) i++;

  const h = xs[i + 1] - xs[i];
  if (h <= 0) return ys[i + 1];
  const t = (x - xs[i]) / h;

  const h00 = 2 * t * t * t - 3 * t * t + 1;
  const h10 = t * t * t - 2 * t * t + t;
  const h01 = -2 * t * t * t + 3 * t * t;
  const h11 = t * t * t - t * t;

  return h00 * ys[i] + h10 * h * m[i] + h01 * ys[i + 1] + h11 * h * m[i + 1];
}

// ── Point normalization ─────────────────────────────────────────────

export type CurvePoint = { x: number; y: number };

function normalizePoints(points: CurvePoint[] | undefined | null): CurvePoint[] {
  const pts = (points ?? [])
    .map((p) => ({ x: clamp01(Number(p.x)), y: clamp01(Number(p.y)) }))
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
    .sort((a, b) => a.x - b.x);

  if (pts.length === 0) return [{ x: 0, y: 0 }, { x: 1, y: 1 }];
  if (pts[0].x > 0) pts.unshift({ x: 0, y: pts[0].y });
  if (pts[pts.length - 1].x < 1) pts.push({ x: 1, y: pts[pts.length - 1].y });

  // De-dupe identical x (keep last)
  const out: CurvePoint[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 1e-9) last.y = p.y;
    else out.push(p);
  }
  return out;
}

// ── Precompute curve for fast batch evaluation ──────────────────────

interface PreparedCurve {
  xs: number[];
  ys: number[];
  m: number[];
}

function prepareCurve(points: CurvePoint[] | undefined | null): PreparedCurve {
  const pts = normalizePoints(points);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const m = pchipSlopes(xs, ys);
  return { xs, ys, m };
}

function evalPrepared(c: PreparedCurve, x: number): number {
  return clamp01(pchipEval(c.xs, c.ys, c.m, x));
}

// ── Public API ──────────────────────────────────────────────────────

export interface BakeCurvesLut4096Input {
  /** Master RGB curve (applied to all channels first) */
  rgb?: CurvePoint[];
  /** Per-channel red curve (applied after master) */
  r?: CurvePoint[];
  /** Per-channel green curve (applied after master) */
  g?: CurvePoint[];
  /** Per-channel blue curve (applied after master) */
  b?: CurvePoint[];
}

export interface BakeCurvesLut4096Result {
  /** Raw LUT bytes: uint16[4096 * 3] (R,G,B interleaved), little-endian */
  bytes: Buffer;
  /** SHA-256 hex digest of bytes (content-address key) */
  sha256: string;
  /** Number of samples */
  size: 4096;
  /** Format identifier */
  format: 'u16le_rgb_4096';
}

/**
 * Bake a deterministic 4096-sample curves LUT from control points.
 *
 * Master RGB curve is applied first, then per-channel R/G/B curves.
 * PCHIP interpolation guarantees monotone, smooth results.
 */
export function bakeCurvesLut4096(input: BakeCurvesLut4096Input): BakeCurvesLut4096Result {
  const crgb = prepareCurve(input.rgb);
  const cr = prepareCurve(input.r);
  const cg = prepareCurve(input.g);
  const cb = prepareCurve(input.b);

  const buf = Buffer.allocUnsafe(N * 3 * 2);

  for (let i = 0; i < N; i++) {
    const x = i / (N - 1);

    // Master RGB curve first, then per-channel
    const xm = evalPrepared(crgb, x);
    const yr = evalPrepared(cr, xm);
    const yg = evalPrepared(cg, xm);
    const yb = evalPrepared(cb, xm);

    buf.writeUInt16LE(Math.round(yr * U16_MAX), (i * 3 + 0) * 2);
    buf.writeUInt16LE(Math.round(yg * U16_MAX), (i * 3 + 1) * 2);
    buf.writeUInt16LE(Math.round(yb * U16_MAX), (i * 3 + 2) * 2);
  }

  const sha = sha256Hex(buf);
  return { bytes: buf, sha256: sha, size: N as 4096, format: 'u16le_rgb_4096' };
}

/**
 * Check if the input represents an identity curve (no-op).
 * Returns true when all curves are identity (empty or only endpoints at 0,0 and 1,1).
 */
export function isCurvesIdentity(input: BakeCurvesLut4096Input): boolean {
  const isId = (pts: CurvePoint[] | undefined | null): boolean => {
    if (!pts || pts.length === 0) return true;
    const norm = normalizePoints(pts);
    if (norm.length !== 2) return false;
    return Math.abs(norm[0].x) < 1e-9 && Math.abs(norm[0].y) < 1e-9
      && Math.abs(norm[1].x - 1) < 1e-9 && Math.abs(norm[1].y - 1) < 1e-9;
  };
  return isId(input.rgb) && isId(input.r) && isId(input.g) && isId(input.b);
}

/**
 * Object key for content-addressed storage.
 */
export function curvesLutObjectKey(sha256: string): string {
  return `luts/curves/v1/${sha256}_4096.u16rgb`;
}

/**
 * Apply a baked curves LUT v1 to an RGB16 buffer (server proof render).
 *
 * Uses linear interpolation between LUT samples to match GPU LINEAR sampling.
 * The LUT is uint16[4096 * 3] (R,G,B interleaved), little-endian.
 */
export function applyCurvesLut4096ToRgb16(
  data: Buffer,
  width: number,
  height: number,
  lutBytes: Buffer,
): void {
  const pixelCount = width * height;
  const lutSize = N;

  for (let p = 0; p < pixelCount; p++) {
    const offset = p * 6; // 3 channels × 2 bytes each (uint16)

    for (let ch = 0; ch < 3; ch++) {
      const v = data.readUInt16LE(offset + ch * 2);
      const t = v / U16_MAX; // [0..1]

      // Continuous index into LUT
      const fi = t * (lutSize - 1);
      const i0 = Math.min(lutSize - 2, Math.floor(fi));
      const i1 = i0 + 1;
      const frac = fi - i0;

      // Linear interpolation (matching GPU TEXTURE_2D with LINEAR filter)
      const v0 = lutBytes.readUInt16LE((i0 * 3 + ch) * 2);
      const v1 = lutBytes.readUInt16LE((i1 * 3 + ch) * 2);
      const result = Math.round(v0 + frac * (v1 - v0));

      data.writeUInt16LE(Math.min(U16_MAX, Math.max(0, result)), offset + ch * 2);
    }
  }
}
