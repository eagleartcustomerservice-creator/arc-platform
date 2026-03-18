/** Flood-fill selection using Euclidean distance in RGB color space */

import { SelectionMask, type SelectionMode } from './SelectionMask';

export class MagicWandTool {
  tolerance = 32;     // 0-255 (Euclidean distance threshold)
  contiguous = true;  // contiguous vs global
  feather = 0;
  antiAlias = true;
  mode: SelectionMode = 'new';

  /**
   * Select from pixel data at the given click point.
   *
   * @param refColor Optional known-good reference RGB [r,g,b] (0-255) from
   *   samplePixelAt. When provided, this is used instead of reading from the
   *   pixel buffer — avoids any Y-flip or coordinate mismatch issues.
   */
  select(
    pixels: Uint8Array,
    width: number,
    height: number,
    clickX: number,
    clickY: number,
    refColor?: [number, number, number],
  ): SelectionMask {
    const mask = new SelectionMask(width, height);
    const x = Math.floor(clickX);
    const y = Math.floor(clickY);

    if (x < 0 || x >= width || y < 0 || y >= height) return mask;

    // Use provided reference color or sample from pixel buffer
    let targetR: number, targetG: number, targetB: number;
    if (refColor) {
      [targetR, targetG, targetB] = refColor;
    } else {
      const idx = (y * width + x) * 4;
      targetR = pixels[idx];
      targetG = pixels[idx + 1];
      targetB = pixels[idx + 2];
    }

    // Euclidean distance threshold — squared to avoid sqrt in inner loop
    const tolSq = this.tolerance * this.tolerance;
    // Soft edge range for anti-aliased boundary
    const softEdge = this.antiAlias;
    const outerSq = softEdge ? tolSq * 2.0 : tolSq;

    if (this.contiguous) {
      // Flood fill using Euclidean distance
      const visited = new Uint8Array(width * height);
      const stack: number[] = [x, y];

      while (stack.length > 0) {
        const cy = stack.pop()!;
        const cx = stack.pop()!;
        if (cx < 0 || cx >= width || cy < 0 || cy >= height) continue;
        const pi = cy * width + cx;
        if (visited[pi]) continue;
        visited[pi] = 1;

        const ri = pi * 4;
        const dr = pixels[ri] - targetR;
        const dg = pixels[ri + 1] - targetG;
        const db = pixels[ri + 2] - targetB;
        const distSq = dr * dr + dg * dg + db * db;

        if (distSq <= outerSq) {
          const val = distSq <= tolSq ? 1.0
            : softEdge ? 1.0 - (distSq - tolSq) / (outerSq - tolSq) : 1.0;
          mask.set(cx, cy, val);
          // Only expand from pixels within the hard tolerance
          if (distSq <= tolSq) {
            stack.push(cx + 1, cy);
            stack.push(cx - 1, cy);
            stack.push(cx, cy + 1);
            stack.push(cx, cy - 1);
          }
        }
      }
    } else {
      // Global (non-contiguous) — select all matching pixels
      for (let py = 0; py < height; py++) {
        for (let px = 0; px < width; px++) {
          const ri = (py * width + px) * 4;
          const dr = pixels[ri] - targetR;
          const dg = pixels[ri + 1] - targetG;
          const db = pixels[ri + 2] - targetB;
          const distSq = dr * dr + dg * dg + db * db;

          if (distSq <= outerSq) {
            const val = distSq <= tolSq ? 1.0
              : softEdge ? 1.0 - (distSq - tolSq) / (outerSq - tolSq) : 1.0;
            mask.set(px, py, val);
          }
        }
      }
    }

    if (this.feather > 0) mask.feather(this.feather);
    return mask;
  }
}
