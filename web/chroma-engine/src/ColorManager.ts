// web/chroma-engine/src/ColorManager.ts

export interface CmykColor { c: number; m: number; y: number; k: number; }
export interface RgbColor  { r: number; g: number; b: number; }
export type ColorProfile = 'sRGB' | 'AdobeRGB' | 'USWebCoatedSWOP' | 'custom';

export class ColorManager {
  private profile: ColorProfile;
  private iccPath: string | null;

  constructor(profile: ColorProfile = 'sRGB', iccPath: string | null = null) {
    this.profile = profile;
    this.iccPath = iccPath;
  }

  cmykToRgb({ c, m, y, k }: CmykColor): RgbColor {
    const C = c / 100, M = m / 100, Y = y / 100, K = k / 100;
    return {
      r: Math.round(255 * (1 - C) * (1 - K)),
      g: Math.round(255 * (1 - M) * (1 - K)),
      b: Math.round(255 * (1 - Y) * (1 - K)),
    };
  }

  rgbToCmyk({ r, g, b }: RgbColor): CmykColor {
    const R = r / 255, G = g / 255, B = b / 255;
    const K = 1 - Math.max(R, G, B);
    if (K >= 1) return { c: 0, m: 0, y: 0, k: 100 };
    const d = 1 - K;
    return {
      c: Math.round(((1 - R - K) / d) * 100),
      m: Math.round(((1 - G - K) / d) * 100),
      y: Math.round(((1 - B - K) / d) * 100),
      k: Math.round(K * 100),
    };
  }

  getProfile(): ColorProfile   { return this.profile; }
  getIccPath(): string | null  { return this.iccPath; }

  setProfile(profile: ColorProfile, iccPath: string | null = null): void {
    this.profile = profile;
    this.iccPath = iccPath;
  }
}
