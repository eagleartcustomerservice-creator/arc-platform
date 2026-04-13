/**
 * PTT Control Plane — Ω matrix and minimum eigenvalue μ
 *
 * The Ω matrix encodes coupling between operating channels. The minimum
 * eigenvalue μ = λ_min(Ω) is a stability indicator — how close the system
 * is to a degeneracy or transition.
 */

import type { NormalizedFactors } from './operatingWeights.js';

export interface OmegaMatrix {
  data: [
    [number, number, number],
    [number, number, number],
    [number, number, number]
  ];
}

export interface ControlPlaneResult {
  omega: OmegaMatrix;
  mu: number;
}

/**
 * Build the 3×3 symmetric Ω matrix from normalized channel fractions.
 *
 * Ω = [ f_Q    0      f_QD ]
 *     [ 0      f_EM   f_ED ]
 *     [ f_QD   f_ED   f_D  ]
 */
export function buildOmegaMatrix(f: NormalizedFactors): OmegaMatrix {
  return {
    data: [
      [f.f_Q,  0,      f.f_QD],
      [0,      f.f_EM, f.f_ED],
      [f.f_QD, f.f_ED, f.f_D ],
    ],
  };
}

/**
 * Compute the minimum eigenvalue of a 3×3 symmetric matrix using the
 * trigonometric method for the characteristic polynomial.
 *
 * For a symmetric matrix M, all eigenvalues are real. We use Cardano's
 * trigonometric approach for 3 real roots of the depressed cubic.
 *
 * det(M - λI) = -λ³ + tr(M)λ² - (M₀₀M₁₁ - M₀₁² + M₀₀M₂₂ - M₀₂² + M₁₁M₂₂ - M₁₂²)λ + det(M) = 0
 */
export function minEigenvalue(omega: OmegaMatrix): number {
  const [[a, b, c], [d, e, f], [g, h, i]] = omega.data;
  // For our symmetric matrix: b=d=0, c=g=f_QD, f=h=f_ED

  // p1 = trace
  const p1 = a + e + i;
  // p2 = sum of 2×2 principal minors
  const p2 = a * e - b * d + a * i - c * g + e * i - f * h;
  // p3 = determinant
  const p3 =
    a * (e * i - f * h) -
    b * (d * i - f * g) +
    c * (d * h - e * g);

  // Characteristic polynomial: λ³ - p1·λ² + p2·λ - p3 = 0
  // Depress via λ = t + p1/3:
  //   t³ + pt + q = 0
  const p = p2 - (p1 * p1) / 3;
  const q = (2 * p1 * p1 * p1) / 27 - (p1 * p2) / 3 + p3;

  // Guard degenerate case: p=0, q=0 → all three roots equal to p1/3
  if (Math.abs(p) < 1e-14 && Math.abs(q) < 1e-14) {
    // All eigenvalues equal to -b/3 where b = -(trace) = -p1
    const trace = omega.data[0][0] + omega.data[1][1] + omega.data[2][2];
    return trace / 3; // all three roots equal
  }

  // Discriminant Δ = -(4p³ + 27q²)
  const discriminant = -(4 * p * p * p + 27 * q * q);

  let t1: number, t2: number, t3: number;

  if (discriminant >= 0) {
    // Three real roots — trigonometric method
    // m = 2 * sqrt(-p/3)
    const m = 2 * Math.sqrt(-p / 3);
    // theta = (1/3) * arccos(3q / (p*m))
    const cosArg = Math.max(-1, Math.min(1, (3 * q) / (p * m)));
    const theta = (1 / 3) * Math.acos(cosArg);
    const shift = p1 / 3;
    t1 = m * Math.cos(theta) - shift;
    t2 = m * Math.cos(theta - (2 * Math.PI) / 3) - shift;
    t3 = m * Math.cos(theta - (4 * Math.PI) / 3) - shift;
  } else {
    // One real root (degenerate / nearly-degenerate cases)
    const sqrtD = Math.sqrt(-discriminant / 108);
    const A = Math.cbrt(-q / 2 + sqrtD);
    const B = Math.cbrt(-q / 2 - sqrtD);
    t1 = A + B - p1 / 3;
    t2 = t1;
    t3 = t1;
  }

  return Math.min(t1, t2, t3);
}

/**
 * Compute Ω matrix and its minimum eigenvalue μ from normalized fractions.
 */
export function computeControlPlane(f: NormalizedFactors): ControlPlaneResult {
  const omega = buildOmegaMatrix(f);
  const mu = minEigenvalue(omega);
  return { omega, mu };
}
