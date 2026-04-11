export { EngineCore } from './EngineCore';
export type { FBO } from './EngineCore';
export { TextureManager } from './TextureManager';
export type { ManagedTexture } from './TextureManager';
export { ViewportController } from './ViewportController';
export type { ViewportState, ViewportChangeHandler } from './ViewportController';
export { DAB_VERTEX, DAB_FRAGMENT } from './shaders/dab.glsl';
export { BLEND_MODES_FRAG } from './shaders/blendModes.glsl';
export { BRUSH_COMPOSITE_FRAG } from './shaders/brushComposite.glsl';
export { BrushEngine } from './BrushEngine';
export type { BrushDabParams } from './BrushEngine';
export { LayerManager } from './LayerManager';
export type { LayerMeta, LayerState, BlendMode } from './LayerManager';
export { LayerCompositor } from './LayerCompositor';
export { AutoSave } from './AutoSave';
export type { SaveStatus, PutPixelsFn } from './AutoSave';

export { ColorManager }              from './ColorManager.js';
export type { CmykColor, RgbColor, ColorProfile } from './ColorManager.js';

export { VectorRenderer }            from './VectorRenderer.js';
export type { VectorObject, VectorObjectType } from './VectorRenderer.js';

export { TextureLayerRenderer }      from './TextureLayerRenderer.js';
export type { TextureLayerConfig }   from './TextureLayerRenderer.js';

export { AdjustmentRenderer, applyLevelsCpu, applyHueSatCpu, applyBrightnessContrastCpu, ADJUSTMENT_DEFAULTS, interpolateCurveLUT } from './AdjustmentRenderer.js';
export type {
  AdjustmentType, LevelsParams, HueSatParams,
  BrightnessContrastParams, VibranceParams, CurvesParams,
  ColorBalanceParams, CurvePoint,
} from './AdjustmentRenderer.js';

// Re-export LayerType from LayerManager:
export type { LayerType } from './LayerManager.js';
