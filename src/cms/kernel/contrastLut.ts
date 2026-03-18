/**
 * Deterministic 16-bit Contrast LUT builder.
 *
 * Positive contrast: logistic sigmoid S-curve around the pivot point,
 * normalized so that 0→0 and 1→1 (no black/white shift).
 *   s(x) = 1 / (1 + exp(-k * (x - pivot)))
 *   y    = (s(x) - s(0)) / (s(1) - s(0))
 *   k = 8 * contrast
 *
 * Negative contrast: linear compression toward the pivot, reducing the
 * tonal range proportionally.
 *   y = pivot + (x - pivot) * (1 - |c|)
 *
 * Shared between CMS proof kernel (server) and GPU preview (client).
 */

const U16_MAX = 65535;

function clamp01(v: number): number {
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

export type ContrastParams = {
  contrast: number; // -1..1
  pivot: number;    // 0..1 (linear domain midpoint)
};

function sigmoid(t: number): number {
  return 1 / (1 + Math.exp(-t));
}

/**
 * Build a deterministic 16-bit Contrast LUT.
 *
 * Returns a Uint16Array[65536] mapping each input code to output code.
 * contrast=0 produces an identity LUT.
 *
 * The `contrast` param accepts either [-1..1] (canonical) or [-100..100]
 * (UI format) — values outside [-1..1] are auto-scaled from the UI range.
 */
export function buildContrastLut16(p: Partial<ContrastParams>): Uint16Array {
  let c = Number(p.contrast ?? 0);

  // Auto-detect UI range: if |c| > 1, assume [-100..100] and normalize
  if (c > 1 || c < -1) {
    c = Math.max(-100, Math.min(100, c)) / 100;
  }
  c = Math.max(-1, Math.min(1, c));

  const pivot = clamp01(Number(p.pivot ?? 0.5));

  const lut = new Uint16Array(U16_MAX + 1);

  // Identity shortcut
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

/**
 * Check if contrast params are at identity (no-op) values.
 */
export function isContrastIdentity(p: Partial<ContrastParams>): boolean {
  const c = Number(p.contrast ?? 0);
  return c === 0;
}

/**
 * Apply a contrast LUT to a raw 16-bit RGB buffer in-place.
 *
 * Same LUT applied to all three channels.
 * Buffer is interleaved RGB16 (6 bytes per pixel).
 */
export function applyContrastLutToRgb16(
  buf: Buffer,
  width: number,
  height: number,
  lut: Uint16Array,
): void {
  const u16 = new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2);
  const pixelCount = width * height;

  for (let p = 0; p < pixelCount; p++) {
    const base = p * 3;
    u16[base]     = lut[u16[base]];
    u16[base + 1] = lut[u16[base + 1]];
    u16[base + 2] = lut[u16[base + 2]];
  }
}
