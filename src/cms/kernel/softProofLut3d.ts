/**
 * Soft-proof 3D LUT generator via Sharp ICC transforms.
 *
 * Builds an RGB cube (size³ texels), runs each through Sharp's ICC
 * transform pipeline (sRGB → output profile → sRGB), producing a
 * viewing simulation LUT for GPU soft-proofing.
 *
 * Output is a Float32Array in RGBA layout ready for gl.texImage3D
 * (RGBA32F, LINEAR filtering, CLAMP_TO_EDGE).
 *
 * Cache key is SHA-256 of the full spec, so identical configs always
 * produce the same object key.
 */

import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

let sharpMod: any;
function getSharp(): any {
  if (sharpMod) return sharpMod;
  try {
    sharpMod = require('sharp');
    return sharpMod;
  } catch (err: unknown) {
    throw Object.assign(new Error('sharp is required for soft-proof LUT generation'), {
      code: 'softProofLut.sharp_missing',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}

export type SoftProofIntent = 'perceptual' | 'relative' | 'saturation' | 'absolute';

export type SoftProofSpec = {
  profileRef: string;   // resolved ICC ref: 'srgb' | 'p3' | 'cmyk' | absolute path
  size: number;         // cube edge length (e.g. 33)
  intent: SoftProofIntent;
  bpc: boolean;         // black point compensation (advisory for v1)
};

export type SoftProofLutResult = {
  keyHash: string;      // SHA-256 cache key
  size: number;         // cube edge length
  rgba: Float32Array;   // size³ × 4 RGBA floats (ready for gl.texImage3D)
};

function sha256Hex(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex');
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Generate a soft-proof 3D LUT using Sharp's ICC pipeline.
 *
 * Pipeline: build sRGB cube → Sharp ICC transform to output profile →
 * Sharp ICC transform back to sRGB → read pixels → pack as RGBA float.
 *
 * The result simulates how colors will look when printed on the
 * target output profile, viewed on an sRGB display.
 */
export async function generateSoftProofLut(spec: SoftProofSpec): Promise<SoftProofLutResult> {
  const sharp = getSharp();
  const N = Math.max(8, Math.min(65, Math.floor(spec.size)));
  const totalVoxels = N * N * N;

  // ── Build an sRGB input image representing the full RGB cube ────────
  // Layout: one row per B-slice, width = N*N (R fastest, then G)
  // texel(x, y) → x = r + g*N, y = b
  const width = N * N;
  const height = N;
  const rgbBuf = Buffer.alloc(width * height * 3);

  for (let b = 0; b < N; b++) {
    for (let g = 0; g < N; g++) {
      for (let r = 0; r < N; r++) {
        const x = r + g * N;
        const y = b;
        const idx = (y * width + x) * 3;

        rgbBuf[idx + 0] = Math.round(clamp01(r / (N - 1)) * 255);
        rgbBuf[idx + 1] = Math.round(clamp01(g / (N - 1)) * 255);
        rgbBuf[idx + 2] = Math.round(clamp01(b / (N - 1)) * 255);
      }
    }
  }

  // ── Step A: sRGB → output profile ──────────────────────────────────
  // Interpret raw pixels as sRGB, transform to the target profile.
  // This simulates the gamut mapping the printer driver would apply.
  const toOutput = await sharp(rgbBuf, {
    raw: { width, height, channels: 3 },
    failOn: 'error',
  })
    .withIccProfile(spec.profileRef, { attach: false })
    .raw()
    .toBuffer({ resolveWithObject: true });

  // ── Step B: output profile → sRGB (back to display domain) ─────────
  // The pixels from Step A are now in the output color space; convert
  // back to sRGB so we know what they look like on screen.
  const backToSrgb = await sharp(toOutput.data, {
    raw: {
      width: toOutput.info.width,
      height: toOutput.info.height,
      channels: toOutput.info.channels as 3 | 4,
    },
    failOn: 'error',
  })
    .withIccProfile('srgb', { attach: false })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const data = backToSrgb.data;
  const info = backToSrgb.info;
  const ch = info.channels;

  if (ch < 3) {
    throw Object.assign(new Error(`softproof_expected_rgb: got_${ch}`), {
      code: 'softProofLut.channel_mismatch',
    });
  }

  // ── Pack into RGBA Float32Array for gl.texImage3D (RGBA32F) ────────
  // WebGL2 texImage3D expects data ordered as [R0, G0, B0, A0, R1, ...],
  // voxels in x-fastest (r), then y (g), then z (b) order.
  const rgba = new Float32Array(totalVoxels * 4);

  for (let b = 0; b < N; b++) {
    for (let g = 0; g < N; g++) {
      for (let r = 0; r < N; r++) {
        const x = r + g * N;
        const y = b;
        const srcIdx = (y * width + x) * ch;
        const dstIdx = (b * N * N + g * N + r) * 4;

        rgba[dstIdx + 0] = data[srcIdx + 0] / 255;
        rgba[dstIdx + 1] = data[srcIdx + 1] / 255;
        rgba[dstIdx + 2] = data[srcIdx + 2] / 255;
        rgba[dstIdx + 3] = 1.0;
      }
    }
  }

  const keyHash = sha256Hex(
    `softproof|profile=${spec.profileRef}|size=${N}|intent=${spec.intent}|bpc=${spec.bpc ? 1 : 0}`,
  );

  return { keyHash, size: N, rgba };
}

/**
 * Generate an identity 3D LUT (passthrough — no color change).
 * Useful as a fallback when Sharp/ICC is unavailable.
 */
export function generateIdentityLut(size: number): Float32Array {
  const N = Math.max(8, Math.min(65, Math.floor(size)));
  const rgba = new Float32Array(N * N * N * 4);

  let idx = 0;
  for (let b = 0; b < N; b++) {
    for (let g = 0; g < N; g++) {
      for (let r = 0; r < N; r++) {
        rgba[idx++] = r / (N - 1);
        rgba[idx++] = g / (N - 1);
        rgba[idx++] = b / (N - 1);
        rgba[idx++] = 1.0;
      }
    }
  }

  return rgba;
}

/**
 * Build the cache key hash for a given spec (without generating the LUT).
 */
export function softProofCacheKey(spec: SoftProofSpec): string {
  const N = Math.max(8, Math.min(65, Math.floor(spec.size)));
  return sha256Hex(
    `softproof|profile=${spec.profileRef}|size=${N}|intent=${spec.intent}|bpc=${spec.bpc ? 1 : 0}`,
  );
}
