/**
 * CIEDE2000 color-difference and related metrics.
 *
 * Full implementation per ISO/CIE 11664-6:2014 (Sharma, Wu, Dalal 2005).
 * Pure math — zero runtime dependencies.
 */

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/**
 * CIEDE2000 ΔE between two CIELAB colors.
 *
 * Reference: "The CIEDE2000 Color-Difference Formula: Implementation Notes,
 * Supplementary Test Data, and Mathematical Observations"
 * — Sharma, Wu, Dalal (2005).
 */
export function ciede2000(
  L1: number, a1: number, b1: number,
  L2: number, a2: number, b2: number,
  kL = 1, kC = 1, kH = 1,
): number {
  // Step 1: compute Cab', h'
  const C1ab = Math.sqrt(a1 * a1 + b1 * b1);
  const C2ab = Math.sqrt(a2 * a2 + b2 * b2);
  const CabMean = (C1ab + C2ab) / 2;

  const CabMean7 = CabMean ** 7;
  const G = 0.5 * (1 - Math.sqrt(CabMean7 / (CabMean7 + 6103515625))); // 25^7

  const a1p = a1 * (1 + G);
  const a2p = a2 * (1 + G);

  const C1p = Math.sqrt(a1p * a1p + b1 * b1);
  const C2p = Math.sqrt(a2p * a2p + b2 * b2);

  let h1p = Math.atan2(b1, a1p) * DEG;
  if (h1p < 0) h1p += 360;
  let h2p = Math.atan2(b2, a2p) * DEG;
  if (h2p < 0) h2p += 360;

  // Step 2: compute ΔL', ΔC', ΔH'
  const dLp = L2 - L1;
  const dCp = C2p - C1p;

  let dhp: number;
  if (C1p * C2p === 0) {
    dhp = 0;
  } else if (Math.abs(h2p - h1p) <= 180) {
    dhp = h2p - h1p;
  } else if (h2p - h1p > 180) {
    dhp = h2p - h1p - 360;
  } else {
    dhp = h2p - h1p + 360;
  }

  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * RAD);

  // Step 3: compute CIEDE2000
  const Lpm = (L1 + L2) / 2;
  const Cpm = (C1p + C2p) / 2;

  let Hpm: number;
  if (C1p * C2p === 0) {
    Hpm = h1p + h2p;
  } else if (Math.abs(h1p - h2p) <= 180) {
    Hpm = (h1p + h2p) / 2;
  } else if (h1p + h2p < 360) {
    Hpm = (h1p + h2p + 360) / 2;
  } else {
    Hpm = (h1p + h2p - 360) / 2;
  }

  const T =
    1 -
    0.17 * Math.cos((Hpm - 30) * RAD) +
    0.24 * Math.cos(2 * Hpm * RAD) +
    0.32 * Math.cos((3 * Hpm + 6) * RAD) -
    0.20 * Math.cos((4 * Hpm - 63) * RAD);

  const Lpm50sq = (Lpm - 50) * (Lpm - 50);
  const SL = 1 + 0.015 * Lpm50sq / Math.sqrt(20 + Lpm50sq);
  const SC = 1 + 0.045 * Cpm;
  const SH = 1 + 0.015 * Cpm * T;

  const Cpm7 = Cpm ** 7;
  const RC = 2 * Math.sqrt(Cpm7 / (Cpm7 + 6103515625));

  const dTheta = 30 * Math.exp(-(((Hpm - 275) / 25) ** 2));
  const RT = -Math.sin(2 * dTheta * RAD) * RC;

  const LpTerm = dLp / (kL * SL);
  const CpTerm = dCp / (kC * SC);
  const HpTerm = dHp / (kH * SH);

  return Math.sqrt(
    LpTerm * LpTerm +
    CpTerm * CpTerm +
    HpTerm * HpTerm +
    RT * CpTerm * HpTerm,
  );
}

/** Chroma distance from neutral axis: sqrt(a² + b²). */
export function neutralityError(a: number, b: number): number {
  return Math.sqrt(a * a + b * b);
}

/** Absolute tone response deviation: |measuredL - referenceL|. */
export function trcDeviation(measuredL: number, referenceL: number): number {
  return Math.abs(measuredL - referenceL);
}

/** Sorted percentile with linear interpolation. */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];

  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const frac = idx - lo;
  return sorted[lo] + frac * (sorted[hi] - sorted[lo]);
}

/** Root mean square error. */
export function rmse(values: number[]): number {
  if (values.length === 0) return 0;
  const sumSq = values.reduce((s, v) => s + v * v, 0);
  return Math.sqrt(sumSq / values.length);
}

export interface MeasurementPatch {
  ref_L: number;
  ref_a: number;
  ref_b: number;
  meas_L: number;
  meas_a: number;
  meas_b: number;
  is_neutral?: boolean;
  is_trc?: boolean;
}

export interface ColorMetrics {
  de00_mean: number;
  de00_p95: number;
  de00_p99: number;
  de00_max: number;
  neutral_mean: number;
  neutral_max: number;
  trc_rmse: number;
  trc_max_deviation: number;
}

/**
 * Compute aggregate color metrics from a set of measurement patches.
 *
 * - ΔE2000 is computed for all patches.
 * - Neutrality error is computed for patches flagged `is_neutral`.
 * - TRC deviation is computed for patches flagged `is_trc`.
 *
 * Returns zeroes for categories with no applicable patches.
 */
export function computeColorMetrics(patches: MeasurementPatch[]): ColorMetrics {
  const de00Values: number[] = [];
  const neutralErrors: number[] = [];
  const trcDeviations: number[] = [];

  for (const p of patches) {
    de00Values.push(ciede2000(p.ref_L, p.ref_a, p.ref_b, p.meas_L, p.meas_a, p.meas_b));

    if (p.is_neutral) {
      neutralErrors.push(neutralityError(p.meas_a, p.meas_b));
    }

    if (p.is_trc) {
      trcDeviations.push(trcDeviation(p.meas_L, p.ref_L));
    }
  }

  return {
    de00_mean: de00Values.length > 0 ? de00Values.reduce((a, b) => a + b, 0) / de00Values.length : 0,
    de00_p95: percentile(de00Values, 95),
    de00_p99: percentile(de00Values, 99),
    de00_max: de00Values.length > 0 ? Math.max(...de00Values) : 0,
    neutral_mean: neutralErrors.length > 0 ? neutralErrors.reduce((a, b) => a + b, 0) / neutralErrors.length : 0,
    neutral_max: neutralErrors.length > 0 ? Math.max(...neutralErrors) : 0,
    trc_rmse: rmse(trcDeviations),
    trc_max_deviation: trcDeviations.length > 0 ? Math.max(...trcDeviations) : 0,
  };
}
