/**
 * Sharp-based image decoder for TIFF/PNG/JPEG inputs.
 *
 * Produces a RawLinear16Image (3-channel, 16-bit RGB) suitable for
 * the proof-render pipeline.
 */

import { createRequire } from 'node:module';
import type { RawLinear16Image } from './types.js';

const require = createRequire(import.meta.url);

let sharpCache: any | null = null;

function requireSharp(): any {
  if (sharpCache) return sharpCache;
  try {
    sharpCache = require('sharp');
    return sharpCache;
  } catch (error: unknown) {
    throw Object.assign(new Error("Optional dependency 'sharp' is required for image decoding"), {
      code: 'decodeSharp.sharp_missing',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function decodeToLinear16(sourceBytes: Buffer): Promise<RawLinear16Image> {
  if (!sourceBytes || sourceBytes.length === 0) {
    throw Object.assign(new Error('Source bytes are empty'), {
      code: 'decodeSharp.empty_input',
    });
  }

  const sharp = requireSharp();

  const { data, info } = await sharp(sourceBytes, {
    unlimited: true,
    failOn: 'error',
    limitInputPixels: false,
  })
    .removeAlpha()
    .toColourspace('srgb')
    .raw({ depth: 'ushort' })
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const channels = 3 as const;

  const expectedBytes = width * height * channels * 2; // 16-bit = 2 bytes per sample
  if (data.length !== expectedBytes) {
    throw Object.assign(new Error('Decoded buffer length mismatch'), {
      code: 'decodeSharp.length_mismatch',
      detail: { expected: expectedBytes, actual: data.length, width, height },
    });
  }

  const pixels = new Uint16Array(
    data.buffer,
    data.byteOffset,
    data.byteLength / Uint16Array.BYTES_PER_ELEMENT,
  );

  return { width, height, channels, pixels: new Uint16Array(pixels) };
}
