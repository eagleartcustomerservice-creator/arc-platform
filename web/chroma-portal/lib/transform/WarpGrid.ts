/** Mesh warp grid with draggable control points */

export interface GridPoint {
  x: number;
  y: number;
  origX: number;
  origY: number;
}

export type GridSize = '3x3' | '4x4' | '5x5';

export class WarpGrid {
  points: GridPoint[] = [];
  cols: number;
  rows: number;
  private isDragging = false;
  private dragPointIdx = -1;
  imageWidth: number;
  imageHeight: number;

  constructor(imageWidth: number, imageHeight: number, size: GridSize = '3x3') {
    this.imageWidth = imageWidth;
    this.imageHeight = imageHeight;

    const [c, r] = size.split('x').map(Number);
    this.cols = c;
    this.rows = r;
    this.initGrid();
  }

  private initGrid(): void {
    this.points = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const x = (c / (this.cols - 1)) * this.imageWidth;
        const y = (r / (this.rows - 1)) * this.imageHeight;
        this.points.push({ x, y, origX: x, origY: y });
      }
    }
  }

  /** Change grid resolution */
  setSize(size: GridSize): void {
    const [c, r] = size.split('x').map(Number);
    this.cols = c;
    this.rows = r;
    this.initGrid();
  }

  /** Reset all points to original positions */
  reset(): void {
    for (const p of this.points) {
      p.x = p.origX;
      p.y = p.origY;
    }
  }

  /** Find the nearest control point to a position */
  findNearest(x: number, y: number, threshold = 20): number {
    let bestIdx = -1;
    let bestDist = threshold * threshold;
    for (let i = 0; i < this.points.length; i++) {
      const dx = this.points[i].x - x;
      const dy = this.points[i].y - y;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  startDrag(pointIndex: number): void {
    if (pointIndex < 0 || pointIndex >= this.points.length) return;
    this.isDragging = true;
    this.dragPointIdx = pointIndex;
  }

  updateDrag(x: number, y: number): void {
    if (!this.isDragging || this.dragPointIdx < 0) return;
    this.points[this.dragPointIdx].x = x;
    this.points[this.dragPointIdx].y = y;
  }

  endDrag(): void {
    this.isDragging = false;
    this.dragPointIdx = -1;
  }

  /** Generate a displacement map texture (Float32Array, 2 channels: dx, dy) */
  generateDisplacementMap(width: number, height: number): Float32Array {
    const map = new Float32Array(width * height * 4); // RGBA

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const normX = x / width;
        const normY = y / height;

        // Find which grid cell we're in
        const gridX = normX * (this.cols - 1);
        const gridY = normY * (this.rows - 1);
        const cellX = Math.floor(gridX);
        const cellY = Math.floor(gridY);
        const fracX = gridX - cellX;
        const fracY = gridY - cellY;

        // Bilinear interpolation of displacement
        const idx00 = Math.min(cellY, this.rows - 1) * this.cols + Math.min(cellX, this.cols - 1);
        const idx10 = Math.min(cellY, this.rows - 1) * this.cols + Math.min(cellX + 1, this.cols - 1);
        const idx01 = Math.min(cellY + 1, this.rows - 1) * this.cols + Math.min(cellX, this.cols - 1);
        const idx11 = Math.min(cellY + 1, this.rows - 1) * this.cols + Math.min(cellX + 1, this.cols - 1);

        const p00 = this.points[idx00];
        const p10 = this.points[idx10];
        const p01 = this.points[idx01];
        const p11 = this.points[idx11];

        // Displacement from original
        const dx = lerp(lerp(p00.x - p00.origX, p10.x - p10.origX, fracX),
                        lerp(p01.x - p01.origX, p11.x - p11.origX, fracX), fracY);
        const dy = lerp(lerp(p00.y - p00.origY, p10.y - p10.origY, fracX),
                        lerp(p01.y - p01.origY, p11.y - p11.origY, fracX), fracY);

        // Normalize displacement to 0-1 range (0.5 = no displacement)
        const pi = (y * width + x) * 4;
        map[pi] = 0.5 + dx / this.imageWidth;
        map[pi + 1] = 0.5 + dy / this.imageHeight;
        map[pi + 2] = 0;
        map[pi + 3] = 1;
      }
    }

    return map;
  }

  isActive(): boolean {
    return this.isDragging;
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
