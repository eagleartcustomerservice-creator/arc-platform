/** Brush-based selection with edge-stopping and flood fill expansion */

import { SelectionMask, type SelectionMode } from './SelectionMask';

export class QuickSelectTool {
  brushSize = 20;
  feather = 0;
  mode: SelectionMode = 'new';
  /** Edge sensitivity — higher = more edge-stopping (10-80) */
  edgeThreshold = 30;

  /** Apply brush stroke selection at the given point.
   *  Uses a two-phase approach:
   *   1. Sample the reference color at the brush center
   *   2. Flood-fill from center within brush radius, stopping at edges
   *  This gives much better edge-hugging than simple per-pixel comparison.
   */
  applyStroke(
    pixels: Uint8Array,
    width: number,
    height: number,
    cx: number,
    cy: number,
    existingMask?: SelectionMask,
  ): SelectionMask {
    const mask = existingMask
      ? (this.mode === 'new' ? new SelectionMask(width, height) : existingMask)
      : new SelectionMask(width, height);
    const x = Math.floor(cx);
    const y = Math.floor(cy);

    if (x < 0 || x >= width || y < 0 || y >= height) return mask;

    const radius = Math.floor(this.brushSize / 2);
    const r2 = radius * radius;
    const idx = (y * width + x) * 4;
    const refR = pixels[idx];
    const refG = pixels[idx + 1];
    const refB = pixels[idx + 2];
    const threshold = this.edgeThreshold;

    // Compute gradient magnitude at each pixel (Sobel-like) for edge detection
    // Pre-compute a local gradient map within the brush area + 1px border
    const diam = radius * 2 + 3;
    const ox = x - radius - 1;
    const oy = y - radius - 1;
    const gradMap = new Float32Array(diam * diam);

    for (let ly = 0; ly < diam; ly++) {
      for (let lx = 0; lx < diam; lx++) {
        const px = ox + lx;
        const py = oy + ly;
        if (px < 1 || px >= width - 1 || py < 1 || py >= height - 1) {
          gradMap[ly * diam + lx] = 255;
          continue;
        }
        // Sobel gradient magnitude (grayscale)
        const gx = luminance(pixels, (py - 1) * width + px + 1)
                  - luminance(pixels, (py - 1) * width + px - 1)
                  + 2 * luminance(pixels, py * width + px + 1)
                  - 2 * luminance(pixels, py * width + px - 1)
                  + luminance(pixels, (py + 1) * width + px + 1)
                  - luminance(pixels, (py + 1) * width + px - 1);
        const gy = luminance(pixels, (py + 1) * width + px - 1)
                  - luminance(pixels, (py - 1) * width + px - 1)
                  + 2 * luminance(pixels, (py + 1) * width + px)
                  - 2 * luminance(pixels, (py - 1) * width + px)
                  + luminance(pixels, (py + 1) * width + px + 1)
                  - luminance(pixels, (py - 1) * width + px + 1);
        gradMap[ly * diam + lx] = Math.sqrt(gx * gx + gy * gy) / 4; // normalize to ~0-255
      }
    }

    // Flood fill from center, stopping at edges (high gradient) or color boundary
    const visited = new Uint8Array(diam * diam);
    const stack: number[] = [radius + 1, radius + 1]; // center in local coords
    visited[(radius + 1) * diam + radius + 1] = 1;

    while (stack.length > 0) {
      const sy = stack.pop()!;
      const sx = stack.pop()!;
      const px = ox + sx;
      const py = oy + sy;

      // Check within brush radius
      const ddx = px - x;
      const ddy = py - y;
      if (ddx * ddx + ddy * ddy > r2) continue;

      if (px < 0 || px >= width || py < 0 || py >= height) continue;

      const pi = (py * width + px) * 4;
      const dr = Math.abs(pixels[pi] - refR);
      const dg = Math.abs(pixels[pi + 1] - refG);
      const db = Math.abs(pixels[pi + 2] - refB);
      const colorDiff = (dr + dg + db) / 3;

      // Edge stopping: combine color difference and gradient magnitude
      const grad = gradMap[sy * diam + sx];
      const edgeScore = Math.max(colorDiff, grad * 0.5);

      if (edgeScore >= threshold) continue;

      // Compute selection value with soft falloff
      const distRatio = Math.sqrt(ddx * ddx + ddy * ddy) / radius;
      const edgeFactor = 1 - edgeScore / threshold;
      const distFactor = Math.max(0, 1 - distRatio * distRatio); // quadratic falloff
      const val = edgeFactor * distFactor;

      if (this.mode === 'subtract') {
        mask.set(px, py, Math.max(0, mask.get(px, py) - val));
      } else if (this.mode === 'intersect') {
        mask.set(px, py, Math.min(mask.get(px, py), val));
      } else {
        // add or new
        mask.set(px, py, Math.max(mask.get(px, py), val));
      }

      // Expand to 4-connected neighbors
      for (const [ndx, ndy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = sx + ndx;
        const ny = sy + ndy;
        if (nx >= 0 && nx < diam && ny >= 0 && ny < diam && !visited[ny * diam + nx]) {
          visited[ny * diam + nx] = 1;
          stack.push(nx, ny);
        }
      }
    }

    return mask;
  }
}

/** Get grayscale luminance (0-255) from RGBA pixel data at flat index */
function luminance(pixels: Uint8Array, flatIdx: number): number {
  const i = flatIdx * 4;
  return 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
}
