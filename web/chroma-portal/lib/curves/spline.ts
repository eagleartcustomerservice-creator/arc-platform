/** Monotonic cubic spline interpolation (Fritsch-Carlson) for curve editing */

export interface SplinePoint {
  x: number;
  y: number;
}

/** Generate a 256-entry LUT from control points using monotonic cubic spline */
export function generateSplineLUT(points: SplinePoint[]): Float32Array {
  const sorted = [...points].sort((a, b) => a.x - b.x);
  if (sorted.length < 2) {
    const lut = new Float32Array(256);
    for (let i = 0; i < 256; i++) lut[i] = i / 255;
    return lut;
  }

  const n = sorted.length;
  const xs = sorted.map((p) => p.x);
  const ys = sorted.map((p) => p.y);

  // Compute slopes
  const deltas = new Float64Array(n - 1);
  const ms = new Float64Array(n);

  for (let i = 0; i < n - 1; i++) {
    deltas[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  }

  // Interior points: average of adjacent slopes
  ms[0] = deltas[0];
  ms[n - 1] = deltas[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (deltas[i - 1] * deltas[i] <= 0) {
      ms[i] = 0;
    } else {
      ms[i] = (deltas[i - 1] + deltas[i]) / 2;
    }
  }

  // Fritsch-Carlson monotonicity constraint
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(deltas[i]) < 1e-10) {
      ms[i] = 0;
      ms[i + 1] = 0;
    } else {
      const alpha = ms[i] / deltas[i];
      const beta = ms[i + 1] / deltas[i];
      const sq = alpha * alpha + beta * beta;
      if (sq > 9) {
        const tau = 3 / Math.sqrt(sq);
        ms[i] = tau * alpha * deltas[i];
        ms[i + 1] = tau * beta * deltas[i];
      }
    }
  }

  // Evaluate at 256 points
  const lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    lut[i] = clamp(evaluateSpline(xs, ys, ms, deltas, t), 0, 1);
  }

  return lut;
}

function evaluateSpline(
  xs: number[],
  ys: number[],
  ms: Float64Array,
  deltas: Float64Array,
  t: number,
): number {
  const n = xs.length;

  // Clamp to range
  if (t <= xs[0]) return ys[0];
  if (t >= xs[n - 1]) return ys[n - 1];

  // Find segment
  let seg = 0;
  for (let i = 0; i < n - 1; i++) {
    if (t >= xs[i] && t <= xs[i + 1]) {
      seg = i;
      break;
    }
  }

  const h = xs[seg + 1] - xs[seg];
  const s = (t - xs[seg]) / h;

  // Hermite basis
  const h00 = 2 * s * s * s - 3 * s * s + 1;
  const h10 = s * s * s - 2 * s * s + s;
  const h01 = -2 * s * s * s + 3 * s * s;
  const h11 = s * s * s - s * s;

  return h00 * ys[seg] + h10 * h * ms[seg] + h01 * ys[seg + 1] + h11 * h * ms[seg + 1];
}

/** Generate per-channel LUT (for Master/R/G/B curves) */
export function generatePerChannelLUT(
  masterPoints: SplinePoint[],
  rPoints: SplinePoint[],
  gPoints: SplinePoint[],
  bPoints: SplinePoint[],
): Float32Array {
  const master = generateSplineLUT(masterPoints);
  const rLut = generateSplineLUT(rPoints);
  const gLut = generateSplineLUT(gPoints);
  const bLut = generateSplineLUT(bPoints);

  // RGBA interleaved for texture upload (256 entries)
  const combined = new Float32Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    // Apply master curve first, then per-channel
    const mi = Math.round(master[i] * 255);
    combined[i * 4] = rLut[clamp(mi, 0, 255)];
    combined[i * 4 + 1] = gLut[clamp(mi, 0, 255)];
    combined[i * 4 + 2] = bLut[clamp(mi, 0, 255)];
    combined[i * 4 + 3] = 1;
  }

  return combined;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
