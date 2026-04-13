/**
 * PTT Coupling Family — α_D, α_EM, α_Q
 *
 * Three coupling functions describing how the digital/metric, electromagnetic,
 * and quantum layers couple as a function of energy scale λ (in eV).
 */

// ── α_D: digital/metric-layer coupling (frozen power-law) ──────────────────

/**
 * Alpha_D(lambda_eV) — digital/metric-layer coupling.
 * Frozen (no running): alpha_D = (1/26) * (lambda_eV / 0.025)^0.03159
 */
export function alphaDMetric(lambdaEV: number): number {
  return (1 / 26) * Math.pow(lambdaEV / 0.025, 0.03159);
}

// ── Piecewise log-linear interpolation helper ───────────────────────────────

/**
 * Piecewise log-linear interpolation over anchor points.
 * Each anchor is [lambda_eV, alpha]. Anchors must be sorted ascending by lambda.
 * Returns last anchor value if lambda exceeds all anchors.
 */
function piecewiseLogLinear(
  lambdaEV: number,
  anchors: [number, number][]
): number {
  // Below first anchor: return first value
  if (lambdaEV <= anchors[0][0]) {
    return anchors[0][1];
  }

  // Find enclosing interval
  for (let i = 0; i < anchors.length - 1; i++) {
    const [lam0, a0] = anchors[i];
    const [lam1, a1] = anchors[i + 1];

    if (lambdaEV <= lam1) {
      const t = Math.log(lambdaEV / lam0) / Math.log(lam1 / lam0);
      return Math.exp(Math.log(a0) + t * (Math.log(a1) - Math.log(a0)));
    }
  }

  // Above all anchors: return last anchor value
  return anchors[anchors.length - 1][1];
}

// ── α_EM: electromagnetic coupling ─────────────────────────────────────────

/** Anchor points for α_EM (lambda_eV, alpha_EM) */
const ALPHA_EM_ANCHORS: [number, number][] = [
  [0.025, 1 / 137.036],       // IR / thermal
  [246e9, 0.033],             // 246 GeV (electroweak scale)
  [1e25, 0.04],               // ~1e16 GeV (GUT scale)
  [1.22e28, 1 / 3],           // Planck scale ~1.22e19 GeV
];

/**
 * Alpha_EM(lambda_eV) — electromagnetic coupling.
 * Piecewise log-linear interpolation between anchors.
 */
export function alphaEM(lambdaEV: number): number {
  return piecewiseLogLinear(lambdaEV, ALPHA_EM_ANCHORS);
}

// ── α_Q: quantum coupling ───────────────────────────────────────────────────

/** Anchor points for α_Q (lambda_eV, alpha_Q) — includes QCD transition */
const ALPHA_Q_ANCHORS: [number, number][] = [
  [0.025, 1 / 137.036],       // IR / thermal
  [0.25e9, 0.3],              // 250 MeV (QCD confinement scale)
  [246e9, 0.033],             // 246 GeV (electroweak scale)
  [1e25, 0.04],               // ~1e16 GeV (GUT scale)
  [1.22e28, 1 / 3],           // Planck scale
];

/**
 * Alpha_Q(lambda_eV) — quantum coupling.
 * Piecewise log-linear interpolation including QCD transition.
 */
export function alphaQ(lambdaEV: number): number {
  return piecewiseLogLinear(lambdaEV, ALPHA_Q_ANCHORS);
}
