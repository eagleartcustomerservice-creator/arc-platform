/**
 * Adjustment LUT engine — builds/fetches 3D LUTs for HSL, vibrance,
 * color grading, and hsl_lut_v1 operators, then uploads as WebGL 3D textures.
 *
 * Two paths:
 *   - Local build (hsl, saturation, vibrance, color_grading): same math as server
 *   - Factory fetch (hsl_lut_v1): POST to server, receive RGBA8, convert to Float32 3D
 *
 * Mirrors the SoftProofEngine pattern.
 */

import type { WebGLEngine } from '../webgl/WebGLEngine';
import { ADJUSTMENT_LUT_3D_FRAG } from '../webgl/shaders/adjustmentLut3d.glsl';
import {
  buildHslLut3d,
  buildSaturationLut3d,
  buildVibranceLut3d,
  buildColorGradeLut3d,
  type HslParams,
  type VibranceParams,
  type ColorGradeParams,
} from './buildHslLut3d';
import { api } from '@arc/shared/lib/api-client';

export type AdjustmentLutKind = 'hsl' | 'saturation' | 'vibrance' | 'color_grading' | 'hsl_lut_v1';

const DEFAULT_SIZE = 33;

function hashParams(kind: string, params: unknown): string {
  return JSON.stringify({ kind, params });
}

/**
 * Convert RGBA8 ArrayBuffer (2D-packed) to Float32Array for 3D texture upload.
 * Layout: pixel (r + g*size, b) → grid point (r, g, b).
 * Output: RGBA32F, size³ × 4 floats, ordered [b][g][r].
 */
function rgba8BufferToFloat32Lut3d(buffer: ArrayBuffer, size: number): Float32Array {
  const view = new Uint8Array(buffer);
  const total = size * size * size * 4;
  const data = new Float32Array(total);
  const width = size * size;
  let idx = 0;

  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const x = r + g * size;
        const y = b;
        const srcIdx = (y * width + x) * 4;
        data[idx++] = view[srcIdx + 0] / 255;
        data[idx++] = view[srcIdx + 1] / 255;
        data[idx++] = view[srcIdx + 2] / 255;
        data[idx++] = view[srcIdx + 3] / 255;
      }
    }
  }

  return data;
}

export class AdjustmentLutEngine {
  private engine: WebGLEngine | null = null;
  private enabled = false;
  private currentHash: string | null = null;

  // Cache for factory-fetched LUT hashes → Float32 data
  private factoryCache = new Map<string, { data: Float32Array; size: number }>();

  attach(engine: WebGLEngine): void {
    this.engine = engine;
  }

  /**
   * Compute and upload a combined adjustment 3D LUT.
   *
   * Handles both local-build ops (hsl, saturation, vibrance, color_grading)
   * and factory-fetched ops (hsl_lut_v1).
   */
  async update(ops: Array<{ kind: AdjustmentLutKind; params: Record<string, unknown> }>): Promise<void> {
    if (!this.engine) return;

    if (ops.length === 0) {
      this.disable();
      return;
    }

    const compositeHash = hashParams('composite', ops);
    if (compositeHash === this.currentHash) return;
    this.currentHash = compositeHash;

    // Build individual LUTs
    const luts: Array<{ data: Float32Array; size: number }> = [];

    for (const op of ops) {
      const size = DEFAULT_SIZE;
      let data: Float32Array;

      switch (op.kind) {
        case 'hsl':
          data = buildHslLut3d(op.params as unknown as HslParams, size);
          break;
        case 'saturation': {
          const amount = Number((op.params as Record<string, unknown>).amount ?? 0) / 100;
          data = buildSaturationLut3d(amount, size);
          break;
        }
        case 'vibrance':
          data = buildVibranceLut3d(op.params as unknown as VibranceParams, size);
          break;
        case 'color_grading':
          data = buildColorGradeLut3d(op.params as unknown as ColorGradeParams, size);
          break;
        case 'hsl_lut_v1': {
          // Factory fetch: POST params → get hash → GET bytes → convert
          try {
            const result = await api.cms.bakeHslLut(op.params);
            const paramsHash = result.params_hash;
            const lutSize = result.size;

            // Check local cache
            let cached = this.factoryCache.get(paramsHash);
            if (!cached) {
              const bytes = await api.cms.getHslLutBytes(paramsHash);
              const float32 = rgba8BufferToFloat32Lut3d(bytes, lutSize);
              cached = { data: float32, size: lutSize };
              this.factoryCache.set(paramsHash, cached);
            }

            luts.push(cached);
          } catch (err) {
            console.warn('[AdjustmentLutEngine] hsl_lut_v1 fetch failed:', err);
          }
          continue; // already pushed to luts
        }
        default:
          continue;
      }
      luts.push({ data, size });
    }

    if (luts.length === 0) {
      this.disable();
      return;
    }

    // For a single LUT, use it directly. For multiple, compose by chaining.
    let finalLut: Float32Array;
    const finalSize = luts[0].size;

    if (luts.length === 1) {
      finalLut = luts[0].data;
    } else {
      // Compose: apply each LUT in sequence via nearest-grid-point chaining
      finalLut = luts[0].data;
      for (let li = 1; li < luts.length; li++) {
        const nextLut = luts[li].data;
        const composed = new Float32Array(finalSize * finalSize * finalSize * 4);
        let idx = 0;
        for (let b = 0; b < finalSize; b++) {
          for (let g = 0; g < finalSize; g++) {
            for (let r = 0; r < finalSize; r++) {
              const baseIdx = (b * finalSize * finalSize + g * finalSize + r) * 4;
              const pr = finalLut[baseIdx];
              const pg = finalLut[baseIdx + 1];
              const pb = finalLut[baseIdx + 2];
              const ri = Math.min(finalSize - 1, Math.max(0, Math.round(pr * (finalSize - 1))));
              const gi = Math.min(finalSize - 1, Math.max(0, Math.round(pg * (finalSize - 1))));
              const bi = Math.min(finalSize - 1, Math.max(0, Math.round(pb * (finalSize - 1))));
              const nIdx = (bi * finalSize * finalSize + gi * finalSize + ri) * 4;
              composed[idx++] = nextLut[nIdx];
              composed[idx++] = nextLut[nIdx + 1];
              composed[idx++] = nextLut[nIdx + 2];
              composed[idx++] = 1.0;
            }
          }
        }
        finalLut = composed;
      }
    }

    // Upload to GPU
    const lutTexture = this.engine.textures.create3DLutTexture(
      '_adjustmentLut',
      finalLut,
      finalSize,
    );
    this.engine.pipeline.enableAdjustmentLut(lutTexture, ADJUSTMENT_LUT_3D_FRAG);
    this.enabled = true;
    this.engine.render();
  }

  disable(): void {
    this.enabled = false;
    this.currentHash = null;
    this.engine?.pipeline.disableAdjustmentLut();
    this.engine?.render();
  }

  isEnabled(): boolean {
    return this.enabled;
  }
}
