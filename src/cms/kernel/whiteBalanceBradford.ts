/**
 * Deterministic White Balance via Bradford Chromatic Adaptation.
 *
 * Produces a 3×3 matrix that transforms linear RGB pixel values from a
 * source white point (default D65) to a target white point derived from
 * temperature (CCT in Kelvin) and tint (green–magenta axis).
 *
 * Pipeline position: WB matrix is applied BEFORE the LUT tone stack
 * (exposure → contrast → levels → curves) on raw linear RGB16 data.
 *
 * v1 assumes source illuminant D65 for the preview/editing working space.
 * Strict scientific WB would read the embedded ICC source illuminant;
 * this is a high-quality deterministic editor-grade approximation.
 *
 * Shared between CMS proof kernel (server) and GPU preview (client).
 */

// ── Types ───────────────────────────────────────────────────────────────────

export type Vec3 = [number, number, number];
export type Mat3 = [Vec3, Vec3, Vec3];

export type WhiteBalanceParams = {
  temp_k: number;  // CCT in Kelvin, range 2000–12000
  tint: number;    // green–magenta axis, range -100..+100
};

// ── Helpers ─────────────────────────────────────────────────────────────────

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

// ── Bradford cone response matrix and its inverse ───────────────────────────

const M_BRADFORD: Mat3 = [
  [ 0.8951000,  0.2664000, -0.1614000],
  [-0.7502000,  1.7135000,  0.0367000],
  [ 0.0389000, -0.0685000,  1.0296000],
];

const M_BRADFORD_INV: Mat3 = [
  [ 0.9869929, -0.1470543,  0.1599627],
  [ 0.4323053,  0.5183603,  0.0492912],
  [-0.0085287,  0.0400428,  0.9684867],
];

// ── Linear algebra helpers ──────────────────────────────────────────────────

function matMul(A: Mat3, B: Mat3): Mat3 {
  const out: Mat3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r][c] = A[r][0] * B[0][c] + A[r][1] * B[1][c] + A[r][2] * B[2][c];
    }
  }
  return out;
}

function matVec(A: Mat3, v: Vec3): Vec3 {
  return [
    A[0][0] * v[0] + A[0][1] * v[1] + A[0][2] * v[2],
    A[1][0] * v[0] + A[1][1] * v[1] + A[1][2] * v[2],
    A[2][0] * v[0] + A[2][1] * v[1] + A[2][2] * v[2],
  ];
}

function diagMat(d: Vec3): Mat3 {
  return [
    [d[0], 0, 0],
    [0, d[1], 0],
    [0, 0, d[2]],
  ];
}

// ── CIE standard illuminant D65 (XYZ, Y=1 normalized) ──────────────────────

const D65_XYZ: Vec3 = [0.95047, 1.0, 1.08883];

// ── CCT → CIE 1931 xy chromaticity (daylight approximation) ────────────────

/**
 * Approximate CCT (Kelvin) to CIE 1931 xy chromaticity.
 *
 * Uses Hernandez-Andres et al. (1999) piecewise approximation for the
 * daylight locus, valid for ~1667K–25000K. Clamped to 2000–12000K for
 * editor use.
 */
function cctToXy(tempK: number): [number, number] {
  const T = clamp(tempK, 2000, 12000);

  let x: number;
  if (T <= 4000) {
    x = -0.2661239e9 / (T * T * T) - 0.2343580e6 / (T * T) + 0.8776956e3 / T + 0.179910;
  } else {
    x = -3.0258469e9 / (T * T * T) + 2.1070379e6 / (T * T) + 0.2226347e3 / T + 0.240390;
  }

  let y: number;
  if (T <= 2222) {
    y = -1.1063814 * (x * x * x) - 1.34811020 * (x * x) + 2.18555832 * x - 0.20219683;
  } else if (T <= 4000) {
    y = -0.9549476 * (x * x * x) - 1.37418593 * (x * x) + 2.09137015 * x - 0.16748867;
  } else {
    y = 3.0817580 * (x * x * x) - 5.87338670 * (x * x) + 3.75112997 * x - 0.37001483;
  }

  return [x, y];
}

/**
 * Apply tint (green–magenta) by nudging y chromaticity.
 *
 * Positive tint = shift toward magenta (lower y).
 * Negative tint = shift toward green (higher y).
 * Scale factor chosen for usable range without extreme color shifts.
 */
function applyTintToXy(xy: [number, number], tint: number): [number, number] {
  const t = clamp(tint, -100, 100);
  // Small y-shift; 0.0005 per unit gives ~±0.05 chromaticity shift at ±100
  const y = clamp(xy[1] + t * 0.0005, 0.01, 0.99);
  return [xy[0], y];
}

/**
 * Convert CIE 1931 xy chromaticity to XYZ (Y=1 normalized white point).
 */
function xyToXyzWhite(x: number, y: number): Vec3 {
  const X = x / y;
  const Y = 1;
  const Z = (1 - x - y) / y;
  return [X, Y, Z];
}

// ── Bradford chromatic adaptation matrix ────────────────────────────────────

/**
 * Build Bradford chromatic adaptation matrix from source white XYZ to
 * destination white XYZ.
 *
 * The result is a 3×3 matrix that transforms linear RGB:
 *   [R', G', B'] = A × [R, G, B]
 *
 * where A = M_inv × diag(dst_LMS/src_LMS) × M
 */
export function bradfordAdaptMatrix(srcWhiteXYZ: Vec3, dstWhiteXYZ: Vec3): Mat3 {
  const srcLMS = matVec(M_BRADFORD, srcWhiteXYZ);
  const dstLMS = matVec(M_BRADFORD, dstWhiteXYZ);

  const scale: Vec3 = [
    dstLMS[0] / srcLMS[0],
    dstLMS[1] / srcLMS[1],
    dstLMS[2] / srcLMS[2],
  ];

  return matMul(M_BRADFORD_INV, matMul(diagMat(scale), M_BRADFORD));
}

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * Build a deterministic 3×3 white balance matrix for the given temp/tint.
 *
 * v1 assumes source white D65 (standard sRGB/AdobeRGB working space).
 * The returned matrix transforms linear RGB pixel values.
 *
 * At temp_k=6504 (D65) and tint=0, the result is approximately identity.
 */
export function buildWhiteBalanceMatrix(tempK: number, tint: number): Mat3 {
  let xy = cctToXy(tempK);
  xy = applyTintToXy(xy, tint);
  const dstWhite = xyToXyzWhite(xy[0], xy[1]);

  return bradfordAdaptMatrix(D65_XYZ, dstWhite);
}

/**
 * Check if WB params are at identity (no-op) values.
 *
 * Returns true if temp is approximately D65 (6500K) and tint is 0.
 */
export function isWhiteBalanceIdentity(p: Partial<WhiteBalanceParams>): boolean {
  const tempK = Number(p.temp_k ?? 6500);
  const tint = Number(p.tint ?? 0);
  return tempK === 6500 && tint === 0;
}
