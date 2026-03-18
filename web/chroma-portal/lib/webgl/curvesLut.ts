/**
 * Client-side curves LUT builder — exact same math as the server kernel.
 *
 * This is a browser-safe copy of the PCHIP/linear LUT builder from
 * src/cms/kernel/curvesLutPchip.ts, without any Node dependencies.
 *
 * Both runtimes use identical normalization and interpolation logic
 * to guarantee parity between GPU preview and server proof.
 */

export type CurvePoint = { x: number; y: number };

const U16_MAX = 65535;

function clamp01(v: number): number {
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

export function normalizePoints(points: CurvePoint[]): CurvePoint[] {
  const p = (points ?? [])
    .map((pt) => ({ x: clamp01(Number(pt.x)), y: clamp01(Number(pt.y)) }))
    .filter((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y))
    .sort((a, b) => a.x - b.x);

  if (p.length === 0) return [{ x: 0, y: 0 }, { x: 1, y: 1 }];

  if (p[0].x !== 0) p.unshift({ x: 0, y: p[0].y });
  const last = p[p.length - 1];
  if (last.x !== 1) p.push({ x: 1, y: last.y });

  for (let i = 1; i < p.length; i++) {
    if (p[i].y < p[i - 1].y) p[i].y = p[i - 1].y;
  }

  const out: CurvePoint[] = [];
  for (const pt of p) {
    const prev = out[out.length - 1];
    if (prev && pt.x === prev.x) prev.y = pt.y;
    else out.push({ ...pt });
  }
  return out;
}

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

  for (let i = 1; i < n - 1; i++) {
    const d0 = delta[i - 1], d1 = delta[i];
    if (d0 === 0 || d1 === 0 || (d0 > 0) !== (d1 > 0)) {
      d[i] = 0;
    } else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      d[i] = (w1 + w2) / (w1 / d0 + w2 / d1);
    }
  }

  {
    const h0 = h[0], h1 = h[1], del0 = delta[0], del1 = delta[1];
    let t = ((2 * h0 + h1) * del0 - h0 * del1) / (h0 + h1);
    if ((t > 0) !== (del0 > 0)) t = 0;
    else if (Math.abs(t) > 3 * Math.abs(del0)) t = 3 * del0;
    d[0] = t;
  }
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

function hermite(y0: number, y1: number, m0: number, m1: number, h: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0
       + (t3 - 2 * t2 + t) * (h * m0)
       + (-2 * t3 + 3 * t2) * y1
       + (t3 - t2) * (h * m1);
}

export function buildCurveLut16Pchip(points: CurvePoint[]): Uint16Array {
  const pts = normalizePoints(points);
  const n = pts.length;
  if (n < 3) return buildCurveLut16Linear(pts);

  const x = new Array<number>(n);
  const y = new Array<number>(n);
  for (let i = 0; i < n; i++) { x[i] = pts[i].x; y[i] = pts[i].y; }

  for (let i = 1; i < n; i++) {
    if (x[i] <= x[i - 1]) return buildCurveLut16Linear(pts);
  }

  const d = pchipTangents(x, y);
  const lut = new Uint16Array(65536);
  let seg = 0;
  for (let i = 0; i < 65536; i++) {
    const xi = i / U16_MAX;
    while (seg < n - 2 && xi > x[seg + 1]) seg++;
    const h = x[seg + 1] - x[seg];
    let yi: number;
    if (h <= 0) { yi = y[seg + 1]; }
    else {
      const t = (xi - x[seg]) / h;
      yi = hermite(y[seg], y[seg + 1], d[seg], d[seg + 1], h, t);
    }
    lut[i] = Math.round(clamp01(yi) * U16_MAX);
  }
  return lut;
}

export function buildCurveLut16Linear(points: CurvePoint[]): Uint16Array {
  const pts = normalizePoints(points);
  const lut = new Uint16Array(65536);
  let seg = 0;
  for (let i = 0; i < 65536; i++) {
    const xi = i / U16_MAX;
    while (seg < pts.length - 2 && xi > pts[seg + 1].x) seg++;
    const p0 = pts[seg], p1 = pts[seg + 1];
    const dx = p1.x - p0.x;
    let yi: number;
    if (dx <= 1e-9) yi = p1.y;
    else {
      const t = (xi - p0.x) / dx;
      yi = p0.y + t * (p1.y - p0.y);
    }
    lut[i] = Math.round(clamp01(yi) * U16_MAX);
  }
  return lut;
}

export function buildIdentityLut16(): Uint16Array {
  const lut = new Uint16Array(65536);
  for (let i = 0; i < 65536; i++) lut[i] = i;
  return lut;
}
