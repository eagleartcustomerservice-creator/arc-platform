/** Frequency separation — decompose into low/high frequency for independent editing */

export interface FrequencySeparationResult {
  lowFreq: Float32Array;  // Gaussian blurred (color/tone)
  highFreq: Float32Array; // Detail (texture)
  width: number;
  height: number;
}

export class FrequencySeparation {
  private radius = 10; // Gaussian blur radius for low-frequency extraction

  setRadius(radius: number): void {
    this.radius = Math.max(1, Math.min(50, radius));
  }

  /** Decompose image into low and high frequency components */
  decompose(pixels: Uint8Array, width: number, height: number): FrequencySeparationResult {
    // Convert to float
    const floatPixels = new Float32Array(width * height * 3);
    for (let i = 0; i < width * height; i++) {
      floatPixels[i * 3] = pixels[i * 4] / 255;
      floatPixels[i * 3 + 1] = pixels[i * 4 + 1] / 255;
      floatPixels[i * 3 + 2] = pixels[i * 4 + 2] / 255;
    }

    // Gaussian blur for low frequency
    const lowFreq = this.gaussianBlur(floatPixels, width, height, this.radius);

    // High frequency = original - low + 0.5 (stored around neutral gray)
    const highFreq = new Float32Array(width * height * 3);
    for (let i = 0; i < floatPixels.length; i++) {
      highFreq[i] = floatPixels[i] - lowFreq[i] + 0.5;
    }

    return { lowFreq, highFreq, width, height };
  }

  /** Recombine low and high frequency back into a single image */
  recombine(lowFreq: Float32Array, highFreq: Float32Array): Float32Array {
    const result = new Float32Array(lowFreq.length);
    for (let i = 0; i < result.length; i++) {
      result[i] = Math.max(0, Math.min(1, lowFreq[i] + highFreq[i] - 0.5));
    }
    return result;
  }

  private gaussianBlur(data: Float32Array, width: number, height: number, radius: number): Float32Array {
    const kernel = this.makeKernel(radius);
    const kHalf = Math.floor(kernel.length / 2);
    const temp = new Float32Array(data.length);
    const result = new Float32Array(data.length);

    // Horizontal pass
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let r = 0, g = 0, b = 0, w = 0;
        for (let k = -kHalf; k <= kHalf; k++) {
          const sx = Math.max(0, Math.min(width - 1, x + k));
          const kw = kernel[k + kHalf];
          const idx = (y * width + sx) * 3;
          r += data[idx] * kw;
          g += data[idx + 1] * kw;
          b += data[idx + 2] * kw;
          w += kw;
        }
        const idx = (y * width + x) * 3;
        temp[idx] = r / w;
        temp[idx + 1] = g / w;
        temp[idx + 2] = b / w;
      }
    }

    // Vertical pass
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let r = 0, g = 0, b = 0, w = 0;
        for (let k = -kHalf; k <= kHalf; k++) {
          const sy = Math.max(0, Math.min(height - 1, y + k));
          const kw = kernel[k + kHalf];
          const idx = (sy * width + x) * 3;
          r += temp[idx] * kw;
          g += temp[idx + 1] * kw;
          b += temp[idx + 2] * kw;
          w += kw;
        }
        const idx = (y * width + x) * 3;
        result[idx] = r / w;
        result[idx + 1] = g / w;
        result[idx + 2] = b / w;
      }
    }

    return result;
  }

  private makeKernel(radius: number): Float32Array {
    const size = Math.ceil(radius * 3) * 2 + 1;
    const kernel = new Float32Array(size);
    const center = Math.floor(size / 2);
    for (let i = 0; i < size; i++) {
      const d = i - center;
      kernel[i] = Math.exp(-(d * d) / (2 * radius * radius));
    }
    return kernel;
  }
}
