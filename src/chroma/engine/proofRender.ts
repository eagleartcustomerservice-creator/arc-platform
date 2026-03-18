/**
 * Proof Render Kernel v1
 *
 * Unified orchestrator for the color-managed proof render pipeline:
 *   decode → recipe → ICC transform → TIFF encode → SHA-256 fingerprint
 *
 * This is the single authoritative kernel for CMS proof rendering.
 */

import crypto from 'node:crypto';
import { decodeToLinear16 } from './decodeSharp.js';
import { applyRecipeToLinear16 } from './executeRecipe.js';
import { writeTiff16 } from './exportWriters.js';
import { buildCanonicalRecipe, canonicalRecipeHash } from './recipeCanonical.js';
import type { CpcSnapshot, CanonicalRecipe } from './recipeCanonical.js';
import type { RenderProfile } from './renderProfiles.js';
import type { OutputImage, Working16Image } from './types.js';

export type ProofRenderInput = {
  sourceBytes: Buffer;
  graphJson: string;
  cpcSnapshot: CpcSnapshot;
  srcIccBytes: Buffer;
  dstIccBytes: Buffer;
  renderProfile: RenderProfile;
};

export type ProofRenderResult = {
  tiffBuffer: Buffer;
  sha256: string;
  width: number;
  height: number;
  iccTransformed: boolean;
  canonicalRecipe: CanonicalRecipe;
  canonicalRecipeHash: string;
};

type LcmsConvertArgs = {
  rgb16: Buffer;
  width: number;
  height: number;
  srcIccBytes: Buffer;
  dstIccBytes: Buffer;
  intent?: 'relative_colorimetric' | 'perceptual' | 'absolute_colorimetric' | 'saturation';
  blackPointComp?: boolean;
};

type LcmsNative = {
  convertRgb16: (args: LcmsConvertArgs) => Buffer | Uint8Array;
};

/**
 * Execute the full proof render pipeline.
 *
 * 1. Decode source via Sharp → RawLinear16Image
 * 2. Build canonical recipe from CMS edit graph
 * 3. Apply recipe (tone, WB, transform) → Working16Image
 * 4. ICC color transform (working → output via lcms2-native)
 * 5. Encode as TIFF16 with embedded ICC
 * 6. SHA-256 hash the output
 */
export async function renderProof(input: ProofRenderInput): Promise<ProofRenderResult> {
  const { sourceBytes, graphJson, cpcSnapshot, srcIccBytes, dstIccBytes, renderProfile } = input;

  // Step 1: Decode
  const linear = await decodeToLinear16(sourceBytes);

  // Step 2: Build canonical recipe
  const recipe = buildCanonicalRecipe(graphJson, cpcSnapshot);
  const recipeHash = canonicalRecipeHash(recipe);

  // Step 3: Apply recipe ops (crop, rotate, WB, exposure, contrast, curves, etc.)
  const working = await applyRecipeToLinear16(linear, recipe);

  // Step 4: ICC color transform
  let output: OutputImage;
  let iccTransformed = false;

  try {
    output = await iccTransform(working, srcIccBytes, dstIccBytes, renderProfile);
    iccTransformed = true;
  } catch (error: unknown) {
    // Graceful fallback: skip ICC transform, pass working pixels through
    // with the destination ICC embedded as metadata-only.
    output = {
      width: working.width,
      height: working.height,
      channels: working.channels,
      pixels: working.pixels,
      outputIccProfile: dstIccBytes,
    };
    iccTransformed = false;
  }

  // Step 5: Encode TIFF16
  const tiffBuffer = await writeTiff16(output, true);

  // Step 6: SHA-256
  const sha256 = crypto.createHash('sha256').update(tiffBuffer).digest('hex');

  return {
    tiffBuffer,
    sha256,
    width: output.width,
    height: output.height,
    iccTransformed,
    canonicalRecipe: recipe,
    canonicalRecipeHash: recipeHash,
  };
}

/**
 * ICC color space transform via lcms2-native.
 * Converts working-space pixels to output-space using LittleCMS.
 */
async function iccTransform(
  working: Working16Image,
  srcIccBytes: Buffer,
  dstIccBytes: Buffer,
  profile: RenderProfile,
): Promise<OutputImage> {
  if (working.channels !== 3) {
    throw Object.assign(new Error('ICC transform requires 3-channel RGB'), {
      code: 'proofRender.icc.channels_unsupported',
      detail: { channels: working.channels },
    });
  }

  const lcms = await loadLcmsNative();

  const rgb16 = Buffer.from(
    working.pixels.buffer,
    working.pixels.byteOffset,
    working.pixels.byteLength,
  );

  const converted = lcms.convertRgb16({
    rgb16,
    width: working.width,
    height: working.height,
    srcIccBytes,
    dstIccBytes,
    intent: profile.iccIntent,
    blackPointComp: profile.blackPointCompensation,
  });

  const convertedBuffer = Buffer.isBuffer(converted) ? converted : Buffer.from(converted);
  const expectedBytes = working.width * working.height * 3 * 2;

  if (convertedBuffer.length !== expectedBytes) {
    throw Object.assign(new Error('LCMS output length mismatch'), {
      code: 'proofRender.icc.length_mismatch',
      detail: { expected: expectedBytes, actual: convertedBuffer.length },
    });
  }

  const convertedPixels = new Uint16Array(
    convertedBuffer.buffer,
    convertedBuffer.byteOffset,
    convertedBuffer.byteLength / Uint16Array.BYTES_PER_ELEMENT,
  );

  return {
    width: working.width,
    height: working.height,
    channels: working.channels,
    pixels: new Uint16Array(convertedPixels),
    outputIccProfile: Buffer.from(dstIccBytes),
  };
}

// ── LCMS native addon resolution ──

import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const moduleDir = path.dirname(fileURLToPath(import.meta.url));

let lcmsCache: LcmsNative | null = null;

async function loadLcmsNative(): Promise<LcmsNative> {
  if (lcmsCache) return lcmsCache;

  const roots = [
    process.cwd(),
    path.resolve(moduleDir, '../../../'),
    path.resolve(moduleDir, '../../../../'),
  ];

  for (const root of roots) {
    const nodePath = path.join(root, 'packages', 'lcms2-native', 'build', 'Release', 'lcms2_native.node');
    try {
      const mod = require(nodePath) as LcmsNative;
      if (mod && typeof mod.convertRgb16 === 'function') {
        lcmsCache = mod;
        return mod;
      }
    } catch {
      // try next candidate
    }
  }

  const moduleId = '@efos/lcms2-native';
  try {
    const mod = (await import(moduleId)) as Record<string, unknown>;
    const candidate = (mod.default ?? mod) as LcmsNative;
    if (!candidate || typeof candidate.convertRgb16 !== 'function') {
      throw new Error('convertRgb16 function missing');
    }
    lcmsCache = candidate;
    return candidate;
  } catch (error: unknown) {
    throw Object.assign(new Error('LCMS2 native addon is unavailable'), {
      code: 'proofRender.lcms_unavailable',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}
