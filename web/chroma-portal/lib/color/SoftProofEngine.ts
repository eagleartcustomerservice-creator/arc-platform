/**
 * Soft proofing engine — loads 3D LUT from backend and applies via WebGL.
 *
 * Fetches a pre-baked ICC soft-proof 3D LUT (RGBA32F) from the server,
 * uploads as a WebGL 3D texture, and applies as the final pass in the
 * preview pipeline (after tone ops + sRGB encode).
 *
 * The server generates the LUT via Sharp ICC transforms:
 *   sRGB cube → output profile → sRGB (viewing simulation).
 *
 * GET /v1/admin/cms/softproof/lut?profile_ref=...&size=33&intent=perceptual&bpc=1
 *   → binary Float32Array response (RGBA32F, size³×4 floats)
 */

import type { WebGLEngine } from '../webgl/WebGLEngine';
import { SOFT_PROOF_FRAG } from '../webgl/shaders/softProof.glsl';
import { api } from '@arc/shared/lib/api-client';

export type RenderingIntent = 'perceptual' | 'relative' | 'saturation' | 'absolute';

export interface SoftProofConfig {
  enabled: boolean;
  profileRef: string;       // profile reference (e.g. 'p3', 'cmyk', or ICC path)
  intent: RenderingIntent;
  bpc: boolean;
  size?: number;            // LUT cube size (default 33)
}

export class SoftProofEngine {
  private engine: WebGLEngine | null = null;
  private lutCache = new Map<string, { data: Float32Array; size: number }>();
  private enabled = false;
  private config: SoftProofConfig | null = null;
  private currentLutSize = 33;

  attach(engine: WebGLEngine): void {
    this.engine = engine;
  }

  /**
   * Load a 3D LUT from the server's soft-proof endpoint.
   *
   * The server returns a binary Float32Array (RGBA32F) representing
   * a size³ 3D LUT ready for gl.texImage3D.
   */
  async loadLUT(
    _apiBaseUrl: string,
    profileRef: string,
    intent: RenderingIntent = 'perceptual',
    bpc = true,
    size = 33,
  ): Promise<void> {
    const cacheKey = `${profileRef}_${intent}_${bpc ? 1 : 0}_${size}`;
    if (this.lutCache.has(cacheKey)) return;

    const buffer = await api.cms.getSoftProofLut({
      profile_ref: profileRef,
      size,
      intent,
      bpc,
    });
    const lutSize = size;
    const lutData = new Float32Array(buffer);

    // Validate: expect size³ × 4 floats (RGBA)
    const expected = lutSize * lutSize * lutSize * 4;
    if (lutData.length !== expected) {
      throw new Error(
        `Soft-proof LUT size mismatch: got ${lutData.length} floats, expected ${expected}`,
      );
    }

    this.lutCache.set(cacheKey, { data: lutData, size: lutSize });
  }

  /** Enable soft proofing with the given config */
  enable(config: SoftProofConfig): void {
    if (!this.engine) return;
    this.config = config;
    this.enabled = true;

    const size = config.size ?? 33;
    const cacheKey = `${config.profileRef}_${config.intent}_${config.bpc ? 1 : 0}_${size}`;
    const cached = this.lutCache.get(cacheKey);
    if (!cached) return;

    this.currentLutSize = cached.size;
    const lutTexture = this.engine.textures.create3DLutTexture(
      '_softProofLut',
      cached.data,
      cached.size,
    );
    this.engine.pipeline.enableSoftProof(lutTexture, SOFT_PROOF_FRAG);
    this.engine.render();
  }

  disable(): void {
    this.enabled = false;
    this.engine?.pipeline.disableSoftProof();
    this.engine?.render();
  }

  toggle(): void {
    if (this.enabled) {
      this.disable();
    } else if (this.config) {
      this.enable(this.config);
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getConfig(): SoftProofConfig | null {
    return this.config;
  }

  getLutSize(): number {
    return this.currentLutSize;
  }
}
