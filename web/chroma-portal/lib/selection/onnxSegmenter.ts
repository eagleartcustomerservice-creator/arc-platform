import { loadModel } from './modelCache';

const MODEL_URL = '/models/u2net_lite.onnx';
const MODEL_CACHE_KEY = 'u2net_lite_v1';
const INPUT_SIZE = 320;

/* ── Preprocessing ─────────────────────────────────────────── */

/**
 * Convert RGBA pixels to a normalized RGB NCHW Float32Array tensor,
 * downscaling to targetW x targetH via bilinear interpolation.
 */
export function preprocessImage(
  rgba: Uint8Array,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
): Float32Array {
  const chw = new Float32Array(3 * targetW * targetH);
  const planeSize = targetW * targetH;

  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const srcX = (x + 0.5) * (srcW / targetW) - 0.5;
      const srcY = (y + 0.5) * (srcH / targetH) - 0.5;
      const x0 = Math.max(0, Math.floor(srcX));
      const y0 = Math.max(0, Math.floor(srcY));
      const x1 = Math.min(srcW - 1, x0 + 1);
      const y1 = Math.min(srcH - 1, y0 + 1);
      const fx = srcX - x0;
      const fy = srcY - y0;

      for (let c = 0; c < 3; c++) {
        const v00 = rgba[(y0 * srcW + x0) * 4 + c];
        const v10 = rgba[(y0 * srcW + x1) * 4 + c];
        const v01 = rgba[(y1 * srcW + x0) * 4 + c];
        const v11 = rgba[(y1 * srcW + x1) * 4 + c];
        const top = v00 + (v10 - v00) * fx;
        const bot = v01 + (v11 - v01) * fx;
        const val = top + (bot - top) * fy;
        chw[c * planeSize + y * targetW + x] = val / 255;
      }
    }
  }
  return chw;
}

/* ── Sigmoid ───────────────────────────────────────────────── */

export function sigmoidF32(data: Float32Array): Float32Array {
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) {
    out[i] = 1 / (1 + Math.exp(-data[i]));
  }
  return out;
}

/* ── Otsu threshold ────────────────────────────────────────── */

export function otsuThreshold(data: Float32Array): number {
  const bins = 256;
  const hist = new Float64Array(bins);
  for (let i = 0; i < data.length; i++) {
    const bin = Math.min(bins - 1, Math.max(0, Math.floor(data[i] * (bins - 1))));
    hist[bin]++;
  }

  const total = data.length;
  let sumAll = 0;
  for (let i = 0; i < bins; i++) sumAll += i * hist[i];

  let sumBg = 0;
  let weightBg = 0;
  let maxVariance = 0;
  let bestThreshold = 0;

  for (let i = 0; i < bins; i++) {
    weightBg += hist[i];
    if (weightBg === 0) continue;
    const weightFg = total - weightBg;
    if (weightFg === 0) break;
    sumBg += i * hist[i];
    const meanBg = sumBg / weightBg;
    const meanFg = (sumAll - sumBg) / weightFg;
    const variance = weightBg * weightFg * (meanBg - meanFg) ** 2;
    if (variance > maxVariance) {
      maxVariance = variance;
      bestThreshold = i;
    }
  }
  return bestThreshold / (bins - 1);
}

/* ── Morphological ops ─────────────────────────────────────── */

function dilate(mask: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let max = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            max = Math.max(max, mask[ny * w + nx]);
          }
        }
      }
      out[y * w + x] = max;
    }
  }
  return out;
}

function erode(mask: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let min = 1;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            min = Math.min(min, mask[ny * w + nx]);
          }
        }
      }
      out[y * w + x] = min;
    }
  }
  return out;
}

function gaussianBlur(mask: Float32Array, w: number, h: number, radius: number): Float32Array {
  if (radius <= 0) return mask;
  const sigma = radius;
  const size = Math.ceil(sigma * 3) * 2 + 1;
  const kernel = new Float32Array(size);
  let sum = 0;
  const center = (size - 1) / 2;
  for (let i = 0; i < size; i++) {
    kernel[i] = Math.exp(-0.5 * ((i - center) / sigma) ** 2);
    sum += kernel[i];
  }
  for (let i = 0; i < size; i++) kernel[i] /= sum;

  // Horizontal pass
  const temp = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let val = 0;
      for (let k = 0; k < size; k++) {
        const sx = Math.min(w - 1, Math.max(0, x + k - Math.floor(center)));
        val += mask[y * w + sx] * kernel[k];
      }
      temp[y * w + x] = val;
    }
  }
  // Vertical pass
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let val = 0;
      for (let k = 0; k < size; k++) {
        const sy = Math.min(h - 1, Math.max(0, y + k - Math.floor(center)));
        val += temp[sy * w + x] * kernel[k];
      }
      out[y * w + x] = val;
    }
  }
  return out;
}

/* ── Postprocessing ────────────────────────────────────────── */

/**
 * Convert a probability map (post-sigmoid) to a cleaned binary mask,
 * upscaled to the target resolution with feathered edges.
 */
export function postprocessMask(
  probs: Float32Array,
  probW: number,
  probH: number,
  targetW: number,
  targetH: number,
  closeIters = 3,
  openIters = 2,
  featherRadius = 2,
): Float32Array {
  // Otsu threshold → binary
  const threshold = otsuThreshold(probs);
  let mask: Float32Array = new Float32Array(probW * probH);
  for (let i = 0; i < probs.length; i++) {
    mask[i] = probs[i] >= threshold ? 1 : 0;
  }

  // Morphological close (dilate then erode)
  for (let i = 0; i < closeIters; i++) mask = dilate(mask, probW, probH) as Float32Array;
  for (let i = 0; i < closeIters; i++) mask = erode(mask, probW, probH) as Float32Array;

  // Morphological open (erode then dilate)
  for (let i = 0; i < openIters; i++) mask = erode(mask, probW, probH) as Float32Array;
  for (let i = 0; i < openIters; i++) mask = dilate(mask, probW, probH) as Float32Array;

  // Upscale to target resolution (bilinear)
  const upscaled = new Float32Array(targetW * targetH);
  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const srcX = (x + 0.5) * (probW / targetW) - 0.5;
      const srcY = (y + 0.5) * (probH / targetH) - 0.5;
      const x0 = Math.max(0, Math.floor(srcX));
      const y0 = Math.max(0, Math.floor(srcY));
      const x1 = Math.min(probW - 1, x0 + 1);
      const y1 = Math.min(probH - 1, y0 + 1);
      const fx = srcX - x0;
      const fy = srcY - y0;
      const top = mask[y0 * probW + x0] * (1 - fx) + mask[y0 * probW + x1] * fx;
      const bot = mask[y1 * probW + x0] * (1 - fx) + mask[y1 * probW + x1] * fx;
      upscaled[y * targetW + x] = top * (1 - fy) + bot * fy;
    }
  }

  // Feather edges
  return gaussianBlur(upscaled, targetW, targetH, featherRadius);
}

/* ── ONNX Session Management ──────────────────────────────── */

let sessionPromise: Promise<any> | null = null;

async function getSession() {
  if (sessionPromise) return sessionPromise;
  sessionPromise = (async () => {
    const ort = await import('onnxruntime-web');
    ort.env.wasm.numThreads = 1;
    const modelBuffer = await loadModel(MODEL_URL, MODEL_CACHE_KEY);
    return ort.InferenceSession.create(modelBuffer, {
      executionProviders: ['wasm'],
    });
  })();
  return sessionPromise;
}

/* ── Public API ────────────────────────────────────────────── */

export interface SegmenterOptions {
  feather?: number;
  closeIters?: number;
  openIters?: number;
}

/**
 * Run U²-Net lite inference in the browser via ONNX Runtime WASM.
 * Returns a Float32Array mask (values 0–1) at the original image resolution.
 */
export async function segmentBrowser(
  rgba: Uint8Array,
  width: number,
  height: number,
  options: SegmenterOptions = {},
): Promise<Float32Array> {
  const session = await getSession();

  const inputTensor = preprocessImage(rgba, width, height, INPUT_SIZE, INPUT_SIZE);

  const ort = await import('onnxruntime-web');
  const feeds = {
    [session.inputNames[0]]: new ort.Tensor('float32', inputTensor, [1, 3, INPUT_SIZE, INPUT_SIZE]),
  };

  const results = await session.run(feeds);
  const outputName = session.outputNames[0];
  const rawOutput = results[outputName].data as Float32Array;

  const probs = sigmoidF32(rawOutput);

  return postprocessMask(
    probs,
    INPUT_SIZE,
    INPUT_SIZE,
    width,
    height,
    options.closeIters ?? 3,
    options.openIters ?? 2,
    options.feather ?? 2,
  );
}

/**
 * Run U²-Net lite inference and return the raw sigmoid probability map
 * upscaled to the original resolution, with NO thresholding or morphological ops.
 * Values are 0–1 where higher = more likely foreground/subject.
 */
export async function segmentBrowserRaw(
  rgba: Uint8Array,
  width: number,
  height: number,
): Promise<Float32Array> {
  const session = await getSession();
  const inputTensor = preprocessImage(rgba, width, height, INPUT_SIZE, INPUT_SIZE);

  const ort = await import('onnxruntime-web');
  const feeds = {
    [session.inputNames[0]]: new ort.Tensor('float32', inputTensor, [1, 3, INPUT_SIZE, INPUT_SIZE]),
  };

  const results = await session.run(feeds);
  const rawOutput = results[session.outputNames[0]].data as Float32Array;
  const probs = sigmoidF32(rawOutput);

  // Bilinear upscale to target resolution (no threshold, no morphology)
  const upscaled = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const srcX = (x + 0.5) * (INPUT_SIZE / width) - 0.5;
      const srcY = (y + 0.5) * (INPUT_SIZE / height) - 0.5;
      const x0 = Math.max(0, Math.floor(srcX));
      const y0 = Math.max(0, Math.floor(srcY));
      const x1 = Math.min(INPUT_SIZE - 1, x0 + 1);
      const y1 = Math.min(INPUT_SIZE - 1, y0 + 1);
      const fx = srcX - x0;
      const fy = srcY - y0;
      const top = probs[y0 * INPUT_SIZE + x0] * (1 - fx) + probs[y0 * INPUT_SIZE + x1] * fx;
      const bot = probs[y1 * INPUT_SIZE + x0] * (1 - fx) + probs[y1 * INPUT_SIZE + x1] * fx;
      upscaled[y * width + x] = top * (1 - fy) + bot * fy;
    }
  }
  return upscaled;
}

/**
 * Reset the cached ONNX session (for testing or forced reload).
 */
export function resetSession(): void {
  sessionPromise = null;
}
