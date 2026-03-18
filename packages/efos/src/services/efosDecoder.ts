/**
 * EFOS Strip-Based Decoder + Real TIFF Decoder
 *
 * Defines the Rgb16StripDecoder interface and provides a stub
 * implementation that wraps a DecodedImage (from Stage 1/2 TiffDecoderStub)
 * by promoting RGB8 pixels to RGB16 and serving them as strips.
 *
 * Also provides SharpTiffDecoder — the production Option A decoder:
 *   - Reads real 8-bit and 16-bit TIFF files via sharp
 *   - Extracts embedded ICC profile (lane S / lane P assignment)
 *   - 16-bit internal processing path: decoded as Uint16LE raw buffer
 *   - Alpha stripped before output
 */

import type { DecodedImage, ImageDecoder, ImageMeta, Rgb16StripDecoder } from '../types/efosRip.js';

/**
 * Stub strip decoder that wraps an already-decoded RGB8/RGB16 image.
 *
 * For 8-bit input: promotes to 16-bit via val × 257 (maps 0–255 → 0–65535).
 * For 16-bit input: copies strip directly from the pixel buffer.
 *
 * Used for testing and FEP. Production replaces with real TIFF strip reader
 * that reads strips from disk on demand.
 */
export class Rgb8ToRgb16StripAdapter implements Rgb16StripDecoder {
  private decoded: DecodedImage;

  constructor(decoded: DecodedImage) {
    if (decoded.channels !== 3) {
      throw new Error(`Rgb8ToRgb16StripAdapter requires 3-channel input, got ${decoded.channels}`);
    }
    this.decoded = decoded;
  }

  meta(): ImageMeta {
    return {
      width_px: this.decoded.width,
      height_px: this.decoded.height,
      bits_per_channel: 16,
      channels: 3,
    };
  }

  async readRgb16Strip(y0: number, h: number): Promise<Uint16Array> {
    const { width, height, pixels, bitDepth } = this.decoded;
    const actualH = Math.min(h, height - y0);
    if (actualH <= 0) {
      return new Uint16Array(0);
    }

    const channels = 3;
    const output = new Uint16Array(width * actualH * channels);

    if (bitDepth === 8) {
      // Promote 8-bit → 16-bit: val16 = val8 × 257 (exact mapping 0→0, 255→65535)
      const srcStride = width * channels;
      for (let row = 0; row < actualH; row++) {
        const srcOffset = (y0 + row) * srcStride;
        const dstOffset = row * width * channels;
        for (let i = 0; i < width * channels; i++) {
          output[dstOffset + i] = pixels[srcOffset + i] * 257;
        }
      }
    } else {
      // Already 16-bit: read Uint16LE from buffer
      const bytesPerPixel = channels * 2;
      const srcStride = width * bytesPerPixel;
      for (let row = 0; row < actualH; row++) {
        const srcOffset = (y0 + row) * srcStride;
        const dstOffset = row * width * channels;
        for (let i = 0; i < width * channels; i++) {
          output[dstOffset + i] = pixels.readUInt16LE(srcOffset + i * 2);
        }
      }
    }

    return output;
  }
}
// ── SharpTiffDecoder (Option A production decoder) ───────────────

/**
 * Production TIFF decoder using sharp.
 *
 * Implements the full Option A decode contract:
 *   - 8-bit TIFFs  → raw RGB8 buffer (Uint8, sRGB-normalized)
 *   - 16-bit TIFFs → raw RGB16 LE buffer (Uint16LE, rgb16 colorspace)
 *   - Alpha channel stripped before output
 *   - Embedded ICC profile extracted into DecodedImage.iccProfile
 *     → drives lane assignment: S (present) or P (pass-through)
 *
 * Internal pipeline stays 16-bit; downstream color/calibration/screening
 * stages receive the full 16-bit buffer. The Raster Pack stage outputs
 * RGB8 interleaved after error-diffusion quantization.
 */
export class SharpTiffDecoder implements ImageDecoder {
  async decode(input: Buffer): Promise<DecodedImage> {
    // Lazy-load sharp so that environments without native bindings can still
    // import this module and use TiffDecoderStub.
    const { default: sharp } = await import('sharp');

    const img = sharp(input, { sequentialRead: true });
    const meta = await img.metadata();

    const width = meta.width;
    const height = meta.height;

    if (!width || !height) {
      throw Object.assign(
        new Error('SharpTiffDecoder: cannot determine image dimensions from TIFF'),
        { code: 'DECODE_NO_DIMENSIONS' },
      );
    }

    // Determine native bit depth from sharp metadata:
    //   'uchar'  = 8-bit unsigned  → output 8-bit raw
    //   'ushort' = 16-bit unsigned → output 16-bit raw (LE)
    const bitDepth: 8 | 16 = meta.depth === 'ushort' ? 16 : 8;

    // Detect original color space — grayscale sources need special handling
    // in the color pipeline (Gray ICC → AdobeRGB normalization).
    // Cast to loose types because sharp metadata can return values outside
    // its narrow TypeScript unions (e.g. channels=1 for grayscale TIFFs).
    const rawChannels = meta.channels as number | undefined;
    const rawSpace = meta.space as string | undefined;
    const isGrayscale =
      rawChannels === 1 ||
      rawSpace === 'b-w' ||
      rawSpace === 'bw' ||
      rawSpace === 'grey';
    const sourceColorSpace: 'rgb' | 'gray' = isGrayscale ? 'gray' : 'rgb';

    // Extract embedded ICC profile if present — drives color lane assignment
    const iccProfile = meta.icc ? Buffer.from(meta.icc) : undefined;

    let rawData: Buffer;

    if (bitDepth === 16) {
      // 16-bit path: toColorspace('rgb16') preserves bit depth;
      // raw({ depth: 'ushort' }) gives interleaved Uint16LE bytes
      // For grayscale sources: sharp replicates gray→RGB (R=G=B=gray_value)
      const { data } = await sharp(input, { sequentialRead: true })
        .removeAlpha()
        .toColorspace('rgb16')
        .raw({ depth: 'ushort' })
        .toBuffer({ resolveWithObject: true });
      rawData = data;
    } else {
      // 8-bit path: normalize to sRGB, raw Uint8
      // For grayscale sources: sharp replicates gray→RGB (R=G=B=gray_value)
      const { data } = await sharp(input, { sequentialRead: true })
        .removeAlpha()
        .toColorspace('srgb')
        .raw()
        .toBuffer({ resolveWithObject: true });
      rawData = data;
    }

    return {
      pixels: rawData,
      width,
      height,
      channels: 3,
      bitDepth,
      iccProfile,
      format: 'tiff',
      sourceColorSpace,
    };
  }

  supportedFormats(): string[] {
    return ['tiff', 'tif'];
  }
}