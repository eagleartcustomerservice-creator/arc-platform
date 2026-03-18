/**
 * Subject detection with ML-powered segmentation (U²-Net via ONNX Runtime).
 * Falls back to heuristic saliency if ONNX inference fails.
 */
import { SelectionMask } from './SelectionMask';
import { segmentBrowser } from './onnxSegmenter';

export interface SubjectDetectorOptions {
  /** Working resolution (longest edge). Default 512 */
  workingSize?: number;
  /** Feather radius applied after segmentation. Default 2 */
  feather?: number;
  /** Morphological close iterations. Default 3 */
  closeIters?: number;
  /** Morphological open iterations. Default 2 */
  openIters?: number;
}

const DEFAULT_OPTS: Required<SubjectDetectorOptions> = {
  workingSize: 512,
  feather: 2,
  closeIters: 3,
  openIters: 2,
};

/** Saliency-based fallback — used when ONNX inference fails */
function _detectSubjectFallback(
  pixels: Uint8Array,
  width: number,
  height: number,
  options?: SubjectDetectorOptions,
): SelectionMask {
  const opts = { ...DEFAULT_OPTS, ...options };

  // 1. Downscale to working resolution
  const scale = Math.min(1, opts.workingSize / Math.max(width, height));
  const sw = Math.max(1, Math.round(width * scale));
  const sh = Math.max(1, Math.round(height * scale));
  const small = downscale(pixels, width, height, sw, sh);

  // 2. Compute mean color
  let meanR = 0, meanG = 0, meanB = 0;
  const total = sw * sh;
  for (let i = 0; i < total; i++) {
    meanR += small[i * 3];
    meanG += small[i * 3 + 1];
    meanB += small[i * 3 + 2];
  }
  meanR /= total; meanG /= total; meanB /= total;

  // 3. Compute border mean (top/bottom rows, left/right columns)
  let borderR = 0, borderG = 0, borderB = 0, borderCount = 0;
  for (let x = 0; x < sw; x++) {
    addBorderPixel(small, x, 0, sw);
    addBorderPixel(small, x, sh - 1, sw);
  }
  for (let y = 1; y < sh - 1; y++) {
    addBorderPixel(small, 0, y, sw);
    addBorderPixel(small, sw - 1, y, sw);
  }

  function addBorderPixel(buf: Uint8Array, x: number, y: number, stride: number) {
    const idx = (y * stride + x) * 3;
    borderR += buf[idx]; borderG += buf[idx + 1]; borderB += buf[idx + 2];
    borderCount++;
  }
  if (borderCount > 0) {
    borderR /= borderCount; borderG /= borderCount; borderB /= borderCount;
  }

  // 4. Compute saliency map
  const saliency = new Float32Array(total);
  const cx = sw / 2, cy = sh / 2;
  const maxDist = Math.sqrt(cx * cx + cy * cy);

  // Sobel edge density via 3x3 convolution
  const edgeMap = computeEdgeDensity(small, sw, sh);

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const idx = y * sw + x;
      const i3 = idx * 3;
      const r = small[i3], g = small[i3 + 1], b = small[i3 + 2];

      // Color contrast from mean (40%)
      const colorDist = Math.sqrt(
        (r - meanR) ** 2 + (g - meanG) ** 2 + (b - meanB) ** 2,
      ) / 441.67; // max sqrt(255^2*3)

      // Center bias Gaussian (30%)
      const dx = x - cx, dy = y - cy;
      const spatialDist = Math.sqrt(dx * dx + dy * dy) / maxDist;
      const centerBias = Math.exp(-spatialDist * spatialDist * 4);

      // Edge density (20%)
      const edge = edgeMap[idx];

      // Border dissimilarity (10%)
      const borderDist = Math.sqrt(
        (r - borderR) ** 2 + (g - borderG) ** 2 + (b - borderB) ** 2,
      ) / 441.67;

      saliency[idx] = colorDist * 0.4 + centerBias * 0.3 + edge * 0.2 + borderDist * 0.1;
    }
  }

  // 5. Otsu threshold
  const threshold = otsuThreshold(saliency);
  const binary = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    binary[i] = saliency[i] >= threshold ? 1 : 0;
  }

  // 6. Morphological close (dilate then erode) to fill gaps
  let cleaned: Float32Array = binary;
  for (let i = 0; i < opts.closeIters; i++) {
    cleaned = dilate(cleaned, sw, sh);
  }
  for (let i = 0; i < opts.closeIters; i++) {
    cleaned = erode(cleaned, sw, sh);
  }

  // 7. Morphological open (erode then dilate) to remove noise
  for (let i = 0; i < opts.openIters; i++) {
    cleaned = erode(cleaned, sw, sh);
  }
  for (let i = 0; i < opts.openIters; i++) {
    cleaned = dilate(cleaned, sw, sh);
  }

  // 8. Create mask and feather
  const smallMask = new SelectionMask(sw, sh);
  smallMask.data.set(cleaned);
  if (opts.feather > 0) smallMask.feather(opts.feather);

  // 9. Upscale to full resolution
  if (sw === width && sh === height) return smallMask;
  return upscaleMask(smallMask, width, height);
}

/** Saliency-based fallback for background */
function _detectBackgroundFallback(
  pixels: Uint8Array,
  width: number,
  height: number,
  options?: SubjectDetectorOptions,
): SelectionMask {
  const mask = _detectSubjectFallback(pixels, width, height, options);
  mask.invert();
  return mask;
}

/**
 * Detect the subject using ML segmentation (U²-Net via ONNX Runtime).
 * Falls back to saliency heuristic if ONNX inference fails.
 */
export async function detectSubject(
  pixels: Uint8Array,
  width: number,
  height: number,
  options?: SubjectDetectorOptions,
): Promise<SelectionMask> {
  try {
    const maskData = await segmentBrowser(pixels, width, height, {
      feather: options?.feather ?? 2,
      closeIters: options?.closeIters ?? 3,
      openIters: options?.openIters ?? 2,
    });
    const mask = new SelectionMask(width, height);
    mask.data.set(maskData);
    return mask;
  } catch (err) {
    console.warn('[SubjectDetector] ONNX inference failed, using fallback:', err);
    return _detectSubjectFallback(pixels, width, height, options);
  }
}

/**
 * Detect the background (inverse of subject).
 * Falls back to saliency heuristic if ONNX inference fails.
 */
export async function detectBackground(
  pixels: Uint8Array,
  width: number,
  height: number,
  options?: SubjectDetectorOptions,
): Promise<SelectionMask> {
  const mask = await detectSubject(pixels, width, height, options);
  mask.invert();
  return mask;
}

/**
 * Detect the foreground (alias for subject detection).
 * Uses the same U²-Net ML pipeline as detectSubject.
 */
export async function detectForeground(
  pixels: Uint8Array,
  width: number,
  height: number,
  options?: SubjectDetectorOptions,
): Promise<SelectionMask> {
  return detectSubject(pixels, width, height, options);
}

/**
 * Detect sky regions using ML segmentation + color heuristic.
 * Strategy: get raw subject probability from U²-Net (no morphological ops
 * that would bridge gaps between structures), then subtract from sky
 * color heuristic using soft combination to preserve edges.
 * Falls back to heuristic-only if ONNX inference fails.
 */
export async function detectSky(
  pixels: Uint8Array,
  width: number,
  height: number,
  options?: SubjectDetectorOptions,
): Promise<SelectionMask> {
  const opts = { ...DEFAULT_OPTS, ...options };

  // ── Reference sky color from top rows ──
  // The top ~10% of the image is almost certainly sky.
  // Sample the median RGB to establish what "sky" actually looks like.
  const sampleRows = Math.max(5, Math.round(height * 0.10));
  const refR: number[] = [], refG: number[] = [], refB: number[] = [];
  for (let y = 0; y < sampleRows; y++) {
    for (let x = 0; x < width; x++) {
      const pi = (y * width + x) * 4;
      refR.push(pixels[pi]);
      refG.push(pixels[pi + 1]);
      refB.push(pixels[pi + 2]);
    }
  }
  const median = (arr: number[]) => {
    arr.sort((a, b) => a - b);
    return arr[Math.floor(arr.length / 2)];
  };
  const skyR = median(refR), skyG = median(refG), skyB = median(refB);

  // ── Per-pixel sky score: Gaussian color similarity to reference ──
  // sigma=65 accommodates natural sky gradient while rejecting smoke/ground
  const SKY_COLOR_SIGMA = 65;
  const scores = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const pi = i * 4;
    const r = pixels[pi], g = pixels[pi + 1], b = pixels[pi + 2];
    const dr = r - skyR, dg = g - skyG, db = b - skyB;
    const distSq = dr * dr + dg * dg + db * db;
    scores[i] = Math.exp(-distSq / (2 * SKY_COLOR_SIGMA * SKY_COLOR_SIGMA));
  }

  // ── Fixed threshold at 0.5 similarity ──
  // 0.5 similarity = RGB distance ~85 from reference.
  let mask: Float32Array = new Float32Array(width * height);
  for (let i = 0; i < scores.length; i++) {
    mask[i] = scores[i] >= 0.5 ? 1 : 0;
  }

  // Morphological open to remove small noise spots
  mask = erode(mask, width, height) as Float32Array;
  mask = dilate(mask, width, height) as Float32Array;

  // Keep only the largest connected component (the sky mass).
  // No flood-fill-from-top — smoke plumes create barriers that block it.
  mask = keepLargestComponent(mask, width, height) as Float32Array;

  // Close pass to smooth the boundary
  mask = dilate(mask, width, height) as Float32Array;
  mask = erode(mask, width, height) as Float32Array;

  const result = new SelectionMask(width, height);
  result.data.set(mask);
  if (opts.feather > 0) result.feather(opts.feather);
  return result;
}

// --- Internal helpers ---

/** Downscale RGBA pixels to RGB at target size using nearest-neighbor */
function downscale(
  src: Uint8Array, srcW: number, srcH: number,
  dstW: number, dstH: number,
): Uint8Array {
  const dst = new Uint8Array(dstW * dstH * 3);
  const xRatio = srcW / dstW;
  const yRatio = srcH / dstH;
  for (let y = 0; y < dstH; y++) {
    const sy = Math.min(srcH - 1, Math.floor(y * yRatio));
    for (let x = 0; x < dstW; x++) {
      const sx = Math.min(srcW - 1, Math.floor(x * xRatio));
      const srcIdx = (sy * srcW + sx) * 4;
      const dstIdx = (y * dstW + x) * 3;
      dst[dstIdx] = src[srcIdx];
      dst[dstIdx + 1] = src[srcIdx + 1];
      dst[dstIdx + 2] = src[srcIdx + 2];
    }
  }
  return dst;
}

/** Compute per-pixel edge density using Sobel (normalized 0-1) */
function computeEdgeDensity(rgb: Uint8Array, w: number, h: number): Float32Array {
  // Convert to grayscale
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    gray[i] = (rgb[i * 3] * 0.299 + rgb[i * 3 + 1] * 0.587 + rgb[i * 3 + 2] * 0.114) / 255;
  }

  const edge = new Float32Array(w * h);
  let maxEdge = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const tl = gray[(y - 1) * w + (x - 1)];
      const tc = gray[(y - 1) * w + x];
      const tr = gray[(y - 1) * w + (x + 1)];
      const ml = gray[y * w + (x - 1)];
      const mr = gray[y * w + (x + 1)];
      const bl = gray[(y + 1) * w + (x - 1)];
      const bc = gray[(y + 1) * w + x];
      const br = gray[(y + 1) * w + (x + 1)];

      const gx = -tl - 2 * ml - bl + tr + 2 * mr + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.sqrt(gx * gx + gy * gy);
      edge[y * w + x] = mag;
      if (mag > maxEdge) maxEdge = mag;
    }
  }

  // Normalize
  if (maxEdge > 0) {
    for (let i = 0; i < edge.length; i++) edge[i] /= maxEdge;
  }
  return edge;
}

/** Compute per-pixel local variance in a (2*radius+1) window (normalized 0-1) */
function computeLocalVariance(rgb: Uint8Array, w: number, h: number, radius: number): Float32Array {
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    gray[i] = (rgb[i * 3] * 0.299 + rgb[i * 3 + 1] * 0.587 + rgb[i * 3 + 2] * 0.114) / 255;
  }

  const variance = new Float32Array(w * h);
  const size = 2 * radius + 1;
  const area = size * size;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0, sumSq = 0, count = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const v = gray[ny * w + nx];
          sum += v;
          sumSq += v * v;
          count++;
        }
      }
      const mean = sum / count;
      variance[y * w + x] = sumSq / count - mean * mean;
    }
  }

  // Normalize to [0, 1]
  let maxVar = 0;
  for (let i = 0; i < variance.length; i++) {
    if (variance[i] > maxVar) maxVar = variance[i];
  }
  if (maxVar > 0) {
    for (let i = 0; i < variance.length; i++) variance[i] /= maxVar;
  }
  return variance;
}

/**
 * Keep only the largest connected component in a binary mask.
 * Uses 4-connectivity flood fill to label components, then keeps the biggest.
 */
function keepLargestComponent(mask: Float32Array, w: number, h: number): Float32Array {
  const labels = new Int32Array(w * h); // 0 = unlabeled
  let nextLabel = 1;
  const sizes: Map<number, number> = new Map();

  for (let i = 0; i < w * h; i++) {
    if (mask[i] < 1 || labels[i] !== 0) continue;

    // BFS flood fill for this component
    const label = nextLabel++;
    let size = 0;
    const stack: number[] = [i];
    labels[i] = label;

    while (stack.length > 0) {
      const idx = stack.pop()!;
      size++;
      const x = idx % w;
      const y = (idx - x) / w;

      const neighbors = [
        y > 0 ? idx - w : -1,
        y < h - 1 ? idx + w : -1,
        x > 0 ? idx - 1 : -1,
        x < w - 1 ? idx + 1 : -1,
      ];
      for (const n of neighbors) {
        if (n >= 0 && mask[n] >= 1 && labels[n] === 0) {
          labels[n] = label;
          stack.push(n);
        }
      }
    }
    sizes.set(label, size);
  }

  // Find the largest component
  let largestLabel = 0;
  let largestSize = 0;
  for (const [label, size] of sizes) {
    if (size > largestSize) {
      largestSize = size;
      largestLabel = label;
    }
  }

  // Build result with only the largest component
  const result = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (labels[i] === largestLabel) result[i] = 1;
  }
  return result;
}

/**
 * Keep only mask pixels connected to the top edge via flood fill.
 * This rejects isolated bright regions (smoke, clouds below horizon, etc.)
 */
function floodFillFromTop(mask: Float32Array, w: number, h: number): Float32Array {  // eslint-disable-line @typescript-eslint/no-unused-vars
  const result = new Float32Array(w * h);
  const visited = new Uint8Array(w * h);
  const stack: number[] = [];

  // Seed from all mask=1 pixels on the top row
  for (let x = 0; x < w; x++) {
    if (mask[x] >= 1) {
      stack.push(x);
      visited[x] = 1;
    }
  }

  // BFS flood fill using 4-connectivity
  while (stack.length > 0) {
    const idx = stack.pop()!;
    result[idx] = 1;
    const x = idx % w;
    const y = (idx - x) / w;

    const neighbors = [
      y > 0 ? idx - w : -1,        // up
      y < h - 1 ? idx + w : -1,    // down
      x > 0 ? idx - 1 : -1,        // left
      x < w - 1 ? idx + 1 : -1,    // right
    ];
    for (const n of neighbors) {
      if (n >= 0 && !visited[n] && mask[n] >= 1) {
        visited[n] = 1;
        stack.push(n);
      }
    }
  }
  return result;
}

/** Otsu's auto-threshold on a [0,1] saliency map */
function otsuThreshold(data: Float32Array): number {
  const bins = 256;
  const hist = new Float32Array(bins);
  for (let i = 0; i < data.length; i++) {
    const bin = Math.min(bins - 1, Math.floor(data[i] * bins));
    hist[bin]++;
  }
  const total = data.length;

  let sumAll = 0;
  for (let i = 0; i < bins; i++) sumAll += i * hist[i];

  let sumBg = 0, wBg = 0;
  let maxVar = 0, bestT = 0;

  for (let t = 0; t < bins; t++) {
    wBg += hist[t];
    if (wBg === 0) continue;
    const wFg = total - wBg;
    if (wFg === 0) break;

    sumBg += t * hist[t];
    const meanBg = sumBg / wBg;
    const meanFg = (sumAll - sumBg) / wFg;
    const variance = wBg * wFg * (meanBg - meanFg) ** 2;
    if (variance > maxVar) {
      maxVar = variance;
      bestT = t;
    }
  }
  return bestT / bins;
}

/** 3x3 binary dilate (max filter) */
function dilate(data: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let maxVal = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ny = y + dy, nx = x + dx;
          if (ny >= 0 && ny < h && nx >= 0 && nx < w) {
            maxVal = Math.max(maxVal, data[ny * w + nx]);
          }
        }
      }
      out[y * w + x] = maxVal;
    }
  }
  return out;
}

/** 3x3 binary erode (min filter) */
function erode(data: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let minVal = 1;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ny = y + dy, nx = x + dx;
          if (ny >= 0 && ny < h && nx >= 0 && nx < w) {
            minVal = Math.min(minVal, data[ny * w + nx]);
          }
        }
      }
      out[y * w + x] = minVal;
    }
  }
  return out;
}

/** Bilinear upscale a SelectionMask to full resolution */
function upscaleMask(src: SelectionMask, dstW: number, dstH: number): SelectionMask {
  const dst = new SelectionMask(dstW, dstH);
  const xRatio = src.width / dstW;
  const yRatio = src.height / dstH;

  for (let y = 0; y < dstH; y++) {
    const srcY = y * yRatio;
    const y0 = Math.floor(srcY);
    const y1 = Math.min(src.height - 1, y0 + 1);
    const fy = srcY - y0;

    for (let x = 0; x < dstW; x++) {
      const srcX = x * xRatio;
      const x0 = Math.floor(srcX);
      const x1 = Math.min(src.width - 1, x0 + 1);
      const fx = srcX - x0;

      const v00 = src.get(x0, y0);
      const v10 = src.get(x1, y0);
      const v01 = src.get(x0, y1);
      const v11 = src.get(x1, y1);

      const val = v00 * (1 - fx) * (1 - fy) +
                  v10 * fx * (1 - fy) +
                  v01 * (1 - fx) * fy +
                  v11 * fx * fy;
      dst.data[y * dstW + x] = val;
    }
  }
  return dst;
}
