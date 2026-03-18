/**
 * Deterministic 16-bit Contrast LUT builder (browser-safe).
 *
 * Identical algorithm to src/cms/kernel/contrastLut.ts — ensures
 * GPU preview and server proof produce the same contrast mapping.
 *
 * Positive contrast (slider right): normalized sigmoid S-curve steepens
 * around the pivot, pushing shadows darker and highlights brighter.
 *   s(x) = 1 / (1 + exp(-k * (x - pivot)))
 *   y    = (s(x) - s(0)) / (s(1) - s(0))
 *   k = 8 * contrast
 *
 * Negative contrast (slider left): linear compression toward the pivot,
 * reducing the tonal range proportionally.
 *   y = pivot + (x - pivot) * (1 - |c|)
 */

const U16_MAX = 65535;

function clamp01(v: number): number {
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

function sigmoid(t: number): number {
  return 1 / (1 + Math.exp(-t));
}

export type ContrastParams = {
  contrast: number;
  pivot: number;
};

export function buildContrastLut16(p: Partial<ContrastParams>): Uint16Array {
  let c = Number(p.contrast ?? 0);

  // Auto-detect UI range: if |c| > 1, assume [-100..100] and normalize
  if (c > 1 || c < -1) {
    c = Math.max(-100, Math.min(100, c)) / 100;
  }
  c = Math.max(-1, Math.min(1, c));

  const pivot = clamp01(Number(p.pivot ?? 0.5));

  const lut = new Uint16Array(U16_MAX + 1);

  if (c === 0) {
    for (let i = 0; i <= U16_MAX; i++) lut[i] = i;
    return lut;
  }

  if (c > 0) {
    // Positive: sigmoid S-curve for more contrast
    const k = 8 * c;
    const s0 = sigmoid(k * (0 - pivot));
    const s1 = sigmoid(k * (1 - pivot));
    const rawDen = s1 - s0;
    const den = Math.abs(rawDen) < 1e-12 ? 1e-12 : rawDen;

    for (let i = 0; i <= U16_MAX; i++) {
      const x = i / U16_MAX;
      const s = sigmoid(k * (x - pivot));
      let y = (s - s0) / den;
      y = clamp01(y);
      lut[i] = Math.round(y * U16_MAX);
    }
  } else {
    // Negative: compress tonal range toward the pivot (less contrast)
    const t = Math.abs(c); // 0..1 blend factor
    for (let i = 0; i <= U16_MAX; i++) {
      const x = i / U16_MAX;
      let y = pivot + (x - pivot) * (1 - t);
      y = clamp01(y);
      lut[i] = Math.round(y * U16_MAX);
    }
  }

  return lut;
}

export function isContrastIdentity(p: Partial<ContrastParams>): boolean {
  return Number(p.contrast ?? 0) === 0;
}
