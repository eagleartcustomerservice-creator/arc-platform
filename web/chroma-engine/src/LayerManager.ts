// web/chroma-engine/src/LayerManager.ts
import type { EngineCore, FBO } from './EngineCore';
import type { VectorObject } from './VectorRenderer.js';
import type { TextureLayerConfig } from './TextureLayerRenderer.js';
import type { AdjustmentType } from './AdjustmentRenderer.js';

export type BlendMode =
  | 'normal' | 'multiply' | 'screen' | 'overlay'
  | 'soft-light' | 'hard-light' | 'color-dodge' | 'color-burn'
  | 'darken' | 'lighten' | 'difference' | 'exclusion';

export type LayerType = 'raster' | 'vector' | 'texture' | 'adjustment';

export interface LayerMeta {
  id: string;
  name: string;
  opacity: number;     // 0–100
  blendMode: BlendMode;
  visible: boolean;
  layerType?: LayerType;       // defaults to 'raster'
  // vector-layer fields
  vectorObjects?: VectorObject[];
  // texture-layer fields
  textureConfig?: TextureLayerConfig;
  // adjustment-layer fields
  adjustmentType?:   AdjustmentType;
  adjustmentParams?: Record<string, unknown>;
  // animation (Phase 4)
  animationEnabled?:  boolean;
  animationTimeline?: unknown;
}

export interface LayerState extends LayerMeta {
  cpuPixels: Uint8Array;         // straight-alpha RGBA, docWidth * docHeight * 4
  gpuTexture: WebGLTexture | null; // null when no WebGL context (test env)
}

export class LayerManager {
  private engine: EngineCore;
  private docWidth: number;
  private docHeight: number;
  private layers: Map<string, LayerState> = new Map();
  private order: string[] = []; // layer ids in display order (bottom to top)

  constructor(engine: EngineCore, docWidth: number, docHeight: number) {
    this.engine = engine;
    this.docWidth = docWidth;
    this.docHeight = docHeight;
  }

  /** Add a layer slot with zeroed cpuPixels and blank GPU texture. */
  addLayer(meta: LayerMeta, gl?: WebGL2RenderingContext): void {
    const resolved: LayerMeta = { layerType: 'raster', ...meta };
    const cpuPixels = new Uint8Array(this.docWidth * this.docHeight * 4);
    const gpuTexture = gl ? this._createTexture(gl, cpuPixels) : null;
    this.layers.set(resolved.id, { ...resolved, cpuPixels, gpuTexture });
    if (!this.order.includes(resolved.id)) this.order.push(resolved.id);
  }

  /** Add a layer in CPU-only mode (no GPU texture). Used in tests and during
   *  document load before GL context is available. */
  addLayerCPU(meta: LayerMeta): void {
    const resolved: LayerMeta = { layerType: 'raster', ...meta };
    const cpuPixels = new Uint8Array(this.docWidth * this.docHeight * 4);
    this.layers.set(resolved.id, { ...resolved, cpuPixels, gpuTexture: null });
    if (!this.order.includes(resolved.id)) this.order.push(resolved.id);
  }

  /** Load pixel data from the server (on document open). Creates GPU texture. */
  loadLayer(layerId: string, pixels: Uint8Array, gl: WebGL2RenderingContext): void {
    const state = this.layers.get(layerId);
    if (!state) return;
    state.cpuPixels.set(pixels.subarray(0, state.cpuPixels.length));
    if (state.gpuTexture) {
      this._uploadTexture(gl, state.gpuTexture, state.cpuPixels);
    } else {
      state.gpuTexture = this._createTexture(gl, state.cpuPixels);
    }
  }

  /**
   * Merge a stroke's premultiplied RGBA pixels into the layer's straight-alpha
   * cpuPixels, then re-upload the GPU texture.
   *
   * For brush strokes: alpha-over compositing.
   * For eraser: destination-out (clears alpha proportional to src alpha).
   *
   * @param gl  Pass null in test environments (skips GPU upload).
   */
  mergeStroke(
    layerId: string,
    premultPixels: Uint8Array,
    eraser: boolean,
    gl: WebGL2RenderingContext | null,
  ): void {
    const state = this.layers.get(layerId);
    if (!state) return;

    const dst = state.cpuPixels;
    const len = dst.length;

    for (let i = 0; i < len; i += 4) {
      const sA = premultPixels[i + 3]; // premultiplied alpha channel
      if (sA === 0) continue;          // transparent scratch pixel — nothing to do

      if (eraser) {
        // Erase: reduce dst alpha proportionally by scratch coverage
        const dA = dst[i + 3];
        const newA = Math.round(dA * (1 - sA / 255));
        if (newA === 0) {
          dst[i] = dst[i + 1] = dst[i + 2] = dst[i + 3] = 0;
        } else {
          // Scale dst RGB to maintain correct straight-alpha values
          const scale = newA / dA;
          dst[i]     = Math.round(dst[i]     * scale);
          dst[i + 1] = Math.round(dst[i + 1] * scale);
          dst[i + 2] = Math.round(dst[i + 2] * scale);
          dst[i + 3] = newA;
        }
      } else {
        // Un-premultiply src
        const sAlpha = sA / 255;
        const sR = Math.round(premultPixels[i]     / sAlpha);
        const sG = Math.round(premultPixels[i + 1] / sAlpha);
        const sB = Math.round(premultPixels[i + 2] / sAlpha);

        // Porter-Duff over onto dst (straight alpha)
        const dA = dst[i + 3] / 255;
        const outA = sAlpha + dA * (1 - sAlpha);
        if (outA < 0.0001) continue;

        const outAInv = 1 / outA;
        dst[i]     = Math.round((sR * sAlpha + dst[i]     * dA * (1 - sAlpha)) * outAInv);
        dst[i + 1] = Math.round((sG * sAlpha + dst[i + 1] * dA * (1 - sAlpha)) * outAInv);
        dst[i + 2] = Math.round((sB * sAlpha + dst[i + 2] * dA * (1 - sAlpha)) * outAInv);
        dst[i + 3] = Math.round(outA * 255);
      }
    }

    if (gl && state.gpuTexture) {
      this._uploadTexture(gl, state.gpuTexture, dst);
    }
  }

  /** Restore cpuPixels from an undo snapshot and re-upload GPU texture. */
  restoreSnapshot(layerId: string, pixels: Uint8Array, gl: WebGL2RenderingContext): void {
    const state = this.layers.get(layerId);
    if (!state) return;
    state.cpuPixels.set(pixels.subarray(0, state.cpuPixels.length));
    if (state.gpuTexture) this._uploadTexture(gl, state.gpuTexture, state.cpuPixels);
  }

  setOpacity(layerId: string, opacity: number): void {
    const s = this.layers.get(layerId);
    if (s) s.opacity = opacity;
  }

  setBlendMode(layerId: string, blendMode: BlendMode): void {
    const s = this.layers.get(layerId);
    if (s) s.blendMode = blendMode;
  }

  setVisible(layerId: string, visible: boolean): void {
    const s = this.layers.get(layerId);
    if (s) s.visible = visible;
  }

  setAdjustmentParams(layerId: string, params: Record<string, unknown>): void {
    const s = this.layers.get(layerId);
    if (s) s.adjustmentParams = params;
  }

  reorderLayers(orderedIds: string[]): void {
    this.order = orderedIds.filter(id => this.layers.has(id));
  }

  deleteLayer(layerId: string, gl?: WebGL2RenderingContext): void {
    const state = this.layers.get(layerId);
    if (!state) return;
    if (gl && state.gpuTexture) gl.deleteTexture(state.gpuTexture);
    this.layers.delete(layerId);
    this.order = this.order.filter(id => id !== layerId);
  }

  /** Returns cpuPixels copy for save / undo snapshot. */
  serialize(layerId: string): Uint8Array {
    const state = this.layers.get(layerId);
    if (!state) return new Uint8Array(0);
    return state.cpuPixels.slice();
  }

  /** Returns layers in bottom-to-top display order. */
  getLayers(): LayerState[] {
    return this.order
      .map(id => this.layers.get(id))
      .filter((s): s is LayerState => s !== undefined);
  }

  /** Direct access to cpuPixels (tests and internal use only). */
  getCpuPixels(layerId: string): Uint8Array | null {
    return this.layers.get(layerId)?.cpuPixels ?? null;
  }

  private _createTexture(gl: WebGL2RenderingContext, pixels: Uint8Array): WebGLTexture {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA,
      this.docWidth, this.docHeight, 0,
      gl.RGBA, gl.UNSIGNED_BYTE, pixels,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  private _uploadTexture(gl: WebGL2RenderingContext, tex: WebGLTexture, pixels: Uint8Array): void {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texSubImage2D(
      gl.TEXTURE_2D, 0, 0, 0,
      this.docWidth, this.docHeight,
      gl.RGBA, gl.UNSIGNED_BYTE, pixels,
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  destroy(gl?: WebGL2RenderingContext): void {
    if (gl) {
      for (const state of this.layers.values()) {
        if (state.gpuTexture) gl.deleteTexture(state.gpuTexture);
      }
    }
    this.layers.clear();
    this.order = [];
  }
}
