/* ── Color Science Utilities ─────────────────────────────────────────────── */
/* Pure math library: sRGB ↔ LAB conversions (D50) + CIEDE2000              */
/* Implemented per CIE 142-2001 (Sharma, Wu, Dalal 2005)                    */

import type { LABColor } from '../../types/stccEngine.js';

// ── D50 white point (ICC print standard) ───────────────────────────────

const D50_X = 0.96422;
const D50_Y = 1.0;
const D50_Z = 0.82521;

// ── sRGB ↔ Linear ──────────────────────────────────────────────────────

export function srgbToLinear(v: number): number {
  v = clamp01(v);
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(v: number): number {
  v = clamp01(v);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1.0 / 2.4) - 0.055;
}

// ── Linear RGB → XYZ (D50, using sRGB primaries adapted to D50) ────────

export function rgbToXyz(r: number, g: number, b: number): [number, number, number] {
  const x = r * 0.4360747 + g * 0.3850649 + b * 0.1430804;
  const y = r * 0.2225045 + g * 0.7168786 + b * 0.0606169;
  const z = r * 0.0139322 + g * 0.0971045 + b * 0.7141733;
  return [x, y, z];
}

// ── XYZ → Linear RGB (D50) ─────────────────────────────────────────────

export function xyzToRgb(x: number, y: number, z: number): [number, number, number] {
  const r = x *  3.1338561 + y * -1.6168667 + z * -0.4906146;
  const g = x * -0.9787684 + y *  1.9161415 + z *  0.0334540;
  const b = x *  0.0719453 + y * -0.2289914 + z *  1.4052427;
  return [r, g, b];
}

// ── XYZ → LAB ──────────────────────────────────────────────────────────

function labF(t: number): number {
  const delta = 6.0 / 29.0;
  return t > delta * delta * delta
    ? Math.cbrt(t)
    : t / (3 * delta * delta) + 4.0 / 29.0;
}

export function xyzToLab(x: number, y: number, z: number): LABColor {
  const fx = labF(x / D50_X);
  const fy = labF(y / D50_Y);
  const fz = labF(z / D50_Z);
  return {
    L: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

// ── LAB → XYZ ──────────────────────────────────────────────────────────

function labFInv(t: number): number {
  const delta = 6.0 / 29.0;
  return t > delta ? t * t * t : 3 * delta * delta * (t - 4.0 / 29.0);
}

export function labToXyz(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116;
  const fx = a / 500 + fy;
  const fz = fy - b / 200;
  return [D50_X * labFInv(fx), D50_Y * labFInv(fy), D50_Z * labFInv(fz)];
}

// ── Convenience: sRGB → LAB ────────────────────────────────────────────

export function rgbToLab(r: number, g: number, b: number): LABColor {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const [x, y, z] = rgbToXyz(lr, lg, lb);
  return xyzToLab(x, y, z);
}

// ── Convenience: LAB → sRGB ────────────────────────────────────────────

export function labToRgb(L: number, a: number, b: number): [number, number, number] {
  const [x, y, z] = labToXyz(L, a, b);
  const [lr, lg, lb] = xyzToRgb(x, y, z);
  return [
    clamp01(linearToSrgb(lr)),
    clamp01(linearToSrgb(lg)),
    clamp01(linearToSrgb(lb)),
  ];
}

// ── CIEDE2000 ──────────────────────────────────────────────────────────
// Full implementation per Sharma, Wu, Dalal (2005)

export function deltaE2000(lab1: LABColor, lab2: LABColor): number {
  const { L: L1, a: a1, b: b1 } = lab1;
  const { L: L2, a: a2, b: b2 } = lab2;

  const C1 = Math.sqrt(a1 * a1 + b1 * b1);
  const C2 = Math.sqrt(a2 * a2 + b2 * b2);
  const Cab = (C1 + C2) / 2;

  const Cab7 = Math.pow(Cab, 7);
  const G = 0.5 * (1 - Math.sqrt(Cab7 / (Cab7 + 6103515625)));

  const a1p = a1 * (1 + G);
  const a2p = a2 * (1 + G);

  const C1p = Math.sqrt(a1p * a1p + b1 * b1);
  const C2p = Math.sqrt(a2p * a2p + b2 * b2);

  let h1p = Math.atan2(b1, a1p) * (180 / Math.PI);
  if (h1p < 0) h1p += 360;
  let h2p = Math.atan2(b2, a2p) * (180 / Math.PI);
  if (h2p < 0) h2p += 360;

  const dLp = L2 - L1;
  const dCp = C2p - C1p;

  let dhp: number;
  if (C1p * C2p === 0) {
    dhp = 0;
  } else if (Math.abs(h2p - h1p) <= 180) {
    dhp = h2p - h1p;
  } else if (h2p - h1p > 180) {
    dhp = h2p - h1p - 360;
  } else {
    dhp = h2p - h1p + 360;
  }

  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * Math.PI) / 360);

  const Lp = (L1 + L2) / 2;
  const Cp = (C1p + C2p) / 2;

  let hp: number;
  if (C1p * C2p === 0) {
    hp = h1p + h2p;
  } else if (Math.abs(h1p - h2p) <= 180) {
    hp = (h1p + h2p) / 2;
  } else if (h1p + h2p < 360) {
    hp = (h1p + h2p + 360) / 2;
  } else {
    hp = (h1p + h2p - 360) / 2;
  }

  const T = 1
    - 0.17 * Math.cos(((hp - 30) * Math.PI) / 180)
    + 0.24 * Math.cos((2 * hp * Math.PI) / 180)
    + 0.32 * Math.cos(((3 * hp + 6) * Math.PI) / 180)
    - 0.20 * Math.cos(((4 * hp - 63) * Math.PI) / 180);

  const SL = 1 + (0.015 * (Lp - 50) * (Lp - 50)) / Math.sqrt(20 + (Lp - 50) * (Lp - 50));
  const SC = 1 + 0.045 * Cp;
  const SH = 1 + 0.015 * Cp * T;

  const Cp7 = Math.pow(Cp, 7);
  const RC = 2 * Math.sqrt(Cp7 / (Cp7 + 6103515625));
  const dTheta = 30 * Math.exp(-Math.pow((hp - 275) / 25, 2));
  const RT = -Math.sin((2 * dTheta * Math.PI) / 180) * RC;

  const dE = Math.sqrt(
    (dLp / SL) * (dLp / SL) +
    (dCp / SC) * (dCp / SC) +
    (dHp / SH) * (dHp / SH) +
    RT * (dCp / SC) * (dHp / SH),
  );

  return dE;
}

// ── Utility ────────────────────────────────────────────────────────────

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
