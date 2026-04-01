/**
 * PTT Readiness Functional — R_eq_P, R_det, R_theta
 *
 * Measures how close the system is to a "unified coupling" fixed point
 * where all three channels couple with equal strength (alpha → 1/3).
 * R_theta ∈ [0,1], with 1 meaning perfect readiness.
 */

export interface ReadinessResult {
  /** Equipartition proximity: 1 - sum|alpha_i - 1/3|, floored at 0 */
  R_eq_P: number;
  /** Determinant readiness: exp(-eta_g / 0.01) */
  R_det: number;
  /** Combined readiness: R_eq_P * R_det */
  R_theta: number;
  /** Eigenvalue ratio of toy diagonal metric: min/max of |alpha_i| */
  eta_g: number;
}

/**
 * computeReadiness(alphaQ, alphaEM, alphaD) — PTT readiness functional.
 *
 * Uses a diagonal toy metric g = diag(alpha_Q, alpha_EM, alpha_D).
 * Eigenvalues of g are just [alpha_Q, alpha_EM, alpha_D].
 * eta_g = min|alpha_i| / max|alpha_i|
 *
 * R_eq_P = max(0, 1 - (|alpha_Q - 1/3| + |alpha_EM - 1/3| + |alpha_D - 1/3|))
 * R_det  = exp(-eta_g / 0.01)
 * R_theta = R_eq_P * R_det
 */
export function computeReadiness(
  alphaQ: number,
  alphaEM: number,
  alphaD: number
): ReadinessResult {
  const TARGET = 1 / 3;

  const R_eq_P = Math.max(
    0,
    1 - (Math.abs(alphaQ - TARGET) + Math.abs(alphaEM - TARGET) + Math.abs(alphaD - TARGET))
  );

  const absValues = [Math.abs(alphaQ), Math.abs(alphaEM), Math.abs(alphaD)];
  const minAbs = Math.min(...absValues);
  const maxAbs = Math.max(...absValues);

  const eta_g = maxAbs > 0 ? minAbs / maxAbs : 0;
  const R_det = Math.exp(-eta_g / 0.01);
  const R_theta = R_eq_P * R_det;

  return { R_eq_P, R_det, R_theta, eta_g };
}
