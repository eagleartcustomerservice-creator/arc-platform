/**
 * PTT Diagnostics — dominanceGap, bridgeLoad, regimeEntropy
 *
 * Scalar diagnostics derived from the normalized channel fractions,
 * useful for monitoring regime transitions and coupling stability.
 */

import type { NormalizedFactors } from './operatingWeights.js';

/**
 * dominanceGap(f) — separation between the two largest channel fractions.
 * f_(1) - f_(2), where subscripts denote rank-order (largest first).
 * High gap → one channel strongly dominates.
 * Low gap → regime is near a transition.
 */
export function dominanceGap(f: NormalizedFactors): number {
  const values = [f.f_Q, f.f_EM, f.f_D, f.f_QD, f.f_ED];
  values.sort((a, b) => b - a); // descending
  return values[0] - values[1];
}

/**
 * bridgeLoad(f) — total weight carried by bridge (cross-coupling) channels.
 * bridgeLoad = f_QD + f_ED
 * High bridge load indicates strong cross-layer coupling.
 */
export function bridgeLoad(f: NormalizedFactors): number {
  return f.f_QD + f.f_ED;
}

/**
 * regimeEntropy(f) — Shannon entropy of the channel distribution.
 * H = -sum(f_i * ln(f_i)), with a 1e-10 floor to avoid -Infinity.
 * Low entropy → concentrated in one regime.
 * High entropy → spread across multiple channels.
 */
export function regimeEntropy(f: NormalizedFactors): number {
  const FLOOR = 1e-10;
  const values = [f.f_Q, f.f_EM, f.f_D, f.f_QD, f.f_ED];
  return -values.reduce((sum, fi) => {
    const x = Math.max(fi, FLOOR);
    return sum + x * Math.log(x);
  }, 0);
}
