/**
 * Pixel Inspector engine — reads base and proof sRGB at cursor position.
 *
 * Reads from two pipeline textures via gl.readPixels():
 *   - Base: edited output before soft-proof LUT (pipeline.getBaseTexture())
 *   - Proof: output after soft-proof LUT (pipeline.getOutputTexture())
 *
 * When soft proof is off, base === output and delta is always 0.
 *
 * Throttled to ~20 Hz to avoid GPU stalls from readPixels().
 */

import type { WebGLEngine } from '../webgl/WebGLEngine';

export interface PixelSample {
  /** Image-space coordinates */
  imgX: number;
  imgY: number;
  /** Raw source sRGB (pre-pipeline) — [0..1] */
  source: readonly [number, number, number];
  /** Base sRGB (edited, pre-proof) — [0..1] */
  base: readonly [number, number, number];
  /** Proof sRGB (after soft-proof LUT) — [0..1] */
  proof: readonly [number, number, number];
  /** Luminance-weighted L1 delta: 0.30|dR| + 0.59|dG| + 0.11|dB| */
  delta: number;
  /** Timestamp */
  ts: number;
}

export interface PinnedSample extends PixelSample {
  id: number;
}

function to01(u8: [number, number, number, number]): [number, number, number] {
  return [u8[0] / 255, u8[1] / 255, u8[2] / 255];
}

function gamutDelta(
  base: readonly [number, number, number],
  proof: readonly [number, number, number],
): number {
  const dr = Math.abs(base[0] - proof[0]);
  const dg = Math.abs(base[1] - proof[1]);
  const db = Math.abs(base[2] - proof[2]);
  return dr * 0.30 + dg * 0.59 + db * 0.11;
}

const MIN_READ_INTERVAL_MS = 50; // ~20 Hz max
const MAX_PINNED = 10;

export class PixelInspector {
  private engine: WebGLEngine | null = null;
  private enabled = false;
  private lastReadMs = 0;
  private currentSample: PixelSample | null = null;
  private pinnedSamples: PinnedSample[] = [];
  private nextPinId = 1;
  private onChange: (() => void) | null = null;

  attach(engine: WebGLEngine): void {
    this.engine = engine;
  }

  /** Register a callback for when the sample changes (for React state sync) */
  onSampleChange(cb: () => void): void {
    this.onChange = cb;
  }

  enable(): void {
    this.enabled = true;
  }

  disable(): void {
    this.enabled = false;
    this.currentSample = null;
    this.onChange?.();
  }

  toggle(): void {
    if (this.enabled) this.disable();
    else this.enable();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Sample pixel at image-space coordinates.
   *
   * Call this from the pointer move handler. Internally throttled
   * to ~20 Hz to avoid GPU pipeline stalls from readPixels().
   */
  sampleAt(imgX: number, imgY: number): void {
    if (!this.enabled || !this.engine) return;

    const now = performance.now();
    if (now - this.lastReadMs < MIN_READ_INTERVAL_MS) return;
    this.lastReadMs = now;

    const pipeline = this.engine.pipeline;
    const outputTex = pipeline.getOutputTexture();
    if (!outputTex) return;

    // Base texture: pre-proof output (null when soft proof is off)
    const baseTex = pipeline.getBaseTexture();
    const hasSoftProof = baseTex !== null;

    // Read raw source pixel (pre-pipeline)
    const inspectResult = this.engine.inspectPixel(imgX, imgY);
    const sourceU8 = inspectResult?.source;

    // Read proof pixel (always from output)
    const proofU8 = this.engine.samplePixelAt(imgX, imgY, outputTex);
    if (!proofU8) {
      this.currentSample = null;
      this.onChange?.();
      return;
    }

    // Read base pixel (from base texture if available, else same as proof)
    let baseU8: [number, number, number, number];
    if (hasSoftProof) {
      const b = this.engine.samplePixelAt(imgX, imgY, baseTex);
      baseU8 = b ?? proofU8;
    } else {
      baseU8 = proofU8;
    }

    const source = sourceU8 ? to01(sourceU8) : to01(proofU8);
    const base = to01(baseU8);
    const proof = to01(proofU8);

    this.currentSample = {
      imgX: Math.floor(imgX),
      imgY: Math.floor(imgY),
      source,
      base,
      proof,
      delta: gamutDelta(base, proof),
      ts: Date.now(),
    };

    this.onChange?.();
  }

  /** Clear current hover sample (on mouse leave) */
  clearHover(): void {
    this.currentSample = null;
    this.onChange?.();
  }

  getSample(): PixelSample | null {
    return this.currentSample;
  }

  /** Pin the current sample for comparison */
  pinCurrent(): void {
    if (!this.currentSample) return;
    this.pinnedSamples = [
      { ...this.currentSample, id: this.nextPinId++ },
      ...this.pinnedSamples,
    ].slice(0, MAX_PINNED);
    this.onChange?.();
  }

  /** Remove a pinned sample by id */
  removePin(id: number): void {
    this.pinnedSamples = this.pinnedSamples.filter((s) => s.id !== id);
    this.onChange?.();
  }

  clearPins(): void {
    this.pinnedSamples = [];
    this.onChange?.();
  }

  getPinnedSamples(): readonly PinnedSample[] {
    return this.pinnedSamples;
  }
}
