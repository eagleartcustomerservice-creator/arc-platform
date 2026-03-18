/**
 * Server-side scopes snapshot — builds an analysis frame + histogram + vectorscope
 * from raw image bytes (TIFF/PNG/JPEG) using sharp.
 *
 * Used by the verify-fingerprint route to produce a scopes evidence artifact
 * without requiring any UI / browser context.
 */

import sharp from 'sharp';

/* ── Types ────────────────────────────────────────────── */

export interface ServerHistogram {
  binsL: number[];
  binsR: number[];
  binsG: number[];
  binsB: number[];
  max: number;
}

export interface ServerVectorscope {
  size: number;
  max: number;
  dens_u16le_base64: string;
}

export interface ServerScopes {
  analysis: {
    width: number;
    height: number;
    pixels_rgba8_base64: string;
  };
  histogram: ServerHistogram;
  vectorscope: ServerVectorscope;
}

/* ── Histogram computation ────────────────────────────── */

function computeHistogramRGBA8(pixels: Uint8Array): ServerHistogram {
  const binsL = new Uint32Array(256);
  const binsR = new Uint32Array(256);
  const binsG = new Uint32Array(256);
  const binsB = new Uint32Array(256);
  let max = 0;

  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i]!;
    const g = pixels[i + 1]!;
    const b = pixels[i + 2]!;
    const l = Math.max(0, Math.min(255, Math.round(0.30 * r + 0.59 * g + 0.11 * b)));

    binsR[r]++;
    binsG[g]++;
    binsB[b]++;
    binsL[l]++;
  }

  for (let k = 0; k < 256; k++) {
    max = Math.max(max, binsL[k]!, binsR[k]!, binsG[k]!, binsB[k]!);
  }

  return {
    binsL: Array.from(binsL),
    binsR: Array.from(binsR),
    binsG: Array.from(binsG),
    binsB: Array.from(binsB),
    max,
  };
}

/* ── Vectorscope density computation ──────────────────── */

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function computeVectorscopeDensity(
  pixels: Uint8Array,
  gridSize: number,
): { dens: Uint32Array; max: number; size: number } {
  const dens = new Uint32Array(gridSize * gridSize);
  let max = 0;

  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i]! / 255;
    const g = pixels[i + 1]! / 255;
    const b = pixels[i + 2]! / 255;

    // Rec.709 YCbCr
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const cb = (b - y) / (2 * (1 - 0.0722));
    const cr = (r - y) / (2 * (1 - 0.2126));

    const u = clamp01(0.5 + cb);
    const v = clamp01(0.5 + cr);

    const x = Math.min(gridSize - 1, Math.max(0, Math.floor(u * (gridSize - 1))));
    const yy = Math.min(gridSize - 1, Math.max(0, Math.floor((1 - v) * (gridSize - 1))));
    const idx = yy * gridSize + x;

    const val = ++dens[idx]!;
    if (val > max) max = val;
  }

  return { dens, max, size: gridSize };
}

/* ── Density downsampling ─────────────────────────────── */

function downsampleDensToU16(
  dens: Uint32Array,
  size: number,
  outSize: number,
): Uint16Array {
  const out = new Uint32Array(outSize * outSize);
  const scale = size / outSize;

  for (let oy = 0; oy < outSize; oy++) {
    const y0 = Math.floor(oy * scale);
    const y1 = Math.floor((oy + 1) * scale);
    for (let ox = 0; ox < outSize; ox++) {
      const x0 = Math.floor(ox * scale);
      const x1 = Math.floor((ox + 1) * scale);

      let sum = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          sum += dens[y * size + x]!;
        }
      }
      out[oy * outSize + ox] = sum;
    }
  }

  const out16 = new Uint16Array(outSize * outSize);
  for (let i = 0; i < out.length; i++) {
    out16[i] = Math.min(65535, out[i]!);
  }
  return out16;
}

/* ── Main entry point ─────────────────────────────────── */

/**
 * Build a scopes snapshot from raw image bytes (TIFF/PNG/JPEG).
 *
 * Uses sharp to produce a deterministic 256×256 RGBA8 analysis frame,
 * then computes histogram and vectorscope density entirely server-side.
 */
export async function buildScopesFromImageBytes(
  imageBytes: Buffer,
  analysisSize = 256,
): Promise<ServerScopes> {
  const { data, info } = await sharp(imageBytes)
    .rotate()
    .resize(analysisSize, analysisSize, { fit: 'cover' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const pixels = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);

  const histogram = computeHistogramRGBA8(pixels);

  const vs = computeVectorscopeDensity(pixels, 256);
  const dens128 = downsampleDensToU16(vs.dens, 256, 128);
  const densB64 = Buffer.from(dens128.buffer, dens128.byteOffset, dens128.byteLength).toString('base64');

  return {
    analysis: {
      width: info.width,
      height: info.height,
      pixels_rgba8_base64: Buffer.from(pixels).toString('base64'),
    },
    histogram,
    vectorscope: {
      size: 128,
      max: vs.max,
      dens_u16le_base64: densB64,
    },
  };
}
