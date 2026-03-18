/**
 * Deterministic per-channel curves LUT builder.
 *
 * Shared semantics between server proof pipeline and GPU preview.
 * Both runtimes use the same normalization and interpolation logic
 * to guarantee parity.
 *
 * Two interpolation modes:
 *   - 'linear'  (v1): piecewise linear — simple, predictable
 *   - 'pchip'   (v2): monotone cubic Hermite (Fritsch–Carlson) — smooth, no overshoot
 *
 * Default is 'pchip' for world-class curves behavior.
 */

export type CurvePoint = { x: number; y: number };

const U16_MAX = 65535;

function clamp01(v: number): number {
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

/**
 * Normalize an array of curve control points:
 *  1. Clamp x,y to [0,1]
 *  2. Sort by x ascending
 *  3. Force x=0 and x=1 endpoints
 *  4. Enforce monotonic non-decreasing y (soft clamp)
 *  5. Collapse duplicate x values (keep last y)
 */
export function normalizePoints(points: CurvePoint[]): CurvePoint[] {
  const p = (points ?? [])
    .map((pt) => ({ x: clamp01(Number(pt.x)), y: clamp01(Number(pt.y)) }))
    .filter((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y))
    .sort((a, b) => a.x - b.x);

  if (p.length === 0) return [{ x: 0, y: 0 }, { x: 1, y: 1 }];

  // Ensure x=0 and x=1 endpoints
  if (p[0].x !== 0) p.unshift({ x: 0, y: p[0].y });
  if (p[p.length - 1].x !== 1) p.push({ x: 1, y: p[p.length - 1].y });

  // Enforce monotonic non-decreasing y
  for (let i = 1; i < p.length; i++) {
    if (p[i].y < p[i - 1].y) p[i].y = p[i - 1].y;
  }

  // Collapse duplicate x by keeping the last y
  const out: CurvePoint[] = [];
  for (const pt of p) {
    const prev = out[out.length - 1];
    if (prev && pt.x === prev.x) {
      prev.y = pt.y;
    } else {
      out.push({ ...pt });
    }
  }
  return out;
}

// ── PCHIP (Fritsch–Carlson monotone cubic Hermite) ──────────────────────────

/**
 * Compute PCHIP tangents using the Fritsch–Carlson method.
 * Guarantees monotone interpolation for monotone data.
 */
function pchipTangents(x: number[], y: number[]): number[] {
  const n = x.length;
  const d = new Array<number>(n).fill(0);

  if (n === 2) {
    const slope = (y[1] - y[0]) / (x[1] - x[0]);
    d[0] = slope;
    d[1] = slope;
    return d;
  }

  const h = new Array<number>(n - 1);
  const delta = new Array<number>(n - 1);

  for (let i = 0; i < n - 1; i++) {
    h[i] = x[i + 1] - x[i];
    delta[i] = h[i] > 0 ? (y[i + 1] - y[i]) / h[i] : 0;
  }

  // Interior tangents: weighted harmonic mean
  for (let i = 1; i < n - 1; i++) {
    const d0 = delta[i - 1];
    const d1 = delta[i];
    if (d0 === 0 || d1 === 0 || (d0 > 0) !== (d1 > 0)) {
      d[i] = 0;
    } else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      d[i] = (w1 + w2) / (w1 / d0 + w2 / d1);
    }
  }

  // Endpoint tangent: left (d[0])
  {
    const h0 = h[0], h1 = h[1];
    const del0 = delta[0], del1 = delta[1];
    let t = ((2 * h0 + h1) * del0 - h0 * del1) / (h0 + h1);
    if ((t > 0) !== (del0 > 0)) t = 0;
    else if (Math.abs(t) > 3 * Math.abs(del0)) t = 3 * del0;
    d[0] = t;
  }

  // Endpoint tangent: right (d[n-1])
  {
    const hn1 = h[n - 2], hn2 = h[n - 3];
    const deln1 = delta[n - 2], deln2 = delta[n - 3];
    let t = ((2 * hn1 + hn2) * deln1 - hn1 * deln2) / (hn1 + hn2);
    if ((t > 0) !== (deln1 > 0)) t = 0;
    else if (Math.abs(t) > 3 * Math.abs(deln1)) t = 3 * deln1;
    d[n - 1] = t;
  }

  return d;
}

/**
 * Evaluate cubic Hermite basis on a segment.
 * t is the normalized parameter [0,1] within the segment of width h.
 */
function hermite(y0: number, y1: number, m0: number, m1: number, h: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0
       + (t3 - 2 * t2 + t) * (h * m0)
       + (-2 * t3 + 3 * t2) * y1
       + (t3 - t2) * (h * m1);
}

/**
 * Generate a 65536-entry 16-bit LUT using PCHIP (monotone cubic Hermite).
 * Smooth, monotone, no overshoot — world-class curves behavior.
 *
 * Falls back to piecewise linear if the input is degenerate (e.g. duplicate x after collapse).
 */
export function buildCurveLut16Pchip(points: CurvePoint[]): Uint16Array {
  const pts = normalizePoints(points);
  const n = pts.length;

  // Need at least 3 points for PCHIP endpoint tangent calculation (accesses h[n-3])
  if (n < 3) return buildCurveLut16Linear(pts);

  const x = new Array<number>(n);
  const y = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    x[i] = pts[i].x;
    y[i] = pts[i].y;
  }

  // Guard: ensure strictly increasing x
  for (let i = 1; i < n; i++) {
    if (x[i] <= x[i - 1]) return buildCurveLut16Linear(pts);
  }

  const d = pchipTangents(x, y);
  const lut = new Uint16Array(65536);

  let seg = 0;
  for (let i = 0; i < 65536; i++) {
    const xi = i / U16_MAX;

    while (seg < n - 2 && xi > x[seg + 1]) seg++;

    const x0 = x[seg], x1 = x[seg + 1];
    const h = x1 - x0;

    let yi: number;
    if (h <= 0) {
      yi = y[seg + 1];
    } else {
      const t = (xi - x0) / h;
      yi = hermite(y[seg], y[seg + 1], d[seg], d[seg + 1], h, t);
    }

    lut[i] = Math.round(clamp01(yi) * U16_MAX);
  }

  return lut;
}

// ── Piecewise Linear (v1 fallback) ──────────────────────────────────────────

/**
 * Generate a 65536-entry 16-bit LUT using piecewise linear interpolation.
 * Simple, predictable, but produces visible "kinks" at control points.
 */
export function buildCurveLut16Linear(points: CurvePoint[]): Uint16Array {
  const pts = normalizePoints(points);
  const lut = new Uint16Array(65536);

  let seg = 0;
  for (let i = 0; i < 65536; i++) {
    const x = i / U16_MAX;

    while (seg < pts.length - 2 && x > pts[seg + 1].x) seg++;

    const p0 = pts[seg];
    const p1 = pts[seg + 1];
    const dx = p1.x - p0.x;

    let y: number;
    if (dx <= 1e-9) {
      y = p1.y;
    } else {
      const t = (x - p0.x) / dx;
      y = p0.y + t * (p1.y - p0.y);
    }

    lut[i] = Math.round(clamp01(y) * U16_MAX);
  }

  return lut;
}

// ── Default: PCHIP is the v2 default ────────────────────────────────────────

/**
 * Build a 65536-entry 16-bit curve LUT.
 * Default interpolation: PCHIP (monotone cubic Hermite).
 *
 * This is the primary export — callers get world-class smooth curves
 * by default, with automatic linear fallback for degenerate inputs.
 */
export const buildCurveLut16 = buildCurveLut16Pchip;

// ── Presets ─────────────────────────────────────────────────────────────────

/**
 * Build an identity LUT (no-op).
 */
export function buildIdentityLut16(): Uint16Array {
  const lut = new Uint16Array(65536);
  for (let i = 0; i < 65536; i++) lut[i] = i;
  return lut;
}

/**
 * Build an S-curve LUT using smoothstep.
 */
export function buildSCurveLut16(): Uint16Array {
  const lut = new Uint16Array(65536);
  for (let i = 0; i < 65536; i++) {
    const x = i / U16_MAX;
    const y = x * x * (3 - 2 * x);
    lut[i] = Math.round(clamp01(y) * U16_MAX);
  }
  return lut;
}

// ── Per-Channel LUT Builder ─────────────────────────────────────────────────

/**
 * Per-channel curves LUT set.
 * When a channel array is null/undefined, the master LUT is used for that channel.
 */
export type PerChannelCurveLuts = {
  master: Uint16Array;
  r: Uint16Array | null;
  g: Uint16Array | null;
  b: Uint16Array | null;
};

export type CurveInterpolation = 'pchip' | 'linear';

/**
 * Build per-channel curve LUTs from a curves params object.
 *
 * Schema:
 *   mode: 'linear' | 's_curve' | 'custom_points' | 'rgb'
 *   points: CurvePoint[]  — master curve
 *   r_points, g_points, b_points: CurvePoint[] — per-channel overrides
 *   channels: { r: CurvePoint[], g: CurvePoint[], b: CurvePoint[] } — alt format
 *
 * interpolation: 'pchip' (default, smooth) | 'linear' (v1 compat)
 */
export function buildPerChannelLuts(params: {
  mode?: string;
  points?: Array<CurvePoint | [number, number]> | null;
  r_points?: Array<CurvePoint | [number, number]> | null;
  g_points?: Array<CurvePoint | [number, number]> | null;
  b_points?: Array<CurvePoint | [number, number]> | null;
  channels?: {
    r?: Array<CurvePoint | [number, number]>;
    g?: Array<CurvePoint | [number, number]>;
    b?: Array<CurvePoint | [number, number]>;
  };
  interpolation?: CurveInterpolation;
  version?: 'v1' | 'v2';
}): PerChannelCurveLuts {
  const mode = String(params.mode ?? 'custom_points');

  // Version routing: v1 → linear, v2 → pchip (overrides interpolation param)
  let build: (pts: CurvePoint[]) => Uint16Array;
  if (params.version === 'v1') {
    build = buildCurveLut16Linear;
  } else if (params.version === 'v2') {
    build = buildCurveLut16Pchip;
  } else {
    build = (params.interpolation ?? 'pchip') === 'linear'
      ? buildCurveLut16Linear
      : buildCurveLut16Pchip;
  }

  // Build master LUT
  let master: Uint16Array;
  if (mode === 'linear') {
    master = buildIdentityLut16();
  } else if (mode === 's_curve') {
    master = buildSCurveLut16();
  } else {
    const masterPts = toPointArray(params.points);
    master = masterPts.length >= 2 ? build(masterPts) : buildIdentityLut16();
  }

  // Per-channel overrides: support both flat (r_points) and nested (channels.r) formats
  const rPts = toPointArray(params.r_points ?? params.channels?.r);
  const gPts = toPointArray(params.g_points ?? params.channels?.g);
  const bPts = toPointArray(params.b_points ?? params.channels?.b);

  return {
    master,
    r: rPts.length >= 2 ? build(rPts) : null,
    g: gPts.length >= 2 ? build(gPts) : null,
    b: bPts.length >= 2 ? build(bPts) : null,
  };
}

/** Convert point input (tuple or object format) to CurvePoint[]. */
function toPointArray(pts: Array<CurvePoint | [number, number]> | null | undefined): CurvePoint[] {
  if (!Array.isArray(pts)) return [];
  return pts.map((p) => {
    if (Array.isArray(p)) return { x: Number(p[0]), y: Number(p[1]) };
    return { x: Number(p.x), y: Number(p.y) };
  });
}
