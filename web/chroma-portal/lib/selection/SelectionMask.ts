/** Float32 per-pixel selection mask with compositing operations */

export type SelectionMode = 'new' | 'add' | 'subtract' | 'intersect';

export class SelectionMask {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.data = new Float32Array(width * height);
  }

  /** Get mask value at pixel (0=unselected, 1=selected) */
  get(x: number, y: number): number {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return 0;
    return this.data[y * this.width + x];
  }

  /** Set mask value at pixel */
  set(x: number, y: number, value: number): void {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;
    this.data[y * this.width + x] = Math.max(0, Math.min(1, value));
  }

  /** Fill entire mask with a value */
  fill(value: number): void {
    this.data.fill(value);
  }

  /** Compose another mask into this one using the given mode */
  compose(other: SelectionMask, mode: SelectionMode): void {
    const len = Math.min(this.data.length, other.data.length);
    switch (mode) {
      case 'new':
        this.data.set(other.data);
        break;
      case 'add':
        for (let i = 0; i < len; i++) {
          this.data[i] = Math.min(1, this.data[i] + other.data[i]);
        }
        break;
      case 'subtract':
        for (let i = 0; i < len; i++) {
          this.data[i] = Math.max(0, this.data[i] - other.data[i]);
        }
        break;
      case 'intersect':
        for (let i = 0; i < len; i++) {
          this.data[i] = Math.min(this.data[i], other.data[i]);
        }
        break;
    }
  }

  /** Invert the mask */
  invert(): void {
    for (let i = 0; i < this.data.length; i++) {
      this.data[i] = 1 - this.data[i];
    }
  }

  /** Apply feathering (Gaussian blur on the mask) */
  feather(radius: number): void {
    if (radius <= 0) return;
    // Separable Gaussian blur
    const temp = new Float32Array(this.data.length);
    const kernel = this.gaussianKernel(radius);
    const kHalf = Math.floor(kernel.length / 2);

    // Horizontal pass
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        let sum = 0;
        let weight = 0;
        for (let k = -kHalf; k <= kHalf; k++) {
          const sx = Math.max(0, Math.min(this.width - 1, x + k));
          const w = kernel[k + kHalf];
          sum += this.data[y * this.width + sx] * w;
          weight += w;
        }
        temp[y * this.width + x] = sum / weight;
      }
    }

    // Vertical pass
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        let sum = 0;
        let weight = 0;
        for (let k = -kHalf; k <= kHalf; k++) {
          const sy = Math.max(0, Math.min(this.height - 1, y + k));
          const w = kernel[k + kHalf];
          sum += temp[sy * this.width + x] * w;
          weight += w;
        }
        this.data[y * this.width + x] = sum / weight;
      }
    }
  }

  /** Check if mask has any selected pixels */
  hasSelection(): boolean {
    for (let i = 0; i < this.data.length; i++) {
      if (this.data[i] > 0) return true;
    }
    return false;
  }

  /** Get bounding box of selected region */
  getBounds(): { x: number; y: number; w: number; h: number } | null {
    let minX = this.width, minY = this.height, maxX = -1, maxY = -1;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.data[y * this.width + x] > 0) {
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }
    if (maxX < 0) return null;
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  }

  clone(): SelectionMask {
    const copy = new SelectionMask(this.width, this.height);
    copy.data.set(this.data);
    return copy;
  }

  private gaussianKernel(radius: number): Float32Array {
    const size = Math.ceil(radius * 3) * 2 + 1;
    const kernel = new Float32Array(size);
    const sigma = radius;
    const center = Math.floor(size / 2);
    for (let i = 0; i < size; i++) {
      const d = i - center;
      kernel[i] = Math.exp(-(d * d) / (2 * sigma * sigma));
    }
    return kernel;
  }
}
