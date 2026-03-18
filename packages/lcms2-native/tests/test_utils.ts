/**
 * @efos/lcms2-native — Test utilities
 *
 * Helpers for deterministic hashing and reproducible test data generation.
 * All test data is synthetic — no external ICC files needed.
 */

import crypto from "crypto";

/**
 * SHA-256 hex digest of a Uint8Array.
 */
export function sha256Hex(buf: Uint8Array): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/**
 * Quantize float32 [0..1] to u16 little-endian bytes deterministically.
 *
 * This produces a stable byte representation of float planes for
 * checksum comparison. The u16 quantization ensures that tiny float
 * rounding differences (< 1/65535) don't affect the hash.
 */
export function planesF32ToU16LEBytes(planes: Float32Array[]): Uint8Array {
  const n = planes.length;
  if (n === 0) return new Uint8Array();
  const pixels = planes[0].length;

  const out = new Uint8Array(pixels * n * 2);
  let off = 0;

  for (let c = 0; c < n; c++) {
    const p = planes[c];
    if (p.length !== pixels) throw new Error("plane length mismatch");
    for (let i = 0; i < pixels; i++) {
      let v = p[i];
      if (!Number.isFinite(v)) v = 0;
      if (v < 0) v = 0;
      if (v > 1) v = 1;
      const u16 = (v * 65535 + 0.5) | 0;
      out[off++] = u16 & 0xff;
      out[off++] = (u16 >>> 8) & 0xff;
    }
  }

  return out;
}

/**
 * Generate a deterministic RGB gradient strip for testing.
 *
 * Produces a smooth gradient across R, G, B channels that exercises
 * the full gamut range. The pattern is deterministic (no random state).
 */
export function makeRgbStrip(w: number, h: number): Float32Array {
  const rgb = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const gx = x / (w - 1);
      const gy = y / (h - 1);
      const r = 0.15 + 0.75 * gx;
      const g = 0.10 + 0.80 * gy;
      const b = 0.20 + 0.50 * (1 - gx * gy);
      rgb[i + 0] = Math.max(0, Math.min(1, r));
      rgb[i + 1] = Math.max(0, Math.min(1, g));
      rgb[i + 2] = Math.max(0, Math.min(1, b));
    }
  }
  return rgb;
}
