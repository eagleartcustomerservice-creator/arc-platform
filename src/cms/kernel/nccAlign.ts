/**
 * NCC Alignment Engine — Normalized Cross-Correlation for image stitching.
 *
 * Pure math module, no Sharp dependency.
 * Designed for copy-stand fine art captures: translation + minor rotation only.
 */

export type PositionHint = 'left-right' | 'top-bottom' | 'auto';

export interface AlignmentResult {
  offsetX: number;
  offsetY: number;
  rotation: number;
  confidence: number;
}

/**
 * Convert a 16-bit RGB interleaved buffer to float32 grayscale (BT.709 luminance).
 * Input: Buffer with Uint16LE values, 3 channels per pixel.
 */
/**
 * Convert an RGB buffer to float32 grayscale (BT.709 luminance).
 * Supports both uint8 (3 bytes/pixel) and uint16LE (6 bytes/pixel) input —
 * auto-detected from buffer size vs pixel count.
 */
export function rgbToGrayscale(rgb: Buffer, width: number, height: number): Float32Array {
  const pixelCount = width * height;
  const is16bit = rgb.length >= pixelCount * 6;
  const bpp = is16bit ? 6 : 3;
  const maxVal = is16bit ? 65535 : 255;
  const safePixels = Math.min(pixelCount, Math.floor(rgb.length / bpp));
  const gray = new Float32Array(pixelCount);
  for (let i = 0; i < safePixels; i++) {
    const offset = i * bpp;
    let r: number, g: number, b: number;
    if (is16bit) {
      r = rgb.readUInt16LE(offset) / maxVal;
      g = rgb.readUInt16LE(offset + 2) / maxVal;
      b = rgb.readUInt16LE(offset + 4) / maxVal;
    } else {
      r = rgb[offset] / maxVal;
      g = rgb[offset + 1] / maxVal;
      b = rgb[offset + 2] / maxVal;
    }
    gray[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return gray;
}

/**
 * Compute NCC between two grayscale images at a given translation offset.
 * Returns correlation coefficient in [-1, 1].
 */
export function computeNCC(
  a: Float32Array, b: Float32Array,
  aW: number, aH: number,
  bW: number, bH: number,
  dx: number, dy: number,
): number {
  const x0a = Math.max(0, dx);
  const y0a = Math.max(0, dy);
  const x1a = Math.min(aW, bW + dx);
  const y1a = Math.min(aH, bH + dy);

  const overlapW = x1a - x0a;
  const overlapH = y1a - y0a;
  if (overlapW <= 0 || overlapH <= 0) return -1;

  const n = overlapW * overlapH;
  let sumA = 0, sumB = 0, sumAA = 0, sumBB = 0, sumAB = 0;

  for (let row = 0; row < overlapH; row++) {
    const ya = y0a + row;
    const yb = ya - dy;
    for (let col = 0; col < overlapW; col++) {
      const xa = x0a + col;
      const xb = xa - dx;
      const va = a[ya * aW + xa];
      const vb = b[yb * bW + xb];
      sumA += va;
      sumB += vb;
      sumAA += va * va;
      sumBB += vb * vb;
      sumAB += va * vb;
    }
  }

  const denom = Math.sqrt((sumAA - sumA * sumA / n) * (sumBB - sumB * sumB / n));
  if (denom < 1e-12) return 0;
  return (sumAB - sumA * sumB / n) / denom;
}

/**
 * Find the best translation offset between two grayscale images.
 * Searches the overlap region based on position hint.
 */
export function findBestOffset(
  a: Float32Array, aW: number, aH: number,
  b: Float32Array, bW: number, bH: number,
  hint: PositionHint,
): AlignmentResult {
  const results: Array<{ dx: number; dy: number; ncc: number }> = [];

  const searchOneOrientation = (isHorizontal: boolean) => {
    if (isHorizontal) {
      const expectedDx = -(aW * 0.25);
      const searchRangeX = Math.round(aW * 0.2);
      const searchRangeY = Math.round(aH * 0.05);
      for (let dx = Math.round(expectedDx) - searchRangeX; dx <= Math.round(expectedDx) + searchRangeX; dx += 2) {
        for (let dy = -searchRangeY; dy <= searchRangeY; dy += 2) {
          const ncc = computeNCC(a, b, aW, aH, bW, bH, dx, dy);
          results.push({ dx, dy, ncc });
        }
      }
    } else {
      const expectedDy = -(aH * 0.25);
      const searchRangeX = Math.round(aW * 0.05);
      const searchRangeY = Math.round(aH * 0.2);
      for (let dy = Math.round(expectedDy) - searchRangeY; dy <= Math.round(expectedDy) + searchRangeY; dy += 2) {
        for (let dx = -searchRangeX; dx <= searchRangeX; dx += 2) {
          const ncc = computeNCC(a, b, aW, aH, bW, bH, dx, dy);
          results.push({ dx, dy, ncc });
        }
      }
    }
  };

  if (hint === 'left-right' || hint === 'auto') searchOneOrientation(true);
  if (hint === 'top-bottom' || hint === 'auto') searchOneOrientation(false);

  if (results.length === 0) {
    return { offsetX: 0, offsetY: 0, rotation: 0, confidence: 0 };
  }

  let best = results[0];
  for (const r of results) {
    if (r.ncc > best.ncc) best = r;
  }

  // Sub-pixel refinement: search ±1 around peak
  for (let dx = best.dx - 1; dx <= best.dx + 1; dx++) {
    for (let dy = best.dy - 1; dy <= best.dy + 1; dy++) {
      const ncc = computeNCC(a, b, aW, aH, bW, bH, dx, dy);
      if (ncc > best.ncc) best = { dx, dy, ncc };
    }
  }

  return {
    offsetX: best.dx,
    offsetY: best.dy,
    rotation: 0,
    confidence: Math.max(0, best.ncc),
  };
}
