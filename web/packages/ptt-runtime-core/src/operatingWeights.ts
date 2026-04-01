/**
 * PTT Operating Weights — W_Q, W_EM, W_D, W_QD, W_ED
 *
 * Computes the five operating channel weights and their normalized fractions,
 * which determine which coupling regime dominates at a given energy scale.
 */

import { alphaDMetric, alphaEM, alphaQ } from './couplingFamily.js';
import { rhoD } from './accessibilityLaw.js';

export interface OperatingWeights {
  W_Q: number;
  W_EM: number;
  W_D: number;
  W_QD: number;
  W_ED: number;
  W_tot: number;
}

export interface NormalizedFactors {
  f_Q: number;
  f_EM: number;
  f_D: number;
  f_QD: number;
  f_ED: number;
}

export interface WeightResult extends OperatingWeights, NormalizedFactors {
  alphaQ: number;
  alphaEM: number;
  alphaD: number;
  rhoD: number;
  dominantChannel: 'Q' | 'EM' | 'D' | 'QD' | 'ED';
}

/**
 * Compute all operating weights and normalized fractions for a given energy scale.
 *
 * @param lambdaEV  Energy scale in eV (used for couplings and rho_bio)
 * @param lambdaGeV Energy scale in GeV (used for rho_uv)
 * @throws Error if W_tot <= 0 (unphysical configuration)
 */
export function computeWeights(lambdaEV: number, lambdaGeV: number): WeightResult {
  if (lambdaEV < 0) throw new Error(`lambdaEV must be non-negative, got ${lambdaEV}`);
  if (lambdaGeV < 0) throw new Error(`lambdaGeV must be non-negative, got ${lambdaGeV}`);

  const aQ = alphaQ(lambdaEV);
  const aEM = alphaEM(lambdaEV);
  const aD = alphaDMetric(lambdaEV);
  const rD = rhoD(lambdaEV, lambdaGeV);

  const W_Q = aQ * aQ;
  const W_EM = aEM * aEM;
  const W_D = rD * aD * aD;
  const W_QD = 0.1 * aQ * aD;
  const W_ED = 0.05 * aEM * aD;
  const W_tot = W_Q + W_EM + W_D + W_QD + W_ED;

  if (isNaN(W_tot) || W_tot <= 0) {
    throw new Error(`Invalid operating weights: W_tot=${W_tot} (check lambda inputs for negative or zero values)`);
  }

  const f_Q = W_Q / W_tot;
  const f_EM = W_EM / W_tot;
  const f_D = W_D / W_tot;
  const f_QD = W_QD / W_tot;
  const f_ED = W_ED / W_tot;

  // Determine dominant channel
  const channels: Array<[number, 'Q' | 'EM' | 'D' | 'QD' | 'ED']> = [
    [f_Q, 'Q'],
    [f_EM, 'EM'],
    [f_D, 'D'],
    [f_QD, 'QD'],
    [f_ED, 'ED'],
  ];
  const dominant = channels.reduce((max, cur) => (cur[0] > max[0] ? cur : max));

  return {
    W_Q, W_EM, W_D, W_QD, W_ED, W_tot,
    f_Q, f_EM, f_D, f_QD, f_ED,
    alphaQ: aQ,
    alphaEM: aEM,
    alphaD: aD,
    rhoD: rD,
    dominantChannel: dominant[1],
  };
}
