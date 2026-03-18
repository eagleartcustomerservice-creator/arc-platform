import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BigTiffTiledWriter } from '../../../packages/efos/src/efos/io/tiff/BigTiffTiledWriter.js';
import type { OutputImage } from './types.js';

const require = createRequire(import.meta.url);
const moduleDir = path.dirname(fileURLToPath(import.meta.url));

const PREVIEW_QUALITY = 85;
const PROOF_DPI = 300;

let sharpCache: any | null = null;
let turboJpegCache: TurboJpegNative | null = null;
let libtiffCache: LibtiffNative | null = null;

type TurboJpegNative = {
  encodeRgb8: (args: {
    rgb8: Buffer;
    width: number;
    height: number;
    quality?: number;
  }) => Buffer | Uint8Array;
};

type LibtiffNative = {
  writeTiff16: (args: {
    rgb16: Buffer;
    width: number;
    height: number;
    iccBytes?: Buffer;
    dpi?: number;
  }) => Buffer | Uint8Array;
};

function requireSharp(): any {
  if (sharpCache) return sharpCache;

  try {
    sharpCache = require('sharp');
    return sharpCache;
  } catch (error: unknown) {
    throw Object.assign(new Error("Optional dependency 'sharp' is required for JPEG preview fallback"), {
      code: 'writeJpegPreview.sharp_missing',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}

function repoRoots(): string[] {
  return [
    process.cwd(),
    path.resolve(moduleDir, '../../../'),
    path.resolve(moduleDir, '../../../../'),
  ];
}

function asBuffer(v: Buffer | Uint8Array): Buffer {
  return Buffer.isBuffer(v) ? v : Buffer.from(v);
}

async function getTurboJpegNative(): Promise<TurboJpegNative> {
  if (turboJpegCache) return turboJpegCache;

  const roots = repoRoots();
  const localPaths = [
    ...roots.map((root) => path.join(root, 'packages', 'chroma-turbojpeg-native', 'build', 'Release', 'turbojpeg_native.node')),
    ...roots.map((root) => path.join(root, 'packages', 'chroma-turbojpeg-native')),
  ];

  for (const localPath of localPaths) {
    try {
      const mod = require(localPath) as TurboJpegNative;
      if (mod && typeof mod.encodeRgb8 === 'function') {
        turboJpegCache = mod;
        return mod;
      }
    } catch {
      // try next candidate
    }
  }

  const moduleId = '@chroma/turbojpeg-native';
  try {
    const mod = (await import(moduleId)) as Record<string, unknown>;
    const candidate = (mod.default ?? mod) as TurboJpegNative;
    if (!candidate || typeof candidate.encodeRgb8 !== 'function') {
      throw new Error('encodeRgb8 missing');
    }
    turboJpegCache = candidate;
    return candidate;
  } catch (error: unknown) {
    throw Object.assign(new Error('TurboJPEG native addon is unavailable'), {
      code: 'writeJpegPreview.native_unavailable',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}

async function getLibtiffNative(): Promise<LibtiffNative> {
  if (libtiffCache) return libtiffCache;

  const roots = repoRoots();
  const localPaths = [
    ...roots.map((root) => path.join(root, 'packages', 'chroma-libtiff-native', 'build', 'Release', 'libtiff_native.node')),
    ...roots.map((root) => path.join(root, 'packages', 'chroma-libtiff-native', 'build', 'Release', 'tiff_native.node')),
    ...roots.map((root) => path.join(root, 'packages', 'chroma-libtiff-native')),
  ];

  for (const localPath of localPaths) {
    try {
      const mod = require(localPath) as LibtiffNative;
      if (mod && typeof mod.writeTiff16 === 'function') {
        libtiffCache = mod;
        return mod;
      }
    } catch {
      // try next candidate
    }
  }

  const moduleId = '@chroma/libtiff-native';
  try {
    const mod = (await import(moduleId)) as Record<string, unknown>;
    const candidate = (mod.default ?? mod) as LibtiffNative;
    if (!candidate || typeof candidate.writeTiff16 !== 'function') {
      throw new Error('writeTiff16 missing');
    }
    libtiffCache = candidate;
    return candidate;
  } catch (error: unknown) {
    throw Object.assign(new Error('libtiff native addon is unavailable'), {
      code: 'writeTiff16.native_unavailable',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}

function ensureImageShape(img: OutputImage): void {
  if (!Number.isInteger(img.width) || !Number.isInteger(img.height) || img.width <= 0 || img.height <= 0) {
    throw Object.assign(new Error('Invalid output image geometry'), {
      code: 'exportWriters.bad_geometry',
      detail: { width: img.width, height: img.height },
    });
  }

  if (img.channels !== 3 && img.channels !== 4) {
    throw Object.assign(new Error('Unsupported channel count'), {
      code: 'exportWriters.bad_channels',
      detail: { channels: img.channels },
    });
  }

  const expectedSamples = img.width * img.height * img.channels;
  if (img.pixels.length !== expectedSamples) {
    throw Object.assign(new Error('Output pixels length mismatch'), {
      code: 'exportWriters.length_mismatch',
      detail: {
        expected_samples: expectedSamples,
        actual_samples: img.pixels.length,
      },
    });
  }
}

function toRgb8Buffer(img: OutputImage): Buffer {
  if (img.channels === 3) {
    const out = Buffer.allocUnsafe(img.width * img.height * 3);
    for (let i = 0; i < out.length; i += 1) {
      out[i] = img.pixels[i] >>> 8;
    }
    return out;
  }

  const pixelCount = img.width * img.height;
  const out = Buffer.allocUnsafe(pixelCount * 3);
  for (let p = 0; p < pixelCount; p += 1) {
    const src = p * 4;
    const dst = p * 3;

    const r = img.pixels[src];
    const g = img.pixels[src + 1];
    const b = img.pixels[src + 2];
    const a = img.pixels[src + 3];

    const invA = 65535 - a;
    const rOut = Math.round((r * a + 65535 * invA) / 65535);
    const gOut = Math.round((g * a + 65535 * invA) / 65535);
    const bOut = Math.round((b * a + 65535 * invA) / 65535);

    out[dst] = rOut >>> 8;
    out[dst + 1] = gOut >>> 8;
    out[dst + 2] = bOut >>> 8;
  }

  return out;
}

function toInterleaved16Buffer(img: OutputImage): Buffer {
  return Buffer.from(img.pixels.buffer, img.pixels.byteOffset, img.pixels.byteLength);
}

function toTightArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

function requireIccProfileBytes(img: OutputImage): Buffer {
  const icc = img.outputIccProfile;
  if (!icc || icc.length === 0) {
    throw Object.assign(new Error('embedProfile is true but output ICC profile is missing'), {
      code: 'writeTiff16.missing_output_profile',
    });
  }
  return Buffer.isBuffer(icc) ? icc : Buffer.from(icc);
}

async function writeJpegViaSharpFallback(img: OutputImage): Promise<Buffer> {
  const sharp = requireSharp();
  sharp.cache(false);

  const rgb8 = toRgb8Buffer(img);
  return await sharp(rgb8, {
    failOn: 'error',
    limitInputPixels: false,
    raw: { width: img.width, height: img.height, channels: 3 },
  })
    .toColorspace('srgb')
    .jpeg({
      quality: PREVIEW_QUALITY,
      progressive: false,
      chromaSubsampling: '4:2:0',
      mozjpeg: false,
      optimiseCoding: true,
    })
    .toBuffer();
}

async function writeTiffViaBigTiffFallback(img: OutputImage, iccProfileBytes?: Buffer): Promise<Buffer> {
  const bytes16 = toInterleaved16Buffer(img);
  const outPath = path.join(os.tmpdir(), `chroma-${randomUUID()}.tiff`);

  const writer = new BigTiffTiledWriter({
    outPath,
    imageWidthPx: img.width,
    imageHeightPx: img.height,
    tileWidthPx: img.width,
    tileHeightPx: img.height,
    lockedDpi: PROOF_DPI,
    compression: 'none',
    iccProfileBytes,
    softwareTag: 'Chroma Render Worker v0.1.0',
  });

  try {
    await writer.open();
    await writer.writeTile({
      tx: 0,
      ty: 0,
      w: img.width,
      h: img.height,
      bytes: toTightArrayBuffer(bytes16),
    });
    await writer.finalize();
    return await fs.readFile(outPath);
  } finally {
    await fs.unlink(outPath).catch(() => undefined);
  }
}

export async function writeJpegPreview(img: OutputImage): Promise<Buffer> {
  ensureImageShape(img);

  try {
    const turbo = await getTurboJpegNative();
    const rgb8 = toRgb8Buffer(img);
    const encoded = turbo.encodeRgb8({
      rgb8,
      width: img.width,
      height: img.height,
      quality: PREVIEW_QUALITY,
    });
    const jpeg = asBuffer(encoded);
    if (jpeg.length === 0) {
      throw Object.assign(new Error('TurboJPEG returned empty buffer'), { code: 'writeJpegPreview.empty' });
    }
    return jpeg;
  } catch (error: unknown) {
    try {
      return await writeJpegViaSharpFallback(img);
    } catch (fallbackError: unknown) {
      throw Object.assign(new Error('Failed to write JPEG preview'), {
        code: 'writeJpegPreview.failed',
        detail: {
          native: error instanceof Error ? error.message : String(error),
          fallback: fallbackError instanceof Error ? fallbackError.message : String(fallbackError),
        },
      });
    }
  }
}

export async function writeTiff16(img: OutputImage, embedProfile: boolean): Promise<Buffer> {
  ensureImageShape(img);
  if (img.channels !== 3) {
    throw Object.assign(new Error('TIFF16 writer currently supports RGB (3 channels) only'), {
      code: 'writeTiff16.channels_unsupported',
      detail: { channels: img.channels },
    });
  }

  const bytes16 = toInterleaved16Buffer(img);
  const iccProfileBytes = embedProfile ? requireIccProfileBytes(img) : undefined;

  try {
    const libtiff = await getLibtiffNative();
    const out = libtiff.writeTiff16({
      rgb16: bytes16,
      width: img.width,
      height: img.height,
      dpi: PROOF_DPI,
      iccBytes: iccProfileBytes,
    });
    const tiff = asBuffer(out);
    if (tiff.length === 0) {
      throw Object.assign(new Error('libtiff returned empty buffer'), { code: 'writeTiff16.empty' });
    }
    return tiff;
  } catch (error: unknown) {
    try {
      return await writeTiffViaBigTiffFallback(img, iccProfileBytes);
    } catch (fallbackError: unknown) {
      throw Object.assign(new Error('Failed to write TIFF16 artifact'), {
        code: 'writeTiff16.failed',
        detail: {
          native: error instanceof Error ? error.message : String(error),
          fallback: fallbackError instanceof Error ? fallbackError.message : String(fallbackError),
        },
      });
    }
  }
}
