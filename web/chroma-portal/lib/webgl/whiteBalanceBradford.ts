/**
 * Deterministic White Balance via Bradford Chromatic Adaptation (browser-safe).
 *
 * Identical algorithm to src/cms/kernel/whiteBalanceBradford.ts — ensures
 * GPU preview and server proof produce the same WB color transform.
 *
 * Produces a 3×3 matrix that transforms linear RGB pixel values from
 * D65 source white to a target white derived from temp_k and tint.
 */

export type Vec3 = [number, number, number];
export type Mat3 = [Vec3, Vec3, Vec3];

export type WhiteBalanceParams = {
  temp_k: number;
  tint: number;
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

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
  return [[d[0], 0, 0], [0, d[1], 0], [0, 0, d[2]]];
}

const D65_XYZ: Vec3 = [0.95047, 1.0, 1.08883];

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

function applyTintToXy(xy: [number, number], tint: number): [number, number] {
  const t = clamp(tint, -100, 100);
  const y = clamp(xy[1] + t * 0.0005, 0.01, 0.99);
  return [xy[0], y];
}

function xyToXyzWhite(x: number, y: number): Vec3 {
  return [x / y, 1, (1 - x - y) / y];
}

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

export function buildWhiteBalanceMatrix(tempK: number, tint: number): Mat3 {
  let xy = cctToXy(tempK);
  xy = applyTintToXy(xy, tint);
  const dst = xyToXyzWhite(xy[0], xy[1]);
  return bradfordAdaptMatrix(D65_XYZ, dst);
}

export function isWhiteBalanceIdentity(p: Partial<WhiteBalanceParams>): boolean {
  return Number(p.temp_k ?? 6500) === 6500 && Number(p.tint ?? 0) === 0;
}
