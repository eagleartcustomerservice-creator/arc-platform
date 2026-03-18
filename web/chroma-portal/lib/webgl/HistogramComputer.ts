/** Computes 256-bin RGB+L histograms from WebGL pixel data */

export interface HistogramData {
  r: Uint32Array;
  g: Uint32Array;
  b: Uint32Array;
  l: Uint32Array; // BT.709 luminance
}

/** Shadow / Midtone / Highlight zone boundaries (0-255 scale) */
export const ZONE_SHADOWS_END = 85;
export const ZONE_HIGHLIGHTS_START = 170;

export interface ChannelStats {
  mean: number;
  median: number;
  stdDev: number;
  /** Percentage of pixels in shadows zone (0-85) */
  shadowsPct: number;
  /** Percentage of pixels in midtones zone (86-169) */
  midtonesPct: number;
  /** Percentage of pixels in highlights zone (170-255) */
  highlightsPct: number;
  totalPixels: number;
}

export class HistogramComputer {
  /** Compute histogram from RGBA pixel data (Uint8Array from readPixels) */
  static compute(pixels: Uint8Array, width: number, height: number): HistogramData {
    const r = new Uint32Array(256);
    const g = new Uint32Array(256);
    const b = new Uint32Array(256);
    const l = new Uint32Array(256);

    const stride = width * 4;
    // Sample at reduced density for performance (every 2nd pixel)
    const step = 2;

    for (let y = 0; y < height; y += step) {
      const row = y * stride;
      for (let x = 0; x < width; x += step) {
        const i = row + x * 4;
        const rv = pixels[i];
        const gv = pixels[i + 1];
        const bv = pixels[i + 2];

        r[rv]++;
        g[gv]++;
        b[bv]++;

        // BT.709 luminance
        const lv = Math.round(0.2126 * rv + 0.7152 * gv + 0.0722 * bv);
        l[Math.min(255, lv)]++;
      }
    }

    return { r, g, b, l };
  }

  /**
   * Normalize a single channel to 0..1 using a provided ceiling value.
   */
  static normalizeWith(channel: Uint32Array, ceiling: number): Float32Array {
    const result = new Float32Array(256);
    if (ceiling <= 0) return result;
    for (let i = 0; i < 256; i++) {
      result[i] = Math.min(channel[i] / ceiling, 1);
    }
    return result;
  }

  /**
   * Compute a shared 99.5th-percentile ceiling across multiple channels,
   * so R/G/B are normalized on the same scale and their relative heights
   * are visually accurate.
   */
  static sharedCeiling(...channels: Uint32Array[]): number {
    let globalMax = 0;
    for (const ch of channels) {
      const sorted = Array.from(ch).sort((a, b) => a - b);
      const p995 = sorted[Math.min(255, Math.floor(255 * 0.995))];
      if (p995 > globalMax) globalMax = p995;
    }
    return Math.max(globalMax, 1);
  }

  /**
   * @deprecated Use normalizeWith + sharedCeiling for multi-channel accuracy.
   * Normalize a single channel independently (kept for backward compat).
   */
  static normalize(channel: Uint32Array): Float32Array {
    return HistogramComputer.normalizeWith(
      channel,
      HistogramComputer.sharedCeiling(channel),
    );
  }

  /** Compute statistical summary for a single 256-bin channel. */
  static channelStats(channel: Uint32Array): ChannelStats {
    let total = 0;
    let sum = 0;
    let shadowCount = 0;
    let midCount = 0;
    let highCount = 0;

    for (let i = 0; i < 256; i++) {
      const c = channel[i];
      total += c;
      sum += i * c;
      if (i <= ZONE_SHADOWS_END) shadowCount += c;
      else if (i >= ZONE_HIGHLIGHTS_START) highCount += c;
      else midCount += c;
    }

    if (total === 0) {
      return { mean: 0, median: 0, stdDev: 0, shadowsPct: 0, midtonesPct: 0, highlightsPct: 0, totalPixels: 0 };
    }

    const mean = sum / total;

    // Variance
    let varianceSum = 0;
    for (let i = 0; i < 256; i++) {
      const diff = i - mean;
      varianceSum += diff * diff * channel[i];
    }
    const stdDev = Math.sqrt(varianceSum / total);

    // Median (50th percentile)
    const halfTotal = total / 2;
    let cumulative = 0;
    let median = 128;
    for (let i = 0; i < 256; i++) {
      cumulative += channel[i];
      if (cumulative >= halfTotal) {
        median = i;
        break;
      }
    }

    return {
      mean,
      median,
      stdDev,
      shadowsPct: (shadowCount / total) * 100,
      midtonesPct: (midCount / total) * 100,
      highlightsPct: (highCount / total) * 100,
      totalPixels: total,
    };
  }
}
