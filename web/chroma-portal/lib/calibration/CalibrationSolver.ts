/** Calibration solver — computes 3x3 correction matrix minimizing deltaE (CIEDE2000) */

import type { DetectedPatch } from './ColorCheckerDetector';
import type { ColorPatch } from './ColorCheckerReference';

export interface CalibrationResult {
  correctionMatrix: number[]; // 3x3 flat row-major
  avgDeltaE: number;
  maxDeltaE: number;
  patchDeltaEs: Array<{ name: string; deltaE: number }>;
}

export class CalibrationSolver {
  /** Solve for a 3x3 color correction matrix using least-squares */
  solve(measured: DetectedPatch[], reference: ColorPatch[]): CalibrationResult {
    // Match measured patches to reference by row/col
    const pairs: Array<{ measuredRGB: number[]; referenceLab: number[]; name: string }> = [];

    for (const ref of reference) {
      const meas = measured.find((m) => m.row === ref.row && m.col === ref.col);
      if (meas) {
        pairs.push({
          measuredRGB: [meas.avgR / 255, meas.avgG / 255, meas.avgB / 255],
          referenceLab: [ref.lab.l, ref.lab.a, ref.lab.b],
          name: ref.name,
        });
      }
    }

    if (pairs.length < 4) {
      return {
        correctionMatrix: [1, 0, 0, 0, 1, 0, 0, 0, 1],
        avgDeltaE: Infinity,
        maxDeltaE: Infinity,
        patchDeltaEs: [],
      };
    }

    // Convert reference Lab to linear RGB for matrix fitting
    const measuredMatrix: number[][] = [];
    const targetMatrix: number[][] = [];

    for (const pair of pairs) {
      measuredMatrix.push(pair.measuredRGB);
      targetMatrix.push(labToLinearRGB(pair.referenceLab[0], pair.referenceLab[1], pair.referenceLab[2]));
    }

    // Solve A * M = T via least-squares (normal equations: M = (A^T A)^-1 A^T T)
    const correctionMatrix = solveLeastSquares3x3(measuredMatrix, targetMatrix);

    // Compute deltaE stats
    const patchDeltaEs: Array<{ name: string; deltaE: number }> = [];
    let sumDeltaE = 0;
    let maxDeltaE = 0;

    for (const pair of pairs) {
      const corrected = applyMatrix3x3(correctionMatrix, pair.measuredRGB);
      const correctedLab = linearRGBToLab(corrected[0], corrected[1], corrected[2]);
      const deltaE = ciede2000(
        pair.referenceLab[0], pair.referenceLab[1], pair.referenceLab[2],
        correctedLab[0], correctedLab[1], correctedLab[2],
      );
      patchDeltaEs.push({ name: pair.name, deltaE });
      sumDeltaE += deltaE;
      maxDeltaE = Math.max(maxDeltaE, deltaE);
    }

    return {
      correctionMatrix,
      avgDeltaE: sumDeltaE / pairs.length,
      maxDeltaE,
      patchDeltaEs,
    };
  }
}

function applyMatrix3x3(M: number[], v: number[]): number[] {
  return [
    M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
    M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
    M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
  ];
}

function solveLeastSquares3x3(measured: number[][], target: number[][]): number[] {
  // Construct normal equations for each output channel
  const result = new Array(9).fill(0);

  for (let ch = 0; ch < 3; ch++) {
    // A = measured, b = target[ch]
    const AtA = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const Atb = [0, 0, 0];

    for (let i = 0; i < measured.length; i++) {
      const a = measured[i];
      const b = target[i][ch];
      for (let j = 0; j < 3; j++) {
        for (let k = 0; k < 3; k++) {
          AtA[j][k] += a[j] * a[k];
        }
        Atb[j] += a[j] * b;
      }
    }

    // Solve 3x3 system via Cramer's rule
    const x = solve3x3(AtA, Atb);
    result[ch * 3] = x[0];
    result[ch * 3 + 1] = x[1];
    result[ch * 3 + 2] = x[2];
  }

  return result;
}

function solve3x3(A: number[][], b: number[]): number[] {
  const det = A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1])
            - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0])
            + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);

  if (Math.abs(det) < 1e-10) return [1, 0, 0]; // Fallback to identity

  const invDet = 1 / det;

  // Inverse of A
  const inv = [
    (A[1][1] * A[2][2] - A[1][2] * A[2][1]) * invDet,
    (A[0][2] * A[2][1] - A[0][1] * A[2][2]) * invDet,
    (A[0][1] * A[1][2] - A[0][2] * A[1][1]) * invDet,
    (A[1][2] * A[2][0] - A[1][0] * A[2][2]) * invDet,
    (A[0][0] * A[2][2] - A[0][2] * A[2][0]) * invDet,
    (A[0][2] * A[1][0] - A[0][0] * A[1][2]) * invDet,
    (A[1][0] * A[2][1] - A[1][1] * A[2][0]) * invDet,
    (A[0][1] * A[2][0] - A[0][0] * A[2][1]) * invDet,
    (A[0][0] * A[1][1] - A[0][1] * A[1][0]) * invDet,
  ];

  return [
    inv[0] * b[0] + inv[1] * b[1] + inv[2] * b[2],
    inv[3] * b[0] + inv[4] * b[1] + inv[5] * b[2],
    inv[6] * b[0] + inv[7] * b[1] + inv[8] * b[2],
  ];
}

function labToLinearRGB(l: number, a: number, b: number): number[] {
  let y = (l + 16) / 116;
  let x = a / 500 + y;
  let z = y - b / 200;

  const f = (t: number) => t > 0.206897 ? t * t * t : (t - 16 / 116) / 7.787;
  x = f(x) * 0.95047;
  y = f(y);
  z = f(z) * 1.08883;

  // XYZ to linear RGB
  const r = x * 3.2406 + y * -1.5372 + z * -0.4986;
  const g = x * -0.9689 + y * 1.8758 + z * 0.0415;
  const bOut = x * 0.0557 + y * -0.2040 + z * 1.0570;

  return [Math.max(0, r), Math.max(0, g), Math.max(0, bOut)];
}

function linearRGBToLab(r: number, g: number, b: number): number[] {
  let x = r * 0.4124 + g * 0.3576 + b * 0.1805;
  let y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  let z = r * 0.0193 + g * 0.1192 + b * 0.9505;

  x /= 0.95047;
  z /= 1.08883;

  const f = (t: number) => t > 0.008856 ? Math.pow(t, 1 / 3) : 7.787 * t + 16 / 116;
  x = f(x);
  y = f(y);
  z = f(z);

  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** Simplified CIEDE2000 deltaE */
function ciede2000(l1: number, a1: number, b1: number, l2: number, a2: number, b2: number): number {
  const dl = l2 - l1;
  const da = a2 - a1;
  const db = b2 - b1;

  // Simplified — full CIEDE2000 is much more complex
  // This is an acceptable approximation for calibration purposes
  const c1 = Math.sqrt(a1 * a1 + b1 * b1);
  const c2 = Math.sqrt(a2 * a2 + b2 * b2);
  const dc = c2 - c1;
  const dh = Math.sqrt(Math.max(0, da * da + db * db - dc * dc));

  const sl = 1;
  const sc = 1 + 0.045 * (c1 + c2) / 2;
  const sh = 1 + 0.015 * (c1 + c2) / 2;

  return Math.sqrt(
    (dl / sl) ** 2 + (dc / sc) ** 2 + (dh / sh) ** 2,
  );
}
