/** Simplified PatchMatch-based content-aware fill */

import type { SelectionMask } from '../selection/SelectionMask';

export interface PatchMatchResult {
  filledPixels: Uint8ClampedArray; // RGBA output
  width: number;
  height: number;
}

export class ContentAwareFill {
  private patchSize = 7;
  private iterations = 5;

  /** Fill the selected region using PatchMatch texture synthesis */
  fill(
    pixels: Uint8Array,
    width: number,
    height: number,
    mask: SelectionMask,
  ): PatchMatchResult {
    const result = new Uint8ClampedArray(pixels.length);
    result.set(pixels);

    const bounds = mask.getBounds();
    if (!bounds) return { filledPixels: result, width, height };

    const halfPatch = Math.floor(this.patchSize / 2);

    // Simplified content-aware fill:
    // For each masked pixel, find the best matching patch from unmasked area
    for (let iter = 0; iter < this.iterations; iter++) {
      for (let y = bounds.y; y < bounds.y + bounds.h; y++) {
        for (let x = bounds.x; x < bounds.x + bounds.w; x++) {
          if (mask.get(x, y) < 0.5) continue;

          let bestDist = Infinity;
          let bestSX = x;
          let bestSY = y;

          // Search in a neighborhood for best matching patch
          const searchRadius = Math.max(bounds.w, bounds.h);
          const searchSteps = 16;

          for (let s = 0; s < searchSteps; s++) {
            const angle = (s / searchSteps) * Math.PI * 2;
            for (let r = halfPatch + 1; r < searchRadius; r += halfPatch) {
              const sx = Math.floor(x + Math.cos(angle) * r);
              const sy = Math.floor(y + Math.sin(angle) * r);

              if (sx < halfPatch || sx >= width - halfPatch || sy < halfPatch || sy >= height - halfPatch) continue;
              if (mask.get(sx, sy) > 0.5) continue; // Skip masked source pixels

              const dist = this.patchDistance(result, width, x, y, sx, sy, halfPatch);
              if (dist < bestDist) {
                bestDist = dist;
                bestSX = sx;
                bestSY = sy;
              }
            }
          }

          // Copy best patch pixel
          const dstIdx = (y * width + x) * 4;
          const srcIdx = (bestSY * width + bestSX) * 4;
          result[dstIdx] = result[srcIdx];
          result[dstIdx + 1] = result[srcIdx + 1];
          result[dstIdx + 2] = result[srcIdx + 2];
          result[dstIdx + 3] = result[srcIdx + 3];
        }
      }
    }

    return { filledPixels: result, width, height };
  }

  private patchDistance(
    pixels: Uint8ClampedArray,
    width: number,
    x1: number, y1: number,
    x2: number, y2: number,
    halfSize: number,
  ): number {
    let sum = 0;
    let count = 0;

    for (let dy = -halfSize; dy <= halfSize; dy++) {
      for (let dx = -halfSize; dx <= halfSize; dx++) {
        const px1 = x1 + dx;
        const py1 = y1 + dy;
        const px2 = x2 + dx;
        const py2 = y2 + dy;

        if (px1 < 0 || px1 >= width || py1 < 0 || px2 < 0 || px2 >= width || py2 < 0) continue;

        const i1 = (py1 * width + px1) * 4;
        const i2 = (py2 * width + px2) * 4;

        const dr = pixels[i1] - pixels[i2];
        const dg = pixels[i1 + 1] - pixels[i2 + 1];
        const db = pixels[i1 + 2] - pixels[i2 + 2];
        sum += dr * dr + dg * dg + db * db;
        count++;
      }
    }

    return count > 0 ? sum / count : Infinity;
  }
}
