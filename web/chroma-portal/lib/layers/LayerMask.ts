/** Grayscale layer mask — white=visible, black=hidden, editable with brush tools */

export class LayerMask {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;

  constructor(width: number, height: number, initialValue = 1) {
    this.width = width;
    this.height = height;
    this.data = new Float32Array(width * height).fill(initialValue);
  }

  get(x: number, y: number): number {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return 0;
    return this.data[y * this.width + x];
  }

  set(x: number, y: number, value: number): void {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;
    this.data[y * this.width + x] = Math.max(0, Math.min(1, value));
  }

  /** Paint on the mask with a soft brush */
  paintCircle(cx: number, cy: number, radius: number, value: number, hardness: number): void {
    const r = Math.ceil(radius);
    const softRadius = radius * (1 - hardness);

    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > radius) continue;

        let alpha: number;
        if (dist <= radius - softRadius) {
          alpha = 1;
        } else {
          const t = (radius - dist) / Math.max(softRadius, 0.001);
          alpha = t * t * (3 - 2 * t); // smoothstep
        }

        const px = Math.floor(cx + dx);
        const py = Math.floor(cy + dy);
        if (px >= 0 && px < this.width && py >= 0 && py < this.height) {
          const current = this.data[py * this.width + px];
          // Blend toward target value
          this.data[py * this.width + px] = current + (value - current) * alpha;
        }
      }
    }
  }

  /** Fill entire mask */
  fill(value: number): void {
    this.data.fill(Math.max(0, Math.min(1, value)));
  }

  /** Invert the mask */
  invert(): void {
    for (let i = 0; i < this.data.length; i++) {
      this.data[i] = 1 - this.data[i];
    }
  }

  /** Apply Gaussian blur (for feathering) */
  blur(radius: number): void {
    if (radius <= 0) return;
    const temp = new Float32Array(this.data.length);
    const kernel = gaussianKernel(radius);
    const kHalf = Math.floor(kernel.length / 2);

    // Horizontal
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        let sum = 0, weight = 0;
        for (let k = -kHalf; k <= kHalf; k++) {
          const sx = Math.max(0, Math.min(this.width - 1, x + k));
          const w = kernel[k + kHalf];
          sum += this.data[y * this.width + sx] * w;
          weight += w;
        }
        temp[y * this.width + x] = sum / weight;
      }
    }

    // Vertical
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        let sum = 0, weight = 0;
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

  clone(): LayerMask {
    const copy = new LayerMask(this.width, this.height);
    copy.data.set(this.data);
    return copy;
  }
}

function gaussianKernel(radius: number): Float32Array {
  const size = Math.ceil(radius * 3) * 2 + 1;
  const kernel = new Float32Array(size);
  const center = Math.floor(size / 2);
  for (let i = 0; i < size; i++) {
    const d = i - center;
    kernel[i] = Math.exp(-(d * d) / (2 * radius * radius));
  }
  return kernel;
}
