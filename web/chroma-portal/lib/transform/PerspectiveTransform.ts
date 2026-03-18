/** 4-corner perspective transform — computes 3x3 homography matrix */

export interface PerspectiveCorners {
  tl: { x: number; y: number };
  tr: { x: number; y: number };
  bl: { x: number; y: number };
  br: { x: number; y: number };
}

export class PerspectiveTransform {
  private corners: PerspectiveCorners;
  private isDragging = false;
  private activeCorner: keyof PerspectiveCorners | null = null;

  constructor(width: number, height: number) {
    this.corners = {
      tl: { x: 0, y: 0 },
      tr: { x: width, y: 0 },
      bl: { x: 0, y: height },
      br: { x: width, y: height },
    };
  }

  getCorners(): PerspectiveCorners {
    return this.corners;
  }

  /** Compute the 3x3 homography matrix from source rect to warped corners */
  getHomography(width: number, height: number): number[] {
    // Source corners (normalized 0-1)
    const src = [
      [0, 0], [1, 0], [0, 1], [1, 1],
    ];

    // Destination corners (normalized)
    const dst = [
      [this.corners.tl.x / width, this.corners.tl.y / height],
      [this.corners.tr.x / width, this.corners.tr.y / height],
      [this.corners.bl.x / width, this.corners.bl.y / height],
      [this.corners.br.x / width, this.corners.br.y / height],
    ];

    return computeHomography(src, dst);
  }

  startDrag(corner: keyof PerspectiveCorners): void {
    this.isDragging = true;
    this.activeCorner = corner;
  }

  updateDrag(x: number, y: number): void {
    if (!this.isDragging || !this.activeCorner) return;
    this.corners[this.activeCorner] = { x, y };
  }

  endDrag(): void {
    this.isDragging = false;
    this.activeCorner = null;
  }

  isActive(): boolean {
    return this.isDragging;
  }

  reset(width: number, height: number): void {
    this.corners = {
      tl: { x: 0, y: 0 },
      tr: { x: width, y: 0 },
      bl: { x: 0, y: height },
      br: { x: width, y: height },
    };
  }
}

/** Compute 3x3 homography from 4 point correspondences using DLT */
function computeHomography(src: number[][], dst: number[][]): number[] {
  // Simplified DLT (Direct Linear Transform) for 4-point correspondence
  // Returns flat 3x3 matrix [a,b,c, d,e,f, g,h,1]
  const A: number[][] = [];

  for (let i = 0; i < 4; i++) {
    const [sx, sy] = src[i];
    const [dx, dy] = dst[i];

    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy, -dx]);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy, -dy]);
  }

  // Solve using SVD approximation (simplified for 4-point case)
  // For production, use proper SVD. Here we use the adjugate method.
  const h = solveHomogeneous(A);

  // Normalize so h[8] = 1
  const scale = h[8] || 1;
  return h.map((v) => v / scale);
}

/** Solve Ah = 0 by finding the null space (simplified Gaussian elimination) */
function solveHomogeneous(A: number[][]): number[] {
  const n = A[0].length;
  const m = A.length;

  // Augmented matrix for Gaussian elimination
  const M = A.map((row) => [...row]);

  // Forward elimination
  for (let col = 0; col < Math.min(m, n - 1); col++) {
    // Find pivot
    let maxVal = Math.abs(M[col][col]);
    let maxRow = col;
    for (let row = col + 1; row < m; row++) {
      if (Math.abs(M[row][col]) > maxVal) {
        maxVal = Math.abs(M[row][col]);
        maxRow = row;
      }
    }
    if (maxRow !== col) [M[col], M[maxRow]] = [M[maxRow], M[col]];

    const pivot = M[col][col];
    if (Math.abs(pivot) < 1e-10) continue;

    for (let row = col + 1; row < m; row++) {
      const factor = M[row][col] / pivot;
      for (let j = col; j < n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  // Back substitution to find null space vector
  const h = new Array(n).fill(0);
  h[n - 1] = 1;

  for (let i = Math.min(m, n - 1) - 1; i >= 0; i--) {
    let sum = 0;
    for (let j = i + 1; j < n; j++) {
      sum += M[i][j] * h[j];
    }
    h[i] = M[i][i] !== 0 ? -sum / M[i][i] : 0;
  }

  return h;
}
