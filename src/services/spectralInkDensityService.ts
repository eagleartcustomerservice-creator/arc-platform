import type { InkDensityProfile, CMYKColor } from '../types/stccEngine.js';
import { clamp01 } from '../cms/kernel/colorScience.js';

export class SpectralInkDensityService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /* ── Full Ink Density Control Pipeline ─────────────────────────────────── */

  applyInkDensityControl(
    buffer: Buffer,
    width: number,
    height: number,
    inkProfile: InkDensityProfile,
  ): Buffer {
    const result = Buffer.alloc(buffer.length);
    const pixels = width * height;

    for (let i = 0; i < pixels; i++) {
      const offset = i * 3;
      const r = buffer[offset] / 255;
      const g = buffer[offset + 1] / 255;
      const b = buffer[offset + 2] / 255;

      // RGB → CMYK for density analysis
      let cmyk = this.rgbToCmyk(r, g, b);

      // Pipeline: channel limits → shadow compression → total ink
      cmyk = this.limitChannels(cmyk, inkProfile);
      cmyk = this.compressShadows(cmyk, inkProfile.shadow_threshold, inkProfile.shadow_compression);
      cmyk = this.enforceTotalInk(cmyk, inkProfile.total_ink_limit);

      // CMYK → RGB
      const [ro, go, bo] = this.cmykToRgb(cmyk.c, cmyk.m, cmyk.y, cmyk.k);

      result[offset] = Math.round(clamp01(ro) * 255);
      result[offset + 1] = Math.round(clamp01(go) * 255);
      result[offset + 2] = Math.round(clamp01(bo) * 255);
    }

    return result;
  }

  /* ── Per-Channel Limiting ─────────────────────────────────────────────── */

  limitChannels(cmyk: CMYKColor, profile: InkDensityProfile): CMYKColor {
    return {
      c: Math.min(cmyk.c, profile.cyan_limit),
      m: Math.min(cmyk.m, profile.magenta_limit),
      y: Math.min(cmyk.y, profile.yellow_limit),
      k: Math.min(cmyk.k, profile.black_limit),
    };
  }

  /* ── Shadow Compression ───────────────────────────────────────────────── */

  compressShadows(cmyk: CMYKColor, threshold: number, compression: number): CMYKColor {
    const compress = (v: number) => {
      if (v <= threshold) return v;
      const excess = v - threshold;
      return threshold + excess * compression;
    };
    return {
      c: compress(cmyk.c),
      m: compress(cmyk.m),
      y: compress(cmyk.y),
      k: compress(cmyk.k),
    };
  }

  /* ── Total Ink Enforcement ────────────────────────────────────────────── */

  enforceTotalInk(cmyk: CMYKColor, maxTotal: number): CMYKColor {
    const total = cmyk.c + cmyk.m + cmyk.y + cmyk.k;
    if (total <= maxTotal) return cmyk;
    const scale = maxTotal / total;
    return {
      c: cmyk.c * scale,
      m: cmyk.m * scale,
      y: cmyk.y * scale,
      k: cmyk.k * scale,
    };
  }

  /* ── RGB ↔ CMYK (simplified subtractive — NOT ICC separation) ─────────── */

  rgbToCmyk(r: number, g: number, b: number): CMYKColor {
    const k = 1 - Math.max(r, g, b);
    if (k >= 1) return { c: 0, m: 0, y: 0, k: 1 };
    return {
      c: (1 - r - k) / (1 - k),
      m: (1 - g - k) / (1 - k),
      y: (1 - b - k) / (1 - k),
      k,
    };
  }

  cmykToRgb(c: number, m: number, y: number, k: number): [number, number, number] {
    return [
      (1 - c) * (1 - k),
      (1 - m) * (1 - k),
      (1 - y) * (1 - k),
    ];
  }

  /* ── Profile Resolution ───────────────────────────────────────────────── */

  resolveInkProfile(materialId: string, deviceProfileId?: string): InkDensityProfile | null {
    // Try device-specific first
    if (deviceProfileId) {
      const specific = this.db.prepare(
        `SELECT * FROM efos_ink_density_profiles
         WHERE material_id = ? AND device_profile_id = ? AND status = 'active'`,
      ).get(materialId, deviceProfileId) as InkDensityProfile | undefined;
      if (specific) return specific;
    }

    // Fall back to material-wide (device_profile_id IS NULL)
    return this.db.prepare(
      `SELECT * FROM efos_ink_density_profiles
       WHERE material_id = ? AND device_profile_id IS NULL AND status = 'active'`,
    ).get(materialId) as InkDensityProfile | undefined ?? null;
  }
}
