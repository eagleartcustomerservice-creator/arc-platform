/**
 * RegimeService — PTT 7-regime classifier and routing state provider.
 *
 * Computes the PTT (Planck Threshold Theory) regime from a given energy scale λ.
 * All math is implemented inline to avoid cross-boundary imports from web/packages/.
 *
 * Math reference:
 *   - α_D(λ) = (1/26)(λ/0.025)^0.03159
 *   - α_EM, α_Q: piecewise log-linear with frozen anchor sets
 *   - W_i: operating channel weights; f_i: normalized fractions
 *   - Ω: 3×3 symmetric control matrix; μ = min eigenvalue (stability)
 *   - R_Θ: threshold readiness functional
 *   - 7 regimes: D < Q < X < C < A < T < T_core (priority ascending)
 */

import { randomUUID } from 'node:crypto';

// ─── Types ────────────────────────────────────────────────────────────────────

export type RegimeClass = 'D' | 'Q' | 'X' | 'C' | 'A' | 'T' | 'T_core';
export type ChannelName = 'Q' | 'EM' | 'D' | 'QD' | 'ED';

export interface RegimeState {
  regime: RegimeClass;
  mu: number;
  delta: number;
  bridgeLoad: number;
  entropy: number;
  readinessScore: number;
  f_Q: number;
  f_EM: number;
  f_D: number;
  f_QD: number;
  f_ED: number;
  routeOrdering: ChannelName[];
  dominanceGap: number;
  planckTrigger: boolean;
  handoffReady: boolean;
  alphaQ: number;
  alphaEM: number;
  alphaD: number;
}

// ─── Coupling family ──────────────────────────────────────────────────────────

/** α_D(λ) — frozen power-law formula. λ in eV. */
function alphaDMetric(lambdaEV: number): number {
  return (1 / 26) * Math.pow(lambdaEV / 0.025, 0.03159);
}

/** Piecewise log-linear interpolation between sorted anchor pairs [λ_eV, α]. */
function piecewiseLogLinear(lambdaEV: number, anchors: [number, number][]): number {
  if (lambdaEV <= anchors[0][0]) return anchors[0][1];
  if (lambdaEV >= anchors[anchors.length - 1][0]) return anchors[anchors.length - 1][1];
  for (let i = 0; i < anchors.length - 1; i++) {
    const [x0, a0] = anchors[i];
    const [x1, a1] = anchors[i + 1];
    if (lambdaEV >= x0 && lambdaEV <= x1) {
      const t = Math.log(lambdaEV / x0) / Math.log(x1 / x0);
      return Math.exp(Math.log(a0) + t * (Math.log(a1) - Math.log(a0)));
    }
  }
  return anchors[anchors.length - 1][1];
}

const EM_ANCHORS: [number, number][] = [
  [0.025, 1 / 137.036],
  [246e9, 0.033],
  [1e25, 0.04],
  [1.22e28, 1 / 3],
];

const Q_ANCHORS: [number, number][] = [
  [0.025, 1 / 137.036],
  [0.25e9, 0.3],
  [246e9, 0.033],
  [1e25, 0.04],
  [1.22e28, 1 / 3],
];

function alphaEM(lambdaEV: number): number {
  return piecewiseLogLinear(lambdaEV, EM_ANCHORS);
}

function alphaQ(lambdaEV: number): number {
  return piecewiseLogLinear(lambdaEV, Q_ANCHORS);
}

// ─── Accessibility law ────────────────────────────────────────────────────────

function rhoD(lambdaEV: number): number {
  const lambdaGeV = lambdaEV / 1e9;
  const rhoBio = Math.exp(-Math.pow(Math.log(lambdaEV / 0.025), 2) / 8);
  const rhoUV = 1 / (1 + 1e12 / Math.max(lambdaGeV, 1e-30));
  return rhoBio + rhoUV - rhoBio * rhoUV;
}

// ─── Operating weights ────────────────────────────────────────────────────────

interface Fractions {
  f_Q: number; f_EM: number; f_D: number; f_QD: number; f_ED: number;
  W_Q: number; W_EM: number; W_D: number; W_QD: number; W_ED: number;
  W_tot: number;
  aQ: number; aEM: number; aD: number; rD: number;
  dominantChannel: ChannelName;
  routeOrdering: ChannelName[];
}

function computeWeights(lambdaEV: number): Fractions {
  const aQ = alphaQ(lambdaEV);
  const aEM = alphaEM(lambdaEV);
  const aD = alphaDMetric(lambdaEV);
  const rD = rhoD(lambdaEV);

  const W_Q = aQ * aQ;
  const W_EM = aEM * aEM;
  const W_D = rD * aD * aD;
  const W_QD = 0.1 * aQ * aD;
  const W_ED = 0.05 * aEM * aD;
  const W_tot = W_Q + W_EM + W_D + W_QD + W_ED;

  if (isNaN(W_tot) || W_tot <= 0) {
    throw new Error(`PTT: degenerate weights (W_tot=${W_tot}) at λ=${lambdaEV} eV`);
  }

  const f_Q = W_Q / W_tot;
  const f_EM = W_EM / W_tot;
  const f_D = W_D / W_tot;
  const f_QD = W_QD / W_tot;
  const f_ED = W_ED / W_tot;

  const channels: [ChannelName, number][] = [
    ['Q', f_Q], ['EM', f_EM], ['D', f_D], ['QD', f_QD], ['ED', f_ED],
  ];
  channels.sort((a, b) => b[1] - a[1]);
  const routeOrdering = channels.map(c => c[0]);
  const dominantChannel = routeOrdering[0];

  return { f_Q, f_EM, f_D, f_QD, f_ED, W_Q, W_EM, W_D, W_QD, W_ED, W_tot, aQ, aEM, aD, rD, dominantChannel, routeOrdering };
}

// ─── Control plane (Ω min eigenvalue) ─────────────────────────────────────────

/**
 * Compute minimum eigenvalue of the 3×3 symmetric Ω matrix:
 *   [[f_Q, 0, f_QD], [0, f_EM, f_ED], [f_QD, f_ED, f_D]]
 * Uses analytical Cardano method for real symmetric 3×3.
 */
function minEigenvalue(f_Q: number, f_EM: number, f_D: number, f_QD: number, f_ED: number): number {
  // Characteristic polynomial: det(Ω - λI) = 0
  // Trace, sum of 2×2 principal minors, determinant
  const tr = f_Q + f_EM + f_D;
  const m2 = f_Q * f_EM + f_Q * f_D + f_EM * f_D - f_QD * f_QD - f_ED * f_ED;
  const det = f_Q * (f_EM * f_D - f_ED * f_ED)
             - 0 /* off-diag [0,1] = 0 */ * 0
             + f_QD * (0 * f_ED - f_EM * f_QD);
  // det corrected for the actual off-diagonal structure:
  // Row expansion along row 0:
  //   f_Q*(f_EM*f_D - f_ED^2) - 0*(0*f_D - f_ED*f_QD) + f_QD*(0*f_ED - f_EM*f_QD)
  const detCorrected = f_Q * (f_EM * f_D - f_ED * f_ED)
                     - f_QD * f_EM * f_QD;

  // Depressed cubic: t^3 + pt + q = 0 where t = λ - tr/3
  const p = m2 - (tr * tr) / 3;
  const q = detCorrected - (tr * m2) / 3 + (2 * tr * tr * tr) / 27;

  const discriminant = -(4 * p * p * p + 27 * q * q);

  if (Math.abs(p) < 1e-14 && Math.abs(q) < 1e-14) {
    // Triple root: all eigenvalues equal tr/3
    return tr / 3;
  }

  if (discriminant >= 0) {
    // Three distinct real roots — use trigonometric method
    const sqrtNegP3 = Math.sqrt(-p * p * p / 27);
    const cosArg = Math.max(-1, Math.min(1, (-q / 2) / sqrtNegP3));
    const theta = Math.acos(cosArg);
    const r = 2 * Math.cbrt(sqrtNegP3);
    const t0 = r * Math.cos(theta / 3);
    const t1 = r * Math.cos((theta + 2 * Math.PI) / 3);
    const t2 = r * Math.cos((theta + 4 * Math.PI) / 3);
    return Math.min(t0, t1, t2) + tr / 3;
  } else {
    // One real root (Cardano)
    const sqrtDisc = Math.sqrt(-discriminant / 108);
    const u = Math.cbrt(-q / 2 + sqrtDisc);
    const v = Math.cbrt(-q / 2 - sqrtDisc);
    return u + v + tr / 3;
  }
}

// ─── Diagnostics ──────────────────────────────────────────────────────────────

function dominanceGap(fracs: Fractions): number {
  const vals = [fracs.f_Q, fracs.f_EM, fracs.f_D, fracs.f_QD, fracs.f_ED].sort((a, b) => b - a);
  return vals[0] - vals[1];
}

function bridgeLoad(f_QD: number, f_ED: number): number {
  return f_QD + f_ED;
}

function regimeEntropy(fracs: Fractions): number {
  const vals = [fracs.f_Q, fracs.f_EM, fracs.f_D, fracs.f_QD, fracs.f_ED];
  return -vals.reduce((acc, fi) => acc + fi * Math.log(Math.max(fi, 1e-10)), 0);
}

// ─── Readiness functional ──────────────────────────────────────────────────────

function readinessFunctional(aQ: number, aEM: number, aD: number): number {
  const R_eq_P = Math.max(0, 1 - (Math.abs(aQ - 1/3) + Math.abs(aEM - 1/3) + Math.abs(aD - 1/3)));
  const alphas = [Math.abs(aQ), Math.abs(aEM), Math.abs(aD)];
  const etaG = Math.min(...alphas) / Math.max(...alphas);
  const R_det = Math.exp(-etaG / 0.01);
  return R_eq_P * R_det;
}

// ─── 7-regime classifier ──────────────────────────────────────────────────────

const DEFAULT_THRESHOLDS = {
  thresholdCore: 0.8,
  thresholdTrue: 0.5,
  thresholdApproach: 0.1,
  muBoundary: 0.0,
  deltaMixed: 0.15,
  bridgeHigh: 0.15,
  deltaOwned: 0.5,
};

function classifyRegime(
  readiness: number,
  mu: number,
  delta: number,
  bridge: number,
  dominantChannel: ChannelName,
): RegimeClass {
  const t = DEFAULT_THRESHOLDS;
  if (readiness >= t.thresholdCore) return 'T_core';
  if (readiness >= t.thresholdTrue) return 'T';
  if (readiness >= t.thresholdApproach) return 'A';
  if (mu < t.muBoundary && delta <= t.deltaMixed && bridge >= t.bridgeHigh) return 'C';
  if (delta <= t.deltaMixed) return 'X';
  if (dominantChannel === 'Q' && delta > t.deltaOwned) return 'Q';
  return 'D';
}

// ─── Mode map ─────────────────────────────────────────────────────────────────

const REGIME_TO_MODE_ID: Record<RegimeClass, string> = {
  D: 'MODE_1_D_LED_BIO',
  Q: 'MODE_3_CENTRAL_QEM_BAND',
  X: 'MODE_3_CENTRAL_QEM_BAND',
  C: 'MODE_2_LOW_ENERGY_TRANSITION',
  A: 'MODE_5_DEEP_UV_D_HEAVY',
  T: 'MODE_5_DEEP_UV_D_HEAVY',
  T_core: 'MODE_6_PLANCK_HANDOFF',
};

const REGIME_TO_MODE_NAME: Record<RegimeClass, string> = {
  D: 'D-led biological / substrate mode',
  Q: 'Central Q/EM-led operating band',
  X: 'Central Q/EM-led operating band',
  C: 'Low-energy transition mode',
  A: 'Deep UV D-heavy mode',
  T: 'Deep UV D-heavy mode',
  T_core: 'Planck threshold / handoff mode',
};

// ─── RegimeService ────────────────────────────────────────────────────────────

/** Default energy scale: 13.6 eV (hydrogen ionization — biological substrate band). */
export const DEFAULT_LAMBDA_EV = 13.6;

export class RegimeService {
  private readonly db: any;
  private lastRegimeBySession = new Map<string, RegimeClass>();

  constructor(db: any) {
    this.db = db;
  }

  /**
   * Compute full PTT regime state for the given energy scale.
   * @param lambdaEV  Energy scale in eV (defaults to 13.6 eV)
   */
  computeRegime(lambdaEV: number = DEFAULT_LAMBDA_EV): RegimeState {
    const fracs = computeWeights(lambdaEV);

    const mu = minEigenvalue(fracs.f_Q, fracs.f_EM, fracs.f_D, fracs.f_QD, fracs.f_ED);
    const delta = dominanceGap(fracs);
    const bridge = bridgeLoad(fracs.f_QD, fracs.f_ED);
    const entropy = regimeEntropy(fracs);
    const readiness = readinessFunctional(fracs.aQ, fracs.aEM, fracs.aD);

    const regime = classifyRegime(readiness, mu, delta, bridge, fracs.dominantChannel);

    const planckTrigger =
      Math.abs(fracs.aQ - 1/3) < 0.01 &&
      Math.abs(fracs.aEM - 1/3) < 0.01 &&
      Math.abs(fracs.aD - 1/3) < 0.01;

    return {
      regime,
      mu,
      delta,
      bridgeLoad: bridge,
      entropy,
      readinessScore: readiness,
      f_Q: fracs.f_Q,
      f_EM: fracs.f_EM,
      f_D: fracs.f_D,
      f_QD: fracs.f_QD,
      f_ED: fracs.f_ED,
      routeOrdering: fracs.routeOrdering,
      dominanceGap: delta,
      planckTrigger,
      handoffReady: regime === 'T_core' || regime === 'T',
      alphaQ: fracs.aQ,
      alphaEM: fracs.aEM,
      alphaD: fracs.aD,
    };
  }

  /**
   * Get regime state for a session, logging transitions to ptt_regime_history.
   * @param sessionId  Session identifier for transition logging
   * @param lambdaEV   Energy scale in eV
   */
  getRegimeState(sessionId: string, lambdaEV: number = DEFAULT_LAMBDA_EV): RegimeState {
    const state = this.computeRegime(lambdaEV);
    const prev = this.lastRegimeBySession.get(sessionId);

    if (prev !== state.regime) {
      this.logTransition(sessionId, prev ?? null, state, lambdaEV);
      this.lastRegimeBySession.set(sessionId, state.regime);
    }

    return state;
  }

  getModeId(regime: RegimeClass): string {
    return REGIME_TO_MODE_ID[regime];
  }

  getModeName(regime: RegimeClass): string {
    return REGIME_TO_MODE_NAME[regime];
  }

  private logTransition(
    sessionId: string,
    fromRegime: RegimeClass | null,
    state: RegimeState,
    lambdaEV: number,
  ): void {
    try {
      this.db.prepare(`
        INSERT INTO ptt_regime_history
          (session_id, from_regime, to_regime, lambda_ev, readiness, mu, delta_gap)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        sessionId,
        fromRegime,
        state.regime,
        lambdaEV,
        state.readinessScore,
        state.mu,
        state.delta,
      );
    } catch {
      // Non-fatal: regime history is observational
    }
  }
}
