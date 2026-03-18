/**
 * EFOS Color Stage — RGB16 Color Transform (Three-Layer Architecture)
 *
 * Pluggable color transform operating on 16-bit RGB strips.
 *
 * Modes:
 *   'identity'   — pass-through (FEP default, no color change)
 *   'matrix_v1'  — 3x3 color correction matrix (placeholder)
 *   'icc_v1'     — full three-layer ICC transform via LittleCMS:
 *                    Layer 1: Working space (AdobeRGB) — fixed center
 *                    Layer 2: Source ICC → AdobeRGB (normalization)
 *                    Layer 3: AdobeRGB → Device ICC (output)
 *
 * All modes are deterministic — same input always produces same output.
 * The icc_v1 mode requires an initialized LcmsColorEngine in the config.
 */

import type { ColorStageConfig } from '../types/efosRip.js';
import type { LcmsColorEngine } from './efosLcmsColorEngine.js';

/**
 * Extended color stage config supporting ICC transforms.
 */
export interface ColorStageConfigV2 extends ColorStageConfig {
  mode: 'identity' | 'matrix_v1' | 'icc_v1';
  /** LittleCMS engine instance (required when mode = 'icc_v1') */
  lcmsEngine?: LcmsColorEngine;
  /** Source ICC profile bytes (embedded in source image) for normalization */
  sourceIcc?: Buffer;
  /** Original color space of the source ('gray' for grayscale, 'rgb' for RGB) */
  sourceColorSpace?: 'rgb' | 'gray';
}

/**
 * Apply color transform to an RGB16 strip.
 *
 * @param strip  - Uint16Array of interleaved RGB16 pixels (RGBRGB...)
 * @param width  - strip width in pixels
 * @param height - strip height in rows
 * @param config - transform configuration (mode + policy hash + optional lcms engine)
 * @returns the transformed Uint16Array (identity returns input unchanged)
 */
export function applyColorStageRgb16(
  strip: Uint16Array,
  _width: number,
  _height: number,
  config: ColorStageConfig,
): Uint16Array {
  if (config.mode === 'identity') {
    return strip;
  }

  if (config.mode === 'matrix_v1') {
    // Placeholder: identity matrix (1,0,0 / 0,1,0 / 0,0,1)
    // Production: loads 3x3 matrix from config.policy_hash -> ICC bundle
    // and applies [R' G' B'] = M x [R G B] per pixel
    return strip;
  }

  throw new Error(`Unknown color stage mode: ${config.mode}`);
}

/**
 * Apply color transform to an RGB16 strip with three-layer ICC support.
 *
 * This is the async version that supports LittleCMS three-layer transforms.
 * The sync version above is kept for backward compatibility.
 *
 * When mode = 'icc_v1', the LcmsColorEngine automatically applies:
 *   Layer 2: source ICC -> AdobeRGB (if source != working space)
 *   Layer 3: AdobeRGB -> device ICC (if media profile assigned)
 *
 * @param strip  - Uint16Array of interleaved RGB16 pixels (RGBRGB...)
 * @param width  - strip width in pixels
 * @param height - strip height in rows
 * @param config - v2 config with optional lcms engine and source ICC
 * @returns the transformed Uint16Array
 */
export async function applyColorStageRgb16Async(
  strip: Uint16Array,
  width: number,
  height: number,
  config: ColorStageConfigV2,
): Promise<Uint16Array> {
  if (config.mode === 'identity') {
    return strip;
  }

  if (config.mode === 'matrix_v1') {
    return strip;
  }

  if (config.mode === 'icc_v1') {
    if (!config.lcmsEngine) {
      throw new Error('Color stage icc_v1: LcmsColorEngine not provided in config');
    }
    const pixelCount = (strip.length / 3) | 0;

    // Pass source ICC and source color space through for three-layer transform
    // The engine handles Gray→AdobeRGB normalization for grayscale sources
    return config.lcmsEngine.transformStrip16(strip, pixelCount, config.sourceIcc, config.sourceColorSpace);
  }

  throw new Error(`Unknown color stage mode: ${config.mode}`);
}
