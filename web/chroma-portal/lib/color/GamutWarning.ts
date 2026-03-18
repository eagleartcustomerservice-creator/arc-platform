/**
 * Gamut warning overlay — highlights out-of-gamut colors.
 *
 * The gamut warning is now part of the soft-proof shader pass:
 * it compares pre-proof and post-proof sRGB to visualize where
 * the output profile clips or shifts color.
 *
 * Two modes:
 *   - "mask"    — magenta overlay where delta exceeds threshold
 *   - "heatmap" — black→yellow→red ramp scaled by delta/threshold
 *
 * Only effective when soft proof is also enabled.
 */

import type { WebGLEngine } from '../webgl/WebGLEngine';

export type GamutWarnMode = 'heatmap' | 'mask';

export class GamutWarning {
  private engine: WebGLEngine | null = null;
  private enabled = false;
  private mode: GamutWarnMode = 'mask';
  private threshold = 0.03;
  private opacity = 0.65;

  attach(engine: WebGLEngine): void {
    this.engine = engine;
  }

  enable(opts?: {
    mode?: GamutWarnMode;
    threshold?: number;
    opacity?: number;
  }): void {
    if (!this.engine) return;
    this.enabled = true;
    if (opts?.mode) this.mode = opts.mode;
    if (opts?.threshold !== undefined) this.threshold = opts.threshold;
    if (opts?.opacity !== undefined) this.opacity = opts.opacity;

    this.engine.pipeline.enableGamutWarning({
      mode: this.mode,
      threshold: this.threshold,
      opacity: this.opacity,
    });
    this.engine.render();
  }

  disable(): void {
    this.enabled = false;
    this.engine?.pipeline.disableGamutWarning();
    this.engine?.render();
  }

  toggle(): void {
    if (this.enabled) this.disable();
    else this.enable();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getMode(): GamutWarnMode {
    return this.mode;
  }

  setMode(mode: GamutWarnMode): void {
    this.mode = mode;
    if (this.enabled) {
      this.engine?.pipeline.setGamutWarningOptions({ mode });
      this.engine?.render();
    }
  }

  getThreshold(): number {
    return this.threshold;
  }

  setThreshold(threshold: number): void {
    this.threshold = Math.max(0.001, Math.min(1.0, threshold));
    if (this.enabled) {
      this.engine?.pipeline.setGamutWarningOptions({ threshold: this.threshold });
      this.engine?.render();
    }
  }

  getOpacity(): number {
    return this.opacity;
  }

  setOpacity(opacity: number): void {
    this.opacity = Math.max(0, Math.min(1, opacity));
    if (this.enabled) {
      this.engine?.pipeline.setGamutWarningOptions({ opacity: this.opacity });
      this.engine?.render();
    }
  }
}
