/** Detect ColorChecker patches in image via grid pattern matching */

export interface DetectedPatch {
  row: number;
  col: number;
  centerX: number;
  centerY: number;
  avgR: number;
  avgG: number;
  avgB: number;
}

export class ColorCheckerDetector {
  /** Detect a 4x6 ColorChecker grid within the specified region */
  detect(
    pixels: Uint8Array,
    imageWidth: number,
    imageHeight: number,
    regionX: number,
    regionY: number,
    regionW: number,
    regionH: number,
  ): DetectedPatch[] {
    const patches: DetectedPatch[] = [];
    const rows = 4;
    const cols = 6;

    const patchW = regionW / cols;
    const patchH = regionH / rows;

    // Sample center of each grid cell (with 30% inset to avoid borders)
    const inset = 0.3;
    const sampleW = patchW * (1 - 2 * inset);
    const sampleH = patchH * (1 - 2 * inset);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = regionX + (c + 0.5) * patchW;
        const cy = regionY + (r + 0.5) * patchH;
        const sx = cx - sampleW / 2;
        const sy = cy - sampleH / 2;

        // Average RGB in sample region
        let sumR = 0, sumG = 0, sumB = 0, count = 0;
        for (let py = Math.floor(sy); py < Math.ceil(sy + sampleH); py++) {
          for (let px = Math.floor(sx); px < Math.ceil(sx + sampleW); px++) {
            if (px < 0 || px >= imageWidth || py < 0 || py >= imageHeight) continue;
            const idx = (py * imageWidth + px) * 4;
            sumR += pixels[idx];
            sumG += pixels[idx + 1];
            sumB += pixels[idx + 2];
            count++;
          }
        }

        if (count > 0) {
          patches.push({
            row: r,
            col: c,
            centerX: cx,
            centerY: cy,
            avgR: sumR / count,
            avgG: sumG / count,
            avgB: sumB / count,
          });
        }
      }
    }

    return patches;
  }
}
