/**
 * @arc/ptt-runtime-core
 *
 * Pure math kernel for PTT (Phase-Transition Thermodynamics) runtime layer
 * computations. No HTTP, no database, no side effects.
 *
 * Exports:
 *  - couplingFamily: alpha_D, alpha_EM, alpha_Q
 *  - accessibilityLaw: rho_bio, rho_UV, rho_D
 *  - operatingWeights: computeWeights, OperatingWeights, NormalizedFactors, WeightResult
 *  - controlPlane: buildOmegaMatrix, minEigenvalue, computeControlPlane, OmegaMatrix, ControlPlaneResult
 *  - diagnostics: dominanceGap, bridgeLoad, regimeEntropy
 *  - readinessFunctional: computeReadiness, ReadinessResult
 *  - computeFullDiagnostics: convenience all-in-one function
 */

export * from './couplingFamily.js';
export * from './accessibilityLaw.js';
export * from './operatingWeights.js';
export * from './controlPlane.js';
export * from './diagnostics.js';
export * from './readinessFunctional.js';

import { computeWeights } from './operatingWeights.js';
import { computeControlPlane } from './controlPlane.js';
import { dominanceGap, bridgeLoad, regimeEntropy } from './diagnostics.js';
import { computeReadiness } from './readinessFunctional.js';
import type { WeightResult } from './operatingWeights.js';
import type { ControlPlaneResult } from './controlPlane.js';
import type { ReadinessResult } from './readinessFunctional.js';

export interface FullDiagnosticsResult {
  weights: WeightResult;
  controlPlane: ControlPlaneResult;
  /** dominanceGap: f_(1) - f_(2) */
  delta: number;
  /** bridgeLoad: f_QD + f_ED */
  bridgeLoad: number;
  /** regimeEntropy: Shannon entropy of channel distribution */
  entropy: number;
  readiness: ReadinessResult;
}

/**
 * computeFullDiagnostics — convenience function that runs the complete PTT
 * math stack for a given energy scale.
 *
 * @param lambdaEV  Energy scale in eV (for couplings, rho_bio)
 * @param lambdaGeV Energy scale in GeV (for rho_uv)
 */
export function computeFullDiagnostics(
  lambdaEV: number,
  lambdaGeV: number
): FullDiagnosticsResult {
  if (lambdaEV < 0) throw new Error(`lambdaEV must be non-negative, got ${lambdaEV}`);
  if (lambdaGeV < 0) throw new Error(`lambdaGeV must be non-negative, got ${lambdaGeV}`);

  const weights = computeWeights(lambdaEV, lambdaGeV);
  const cp = computeControlPlane(weights);
  const delta = dominanceGap(weights);
  const bridge = bridgeLoad(weights);
  const entropy = regimeEntropy(weights);
  const readiness = computeReadiness(weights.alphaQ, weights.alphaEM, weights.alphaD);

  return {
    weights,
    controlPlane: cp,
    delta,
    bridgeLoad: bridge,
    entropy,
    readiness,
  };
}
