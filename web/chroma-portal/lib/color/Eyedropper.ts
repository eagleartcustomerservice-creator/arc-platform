/** Eyedropper tool — reads pixel values from the rendered FBO */

export interface ColorSample {
  srgb: { r: number; g: number; b: number };
  hex: string;
  lab: { l: number; a: number; b: number };
  hsb: { h: number; s: number; b: number };
}

export class Eyedropper {
  private active = false;
  private lastSample: ColorSample | null = null;

  activate(): void {
    this.active = true;
  }

  deactivate(): void {
    this.active = false;
  }

  isActive(): boolean {
    return this.active;
  }

  /** Sample a pixel from readPixels data at the given position */
  sample(pixels: Uint8Array, width: number, x: number, y: number): ColorSample {
    const px = Math.floor(x);
    const py = Math.floor(y);
    const idx = (py * width + px) * 4;

    const r = pixels[idx] / 255;
    const g = pixels[idx + 1] / 255;
    const b = pixels[idx + 2] / 255;

    const hex = '#' +
      pixels[idx].toString(16).padStart(2, '0') +
      pixels[idx + 1].toString(16).padStart(2, '0') +
      pixels[idx + 2].toString(16).padStart(2, '0');

    const lab = srgbToLab(r, g, b);
    const hsb = rgbToHSB(r, g, b);

    this.lastSample = { srgb: { r, g, b }, hex, lab, hsb };
    return this.lastSample;
  }

  getLastSample(): ColorSample | null {
    return this.lastSample;
  }
}

/** Convert sRGB (0-1) to CIE Lab D50 (simplified) */
function srgbToLab(r: number, g: number, b: number): { l: number; a: number; b: number } {
  // Linearize
  r = r > 0.04045 ? Math.pow((r + 0.055) / 1.055, 2.4) : r / 12.92;
  g = g > 0.04045 ? Math.pow((g + 0.055) / 1.055, 2.4) : g / 12.92;
  b = b > 0.04045 ? Math.pow((b + 0.055) / 1.055, 2.4) : b / 12.92;

  // sRGB to XYZ (D65)
  let x = r * 0.4124 + g * 0.3576 + b * 0.1805;
  let y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  let z = r * 0.0193 + g * 0.1192 + b * 0.9505;

  // D65 white point
  x /= 0.95047;
  y /= 1.0;
  z /= 1.08883;

  x = x > 0.008856 ? Math.pow(x, 1 / 3) : 7.787 * x + 16 / 116;
  y = y > 0.008856 ? Math.pow(y, 1 / 3) : 7.787 * y + 16 / 116;
  z = z > 0.008856 ? Math.pow(z, 1 / 3) : 7.787 * z + 16 / 116;

  return {
    l: Math.round((116 * y - 16) * 100) / 100,
    a: Math.round(500 * (x - y) * 100) / 100,
    b: Math.round(200 * (y - z) * 100) / 100,
  };
}

/** Convert RGB (0-1) to HSB (degrees, %, %) */
function rgbToHSB(r: number, g: number, b: number): { h: number; s: number; b: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  const s = max === 0 ? 0 : d / max;

  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    b: Math.round(max * 100),
  };
}
