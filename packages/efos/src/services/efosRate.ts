/**
 * EFOS Rate Tracking Utilities
 *
 * Provides EMA (Exponential Moving Average) rate tracking and unit
 * conversion helpers for pipeline instrumentation.
 *
 * Used by RipTileSourceCached to emit per-strip throughput metrics:
 *   • decode_mib_per_s: raw 16-bit strip read throughput
 *   • dither_mpix_per_s: compute throughput (good proxy for RIP speed)
 *   • cache_mib_per_s: tile cache write throughput (disk pressure)
 *   • EMAs stabilize the chart so operators see trend, not noise
 */

/**
 * Exponential Moving Average tracker.
 *
 * alpha controls smoothing:
 *   • Higher alpha (0.5) → more responsive, noisier
 *   • Lower alpha (0.1) → smoother, more lag
 *   • Default 0.2 is a good balance for strip-level metrics
 */
export class EmaRate {
  private ema: number | null = null;

  constructor(private alpha = 0.2) {}

  /** Push a new sample and return the updated EMA */
  push(value: number): number {
    if (this.ema === null) {
      this.ema = value;
    } else {
      this.ema = this.alpha * value + (1 - this.alpha) * this.ema;
    }
    return this.ema;
  }

  /** Get the current EMA value (null if no samples yet) */
  get(): number | null {
    return this.ema;
  }
}

/** Convert process.hrtime.bigint() delta (nanoseconds) to milliseconds */
export function nsToMs(ns: bigint): number {
  return Number(ns) / 1_000_000;
}

/** Convert bytes to MiB */
export function bytesToMiB(bytes: number): number {
  return bytes / (1024 * 1024);
}

/** Convert pixel count to megapixels */
export function pixelsToMPix(px: number): number {
  return px / 1_000_000;
}

/** Compute rate per second from amount and duration in milliseconds */
export function ratePerSec(amount: number, ms: number): number {
  if (ms <= 0) return 0;
  return amount / (ms / 1000);
}
