import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let sessionPromise: Promise<any> | null = null;
let ortModule: any = null;

const MODEL_PATH = path.resolve(__dirname, '../../models/isnet_general.onnx');
const INPUT_SIZE = 1024;

async function getOrt() {
  if (ortModule) return ortModule;
  ortModule = await import('onnxruntime-node');
  return ortModule;
}

async function getSession() {
  if (sessionPromise) return sessionPromise;

  if (!fs.existsSync(MODEL_PATH)) {
    throw new Error(`Segmentation model not found at ${MODEL_PATH}. Server segmentation unavailable.`);
  }

  sessionPromise = (async () => {
    const ort = await getOrt();
    return ort.InferenceSession.create(MODEL_PATH);
  })().catch((err) => {
    sessionPromise = null;
    throw err;
  });
  return sessionPromise;
}

function preprocessImage(
  pixels: Uint8Array,
  srcW: number,
  srcH: number,
): Float32Array {
  const chw = new Float32Array(3 * INPUT_SIZE * INPUT_SIZE);
  const planeSize = INPUT_SIZE * INPUT_SIZE;

  for (let y = 0; y < INPUT_SIZE; y++) {
    for (let x = 0; x < INPUT_SIZE; x++) {
      const srcX = (x + 0.5) * (srcW / INPUT_SIZE) - 0.5;
      const srcY = (y + 0.5) * (srcH / INPUT_SIZE) - 0.5;
      const x0 = Math.max(0, Math.floor(srcX));
      const y0 = Math.max(0, Math.floor(srcY));
      const x1 = Math.min(srcW - 1, x0 + 1);
      const y1 = Math.min(srcH - 1, y0 + 1);
      const fx = srcX - x0;
      const fy = srcY - y0;

      for (let c = 0; c < 3; c++) {
        const v00 = pixels[(y0 * srcW + x0) * 4 + c];
        const v10 = pixels[(y0 * srcW + x1) * 4 + c];
        const v01 = pixels[(y1 * srcW + x0) * 4 + c];
        const v11 = pixels[(y1 * srcW + x1) * 4 + c];
        const top = v00 + (v10 - v00) * fx;
        const bot = v01 + (v11 - v01) * fx;
        chw[c * planeSize + y * INPUT_SIZE + x] = (top + (bot - top) * fy) / 255;
      }
    }
  }
  return chw;
}

function sigmoid(data: Float32Array): Float32Array {
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) {
    out[i] = 1 / (1 + Math.exp(-data[i]));
  }
  return out;
}

/**
 * Run server-side ML segmentation on raw RGBA pixel data.
 * Returns a Float32Array mask (values 0–1) at INPUT_SIZE x INPUT_SIZE resolution.
 */
export async function segmentImage(
  rgba: Uint8Array,
  width: number,
  height: number,
): Promise<{ mask: Float32Array; maskW: number; maskH: number }> {
  const session = await getSession();
  const ort = await getOrt();

  const inputTensor = preprocessImage(rgba, width, height);
  const feeds = {
    [session.inputNames[0]]: new ort.Tensor('float32', inputTensor, [1, 3, INPUT_SIZE, INPUT_SIZE]),
  };

  const results = await session.run(feeds);
  const outputName = session.outputNames[0];
  const rawOutput = results[outputName].data as Float32Array;

  return {
    mask: sigmoid(rawOutput),
    maskW: INPUT_SIZE,
    maskH: INPUT_SIZE,
  };
}
