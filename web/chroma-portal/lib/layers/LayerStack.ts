/** Layer stack data model for the compositing system */

import type { CmsEditGraphV2, CmsLayerV2, CmsMask, CmsMaskStroke, CmsEditGraphOp } from '@arc/shared/lib/types';

export type LayerType = 'pixel' | 'adjustment';
export type LayerBlendMode =
  | 'normal' | 'multiply' | 'screen' | 'overlay' | 'softLight' | 'hardLight'
  | 'colorDodge' | 'colorBurn' | 'darken' | 'lighten' | 'difference' | 'exclusion'
  | 'hue' | 'saturation' | 'color' | 'luminosity';

/** V2 layer model blend modes */
export type LayerBlendModeV2 =
  | 'normal' | 'multiply' | 'screen' | 'overlay'
  | 'softLight' | 'hardLight' | 'colorDodge' | 'colorBurn'
  | 'darken' | 'lighten' | 'difference' | 'exclusion';

export const BLEND_MODE_INDEX: Record<LayerBlendMode, number> = {
  normal: 0, multiply: 1, screen: 2, overlay: 3, softLight: 4, hardLight: 5,
  colorDodge: 6, colorBurn: 7, darken: 8, lighten: 9, difference: 10, exclusion: 11,
  hue: 12, saturation: 13, color: 14, luminosity: 15,
};

export const BLEND_MODE_LABELS: Record<LayerBlendMode, string> = {
  normal: 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay',
  softLight: 'Soft Light', hardLight: 'Hard Light', colorDodge: 'Color Dodge',
  colorBurn: 'Color Burn', darken: 'Darken', lighten: 'Lighten',
  difference: 'Difference', exclusion: 'Exclusion', hue: 'Hue', saturation: 'Saturation',
  color: 'Color', luminosity: 'Luminosity',
};

export const BLEND_MODE_V2_LABELS: Record<LayerBlendModeV2, string> = {
  normal: 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay',
  softLight: 'Soft Light', hardLight: 'Hard Light', colorDodge: 'Color Dodge',
  colorBurn: 'Color Burn', darken: 'Darken', lighten: 'Lighten',
  difference: 'Difference', exclusion: 'Exclusion',
};

export interface LayerMaskStroke {
  tool: 'brush' | 'eraser';
  color: number;
  hardness: number;
  size: number;             // brush diameter in image pixels (legacy)
  opacity: number;
  flow?: number;            // brush flow 0..1 (default 1)
  radius_n?: number;        // radius as fraction of image width (normalized, preferred)
  spacing_n?: number;       // spacing as fraction of image width (normalized)
  points: Array<{ x: number; y: number; pressure: number; t?: number }>;
}

export interface LayerMask {
  mask_id: string;
  type: 'brush_v1';
  strokes: LayerMaskStroke[];
}

export interface Layer {
  id: string;
  name: string;
  type: LayerType;
  visible: boolean;
  locked: boolean;
  opacity: number;        // 0-1
  blendMode: LayerBlendMode;
  /** For pixel layers: WebGL texture data (managed externally) */
  textureId?: string;
  /** For adjustment layers: edit ops to apply */
  ops: Array<{ op: string; params: Record<string, unknown> }>;
  /** Layer mask (stroke-based, deterministic) */
  mask?: LayerMask;
  maskVisible: boolean;
  /** Solo — when any layer is solo'd, only solo'd layers render */
  solo?: boolean;
  /** Muted — layer is skipped during composite */
  muted?: boolean;
  /** Legacy field references */
  maskTextureId?: string;
  maskEnabled?: boolean;
  /** @deprecated Use ops instead */
  adjustmentOps?: Array<{ op: string; params: Record<string, unknown> }>;
}

export type AdjustmentPreset =
  | 'exposure' | 'curves' | 'hsl' | 'vibrance' | 'color_grading'
  | 'split_toning' | 'vignette' | 'grain' | 'levels' | 'empty';

const PRESET_OPS: Record<AdjustmentPreset, Array<{ op: string; params: Record<string, unknown> }>> = {
  exposure: [{ op: 'exposure', params: { ev: 0 } }],
  curves: [{ op: 'curves_v2', params: { points: [] } }],
  hsl: [{ op: 'hsl', params: {} }],
  vibrance: [{ op: 'vibrance', params: { amount: 0 } }],
  color_grading: [{ op: 'color_grading', params: { lift: { r: 0, g: 0, b: 0 }, gamma: { r: 0, g: 0, b: 0 }, gain: { r: 0, g: 0, b: 0 } } }],
  split_toning: [{ op: 'split_toning', params: { shadowStrength: 0, highlightStrength: 0 } }],
  vignette: [{ op: 'vignette', params: { amount: 0 } }],
  grain: [{ op: 'grain', params: { amount: 0 } }],
  levels: [{ op: 'levels', params: {} }],
  empty: [],
};

let nextLayerId = 1;

export class LayerStack {
  private layers: Layer[] = [];
  private activeLayerIndex = 0;
  private onChange: (() => void) | null = null;

  setChangeHandler(handler: () => void): void {
    this.onChange = handler;
  }

  /** Initialize with a background layer */
  initBackground(textureId: string): void {
    this.layers = [{
      id: `layer_${nextLayerId++}`,
      name: 'Background',
      type: 'pixel',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'normal',
      textureId,
      ops: [],
      maskVisible: false,
    }];
    this.activeLayerIndex = 0;
    this.notify();
  }

  addPixelLayer(name?: string): Layer {
    const layer: Layer = {
      id: `layer_${nextLayerId++}`,
      name: name ?? `Layer ${this.layers.length + 1}`,
      type: 'pixel',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'normal',
      ops: [],
      maskVisible: false,
    };
    this.layers.push(layer);
    this.activeLayerIndex = this.layers.length - 1;
    this.notify();
    return layer;
  }

  addAdjustmentLayer(name: string, ops: Array<{ op: string; params: Record<string, unknown> }>): Layer {
    const layer: Layer = {
      id: `layer_${nextLayerId++}`,
      name,
      type: 'adjustment',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'normal',
      ops,
      maskVisible: false,
    };
    this.layers.push(layer);
    this.activeLayerIndex = this.layers.length - 1;
    this.notify();
    return layer;
  }

  /** Add an adjustment layer with a preset op set */
  addAdjustmentPreset(preset: AdjustmentPreset): Layer {
    const LABELS: Record<AdjustmentPreset, string> = {
      exposure: 'Exposure',
      curves: 'Curves',
      hsl: 'HSL',
      vibrance: 'Vibrance',
      color_grading: 'Color Grading',
      split_toning: 'Split Toning',
      vignette: 'Vignette',
      grain: 'Grain',
      levels: 'Levels',
      empty: 'Empty Layer',
    };
    return this.addAdjustmentLayer(LABELS[preset], [...PRESET_OPS[preset]]);
  }

  /** Add a mask to a layer */
  addMaskToLayer(index: number): void {
    const layer = this.layers[index];
    if (!layer || layer.mask) return;
    layer.mask = {
      mask_id: `mask_${nextLayerId++}`,
      type: 'brush_v1',
      strokes: [],
    };
    layer.maskVisible = true;
    this.notify();
  }

  /** Append a stroke to a layer's mask */
  appendStrokeToMask(index: number, stroke: LayerMaskStroke): void {
    const layer = this.layers[index];
    if (!layer?.mask) return;
    layer.mask.strokes.push(stroke);
    this.notify();
  }

  /** Clear all strokes from a layer's mask */
  clearMaskStrokes(index: number): void {
    const layer = this.layers[index];
    if (!layer?.mask) return;
    layer.mask.strokes = [];
    this.notify();
  }

  /** Toggle mask visibility for a layer */
  toggleMaskVisible(index: number): void {
    const layer = this.layers[index];
    if (!layer) return;
    layer.maskVisible = !layer.maskVisible;
    this.notify();
  }

  /** Toggle solo for a layer */
  toggleSolo(index: number): void {
    const layer = this.layers[index];
    if (!layer) return;
    layer.solo = !layer.solo;
    this.notify();
  }

  /** Toggle mute for a layer */
  toggleMute(index: number): void {
    const layer = this.layers[index];
    if (!layer) return;
    layer.muted = !layer.muted;
    this.notify();
  }

  /** Clear all solo flags */
  clearAllSolos(): void {
    for (const l of this.layers) l.solo = false;
    this.notify();
  }

  /** Check if any layer is solo'd */
  hasSolo(): boolean {
    return this.layers.some((l) => l.solo);
  }

  /** Rename a layer */
  renameLayer(index: number, name: string): void {
    const layer = this.layers[index];
    if (!layer) return;
    layer.name = name;
    this.notify();
  }

  removeLayer(index: number): void {
    if (this.layers.length <= 1) return;
    this.layers.splice(index, 1);
    this.activeLayerIndex = Math.min(this.activeLayerIndex, this.layers.length - 1);
    this.notify();
  }

  moveLayer(fromIndex: number, toIndex: number): void {
    if (fromIndex < 0 || fromIndex >= this.layers.length) return;
    if (toIndex < 0 || toIndex >= this.layers.length) return;
    const [layer] = this.layers.splice(fromIndex, 1);
    this.layers.splice(toIndex, 0, layer);
    if (this.activeLayerIndex === fromIndex) {
      this.activeLayerIndex = toIndex;
    }
    this.notify();
  }

  setActiveLayer(index: number): void {
    if (index >= 0 && index < this.layers.length) {
      this.activeLayerIndex = index;
      this.notify();
    }
  }

  getActiveLayer(): Layer | null {
    return this.layers[this.activeLayerIndex] ?? null;
  }

  getActiveLayerIndex(): number {
    return this.activeLayerIndex;
  }

  getLayers(): Layer[] {
    return this.layers;
  }

  getLayer(index: number): Layer | null {
    return this.layers[index] ?? null;
  }

  updateLayer(index: number, updates: Partial<Layer>): void {
    if (index < 0 || index >= this.layers.length) return;
    Object.assign(this.layers[index], updates);
    this.notify();
  }

  /** Flatten all visible layers into the background */
  flatten(): void {
    const flattened: Layer = {
      id: `layer_${nextLayerId++}`,
      name: 'Background',
      type: 'pixel',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'normal',
      ops: [],
      maskVisible: false,
    };
    this.layers = [flattened];
    this.activeLayerIndex = 0;
    this.notify();
  }

  /** Merge the active layer down into the one below */
  mergeDown(): void {
    if (this.activeLayerIndex <= 0) return;
    this.layers.splice(this.activeLayerIndex, 1);
    this.activeLayerIndex = Math.max(0, this.activeLayerIndex - 1);
    this.notify();
  }

  /** Serialize to CmsEditGraphV2 format */
  toV2Graph(
    baseOps: CmsEditGraphOp[],
    working_space: 'AdobeRGB1998' | 'sRGB' | 'ProPhotoRGB',
    global?: CmsEditGraphV2['global'],
  ): CmsEditGraphV2 {
    const layers: CmsLayerV2[] = this.layers
      .filter((l) => l.type === 'adjustment')
      .map((l) => {
        const v2Layer: CmsLayerV2 = {
          layer_id: l.id,
          name: l.name,
          enabled: l.visible,
          opacity: l.opacity,
          blend_mode: (['normal', 'multiply', 'screen', 'overlay'].includes(l.blendMode)
            ? l.blendMode
            : 'normal') as CmsLayerV2['blend_mode'],
          ops: l.ops as CmsEditGraphOp[],
          ...(l.solo ? { solo: true } : {}),
          ...(l.muted ? { muted: true } : {}),
        };
        if (l.mask && l.mask.strokes.length > 0) {
          v2Layer.mask = {
            mask_id: l.mask.mask_id,
            type: 'brush_v1',
            params: { strokes: l.mask.strokes as CmsMaskStroke[] },
          };
        }
        return v2Layer;
      });

    return {
      schema: 'cms.edit_graph.v2',
      working_space,
      ...(global ? { global } : {}),
      base_ops: baseOps,
      layers,
    };
  }

  /** Hydrate layer stack from a CmsEditGraphV2 */
  fromV2Graph(graph: CmsEditGraphV2): void {
    const bgLayer: Layer = {
      id: `layer_${nextLayerId++}`,
      name: 'Background',
      type: 'pixel',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'normal',
      textureId: 'source',
      ops: [],
      maskVisible: false,
    };

    const adjustmentLayers: Layer[] = graph.layers.map((l) => {
      const mask: LayerMask | undefined = l.mask ? {
        mask_id: l.mask.mask_id,
        type: 'brush_v1',
        strokes: l.mask.params.strokes.map((s) => ({
          tool: s.tool,
          color: s.color,
          hardness: s.hardness,
          size: s.size,
          opacity: s.opacity,
          points: s.points,
        })),
      } : undefined;

      return {
        id: l.layer_id,
        name: l.name,
        type: 'adjustment' as const,
        visible: l.enabled,
        locked: false,
        opacity: l.opacity,
        blendMode: l.blend_mode as LayerBlendMode,
        ops: l.ops,
        mask,
        maskVisible: !!mask,
        solo: l.solo ?? false,
        muted: l.muted ?? false,
      };
    });

    this.layers = [bgLayer, ...adjustmentLayers];
    this.activeLayerIndex = this.layers.length > 1 ? 1 : 0;
    this.notify();
  }

  /** Check if there are any meaningful adjustment layers */
  hasMeaningfulLayers(): boolean {
    return this.layers.some((l) => l.type === 'adjustment' && l.ops.length > 0);
  }

  private notify(): void {
    this.onChange?.();
  }
}
