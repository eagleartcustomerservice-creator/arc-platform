/**
 * Precomputed 3×3 primary conversion matrices.
 *
 * Converts source working-space RGB→sRGB linear primaries via XYZ.
 * AdobeRGB and sRGB share the D65 illuminant — no chromatic adaptation needed.
 * ProPhoto uses D50, so a Bradford D50→D65 transform is included.
 *
 * All matrices are row-major (standard math convention).
 * For GLSL upload, use getSourceToSrgbFloat32() which returns column-major.
 */

import type { Mat3 } from './applyMatrixRgb16.js';
import type { CmsWorkingSpace } from '../../schemas/cms.js';

// ── RGB→XYZ matrices (from ICC spec primaries + white points) ──────────

/** sRGB (IEC 61966-2-1) primaries, D65 white */
const SRGB_TO_XYZ: Mat3 = [
  [0.4124564, 0.3575761, 0.1804375],
  [0.2126729, 0.7151522, 0.0721750],
  [0.0193339, 0.1191920, 0.9503041],
];

/** Adobe RGB (1998) primaries, D65 white */
const ADOBERGB_TO_XYZ: Mat3 = [
  [0.5767309, 0.1855540, 0.1881852],
  [0.2973769, 0.6273491, 0.0752741],
  [0.0270343, 0.0706872, 0.9911085],
];

/** ProPhoto RGB (ROMM) primaries, D50 white */
const PROPHOTO_TO_XYZ_D50: Mat3 = [
  [0.7976749, 0.1351917, 0.0313534],
  [0.2880402, 0.7118741, 0.0000857],
  [0.0000000, 0.0000000, 0.8252100],
];

/** XYZ→sRGB (D65) — inverse of SRGB_TO_XYZ */
const XYZ_TO_SRGB: Mat3 = [
  [ 3.2404542, -1.5371385, -0.4985314],
  [-0.9692660,  1.8760108,  0.0415560],
  [ 0.0557434, -0.2040259,  1.0572252],
];

// ── Bradford chromatic adaptation D50→D65 ──────────────────────────────
// Precomputed: M_BRADFORD_INV × diag(D65_LMS / D50_LMS) × M_BRADFORD

const BRADFORD_D50_TO_D65: Mat3 = [
  [ 0.9555766, -0.0230393,  0.0631636],
  [-0.0282895,  1.0099416,  0.0210077],
  [ 0.0122982, -0.0204830,  1.3299098],
];

// ── Matrix math helpers ────────────────────────────────────────────────

function matMul(A: Mat3, B: Mat3): Mat3 {
  const C: Mat3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      C[r][c] = A[r][0] * B[0][c] + A[r][1] * B[1][c] + A[r][2] * B[2][c];
    }
  }
  return C;
}

// ── Cached combined matrices ───────────────────────────────────────────

const IDENTITY: Mat3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** AdobeRGB→sRGB = XYZ_TO_SRGB × ADOBERGB_TO_XYZ  (both D65, no Bradford) */
const ADOBERGB_TO_SRGB: Mat3 = matMul(XYZ_TO_SRGB, ADOBERGB_TO_XYZ);

/** sRGB→AdobeRGB = inverse direction */
const SRGB_TO_ADOBERGB: Mat3 = matMul(
  // XYZ→AdobeRGB is the inverse of ADOBERGB_TO_XYZ; approximate via sRGB→XYZ then to AdobeRGB
  // Actually: AdobeRGB_inv × sRGB_to_XYZ.  But simpler: just precompute.
  // For inverse, we use: sRGB→XYZ then XYZ→AdobeRGB
  // We need XYZ_TO_ADOBERGB — compute from invertible 3×3
  invertMat3(ADOBERGB_TO_XYZ),
  SRGB_TO_XYZ,
);

/** ProPhoto→sRGB = XYZ_TO_SRGB × BRADFORD_D50_TO_D65 × PROPHOTO_TO_XYZ_D50 */
const PROPHOTO_TO_SRGB: Mat3 = matMul(XYZ_TO_SRGB, matMul(BRADFORD_D50_TO_D65, PROPHOTO_TO_XYZ_D50));

/** sRGB→ProPhoto = inverse direction */
const SRGB_TO_PROPHOTO: Mat3 = matMul(
  invertMat3(matMul(BRADFORD_D50_TO_D65, PROPHOTO_TO_XYZ_D50)),
  SRGB_TO_XYZ,
);

// ── 3×3 matrix inverse ────────────────────────────────────────────────

function invertMat3(M: Mat3): Mat3 {
  const [a, b, c] = M[0];
  const [d, e, f] = M[1];
  const [g, h, i] = M[2];

  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < 1e-12) throw new Error('Matrix is singular');

  const invDet = 1 / det;
  return [
    [(e * i - f * h) * invDet, (c * h - b * i) * invDet, (b * f - c * e) * invDet],
    [(f * g - d * i) * invDet, (a * i - c * g) * invDet, (c * d - a * f) * invDet],
    [(d * h - e * g) * invDet, (b * g - a * h) * invDet, (a * e - b * d) * invDet],
  ];
}

// ── Public API ─────────────────────────────────────────────────────────

/**
 * Get the 3×3 source→sRGB primary matrix for a CMS working space.
 * Returns identity for sRGB sources (no conversion needed).
 */
export function getSourceToSrgbMatrix(ws: CmsWorkingSpace | string): Mat3 {
  switch (ws) {
    case 'AdobeRGB1998': return ADOBERGB_TO_SRGB;
    case 'ProPhotoRGB':  return PROPHOTO_TO_SRGB;
    default:             return IDENTITY;
  }
}

/**
 * Get the 3×3 sRGB→source primary matrix (inverse direction).
 * Returns identity for sRGB sources.
 */
export function getSrgbToSourceMatrix(ws: CmsWorkingSpace | string): Mat3 {
  switch (ws) {
    case 'AdobeRGB1998': return SRGB_TO_ADOBERGB;
    case 'ProPhotoRGB':  return SRGB_TO_PROPHOTO;
    default:             return IDENTITY;
  }
}

/**
 * Get the source→sRGB matrix as a column-major Float32Array for GLSL mat3 upload.
 * GLSL mat3 expects column-major order: [col0.x, col0.y, col0.z, col1.x, ...].
 */
export function getSourceToSrgbFloat32(ws: CmsWorkingSpace | string): Float32Array {
  const M = getSourceToSrgbMatrix(ws);
  return new Float32Array([
    M[0][0], M[1][0], M[2][0], // column 0
    M[0][1], M[1][1], M[2][1], // column 1
    M[0][2], M[1][2], M[2][2], // column 2
  ]);
}

/**
 * Check if a primary matrix is identity (i.e. source is sRGB).
 */
export function isIdentityPrimaryMatrix(M: Mat3): boolean {
  const e = 1e-9;
  return (
    Math.abs(M[0][0] - 1) < e && Math.abs(M[0][1]) < e && Math.abs(M[0][2]) < e &&
    Math.abs(M[1][0]) < e && Math.abs(M[1][1] - 1) < e && Math.abs(M[1][2]) < e &&
    Math.abs(M[2][0]) < e && Math.abs(M[2][1]) < e && Math.abs(M[2][2] - 1) < e
  );
}
