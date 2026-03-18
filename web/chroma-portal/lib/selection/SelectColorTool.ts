/**
 * Global color-range selection using HSL-space cylindrical distance.
 * Selects all pixels within a tolerance of a target color.
 */
import { SelectionMask } from './SelectionMask';
import { rgbToHsl } from '../color/hslConvert';

export interface SelectColorOptions {
  /** Tolerance 0-100 (percentage). Default 30 */
  tolerance?: number;
  /** Feather radius. Default 0 */
  feather?: number;
}

/**
 * Select all pixels matching the target RGB color within tolerance.
 * @param pixels RGBA Uint8Array
 * @param width Image width
 * @param height Image height
 * @param targetR Target red (0-255)
 * @param targetG Target green (0-255)
 * @param targetB Target blue (0-255)
 */
export function selectColor(
  pixels: Uint8Array,
  width: number,
  height: number,
  targetR: number,
  targetG: number,
  targetB: number,
  options?: SelectColorOptions,
): SelectionMask {
  const tolerance = (options?.tolerance ?? 30) / 100; // normalize to 0-1
  const feather = options?.feather ?? 0;

  const target = rgbToHsl(targetR / 255, targetG / 255, targetB / 255);
  const mask = new SelectionMask(width, height);

  // Soft edge band: tolerance to 1.5x tolerance
  const hardTol = tolerance;
  const softTol = tolerance * 1.5;

  const total = width * height;
  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const r = pixels[idx] / 255;
    const g = pixels[idx + 1] / 255;
    const b = pixels[idx + 2] / 255;

    const hsl = rgbToHsl(r, g, b);

    // Weighted cylindrical HSL distance
    // Hue wraps at 360, so compute circular distance normalized to [0,1]
    let hueDiff = Math.abs(hsl.h - target.h);
    if (hueDiff > 180) hueDiff = 360 - hueDiff;
    hueDiff /= 180; // normalize to [0,1]

    const satDiff = Math.abs(hsl.s - target.s);
    const lumDiff = Math.abs(hsl.l - target.l);

    // Weighted distance: hue 2x, saturation 1x, luminance 0.5x
    const dist = Math.sqrt(
      (hueDiff * 2) ** 2 + satDiff ** 2 + (lumDiff * 0.5) ** 2,
    ) / Math.sqrt(4 + 1 + 0.25); // normalize by max possible weighted dist

    if (dist <= hardTol) {
      mask.data[i] = 1;
    } else if (dist < softTol && softTol > hardTol) {
      // Anti-aliased soft edge
      mask.data[i] = 1 - (dist - hardTol) / (softTol - hardTol);
    }
    // else remains 0
  }

  if (feather > 0) mask.feather(feather);
  return mask;
}
