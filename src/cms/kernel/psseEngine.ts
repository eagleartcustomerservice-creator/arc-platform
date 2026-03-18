/* ── Predictive Sublimation Simulation Engine (PSSE) ─────────────────────── */
/* Forward simulation of ink spread during heat transfer using Gaussian       */
/* diffusion + substrate absorption. Pure function on 8-bit RGB buffers.      */

/**
 * Clamp a value to [0, 255].
 */
function clamp(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Diffusion profile describing ink spread characteristics for a substrate.
 */
export interface DiffusionProfile {
  baseDotRadius: number;       // default 1.0
  thermalExpansion: number;    // default 1.35
  substrateAbsorption: number; // default 0.82
  diffusionRate: number;       // default 0.6
  absorptionGamma: number;     // default 1.35
}

/**
 * Default ChromaLuxe metal substrate diffusion profile.
 */
export const CHROMALUXE_DIFFUSION_PROFILE: DiffusionProfile = {
  baseDotRadius: 1.0,
  thermalExpansion: 1.35,
  substrateAbsorption: 0.82,
  diffusionRate: 0.6,
  absorptionGamma: 1.35,
};

/**
 * Generate a normalized 1D-flat 2D Gaussian kernel.
 * Kernel size = (2 * radius + 1)^2.
 * Default sigma = radius / 2 (or 0.5 if radius < 1).
 */
export function generateGaussianKernel(
  radius: number,
  sigma?: number,
): number[] {
  const s = sigma ?? Math.max(radius / 2, 0.5);
  const size = 2 * radius + 1;
  const kernel: number[] = new Array(size * size);
  let sum = 0;

  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const val = Math.exp(-(dx * dx + dy * dy) / (2 * s * s));
      kernel[(dy + radius) * size + (dx + radius)] = val;
      sum += val;
    }
  }

  // Normalize
  for (let i = 0; i < kernel.length; i++) {
    kernel[i] /= sum;
  }

  return kernel;
}

/**
 * Apply diffusion convolution to an 8-bit RGB buffer.
 * Blends each pixel with its kernel-weighted neighbors at the given rate.
 * rate = 0 means no change; rate = 1 means full kernel replacement.
 * Default rate = 0.6.
 */
export function applyDiffusionConvolution(
  buffer: Buffer,
  width: number,
  height: number,
  kernel: number[],
  radius: number,
  rate: number = 0.6,
): Buffer {
  const channels = 3;
  const out = Buffer.from(buffer);
  const kSize = 2 * radius + 1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;

      for (let c = 0; c < channels; c++) {
        let weightedSum = 0;
        let weightTotal = 0;

        for (let ky = -radius; ky <= radius; ky++) {
          for (let kx = -radius; kx <= radius; kx++) {
            const nx = x + kx;
            const ny = y + ky;
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;

            const kIdx = (ky + radius) * kSize + (kx + radius);
            const w = kernel[kIdx];
            weightedSum += buffer[(ny * width + nx) * channels + c] * w;
            weightTotal += w;
          }
        }

        const convolved = weightTotal > 0 ? weightedSum / weightTotal : buffer[idx + c];
        const original = buffer[idx + c];
        out[idx + c] = clamp(Math.round((1 - rate) * original + rate * convolved));
      }
    }
  }

  return out;
}

/**
 * Apply substrate absorption using a power curve.
 * Each channel: output = 255 * (channel/255) ^ gamma.
 * Default gamma = 1.35 (darkens output to simulate ink absorption).
 */
export function applySubstrateAbsorption(
  buffer: Buffer,
  width: number,
  height: number,
  gamma: number = 1.35,
): Buffer {
  const out = Buffer.alloc(buffer.length);

  for (let i = 0; i < buffer.length; i++) {
    out[i] = clamp(Math.round(255 * Math.pow(buffer[i] / 255, gamma)));
  }

  return out;
}

/**
 * Full PSSE pipeline: kernel generation -> convolution -> absorption.
 *
 * Kernel radius = round(baseDotRadius * thermalExpansion * substrateAbsorption).
 * Typically 1 for ChromaLuxe (tight diffusion on metal).
 */
export function applyPredictiveDiffusion(
  buffer: Buffer,
  width: number,
  height: number,
  profile: DiffusionProfile = CHROMALUXE_DIFFUSION_PROFILE,
): Buffer {
  const radius = Math.max(1, Math.round(
    profile.baseDotRadius * profile.thermalExpansion * profile.substrateAbsorption,
  ));

  const kernel = generateGaussianKernel(radius);
  let result = applyDiffusionConvolution(buffer, width, height, kernel, radius, profile.diffusionRate);
  result = applySubstrateAbsorption(result, width, height, profile.absorptionGamma);

  return result;
}
