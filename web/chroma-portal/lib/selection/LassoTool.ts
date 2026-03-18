/** Freehand, polygonal, and magnetic lasso selection tools */

import { SelectionMask, type SelectionMode } from './SelectionMask';

export type LassoVariant = 'freehand' | 'polygonal' | 'magnetic';

export class LassoTool {
  variant: LassoVariant = 'freehand';
  feather = 0;
  antiAlias = true;
  mode: SelectionMode = 'new';

  /** Search radius for magnetic edge snapping (pixels) */
  magneticRadius = 10;

  private points: Array<{ x: number; y: number }> = [];
  private isDrawing = false;

  /** Cached pixel data and gradient map for magnetic variant */
  private magneticPixels: Uint8Array | null = null;
  private magneticWidth = 0;
  private magneticHeight = 0;
  private gradientMap: Float32Array | null = null;

  /** Provide pixel data for magnetic edge detection.
   *  Call this before starting a magnetic lasso stroke.
   */
  setPixelData(pixels: Uint8Array, width: number, height: number): void {
    this.magneticPixels = pixels;
    this.magneticWidth = width;
    this.magneticHeight = height;
    // Pre-compute Sobel gradient magnitude for the entire image
    this.gradientMap = computeGradientMap(pixels, width, height);
  }

  startDraw(x: number, y: number): void {
    const snapped = this.variant === 'magnetic' ? this.snapToEdge(x, y) : { x, y };
    this.points = [snapped];
    this.isDrawing = true;
  }

  addPoint(x: number, y: number): void {
    if (!this.isDrawing) return;
    const snapped = this.variant === 'magnetic' ? this.snapToEdge(x, y) : { x, y };
    this.points.push(snapped);
  }

  /** For freehand: continuous tracking. For magnetic: edge-snapped tracking. */
  trackPoint(x: number, y: number): void {
    if (!this.isDrawing) return;

    if (this.variant === 'magnetic') {
      const last = this.points[this.points.length - 1];
      const dx = x - last.x;
      const dy = y - last.y;
      // Add anchor points every ~8px of cursor travel
      if (dx * dx + dy * dy >= 64) {
        const snapped = this.snapToEdge(x, y);
        this.points.push(snapped);
      }
    } else if (this.variant === 'freehand') {
      const last = this.points[this.points.length - 1];
      const dx = x - last.x;
      const dy = y - last.y;
      if (dx * dx + dy * dy >= 4) {
        this.points.push({ x, y });
      }
    }
  }

  endDraw(imageWidth: number, imageHeight: number): SelectionMask | null {
    if (!this.isDrawing || this.points.length < 3) {
      this.isDrawing = false;
      this.points = [];
      return null;
    }
    this.isDrawing = false;

    const mask = new SelectionMask(imageWidth, imageHeight);

    // Rasterize polygon using scanline fill
    const pts = this.points;
    const minY = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.y))));
    const maxY = Math.min(imageHeight - 1, Math.ceil(Math.max(...pts.map((p) => p.y))));

    for (let y = minY; y <= maxY; y++) {
      const intersections: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        const p1 = pts[i];
        const p2 = pts[j];

        if ((p1.y <= y && p2.y > y) || (p2.y <= y && p1.y > y)) {
          const t = (y - p1.y) / (p2.y - p1.y);
          intersections.push(p1.x + t * (p2.x - p1.x));
        }
      }

      intersections.sort((a, b) => a - b);

      for (let i = 0; i < intersections.length - 1; i += 2) {
        const x1 = Math.max(0, Math.floor(intersections[i]));
        const x2 = Math.min(imageWidth - 1, Math.ceil(intersections[i + 1]));
        for (let x = x1; x <= x2; x++) {
          mask.set(x, y, 1);
        }
      }
    }

    if (this.feather > 0) mask.feather(this.feather);
    this.points = [];
    this.magneticPixels = null;
    this.gradientMap = null;
    return mask;
  }

  getPoints(): Array<{ x: number; y: number }> {
    return this.points;
  }

  isActive(): boolean {
    return this.isDrawing;
  }

  cancel(): void {
    this.isDrawing = false;
    this.points = [];
    this.magneticPixels = null;
    this.gradientMap = null;
  }

  /** Snap a cursor position to the nearest strong edge within magneticRadius */
  private snapToEdge(x: number, y: number): { x: number; y: number } {
    if (!this.gradientMap || !this.magneticPixels) return { x, y };

    const w = this.magneticWidth;
    const h = this.magneticHeight;
    const grad = this.gradientMap;
    const r = this.magneticRadius;

    const cx = Math.floor(x);
    const cy = Math.floor(y);
    let bestX = cx;
    let bestY = cy;
    let bestGrad = -1;

    // Search within radius for the pixel with highest gradient magnitude
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const px = cx + dx;
        const py = cy + dy;
        if (px < 0 || px >= w || py < 0 || py >= h) continue;

        const g = grad[py * w + px];
        // Weight by proximity — prefer closer edges
        const distWeight = 1 - Math.sqrt(dx * dx + dy * dy) / r;
        const score = g * (0.3 + 0.7 * distWeight);

        if (score > bestGrad) {
          bestGrad = score;
          bestX = px;
          bestY = py;
        }
      }
    }

    // Only snap if a strong enough edge was found (>15 gradient magnitude)
    if (bestGrad > 15) {
      return { x: bestX, y: bestY };
    }
    return { x, y };
  }
}

/** Compute Sobel gradient magnitude for the entire image.
 *  Returns a Float32Array of size width*height with gradient values 0-255.
 */
function computeGradientMap(pixels: Uint8Array, width: number, height: number): Float32Array {
  const map = new Float32Array(width * height);

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      // Sobel on grayscale luminance
      const tl = lum(pixels, ((y - 1) * width + x - 1) * 4);
      const tc = lum(pixels, ((y - 1) * width + x) * 4);
      const tr = lum(pixels, ((y - 1) * width + x + 1) * 4);
      const ml = lum(pixels, (y * width + x - 1) * 4);
      const mr = lum(pixels, (y * width + x + 1) * 4);
      const bl = lum(pixels, ((y + 1) * width + x - 1) * 4);
      const bc = lum(pixels, ((y + 1) * width + x) * 4);
      const br = lum(pixels, ((y + 1) * width + x + 1) * 4);

      const gx = -tl - 2 * ml - bl + tr + 2 * mr + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      map[y * width + x] = Math.sqrt(gx * gx + gy * gy) / 4;
    }
  }

  return map;
}

function lum(pixels: Uint8Array, i: number): number {
  return 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
}
