/** Multi-pass FBO chain for real-time adjustment shaders */

import { TextureManager, type ManagedTexture } from './TextureManager';
import { FULLSCREEN_VERTEX } from './shaders';
import * as ShaderSources from './shaders/index';
import type { CmsEditGraphOp } from '@arc/shared/lib/types';
import type { Layer } from '../layers/LayerStack';
import { resampleStrokeToStamps, normalizedRadiusToPixels, defaultSpacingN, type StampPoint } from './mask/resample';
import {
  buildCurveLut16Pchip,
  buildCurveLut16Linear,
  buildIdentityLut16,
  type CurvePoint,
} from './curvesLut';
import { buildLevelsLut16 } from './levelsLut';
import { buildContrastLut16 } from './contrastLut';
import { buildExposureLut16 } from './exposureLut';
import { buildWhiteBalanceMatrix, type Mat3 } from './whiteBalanceBradford';
import { packLut16ToRGBA8, createOrUpdateLutTexture } from './lutPacker';
import { buildHslLut3d, type HslParams } from '../color/buildHslLut3d';
import { buildCurvesLut4096Client, uploadCurvesLut4096 } from './curvesLut4096';

/** Render view modes for QA solo inspection */
export type RenderViewMode = 'normal' | 'solo_isolate' | 'solo_effect';

/** Delta viewer visualization modes */
export type DeltaViewMode = 'abs' | 'signed' | 'luma' | 'chroma';

/** Cached mask textures for a single layer (final + add-only + sub-only) */
interface MaskCacheEntry {
  /** Final composite mask (add − sub, clamped 0..1) */
  final: WebGLTexture;
  /** Brush-only accumulation */
  add: WebGLTexture;
  /** Eraser-only accumulation */
  sub: WebGLTexture;
}

/** Ops supported by the Layer Apply Kernel v1 (single-pass per-layer) */
const KERNEL_V1_OPS = new Set(['exposure', 'curves', 'curves_v1', 'curves_v2', 'hsl']);

/** Cached per-layer LUT textures for the Layer Apply Kernel */
interface LayerLutCache {
  hash: string;
  exposureEV: number;
  curvesActive: boolean;
  /** Packed 4096×1 RGBA32F curves LUT (R=curveR, G=curveG, B=curveB) */
  curvesLut: WebGLTexture | null;
  /** True if curvesLut is owned externally (pinned binding) — do not delete */
  curvesPinned: boolean;
  hslActive: boolean;
  /** 2D packed RGBA8 HSL LUT: width=N*N, height=N */
  hslLut2D: WebGLTexture | null;
  hslSize: number;
  /** True if hslLut2D is owned externally (pinned binding) — do not delete */
  hslPinned: boolean;
  /** True when curves LUT is a locally-baked fallback (key exists but pinned not yet loaded) */
  curvesFallback: boolean;
  /** True when HSL LUT is a locally-baked fallback (key exists but pinned not yet loaded) */
  hslFallback: boolean;
}

/** Tonal ops that get batched into the linear-light uber shader */
const TONAL_OPS = new Set(['white_balance', 'exposure', 'contrast', 'levels', 'curves', 'curves_v1', 'curves_v2']);

interface ShaderPass {
  program: WebGLProgram;
  fbo: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
}

/** Maps op names to their fragment shader source */
const OP_SHADER_MAP: Record<string, string> = {
  exposure: ShaderSources.EXPOSURE_FRAG,
  contrast: ShaderSources.CONTRAST_FRAG,
  levels: ShaderSources.LEVELS_FRAG,
  curves: ShaderSources.CURVES_FRAG,
  curves_v1: ShaderSources.CURVES_FRAG,
  curves_v2: ShaderSources.CURVES_FRAG,
  saturation: ShaderSources.SATURATION_FRAG,
  vibrance: ShaderSources.VIBRANCE_FRAG,
  hsl: ShaderSources.HSL_FRAG,
  color_grading: ShaderSources.COLOR_GRADING_FRAG,
  clarity: ShaderSources.CLARITY_FRAG,
  sharpen: ShaderSources.SHARPEN_FRAG,
  noise_reduction: ShaderSources.NOISE_REDUCTION_FRAG,
  reproduction: ShaderSources.REPRODUCTION_FRAG,
  color_channels: ShaderSources.COLOR_CHANNELS_FRAG,
  crop: ShaderSources.CROP_FRAG,
  rotate: ShaderSources.ROTATE_FRAG,
  perspective: ShaderSources.PERSPECTIVE_FRAG,
  free_transform: ShaderSources.PERSPECTIVE_FRAG,
  scale: ShaderSources.PERSPECTIVE_FRAG,
  mesh_warp: ShaderSources.MESH_WARP_FRAG,
  vignette: ShaderSources.VIGNETTE_FRAG,
  tint: ShaderSources.TINT_FRAG,
  split_toning: ShaderSources.SPLIT_TONING_FRAG,
  grain: ShaderSources.GRAIN_FRAG,
  replace_color: ShaderSources.REPLACE_COLOR_FRAG,
  polarization: ShaderSources.POLARIZATION_FRAG,
  dehaze: ShaderSources.DEHAZE_FRAG,
  definition: ShaderSources.DEFINITION_FRAG,
  texture: ShaderSources.TEXTURE_FRAG,
  dust_scratches: ShaderSources.DUST_SCRATCHES_FRAG,
  brilliance: ShaderSources.BRILLIANCE_FRAG,
};

export class ShaderPipeline {
  private gl: WebGL2RenderingContext;
  private textures: TextureManager;
  private ops: CmsEditGraphOp[] = [];
  private programCache = new Map<string, WebGLProgram>();
  private fbos: WebGLFramebuffer[] = [];
  private fboTextures: WebGLTexture[] = [];
  private outputTexture: WebGLTexture | null = null;
  private selectionMask: WebGLTexture | null = null;

  // Frozen base: snapshot of pipeline output captured at selection creation time.
  // Used in the final mask composite pass so creating a selection has zero visual
  // effect — only subsequent slider changes are masked.
  private frozenBaseTex: WebGLTexture | null = null;
  private frozenBaseFbo: WebGLFramebuffer | null = null;
  private frozenBaseW = 0;
  private frozenBaseH = 0;
  private maskCompositeProgram: WebGLProgram | null = null;

  // White balance Bradford matrix (cached)
  private wbMatrix: Float32Array | null = null;
  private wbMatrixHash: string | null = null;

  // Exposure LUT texture (single texture — same mapping for all channels)
  private exposureLutTex: WebGLTexture | null = null;
  private exposureLutHash: string | null = null;

  // Per-channel 16-bit curves LUT textures (256×256 RGBA8)
  private curvesLutR: WebGLTexture | null = null;
  private curvesLutG: WebGLTexture | null = null;
  private curvesLutB: WebGLTexture | null = null;
  private curvesLutHash: string | null = null;

  // Contrast LUT texture (single texture — same mapping for all channels)
  private contrastLutTex: WebGLTexture | null = null;
  private contrastLutHash: string | null = null;

  // Levels LUT texture (single texture — same mapping for all channels)
  private levelsLutTex: WebGLTexture | null = null;
  private levelsLutHash: string | null = null;

  // Adjustment LUT 3D (HSL / vibrance / color grading)
  private adjLutEnabled = false;
  private adjLutProgram: WebGLProgram | null = null;
  private adjLutTexture: WebGLTexture | null = null;

  // Soft proofing + gamut warning (consolidated into single pass)
  private softProofEnabled = false;
  private softProofProgram: WebGLProgram | null = null;
  private softProofLut: WebGLTexture | null = null;
  private gamutWarningEnabled = false;
  private gamutWarnMode: 0 | 1 = 1;         // 0=heatmap, 1=mask
  private gamutWarnThreshold = 0.03;
  private gamutWarnOpacity = 0.65;

  // Source profile mode: 0=sRGB, 1=Adobe RGB, 2=ProPhoto RGB
  private sourceProfile: 0 | 1 | 2 = 1;

  // Primary matrix: source→sRGB gamut conversion (column-major Float32Array)
  private primaryMatrix: Float32Array | null = null;
  private primaryActive = false;

  // Active crop rect (set during execute, used by engine for quad sizing)
  private activeCrop: { x: number; y: number; w: number; h: number } | null = null;

  // Active image resize (set during execute, used by engine for quad sizing)
  private activeResize: { width: number; height: number } | null = null;
  private resizeFbo: WebGLFramebuffer | null = null;
  private resizeTex: WebGLTexture | null = null;
  private resizeFboW = 0;
  private resizeFboH = 0;

  // Active canvas resize (set during execute, used by engine for quad sizing)
  private activeCanvasResize: { width: number; height: number } | null = null;
  private canvasFbo: WebGLFramebuffer | null = null;
  private canvasTex: WebGLTexture | null = null;
  private canvasFboW = 0;
  private canvasFboH = 0;

  // Pixel inspector: tracks the pre-proof (base) output texture
  private baseTexture: WebGLTexture | null = null;

  // Layer compositor FBOs (allocated lazily)
  private layerFboA: WebGLFramebuffer | null = null;
  private layerTexA: WebGLTexture | null = null;
  private layerFboB: WebGLFramebuffer | null = null;
  private layerTexB: WebGLTexture | null = null;
  private layerFboW = 0;
  private layerFboH = 0;
  private compositorProgram: WebGLProgram | null = null;
  private deltaViewProgram: WebGLProgram | null = null;
  private renderViewMode: RenderViewMode = 'normal';
  private deltaMode: DeltaViewMode = 'abs';
  private deltaGain = 2.0;
  private layerApplyKernelProgram: WebGLProgram | null = null;
  private layerLutCache = new Map<string, LayerLutCache>();
  private layerMaskEntries = new Map<string, MaskCacheEntry>();
  /** 1×1 white texture used as default mask when layer has no mask */
  private whiteMaskTex: WebGLTexture | null = null;

  /** Externally-provided LUT bindings from WebGLEngine (pinned artifact textures) */
  private curvesBindings = new Map<string, WebGLTexture>();
  private hslBindings = new Map<string, { tex: WebGLTexture; size: number; width: number; height: number }>();

  // GPU mask stamp rendering resources (allocated lazily)
  private maskStampProgram: WebGLProgram | null = null;
  private maskStampVAO: WebGLVertexArrayObject | null = null;
  private maskStampFbo: WebGLFramebuffer | null = null;
  private maskStampTex: WebGLTexture | null = null;
  private maskStampW = 0;
  private maskStampH = 0;
  /** When true, use GPU stamp shader for mask rasterization instead of CPU */
  private useGpuMaskStamp = false;

  // Mask view overlay (UI-only diagnostic)
  private maskViewEnabled = false;
  private maskViewOpacity = 0.55;
  private maskViewLayerId: string | null = null;
  private maskViewMode: 'final' | 'add' | 'sub' = 'final';
  private maskViewEdge = true;
  private maskViewShowAll = false;
  private maskOverlayProgram: WebGLProgram | null = null;
  private maskSingleOverlayProgram: WebGLProgram | null = null;

  /** 6-color palette for Show All Masks (cycles for >6 layers) */
  private static readonly MASK_PALETTE: Array<[number, number, number]> = [
    [1.0, 0.2, 0.2],   // red
    [0.2, 0.8, 0.2],   // green
    [0.3, 0.5, 1.0],   // blue
    [1.0, 0.8, 0.1],   // yellow
    [0.9, 0.3, 0.9],   // magenta
    [0.1, 0.9, 0.9],   // cyan
  ];

  constructor(gl: WebGL2RenderingContext, textures: TextureManager) {
    this.gl = gl;
    this.textures = textures;
  }

  setOps(ops: CmsEditGraphOp[]): void {
    this.ops = ops;
  }

  setSelectionMask(mask: WebGLTexture | null): void {
    this.selectionMask = mask;
    // When mask is cleared, discard frozen base
    if (!mask) {
      this.clearFrozenBase();
    }
  }

  /**
   * Freeze (snapshot) the current pipeline output so that creating a selection
   * has zero visual impact. The mask composite pass blends between this snapshot
   * and the live output — only slider changes made AFTER the selection are masked.
   */
  freezeBase(sourceTex: WebGLTexture, width: number, height: number): void {
    const { gl } = this;

    // Allocate / resize frozen base FBO + texture
    if (!this.frozenBaseTex || !this.frozenBaseFbo
        || this.frozenBaseW !== width || this.frozenBaseH !== height) {
      if (this.frozenBaseTex) gl.deleteTexture(this.frozenBaseTex);
      if (this.frozenBaseFbo) gl.deleteFramebuffer(this.frozenBaseFbo);

      this.frozenBaseTex = gl.createTexture();
      this.frozenBaseFbo = gl.createFramebuffer();
      if (!this.frozenBaseTex || !this.frozenBaseFbo) return;

      gl.bindTexture(gl.TEXTURE_2D, this.frozenBaseTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, null);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.frozenBaseFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.frozenBaseTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      this.frozenBaseW = width;
      this.frozenBaseH = height;
    }

    // Blit current output → frozen base
    const srcFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, srcFbo);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sourceTex, 0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.frozenBaseFbo);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.deleteFramebuffer(srcFbo);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private clearFrozenBase(): void {
    const { gl } = this;
    if (this.frozenBaseTex) gl.deleteTexture(this.frozenBaseTex);
    if (this.frozenBaseFbo) gl.deleteFramebuffer(this.frozenBaseFbo);
    this.frozenBaseTex = null;
    this.frozenBaseFbo = null;
    this.frozenBaseW = 0;
    this.frozenBaseH = 0;
  }

  /** Enable GPU stamp shader for mask rasterization (faster for large images) */
  setGpuMaskStamp(enabled: boolean): void {
    this.useGpuMaskStamp = enabled;
  }

  /** Configure mask view overlay (UI-only diagnostic pass) */
  setMaskView(opts: {
    enabled: boolean;
    opacity?: number;
    layerId?: string | null;
    mode?: 'final' | 'add' | 'sub';
    edge?: boolean;
    showAll?: boolean;
  }): void {
    this.maskViewEnabled = !!opts.enabled;
    if (opts.opacity !== undefined) {
      this.maskViewOpacity = Math.max(0, Math.min(1, opts.opacity));
    }
    if (opts.layerId !== undefined) {
      this.maskViewLayerId = opts.layerId;
    }
    if (opts.mode !== undefined) {
      this.maskViewMode = opts.mode;
    }
    if (opts.edge !== undefined) {
      this.maskViewEdge = opts.edge;
    }
    if (opts.showAll !== undefined) {
      this.maskViewShowAll = opts.showAll;
    }
  }

  /** Set render view mode for QA solo inspection */
  setRenderViewMode(mode: RenderViewMode): void {
    this.renderViewMode = mode;
  }

  /** Configure delta viewer (used when renderViewMode === 'solo_effect') */
  setDeltaView(opts: { mode?: DeltaViewMode; gain?: number }): void {
    if (opts.mode !== undefined) this.deltaMode = opts.mode;
    if (opts.gain !== undefined) this.deltaGain = Math.max(0.1, Math.min(20, opts.gain));
  }

  /**
   * Accept externally-resolved LUT textures from WebGLEngine.
   * When a layer op has a pinned lut_object_key, the kernel prefers
   * these pre-fetched textures over locally-baked ones.
   */
  setLutBindings(bindings: {
    curves: Map<string, WebGLTexture>;
    hsl: Map<string, { tex: WebGLTexture; size: number; width: number; height: number }>;
  }): void {
    this.curvesBindings = bindings.curves;
    this.hslBindings = bindings.hsl;
  }

  /** Set the source image profile for correct linearization (0=sRGB, 1=Adobe RGB, 2=ProPhoto) */
  setSourceProfile(mode: 0 | 1 | 2): void {
    this.sourceProfile = mode;
  }

  /** Set the source→sRGB primary conversion matrix (column-major Float32Array for GLSL mat3) */
  setPrimaryMatrix(mat: Float32Array | null): void {
    this.primaryMatrix = mat;
    // Check if this is non-identity (any non-sRGB source needs primary conversion)
    if (!mat) {
      this.primaryActive = false;
      return;
    }
    // Quick identity check: diagonal=1, off-diagonal=0
    const isIdentity = (
      Math.abs(mat[0] - 1) < 1e-6 && Math.abs(mat[1]) < 1e-6 && Math.abs(mat[2]) < 1e-6 &&
      Math.abs(mat[3]) < 1e-6 && Math.abs(mat[4] - 1) < 1e-6 && Math.abs(mat[5]) < 1e-6 &&
      Math.abs(mat[6]) < 1e-6 && Math.abs(mat[7]) < 1e-6 && Math.abs(mat[8] - 1) < 1e-6
    );
    this.primaryActive = !isIdentity;
  }

  /** Enable adjustment LUT 3D pass (HSL / vibrance / color grading) */
  enableAdjustmentLut(lutTexture: WebGLTexture, fragSource: string): void {
    this.adjLutTexture = lutTexture;
    this.adjLutEnabled = true;
    if (!this.adjLutProgram) {
      this.adjLutProgram = this.getOrCreateProgram('_adjustmentLut', fragSource);
    }
  }

  disableAdjustmentLut(): void {
    this.adjLutEnabled = false;
  }

  /** Enable soft proofing with a 3D LUT */
  enableSoftProof(lutTexture: WebGLTexture, fragSource: string): void {
    this.softProofLut = lutTexture;
    this.softProofEnabled = true;
    if (!this.softProofProgram) {
      this.softProofProgram = this.getOrCreateProgram('_softProof', fragSource);
    }
  }

  disableSoftProof(): void {
    this.softProofEnabled = false;
  }

  /**
   * Enable gamut warning overlay.
   *
   * Gamut warning is rendered as part of the soft-proof pass — it
   * compares pre-proof and post-proof sRGB to visualize where the
   * output profile clips or shifts color.
   *
   * Only effective when soft proof is also enabled.
   */
  enableGamutWarning(opts?: {
    mode?: 'heatmap' | 'mask';
    threshold?: number;
    opacity?: number;
  }): void {
    this.gamutWarningEnabled = true;
    if (opts?.mode !== undefined) {
      this.gamutWarnMode = opts.mode === 'heatmap' ? 0 : 1;
    }
    if (opts?.threshold !== undefined) {
      this.gamutWarnThreshold = Math.max(0.001, Math.min(1.0, opts.threshold));
    }
    if (opts?.opacity !== undefined) {
      this.gamutWarnOpacity = Math.max(0, Math.min(1, opts.opacity));
    }
  }

  disableGamutWarning(): void {
    this.gamutWarningEnabled = false;
  }

  /** Update gamut warning settings without toggling enable state */
  setGamutWarningOptions(opts: {
    mode?: 'heatmap' | 'mask';
    threshold?: number;
    opacity?: number;
  }): void {
    if (opts.mode !== undefined) {
      this.gamutWarnMode = opts.mode === 'heatmap' ? 0 : 1;
    }
    if (opts.threshold !== undefined) {
      this.gamutWarnThreshold = Math.max(0.001, Math.min(1.0, opts.threshold));
    }
    if (opts.opacity !== undefined) {
      this.gamutWarnOpacity = Math.max(0, Math.min(1, opts.opacity));
    }
  }

  getOutputTexture(): WebGLTexture | null {
    return this.outputTexture;
  }

  /** Get the active crop rect (null = no crop). Used by engine for quad sizing. */
  getActiveCrop(): { x: number; y: number; w: number; h: number } | null {
    return this.activeCrop;
  }

  /** Get the active image resize dimensions (null = no resize). Used by engine for quad sizing. */
  getActiveResize(): { width: number; height: number } | null {
    return this.activeResize;
  }

  /** Get the active canvas resize dimensions (null = no canvas resize). Used by engine for quad sizing. */
  getActiveCanvasResize(): { width: number; height: number } | null {
    return this.activeCanvasResize;
  }

  /**
   * Get the base (pre-proof) output texture.
   *
   * This is the edited sRGB output before the soft-proof 3D LUT is applied.
   * Used by the pixel inspector to compare base vs proof at the cursor.
   * Returns null if no soft proof is active (base === output in that case).
   */
  getBaseTexture(): WebGLTexture | null {
    return this.baseTexture;
  }

  /**
   * Execute the shader pipeline for all active ops.
   *
   * Tonal ops (exposure, contrast, levels, curves) are batched into a
   * single linear-light uber shader pass for correct colorimetry:
   *   sRGB texture → linearize → exposure → contrast → levels → curves LUT → sRGB encode
   *
   * Non-tonal ops (saturation, HSL, WB, sharpen, clarity, crop, rotate, etc.)
   * run as separate per-op passes before/after the tonal batch.
   */
  execute(source: ManagedTexture, fullscreenVAO: WebGLVertexArrayObject): void {
    const { gl, ops } = this;
    // Ensure clean texture unit state — previous calls (readPixels, mask creation)
    // may have left a non-zero active texture unit, causing subsequent bindTexture
    // calls to accidentally overwrite the wrong unit.
    gl.activeTexture(gl.TEXTURE0);
    const activeOps = ops.filter((o) => OP_SHADER_MAP[o.op] || TONAL_OPS.has(o.op));

    // Track active crop for engine quad sizing
    const cropOp = ops.find((o) => o.op === 'crop');
    if (cropOp) {
      const cp = cropOp.params as Record<string, unknown>;
      const rect = (cp.rect_norm ?? cp.rect ?? (cp.x != null ? { x: cp.x, y: cp.y, w: cp.w, h: cp.h } : null)) as { x: number; y: number; w: number; h: number } | null;
      const enabled = cp.enabled == null ? true : Boolean(cp.enabled);
      this.activeCrop = enabled && rect && rect.w > 0 && rect.h > 0 ? rect : null;
    } else {
      this.activeCrop = null;
    }

    // Track active image resize for engine quad sizing (image_size or resample op)
    const resizeOp = ops.find((o) => o.op === 'image_size' || o.op === 'resample');
    if (resizeOp) {
      const rp = resizeOp.params as Record<string, unknown>;
      const rw = rp.width as number | undefined;
      const rh = rp.height as number | undefined;
      this.activeResize = rw && rh && (rw !== source.width || rh !== source.height)
        ? { width: Math.round(rw), height: Math.round(rh) }
        : null;
    } else {
      this.activeResize = null;
    }

    // Track active canvas resize for engine quad sizing
    const canvasOp = ops.find((o) => o.op === 'canvas_size');
    if (canvasOp) {
      const cp = canvasOp.params as Record<string, unknown>;
      const cw = cp.width as number | undefined;
      const ch = cp.height as number | undefined;
      this.activeCanvasResize = cw && ch && (cw !== source.width || ch !== source.height)
        ? { width: Math.round(cw), height: Math.round(ch) }
        : null;
    } else {
      this.activeCanvasResize = null;
    }

    if (activeOps.length === 0 && !this.softProofEnabled && !this.primaryActive
        && !(this.selectionMask && this.frozenBaseTex)) {
      let outTex = source.texture;
      // Even with no color ops, we may need the resize pass
      if (this.activeResize) {
        this.applyResizePass(gl, outTex, fullscreenVAO);
        outTex = this.resizeTex!;
      }
      if (this.activeCanvasResize && canvasOp) {
        this.applyCanvasPass(gl, outTex, source.width, source.height, canvasOp.params as Record<string, unknown>, fullscreenVAO);
        outTex = this.canvasTex!;
      }
      this.outputTexture = outTex;
      this.baseTexture = null;
      return;
    }

    // Partition into tonal ops (batched) and non-tonal ops (separate passes)
    const tonalOps = activeOps.filter((o) => TONAL_OPS.has(o.op));
    const nonTonalOps = activeOps.filter((o) => !TONAL_OPS.has(o.op));

    // Force tonal batch when source is non-sRGB (primary conversion needs linearize→matrix→encode)
    const hasTonalBatch = tonalOps.length > 0 || this.primaryActive;
    // Gamut warning is part of the soft-proof pass (same shader), not a separate pass
    const hasMaskComposite = !!(this.selectionMask && this.frozenBaseTex);
    const passCount = (hasTonalBatch ? 1 : 0)
      + nonTonalOps.length
      + (this.adjLutEnabled ? 1 : 0)
      + (this.softProofEnabled ? 1 : 0)
      + (hasMaskComposite ? 1 : 0);

    const { width, height } = source;
    this.ensureFBOs(passCount, width, height);

    let inputTexture = source.texture;
    let passIdx = 0;

    // ── Linear-light tonal batch (single pass) ─────────────────────────
    if (hasTonalBatch) {
      const program = this.getOrCreateProgram('_linearLight', ShaderSources.LINEAR_LIGHT_FRAG);
      const { fbo, texture } = this.getPass(passIdx, width, height);

      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);

      // Bind source texture
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, inputTexture);
      gl.uniform1i(gl.getUniformLocation(program, 'u_texture'), 0);

      // Set neutral defaults for all tonal uniforms
      this.setLinearLightDefaults(program);

      // Selection mask is handled by a dedicated final composite pass (not per-shader)
      // to correctly freeze the pre-selection visual state. Always set to 0 here.
      gl.uniform1i(gl.getUniformLocation(program, 'u_hasSelectionMask'), 0);

      // Upload source profile mode for correct linearization
      gl.uniform1i(gl.getUniformLocation(program, 'u_profileMode'), this.sourceProfile);

      // Upload primary matrix (source→sRGB gamut conversion)
      gl.uniform1i(gl.getUniformLocation(program, 'u_primaryActive'), this.primaryActive ? 1 : 0);
      if (this.primaryActive && this.primaryMatrix) {
        gl.uniformMatrix3fv(gl.getUniformLocation(program, 'u_primaryMatrix'), false, this.primaryMatrix);
      }

      // Overlay actual values from each tonal op
      let wbActive = false;
      let exposureActive = false;
      let contrastActive = false;
      let levelsActive = false;
      let curvesActive = false;
      for (const op of tonalOps) {
        this.setLinearLightUniforms(program, op);
        if (op.op === 'white_balance') wbActive = true;
        if (op.op === 'exposure') exposureActive = true;
        if (op.op === 'contrast') contrastActive = true;
        if (op.op === 'levels') levelsActive = true;
        if (op.op === 'curves' || op.op === 'curves_v1' || op.op === 'curves_v2') curvesActive = true;
      }

      // White balance matrix (Bradford chromatic adaptation)
      gl.uniform1i(gl.getUniformLocation(program, 'u_wbActive'), wbActive ? 1 : 0);
      if (wbActive && this.wbMatrix) {
        gl.uniformMatrix3fv(gl.getUniformLocation(program, 'u_wbMatrix'), false, this.wbMatrix);
      }

      // Exposure LUT texture (single texture, TEXTURE7)
      gl.uniform1i(gl.getUniformLocation(program, 'u_exposureActive'), exposureActive ? 1 : 0);
      if (exposureActive && this.exposureLutTex) {
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, this.exposureLutTex);
        gl.uniform1i(gl.getUniformLocation(program, 'u_exposureLut'), 7);
      }

      // Contrast LUT texture (single texture, TEXTURE6)
      gl.uniform1i(gl.getUniformLocation(program, 'u_contrastActive'), contrastActive ? 1 : 0);
      if (contrastActive && this.contrastLutTex) {
        gl.activeTexture(gl.TEXTURE6);
        gl.bindTexture(gl.TEXTURE_2D, this.contrastLutTex);
        gl.uniform1i(gl.getUniformLocation(program, 'u_contrastLut'), 6);
      }

      // Levels LUT texture (single texture, TEXTURE5)
      gl.uniform1i(gl.getUniformLocation(program, 'u_levelsActive'), levelsActive ? 1 : 0);
      if (levelsActive && this.levelsLutTex) {
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_2D, this.levelsLutTex);
        gl.uniform1i(gl.getUniformLocation(program, 'u_levelsLut'), 5);
      }

      // Curves LUT textures (per-channel, TEXTURE1/3/4)
      gl.uniform1i(gl.getUniformLocation(program, 'u_curvesActive'), curvesActive ? 1 : 0);
      if (curvesActive) {
        if (this.curvesLutR) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, this.curvesLutR);
          gl.uniform1i(gl.getUniformLocation(program, 'u_lutR'), 1);
        }
        if (this.curvesLutG) {
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, this.curvesLutG);
          gl.uniform1i(gl.getUniformLocation(program, 'u_lutG'), 3);
        }
        if (this.curvesLutB) {
          gl.activeTexture(gl.TEXTURE4);
          gl.bindTexture(gl.TEXTURE_2D, this.curvesLutB);
          gl.uniform1i(gl.getUniformLocation(program, 'u_lutB'), 4);
        }
      }

      gl.bindVertexArray(fullscreenVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);

      inputTexture = texture;
      passIdx++;
    }

    // ── Non-tonal ops (individual passes) ───────────────────────────────
    for (const op of nonTonalOps) {
      const fragSrc = OP_SHADER_MAP[op.op];
      if (!fragSrc) {
        if (op.op in OP_SHADER_MAP) console.warn(`[ShaderPipeline] Op "${op.op}" shader source is undefined — check import`);
        continue;
      }

      try {
        const program = this.getOrCreateProgram(op.op, fragSrc);
        const { fbo, texture } = this.getPass(passIdx, width, height);

        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, width, height);
        gl.useProgram(program);

        // Bind source texture
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, inputTexture);
        gl.uniform1i(gl.getUniformLocation(program, 'u_texture'), 0);

        // Set resolution uniform
        const resLoc = gl.getUniformLocation(program, 'u_resolution');
        if (resLoc) gl.uniform2f(resLoc, width, height);

        // Selection mask is handled by a dedicated final composite pass (not per-shader)
        const hasMaskLoc = gl.getUniformLocation(program, 'u_hasSelectionMask');
        if (hasMaskLoc) gl.uniform1i(hasMaskLoc, 0);

        // Set op-specific uniforms
        this.setOpUniforms(program, op);

        gl.bindVertexArray(fullscreenVAO);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.bindVertexArray(null);

        inputTexture = texture;
        passIdx++;
      } catch (err) {
        console.error(`[ShaderPipeline] Op "${op.op}" failed — skipping:`, err);
        // Skip this op but keep the pipeline running with the previous inputTexture
      }
    }

    // ── Adjustment LUT 3D pass (HSL / vibrance / color grading) ────────
    if (this.adjLutEnabled && this.adjLutProgram && this.adjLutTexture) {
      const { fbo, texture } = this.getPass(passIdx, width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.adjLutProgram);

      // Source sRGB texture
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, inputTexture);
      gl.uniform1i(gl.getUniformLocation(this.adjLutProgram, 'u_texture'), 0);

      // 3D LUT texture (TEXTURE8 to avoid conflicts with existing units 0-7)
      gl.activeTexture(gl.TEXTURE0 + 8);
      gl.bindTexture(gl.TEXTURE_3D, this.adjLutTexture);
      gl.uniform1i(gl.getUniformLocation(this.adjLutProgram, 'u_adjLut3d'), 8);

      gl.bindVertexArray(fullscreenVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);

      inputTexture = texture;
      passIdx++;
    }

    // Soft-proof + gamut warning pass (consolidated)
    // The shader samples the 3D LUT for soft-proof, then optionally
    // computes gamut warning overlay by comparing pre-proof vs post-proof.
    // Save the pre-proof texture for the pixel inspector.
    this.baseTexture = this.softProofEnabled ? inputTexture : null;

    if (this.softProofEnabled && this.softProofProgram && this.softProofLut) {
      const { fbo, texture } = this.getPass(passIdx, width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.softProofProgram);

      // Source sRGB texture (pre-proof)
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, inputTexture);
      gl.uniform1i(gl.getUniformLocation(this.softProofProgram, 'u_texture'), 0);

      // 3D LUT texture (sRGB→sRGB soft-proof)
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_3D, this.softProofLut);
      gl.uniform1i(gl.getUniformLocation(this.softProofProgram, 'u_lut3d'), 1);

      // Gamut warning uniforms
      const gwEnabled = this.gamutWarningEnabled ? 1 : 0;
      gl.uniform1i(gl.getUniformLocation(this.softProofProgram, 'u_enableGamutWarn'), gwEnabled);
      gl.uniform1i(gl.getUniformLocation(this.softProofProgram, 'u_gamutWarnMode'), this.gamutWarnMode);
      gl.uniform1f(gl.getUniformLocation(this.softProofProgram, 'u_gamutThreshold'), this.gamutWarnThreshold);
      gl.uniform1f(gl.getUniformLocation(this.softProofProgram, 'u_gamutOpacity'), this.gamutWarnOpacity);

      gl.bindVertexArray(fullscreenVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);

      inputTexture = texture;
      passIdx++;
    }

    // ── Selection mask composite pass ──────────────────────────────────
    // Blends between the frozen base (snapshot at selection creation time) and
    // the current pipeline output using the selection mask. This is the ONLY
    // place the selection mask is applied — individual shaders no longer handle it.
    if (this.selectionMask && this.frozenBaseTex) {
      if (!this.maskCompositeProgram) {
        this.maskCompositeProgram = this.getOrCreateProgram('_maskComposite', ShaderSources.MASK_COMPOSITE_FRAG);
      }
      const { fbo, texture } = this.getPass(passIdx, width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.maskCompositeProgram);

      // Current pipeline output (post all adjustments)
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, inputTexture);
      gl.uniform1i(gl.getUniformLocation(this.maskCompositeProgram, 'u_current'), 0);

      // Frozen base snapshot
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.frozenBaseTex);
      gl.uniform1i(gl.getUniformLocation(this.maskCompositeProgram, 'u_frozenBase'), 1);

      // Selection mask (R8)
      gl.activeTexture(gl.TEXTURE9);
      gl.bindTexture(gl.TEXTURE_2D, this.selectionMask);
      gl.uniform1i(gl.getUniformLocation(this.maskCompositeProgram, 'u_selectionMask'), 9);

      gl.bindVertexArray(fullscreenVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);

      inputTexture = texture;
      passIdx++;
    }

    // ── Image resize pass (bilinear) ─────────────────────────────────
    if (this.activeResize) {
      this.applyResizePass(gl, inputTexture, fullscreenVAO);
      inputTexture = this.resizeTex!;
    }

    // ── Canvas size pass (add border / padding) ───────────────────────
    if (this.activeCanvasResize && canvasOp) {
      const srcW = this.activeResize ? this.activeResize.width : source.width;
      const srcH = this.activeResize ? this.activeResize.height : source.height;
      this.applyCanvasPass(gl, inputTexture, srcW, srcH, canvasOp.params as Record<string, unknown>, fullscreenVAO);
      inputTexture = this.canvasTex!;
    }

    this.outputTexture = inputTexture;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /**
   * Execute layer compositor after the base pipeline.
   *
   * Supports three render view modes:
   *   - normal: base + all enabled layers (respect mute; solo gates if any)
   *   - solo_isolate: base + only target layers (solo'd, or active if none solo'd)
   *   - solo_effect: effect-only contribution of target layers on 50% gray
   *
   * @param activeLayerId  Used by solo modes when no layer has solo=true
   */
  executeLayers(
    baseTex: WebGLTexture,
    layers: Layer[],
    source: ManagedTexture,
    fullscreenVAO: WebGLVertexArrayObject,
    activeLayerId?: string,
  ): WebGLTexture {
    const { gl } = this;
    const mode = this.renderViewMode;

    // ── Determine target layers ──────────────────────────────
    const eligible = layers.filter(
      (l) => l.type === 'adjustment' && l.visible && l.ops.length > 0 && !l.muted,
    );
    const hasSolo = eligible.some((l) => l.solo);

    let targetLayers: Layer[];
    if (mode === 'normal') {
      // Classic behavior: if any solo, only solo layers; otherwise all eligible
      targetLayers = hasSolo ? eligible.filter((l) => l.solo) : eligible;
    } else {
      // solo_isolate / solo_effect: use solo layers, or fall back to active layer
      if (hasSolo) {
        targetLayers = eligible.filter((l) => l.solo);
      } else if (activeLayerId) {
        const active = eligible.find((l) => l.id === activeLayerId);
        targetLayers = active ? [active] : [];
      } else {
        targetLayers = [];
      }
    }

    if (targetLayers.length === 0) return baseTex;

    const { width, height } = source;
    this.ensureLayerFBOs(width, height);

    const BLEND_MAP: Record<string, number> = {
      normal: 0, multiply: 1, screen: 2, overlay: 3,
    };

    // ── solo_effect: use effect-only compositor ──────────────
    if (mode === 'solo_effect') {
      return this.executeLayersEffectOnly(baseTex, targetLayers, source, fullscreenVAO, BLEND_MAP);
    }

    // ── normal / solo_isolate: standard compositor ───────────
    // Kernel-eligible layers use the fast single-pass kernel shader.
    // Non-eligible layers fall back to the full execute() pipeline.
    if (!this.compositorProgram) {
      this.compositorProgram = this.getOrCreateProgram('_layerCompositor', ShaderSources.LAYER_COMPOSITOR_FRAG);
    }

    let currentTex = baseTex;

    for (const layer of targetLayers) {
      if (this.isKernelEligible(layer)) {
        // Fast path: single-pass kernel (exposure → curves → HSL → blend+mask)
        this.applyLayerKernel(currentTex, layer, width, height, fullscreenVAO, BLEND_MAP);
      } else {
        // Slow path: full pipeline execute() + separate compositor pass
        const savedOps = this.ops;
        this.ops = layer.ops as CmsEditGraphOp[];
        const tempSource: ManagedTexture = { texture: currentTex, width, height, isHalfFloat: true };
        this.execute(tempSource, fullscreenVAO);
        const layerOpsTex = this.outputTexture ?? currentTex;
        this.ops = savedOps;

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.layerFboA);
        gl.viewport(0, 0, width, height);
        gl.useProgram(this.compositorProgram);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, currentTex);
        gl.uniform1i(gl.getUniformLocation(this.compositorProgram, 'u_base'), 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, layerOpsTex);
        gl.uniform1i(gl.getUniformLocation(this.compositorProgram, 'u_layer'), 1);

        const hasMask = layer.mask && layer.mask.strokes.length > 0;
        gl.uniform1i(gl.getUniformLocation(this.compositorProgram, 'u_hasMask'), hasMask ? 1 : 0);
        if (hasMask) {
          const maskEntry = this.useGpuMaskStamp
            ? this.getOrCreateMaskEntryGpu(layer, width, height)
            : this.getOrCreateMaskEntry(layer, width, height);
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, maskEntry.final);
          gl.uniform1i(gl.getUniformLocation(this.compositorProgram, 'u_mask'), 2);
        }

        gl.uniform1i(gl.getUniformLocation(this.compositorProgram, 'u_blendMode'), BLEND_MAP[layer.blendMode] ?? 0);
        gl.uniform1f(gl.getUniformLocation(this.compositorProgram, 'u_opacity'), layer.opacity);

        gl.bindVertexArray(fullscreenVAO);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.bindVertexArray(null);
      }

      currentTex = this.layerTexA!;
      [this.layerFboA, this.layerFboB] = [this.layerFboB, this.layerFboA];
      [this.layerTexA, this.layerTexB] = [this.layerTexB, this.layerTexA];
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return currentTex;
  }

  /**
   * Effect-only pipeline: apply target layers via standard compositor,
   * then run the delta viewer shader to visualize the difference.
   *
   * Two-pass approach:
   *   1. Apply: standard compositor produces afterTex (layers applied on base)
   *   2. Delta: compare baseTex vs afterTex using selected visualization mode
   *
   * Op-agnostic — works with any layer op (exposure, curves, HSL, grading, etc.)
   */
  private executeLayersEffectOnly(
    baseTex: WebGLTexture,
    targetLayers: Layer[],
    source: ManagedTexture,
    fullscreenVAO: WebGLVertexArrayObject,
    blendMap: Record<string, number>,
  ): WebGLTexture {
    const { gl } = this;
    const { width, height } = source;

    // ── Pass 1: Apply layers (kernel or fallback) ──────────
    if (!this.compositorProgram) {
      this.compositorProgram = this.getOrCreateProgram('_layerCompositor', ShaderSources.LAYER_COMPOSITOR_FRAG);
    }

    let afterTex = baseTex;

    for (const layer of targetLayers) {
      if (this.isKernelEligible(layer)) {
        this.applyLayerKernel(afterTex, layer, width, height, fullscreenVAO, blendMap);
      } else {
        const savedOps = this.ops;
        this.ops = layer.ops as CmsEditGraphOp[];
        const tempSource: ManagedTexture = { texture: afterTex, width, height, isHalfFloat: true };
        this.execute(tempSource, fullscreenVAO);
        const layerOpsTex = this.outputTexture ?? afterTex;
        this.ops = savedOps;

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.layerFboA);
        gl.viewport(0, 0, width, height);
        gl.useProgram(this.compositorProgram);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, afterTex);
        gl.uniform1i(gl.getUniformLocation(this.compositorProgram, 'u_base'), 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, layerOpsTex);
        gl.uniform1i(gl.getUniformLocation(this.compositorProgram, 'u_layer'), 1);

        const hasMask = layer.mask && layer.mask.strokes.length > 0;
        gl.uniform1i(gl.getUniformLocation(this.compositorProgram, 'u_hasMask'), hasMask ? 1 : 0);
        if (hasMask) {
          const maskEntry = this.useGpuMaskStamp
            ? this.getOrCreateMaskEntryGpu(layer, width, height)
            : this.getOrCreateMaskEntry(layer, width, height);
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, maskEntry.final);
          gl.uniform1i(gl.getUniformLocation(this.compositorProgram, 'u_mask'), 2);
        }

        gl.uniform1i(gl.getUniformLocation(this.compositorProgram, 'u_blendMode'), blendMap[layer.blendMode] ?? 0);
        gl.uniform1f(gl.getUniformLocation(this.compositorProgram, 'u_opacity'), layer.opacity);

        gl.bindVertexArray(fullscreenVAO);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.bindVertexArray(null);
      }

      afterTex = this.layerTexA!;
      [this.layerFboA, this.layerFboB] = [this.layerFboB, this.layerFboA];
      [this.layerTexA, this.layerTexB] = [this.layerTexB, this.layerTexA];
    }

    // ── Pass 2: Delta viewer — compare base vs after ────────
    if (!this.deltaViewProgram) {
      this.deltaViewProgram = this.getOrCreateProgram('_deltaView', ShaderSources.DELTA_VIEW_FRAG);
    }
    const deltaProg = this.deltaViewProgram;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layerFboA);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(deltaProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, baseTex);
    gl.uniform1i(gl.getUniformLocation(deltaProg, 'u_base'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, afterTex);
    gl.uniform1i(gl.getUniformLocation(deltaProg, 'u_after'), 1);

    gl.uniform1f(gl.getUniformLocation(deltaProg, 'u_gain'), this.deltaGain);
    const modeInt = this.deltaMode === 'signed' ? 1
      : this.deltaMode === 'luma' ? 2
      : this.deltaMode === 'chroma' ? 3
      : 0;
    gl.uniform1i(gl.getUniformLocation(deltaProg, 'u_mode'), modeInt);

    gl.bindVertexArray(fullscreenVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return this.layerTexA!;
  }

  // ── Layer Apply Kernel v1 ────────────────────────────────────────────

  /** Check if a layer's ops are all supported by the kernel v1 shader */
  private isKernelEligible(layer: Layer): boolean {
    if (layer.ops.length === 0) return false;
    return layer.ops.every((op) => KERNEL_V1_OPS.has(op.op));
  }

  /**
   * Resolve/cache per-layer LUT textures for the kernel shader.
   * Returns a LayerLutCache entry with all required textures and params.
   */
  private resolveLayerLuts(layer: Layer): LayerLutCache {
    const hash = JSON.stringify(layer.ops.map((o) => ({ op: o.op, p: o.params })));
    const existing = this.layerLutCache.get(layer.id);
    if (existing && existing.hash === hash) return existing;

    const { gl } = this;

    // Clean up old textures (only locally-owned, not pinned)
    if (existing) {
      if (existing.curvesLut && !existing.curvesPinned) gl.deleteTexture(existing.curvesLut);
      if (existing.hslLut2D && !existing.hslPinned) gl.deleteTexture(existing.hslLut2D);
    }

    const entry: LayerLutCache = {
      hash,
      exposureEV: 0,
      curvesActive: false,
      curvesLut: null,
      curvesPinned: false,
      hslActive: false,
      hslLut2D: null,
      hslSize: 0,
      hslPinned: false,
      curvesFallback: false,
      hslFallback: false,
    };

    for (const op of layer.ops) {
      switch (op.op) {
        case 'exposure': {
          entry.exposureEV = Number(op.params.ev ?? 0);
          break;
        }
        case 'curves':
        case 'curves_v1':
        case 'curves_v2': {
          // Prefer pinned binding if lut_object_key is set
          const curvesKey = op.params.lut_object_key as string | undefined;
          if (curvesKey) {
            const pinnedTex = this.curvesBindings.get(curvesKey);
            if (pinnedTex) {
              entry.curvesActive = true;
              entry.curvesLut = pinnedTex;
              entry.curvesPinned = true;
              break; // pinned path — done
            }
            // Pinned texture not loaded yet — fall through to local bake
          }

          // Fallback: locally bake from control points (live draft preview)
          const toPoints = (raw: unknown): Array<{ x: number; y: number }> | undefined => {
            if (!Array.isArray(raw)) return undefined;
            return (raw as Array<{ x: number; y: number } | [number, number]>).map((p) => {
              if (Array.isArray(p)) return { x: Number(p[0]), y: Number(p[1]) };
              return { x: Number(p.x), y: Number(p.y) };
            });
          };
          const u16 = buildCurvesLut4096Client({
            rgb: toPoints(op.params.points),
            r: toPoints(op.params.r_points),
            g: toPoints(op.params.g_points),
            b: toPoints(op.params.b_points),
          });
          entry.curvesActive = true;
          entry.curvesLut = uploadCurvesLut4096(gl, u16.buffer as ArrayBuffer);
          if (curvesKey) entry.curvesFallback = true;
          break;
        }
        case 'hsl': {
          // Prefer size-33 pinned key, fall back to size-17 draft key
          const hslKey33 = op.params.lut_object_key_33 as string | undefined;
          const hslKey17 = op.params.lut_object_key_17 as string | undefined;
          const hslKey = op.params.lut_object_key as string | undefined;

          // Try 33 first (final), then 17 (draft), then legacy single key
          const pinnedEntry33 = hslKey33 ? this.hslBindings.get(hslKey33) : undefined;
          const pinnedEntry17 = hslKey17 ? this.hslBindings.get(hslKey17) : undefined;
          const pinnedEntryLegacy = hslKey ? this.hslBindings.get(hslKey) : undefined;
          const pinnedEntry = pinnedEntry33 ?? pinnedEntry17 ?? pinnedEntryLegacy;

          if (pinnedEntry) {
            entry.hslActive = true;
            entry.hslLut2D = pinnedEntry.tex;
            entry.hslSize = pinnedEntry.size;
            entry.hslPinned = true;
            break; // pinned path — done
          }
          // Pinned texture(s) not loaded yet — fall through to local bake

          // Fallback: locally bake from params (live draft preview)
          const N = 33;
          const hslData = buildHslLut3d(op.params as unknown as HslParams, N);

          // Pack 3D LUT into 2D RGBA8 texture: width=N*N, height=N
          // Layout: x = rIndex + gIndex*N, y = bIndex
          const packedW = N * N;
          const packedH = N;
          const rgba8 = new Uint8Array(packedW * packedH * 4);

          for (let b = 0; b < N; b++) {
            for (let g = 0; g < N; g++) {
              for (let r = 0; r < N; r++) {
                // buildHslLut3d iterates b(outer) → g → r(inner), RGBA stride 4
                const srcIdx = ((b * N * N) + (g * N) + r) * 4;
                const dstX = r + g * N;
                const dstY = b;
                const dstIdx = (dstY * packedW + dstX) * 4;
                rgba8[dstIdx + 0] = Math.round(Math.min(1, Math.max(0, hslData[srcIdx + 0])) * 255);
                rgba8[dstIdx + 1] = Math.round(Math.min(1, Math.max(0, hslData[srcIdx + 1])) * 255);
                rgba8[dstIdx + 2] = Math.round(Math.min(1, Math.max(0, hslData[srcIdx + 2])) * 255);
                rgba8[dstIdx + 3] = 255;
              }
            }
          }

          const tex = gl.createTexture()!;
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, packedW, packedH, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba8);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
          entry.hslActive = true;
          entry.hslLut2D = tex;
          entry.hslSize = N;
          if (hslKey) entry.hslFallback = true;
          break;
        }
      }
    }

    this.layerLutCache.set(layer.id, entry);
    return entry;
  }

  /** Get per-layer fallback flags (only layers with at least one fallback) */
  getLayerFallbackFlags(): Map<string, { curvesFallback: boolean; hslFallback: boolean }> {
    const flags = new Map<string, { curvesFallback: boolean; hslFallback: boolean }>();
    for (const [layerId, cache] of this.layerLutCache) {
      if (cache.curvesFallback || cache.hslFallback) {
        flags.set(layerId, { curvesFallback: cache.curvesFallback, hslFallback: cache.hslFallback });
      }
    }
    return flags;
  }

  /**
   * Apply a single layer using the kernel shader.
   * Writes to the current layerFboA and returns its texture.
   */
  /** Get or create a 1×1 white texture used as default mask */
  private getWhiteMaskTex(): WebGLTexture {
    if (this.whiteMaskTex) return this.whiteMaskTex;
    const { gl } = this;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.whiteMaskTex = tex;
    return tex;
  }

  private applyLayerKernel(
    baseTex: WebGLTexture,
    layer: Layer,
    width: number,
    height: number,
    fullscreenVAO: WebGLVertexArrayObject,
    _blendMap: Record<string, number>,
  ): void {
    const { gl } = this;

    if (!this.layerApplyKernelProgram) {
      this.layerApplyKernelProgram = this.getOrCreateProgram(
        '_layerApplyKernel', ShaderSources.LAYER_APPLY_KERNEL_FRAG,
      );
    }
    const prog = this.layerApplyKernelProgram;
    const luts = this.resolveLayerLuts(layer);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layerFboA);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(prog);

    // Base texture (TEXTURE0)
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, baseTex);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_texture'), 0);

    // Mask texture (TEXTURE1) — white 1×1 if no mask
    const hasMask = layer.mask && layer.mask.strokes.length > 0;
    gl.activeTexture(gl.TEXTURE1);
    if (hasMask) {
      const maskEntry = this.useGpuMaskStamp
        ? this.getOrCreateMaskEntryGpu(layer, width, height)
        : this.getOrCreateMaskEntry(layer, width, height);
      gl.bindTexture(gl.TEXTURE_2D, maskEntry.final);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, this.getWhiteMaskTex());
    }
    gl.uniform1i(gl.getUniformLocation(prog, 'u_mask'), 1);

    gl.uniform1f(gl.getUniformLocation(prog, 'u_opacity'), layer.opacity);

    // Stage 1: Exposure
    const enableExposure = luts.exposureEV !== 0;
    gl.uniform1i(gl.getUniformLocation(prog, 'u_enableExposure'), enableExposure ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_exposureEV'), luts.exposureEV);

    // Stage 2: Curves LUT v1 (packed 4096×1, TEXTURE2)
    gl.uniform1i(gl.getUniformLocation(prog, 'u_enableCurves'), luts.curvesActive ? 1 : 0);
    if (luts.curvesActive && luts.curvesLut) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, luts.curvesLut);
      gl.uniform1i(gl.getUniformLocation(prog, 'u_curvesLut'), 2);
    }

    // Stage 3: HSL 3D LUT packed as 2D RGBA8 (TEXTURE3)
    gl.uniform1i(gl.getUniformLocation(prog, 'u_enableHsl'), luts.hslActive ? 1 : 0);
    if (luts.hslActive && luts.hslLut2D) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, luts.hslLut2D);
      gl.uniform1i(gl.getUniformLocation(prog, 'u_hslLut2D'), 3);

      gl.uniform1i(gl.getUniformLocation(prog, 'u_hslSize'), luts.hslSize);
      gl.uniform2f(
        gl.getUniformLocation(prog, 'u_hslInvDims'),
        1.0 / (luts.hslSize * luts.hslSize),
        1.0 / luts.hslSize,
      );
    }

    gl.bindVertexArray(fullscreenVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
  }

  /**
   * Render mask overlay on top of the final composited image.
   *
   * Two modes:
   *   1. Single-layer (default): active layer's mask with final/add/sub debug + edge
   *   2. Show All Masks: iterates all masked layers with per-layer color palette
   *
   * Returns the input texture unchanged if mask view is disabled or no masks exist.
   */
  renderMaskOverlay(
    inputTex: WebGLTexture,
    layers: Layer[],
    source: { width: number; height: number },
    fullscreenVAO: WebGLVertexArrayObject,
  ): WebGLTexture {
    if (!this.maskViewEnabled) return inputTex;

    if (this.maskViewShowAll) {
      return this.renderAllMasksOverlay(inputTex, layers, source, fullscreenVAO);
    }

    return this.renderSingleMaskOverlay(inputTex, layers, source, fullscreenVAO);
  }

  /** Single-layer mask overlay with full pro debug (final/add/sub + edge) */
  private renderSingleMaskOverlay(
    inputTex: WebGLTexture,
    layers: Layer[],
    source: { width: number; height: number },
    fullscreenVAO: WebGLVertexArrayObject,
  ): WebGLTexture {
    if (!this.maskViewLayerId) return inputTex;

    const layer = layers.find(
      (l) => l.id === this.maskViewLayerId && l.mask && l.mask.strokes.length > 0,
    );
    if (!layer) return inputTex;

    const { gl } = this;
    const { width, height } = source;

    const cpuKey = `${layer.id}_${layer.mask!.strokes.length}`;
    const gpuKey = `gpu_${layer.id}_${layer.mask!.strokes.length}`;
    const entry = this.layerMaskEntries.get(gpuKey) ?? this.layerMaskEntries.get(cpuKey);
    if (!entry) return inputTex;

    if (!this.maskOverlayProgram) {
      this.maskOverlayProgram = this.getOrCreateProgram('_maskOverlay', ShaderSources.MASK_OVERLAY_FRAG);
    }

    this.ensureLayerFBOs(width, height);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layerFboA);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.maskOverlayProgram);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inputTex);
    gl.uniform1i(gl.getUniformLocation(this.maskOverlayProgram, 'u_texture'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, entry.final);
    gl.uniform1i(gl.getUniformLocation(this.maskOverlayProgram, 'u_maskFinal'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, entry.add);
    gl.uniform1i(gl.getUniformLocation(this.maskOverlayProgram, 'u_maskAdd'), 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, entry.sub);
    gl.uniform1i(gl.getUniformLocation(this.maskOverlayProgram, 'u_maskSub'), 3);

    gl.uniform1f(gl.getUniformLocation(this.maskOverlayProgram, 'u_opacity'), this.maskViewOpacity);
    const modeInt = this.maskViewMode === 'add' ? 1 : this.maskViewMode === 'sub' ? 2 : 0;
    gl.uniform1i(gl.getUniformLocation(this.maskOverlayProgram, 'u_mode'), modeInt);
    gl.uniform1i(gl.getUniformLocation(this.maskOverlayProgram, 'u_edge'), this.maskViewEdge ? 1 : 0);
    gl.uniform3f(gl.getUniformLocation(this.maskOverlayProgram, 'u_color'), 1.0, 0.2, 0.2);
    gl.uniform2f(gl.getUniformLocation(this.maskOverlayProgram, 'u_maskTexel'), 1.0 / width, 1.0 / height);

    gl.bindVertexArray(fullscreenVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return this.layerTexA!;
  }

  /**
   * Show All Masks: iterative per-layer overlay with 6-color cycling palette.
   * Respects solo/mute. Capped at 12 layers to bound GPU passes.
   * Ping-pongs between layerFboA and layerFboB.
   */
  private renderAllMasksOverlay(
    inputTex: WebGLTexture,
    layers: Layer[],
    source: { width: number; height: number },
    fullscreenVAO: WebGLVertexArrayObject,
  ): WebGLTexture {
    const { gl } = this;
    const { width, height } = source;

    // Collect masked layers, respecting solo/mute
    const hasSolo = layers.some((l) => l.solo);
    const maskedLayers = layers.filter(
      (l) => l.mask && l.mask.strokes.length > 0
        && !l.muted
        && (!hasSolo || l.solo),
    ).slice(0, 12); // cap at 12

    if (maskedLayers.length === 0) return inputTex;

    if (!this.maskSingleOverlayProgram) {
      this.maskSingleOverlayProgram = this.getOrCreateProgram(
        '_maskSingleOverlay', ShaderSources.MASK_SINGLE_OVERLAY_FRAG,
      );
    }

    this.ensureLayerFBOs(width, height);
    const prog = this.maskSingleOverlayProgram;

    let currentTex = inputTex;
    let writeToA = true;

    for (let i = 0; i < maskedLayers.length; i++) {
      const layer = maskedLayers[i];
      const cpuKey = `${layer.id}_${layer.mask!.strokes.length}`;
      const gpuKey = `gpu_${layer.id}_${layer.mask!.strokes.length}`;
      const entry = this.layerMaskEntries.get(gpuKey) ?? this.layerMaskEntries.get(cpuKey);
      if (!entry) continue;

      const fbo = writeToA ? this.layerFboA : this.layerFboB;

      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(prog);

      // Bind previous result as base
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, currentTex);
      gl.uniform1i(gl.getUniformLocation(prog, 'u_texture'), 0);

      // Bind this layer's final mask
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, entry.final);
      gl.uniform1i(gl.getUniformLocation(prog, 'u_mask'), 1);

      // Per-layer color from palette
      const [cr, cg, cb] = ShaderPipeline.MASK_PALETTE[i % ShaderPipeline.MASK_PALETTE.length];
      gl.uniform3f(gl.getUniformLocation(prog, 'u_color'), cr, cg, cb);
      gl.uniform1f(gl.getUniformLocation(prog, 'u_opacity'), this.maskViewOpacity);
      gl.uniform1i(gl.getUniformLocation(prog, 'u_edge'), this.maskViewEdge ? 1 : 0);
      gl.uniform2f(gl.getUniformLocation(prog, 'u_maskTexel'), 1.0 / width, 1.0 / height);

      gl.bindVertexArray(fullscreenVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);

      currentTex = writeToA ? this.layerTexA! : this.layerTexB!;
      writeToA = !writeToA;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return currentTex;
  }

  /** Ensure layer compositor FBOs exist at the right size */
  private ensureLayerFBOs(width: number, height: number): void {
    if (this.layerFboA && this.layerFboW === width && this.layerFboH === height) return;

    const { gl } = this;
    // Cleanup old
    if (this.layerFboA) gl.deleteFramebuffer(this.layerFboA);
    if (this.layerTexA) gl.deleteTexture(this.layerTexA);
    if (this.layerFboB) gl.deleteFramebuffer(this.layerFboB);
    if (this.layerTexB) gl.deleteTexture(this.layerTexB);

    const createFBO = () => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      const ext = gl.getExtension('EXT_color_buffer_half_float');
      if (ext) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { fbo, tex };
    };

    const a = createFBO();
    const b = createFBO();
    this.layerFboA = a.fbo;
    this.layerTexA = a.tex;
    this.layerFboB = b.fbo;
    this.layerTexB = b.tex;
    this.layerFboW = width;
    this.layerFboH = height;
  }

  /** Helper: create and upload an R8 texture from a Uint8Array buffer */
  private uploadR8Texture(buf: Uint8Array, width: number, height: number): WebGLTexture {
    const { gl } = this;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, buf);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  /** Resolve stamps for a single stroke (arc-length resampling or legacy) */
  private resolveStamps(stroke: NonNullable<Layer['mask']>['strokes'][0], width: number, height: number): StampPoint[] {
    if (stroke.radius_n != null && stroke.radius_n > 0) {
      return resampleStrokeToStamps({
        points: stroke.points,
        radius_n: stroke.radius_n,
        spacing_n: stroke.spacing_n ?? defaultSpacingN(stroke.radius_n),
      });
    }
    const radiusN = (stroke.size / 2) / width;
    return stroke.points.map(pt => ({
      x01: pt.x / width,
      y01: pt.y / height,
      radiusN,
      pressure: pt.pressure,
    }));
  }

  /** Rasterize stamps into a CPU buffer with max-blend */
  private rasterizeStampsToBuf(
    buf: Uint8Array,
    stamps: StampPoint[],
    stroke: { hardness: number; flow?: number; opacity: number; color: number },
    width: number,
    height: number,
  ): void {
    const flow = stroke.flow ?? 1;
    for (const stamp of stamps) {
      const radiusPx = stamp.radiusN * width;
      const cx = stamp.x01 * width;
      const cy = stamp.y01 * height;
      const x0 = Math.max(0, Math.floor(cx - radiusPx));
      const y0 = Math.max(0, Math.floor(cy - radiusPx));
      const x1 = Math.min(width - 1, Math.ceil(cx + radiusPx));
      const y1 = Math.min(height - 1, Math.ceil(cy + radiusPx));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
          if (dist > radiusPx) continue;
          const falloff = stroke.hardness < 1
            ? Math.max(0, 1 - (dist / radiusPx - stroke.hardness) / (1 - stroke.hardness + 1e-6))
            : (dist <= radiusPx ? 1 : 0);
          const alpha = falloff * flow * stroke.opacity * stamp.pressure;
          const val = Math.round(alpha * stroke.color * 255);
          const idx = y * width + x;
          buf[idx] = Math.min(255, Math.max(buf[idx], val));
        }
      }
    }
  }

  /**
   * Rasterize mask strokes to GPU textures (cached by layer id + stroke count).
   * Produces three R8 textures: final (add−sub clamped), add-only, sub-only.
   */
  private getOrCreateMaskEntry(layer: Layer, width: number, height: number): MaskCacheEntry {
    const cacheKey = `${layer.id}_${layer.mask?.strokes.length ?? 0}`;
    const existing = this.layerMaskEntries.get(cacheKey);
    if (existing) return existing;

    const pixelCount = width * height;
    const addBuf = new Uint8Array(pixelCount);
    const subBuf = new Uint8Array(pixelCount);
    const finalBuf = new Uint8Array(pixelCount);

    if (layer.mask) {
      for (const stroke of layer.mask.strokes) {
        const stamps = this.resolveStamps(stroke, width, height);
        if (stroke.tool === 'eraser') {
          this.rasterizeStampsToBuf(subBuf, stamps, stroke, width, height);
        } else {
          this.rasterizeStampsToBuf(addBuf, stamps, stroke, width, height);
        }
      }
      for (let i = 0; i < pixelCount; i++) {
        finalBuf[i] = Math.max(0, addBuf[i] - subBuf[i]);
      }
    }

    const entry: MaskCacheEntry = {
      final: this.uploadR8Texture(finalBuf, width, height),
      add: this.uploadR8Texture(addBuf, width, height),
      sub: this.uploadR8Texture(subBuf, width, height),
    };

    this.evictMaskEntries(layer.id);
    this.layerMaskEntries.set(cacheKey, entry);
    return entry;
  }

  /** Evict all mask cache entries for a given layer */
  private evictMaskEntries(layerId: string): void {
    const { gl } = this;
    for (const [key, entry] of this.layerMaskEntries) {
      if (key.startsWith(layerId + '_') || key.startsWith(`gpu_${layerId}_`)) {
        gl.deleteTexture(entry.final);
        gl.deleteTexture(entry.add);
        gl.deleteTexture(entry.sub);
        this.layerMaskEntries.delete(key);
      }
    }
  }

  /**
   * GPU mask rasterization: renders stamp quads with additive blending into a
   * dedicated mask FBO. Faster than CPU rasterization for large images.
   *
   * Falls back to CPU path for the add/sub debug textures (the GPU path
   * composites add−sub in a single pass, so separate channels require CPU).
   */
  private getOrCreateMaskEntryGpu(layer: Layer, width: number, height: number): MaskCacheEntry {
    const cacheKey = `gpu_${layer.id}_${layer.mask?.strokes.length ?? 0}`;
    const existing = this.layerMaskEntries.get(cacheKey);
    if (existing) return existing;

    const { gl } = this;

    // Lazy-init stamp shader resources
    if (!this.maskStampProgram) {
      this.maskStampProgram = this.getOrCreateProgram('_maskStamp', ShaderSources.MASK_STAMP_FRAG, ShaderSources.MASK_STAMP_VERT);
    }
    if (!this.maskStampVAO) {
      this.maskStampVAO = gl.createVertexArray()!;
      gl.bindVertexArray(this.maskStampVAO);
      const buf = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
        -1, -1,  1, -1,  1, 1,
        -1, -1,  1, 1,  -1, 1,
      ]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
    }

    // Ensure mask FBO is the right size
    if (this.maskStampW !== width || this.maskStampH !== height) {
      if (this.maskStampFbo) gl.deleteFramebuffer(this.maskStampFbo);
      if (this.maskStampTex) gl.deleteTexture(this.maskStampTex);

      this.maskStampTex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, this.maskStampTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      this.maskStampFbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskStampFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.maskStampTex, 0);

      this.maskStampW = width;
      this.maskStampH = height;
    }

    // Render stamps into mask FBO (final composite: add − sub)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskStampFbo);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    gl.useProgram(this.maskStampProgram);
    gl.bindVertexArray(this.maskStampVAO);

    const uCenter = gl.getUniformLocation(this.maskStampProgram, 'u_center');
    const uRadius = gl.getUniformLocation(this.maskStampProgram, 'u_radius');
    const uHardness = gl.getUniformLocation(this.maskStampProgram, 'u_hardness');
    const uFlow = gl.getUniformLocation(this.maskStampProgram, 'u_flow');
    const uPressure = gl.getUniformLocation(this.maskStampProgram, 'u_pressure');
    const uColor = gl.getUniformLocation(this.maskStampProgram, 'u_color');

    if (layer.mask) {
      for (const stroke of layer.mask.strokes) {
        const stamps = this.resolveStamps(stroke, width, height);
        if (stroke.tool === 'eraser') {
          gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
        } else {
          gl.blendFunc(gl.ONE, gl.ONE);
        }
        gl.uniform1f(uHardness, stroke.hardness);
        gl.uniform1f(uFlow, stroke.flow ?? 1);
        gl.uniform1f(uColor, stroke.color);

        for (const stamp of stamps) {
          gl.uniform2f(uCenter, stamp.x01, stamp.y01);
          gl.uniform1f(uRadius, stamp.radiusN);
          gl.uniform1f(uPressure, stamp.pressure);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
      }
    }

    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Copy final composite to a new texture (maskStampTex is reused across calls)
    const finalTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, finalTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.maskStampFbo);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);

    // Build add/sub textures via CPU (fast for debug view; avoids tripling GPU passes)
    const pixelCount = width * height;
    const addBuf = new Uint8Array(pixelCount);
    const subBuf = new Uint8Array(pixelCount);
    if (layer.mask) {
      for (const stroke of layer.mask.strokes) {
        const stamps = this.resolveStamps(stroke, width, height);
        if (stroke.tool === 'eraser') {
          this.rasterizeStampsToBuf(subBuf, stamps, stroke, width, height);
        } else {
          this.rasterizeStampsToBuf(addBuf, stamps, stroke, width, height);
        }
      }
    }

    const entry: MaskCacheEntry = {
      final: finalTex,
      add: this.uploadR8Texture(addBuf, width, height),
      sub: this.uploadR8Texture(subBuf, width, height),
    };

    this.evictMaskEntries(layer.id);
    this.layerMaskEntries.set(cacheKey, entry);
    return entry;
  }

  /** Thumbnail FBO for 64×64 mask previews (lazily allocated) */
  private thumbFbo: WebGLFramebuffer | null = null;
  private thumbTex: WebGLTexture | null = null;
  private static readonly THUMB_SIZE = 64;

  /**
   * Generate a 64×64 data URL thumbnail of a layer's mask texture.
   * Returns null if the layer has no cached mask.
   */
  getMaskThumbnailDataUrl(layer: Layer, width: number, height: number): string | null {
    const { gl } = this;
    const S = ShaderPipeline.THUMB_SIZE;

    // Find the cached mask entry for this layer
    const cpuKey = `${layer.id}_${layer.mask?.strokes.length ?? 0}`;
    const gpuKey = `gpu_${layer.id}_${layer.mask?.strokes.length ?? 0}`;
    const entry = this.layerMaskEntries.get(gpuKey) ?? this.layerMaskEntries.get(cpuKey);
    if (!entry) return null;
    const maskTex = entry.final;

    // Lazily create 64×64 thumbnail FBO
    if (!this.thumbFbo) {
      this.thumbTex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, this.thumbTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      this.thumbFbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.thumbFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.thumbTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // Blit mask → 64×64 thumbnail via hardware downscale
    // The mask is R8 so we need an intermediate read FBO
    const readFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readFbo);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, maskTex, 0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.thumbFbo);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, S, S, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.deleteFramebuffer(readFbo);

    // Read back 64×64 pixels
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.thumbFbo);
    const pixels = new Uint8Array(S * S * 4);
    gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Convert R channel to grayscale RGBA on a canvas → data URL
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const imgData = ctx.createImageData(S, S);
    for (let i = 0; i < S * S; i++) {
      const v = pixels[i * 4]; // R channel from the R8 texture
      imgData.data[i * 4] = v;
      imgData.data[i * 4 + 1] = v;
      imgData.data[i * 4 + 2] = v;
      imgData.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  }

  /** Set uniforms specific to each operation */
  private setOpUniforms(program: WebGLProgram, op: CmsEditGraphOp): void {
    const { gl } = this;
    const p = op.params;

    switch (op.op) {
      // exposure, contrast, levels, curves are handled by the linear-light
      // tonal batch and should never reach setOpUniforms.
      case 'saturation': {
        const loc = gl.getUniformLocation(program, 'u_amount');
        if (loc) gl.uniform1f(loc, ((p.amount as number) ?? 0) / 100);
        break;
      }
      case 'vibrance': {
        const loc = gl.getUniformLocation(program, 'u_amount');
        if (loc) gl.uniform1f(loc, ((p.amount as number) ?? 0) / 100);
        break;
      }
      case 'color_grading': {
        const getVec = (zone: string) => {
          const z = p[zone] as { r?: number; g?: number; b?: number } | undefined;
          return [Number(z?.r ?? 0), Number(z?.g ?? 0), Number(z?.b ?? 0)];
        };
        const liftLoc = gl.getUniformLocation(program, 'u_lift');
        const gammaLoc = gl.getUniformLocation(program, 'u_gamma');
        const gainLoc = gl.getUniformLocation(program, 'u_gain');
        if (liftLoc) gl.uniform3fv(liftLoc, getVec('lift'));
        if (gammaLoc) gl.uniform3fv(gammaLoc, getVec('gamma'));
        if (gainLoc) gl.uniform3fv(gainLoc, getVec('gain'));
        break;
      }
      case 'hsl': {
        // Pack HSL shifts into uniforms for each channel
        const channels = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'];
        const toRecord = (value: unknown): Record<string, unknown> | null => {
          if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
          return value as Record<string, unknown>;
        };
        // Backward compatibility: older stored graphs used split maps (hue/sat/lum).
        const hueMap = toRecord(p.hue);
        const satMap = toRecord(p.sat ?? p.saturation);
        const lumMap = toRecord(p.lum ?? p.lightness ?? p.luminosity);
        for (let i = 0; i < channels.length; i++) {
          const key = channels[i];
          const ch = toRecord(p[key]);
          const hue = Number(ch?.hue ?? hueMap?.[key] ?? 0);
          const saturation = Number(ch?.saturation ?? satMap?.[key] ?? 0);
          const lightness = Number(ch?.lightness ?? lumMap?.[key] ?? 0);
          const loc = gl.getUniformLocation(program, `u_hsl[${i}]`);
          if (loc) gl.uniform3f(loc, hue / 360, saturation / 100, lightness / 100);
        }
        break;
      }
      // white_balance is handled by the linear-light tonal batch (Bradford matrix)
      case 'clarity': {
        const loc = gl.getUniformLocation(program, 'u_amount');
        if (loc) gl.uniform1f(loc, ((p.amount as number) ?? 0) / 100);
        break;
      }
      case 'sharpen': {
        const aLoc = gl.getUniformLocation(program, 'u_amount');
        const rLoc = gl.getUniformLocation(program, 'u_radius');
        if (aLoc) gl.uniform1f(aLoc, ((p.amount as number) ?? 0) / 100);
        if (rLoc) gl.uniform1f(rLoc, (p.radius as number) ?? 1.0);
        break;
      }
      case 'noise_reduction': {
        const lLoc = gl.getUniformLocation(program, 'u_luminance');
        const cLoc = gl.getUniformLocation(program, 'u_chroma');
        // Accept both 'luma' (from panel) and 'luminance' (legacy)
        if (lLoc) gl.uniform1f(lLoc, ((p.luma as number) ?? (p.luminance as number) ?? 0) / 100);
        if (cLoc) gl.uniform1f(cLoc, ((p.chroma as number) ?? 0) / 100);
        break;
      }
      case 'reproduction': {
        const responseMap: Record<string, number> = {
          standard: 0, reproduction: 1, reproduction_low_gain: 2, negative: 3,
        };
        const wsMap: Record<string, number> = {
          hasselblad_rgb: 0, hasselblad_lstar_rgb: 1, adobe_rgb_1998: 2,
          srgb: 3, prophoto_rgb: 4,
        };
        const rLoc = gl.getUniformLocation(program, 'u_response');
        const wLoc = gl.getUniformLocation(program, 'u_workingSpace');
        const ws = this.normalizeReproductionWorkingSpace(p.working_space);
        if (rLoc) gl.uniform1i(rLoc, responseMap[(p.response as string) ?? 'standard'] ?? 0);
        if (wLoc) gl.uniform1i(wLoc, wsMap[ws] ?? 0);
        break;
      }
      case 'crop': {
        const rect = (
          p.rect_norm
          ?? p.rect
          ?? ((p.x != null || p.y != null || p.w != null || p.h != null)
            ? { x: p.x, y: p.y, w: p.w, h: p.h }
            : undefined)
        ) as { x: number; y: number; w: number; h: number } | undefined;
        const enabled = p.enabled == null ? true : Boolean(p.enabled);
        const loc = gl.getUniformLocation(program, 'u_cropRect');
        if (loc) {
          if (enabled && rect) {
            gl.uniform4f(loc, Number(rect.x), Number(rect.y), Number(rect.w), Number(rect.h));
          } else {
            // Identity: full image passthrough
            gl.uniform4f(loc, 0, 0, 1, 1);
          }
        }
        break;
      }
      case 'rotate': {
        const loc = gl.getUniformLocation(program, 'u_degrees');
        if (loc) gl.uniform1f(loc, Number((p.degrees as number) ?? (p.deg as number) ?? 0));
        break;
      }
      case 'perspective': {
        const h = (p.homography as number[]) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
        const loc = gl.getUniformLocation(program, 'u_homography');
        if (loc) gl.uniformMatrix3fv(loc, false, new Float32Array(h));
        break;
      }
      case 'free_transform': {
        // Build a 3x3 affine homography from scale, rotation, and translation
        const sx = (p.scaleX as number) ?? 1;
        const sy = (p.scaleY as number) ?? 1;
        const rot = (p.rotation as number) ?? 0; // radians
        const tx = (p.x as number) ?? 0; // normalized 0–1
        const ty = (p.y as number) ?? 0;
        const cos = Math.cos(-rot);
        const sin = Math.sin(-rot);
        // Inverse affine: UV → source UV (perspective shader samples source at transformed UV)
        // Center at (0.5, 0.5), apply inverse scale+rotation, then translate
        const isx = 1 / sx;
        const isy = 1 / sy;
        const cx = 0.5 + tx;
        const cy = 0.5 + ty;
        // Column-major 3x3 for u_homography
        const mat = [
          cos * isx, -sin * isy, 0,
          sin * isx, cos * isy, 0,
          (1 - cos * isx) * cx - sin * isx * cy - tx,
          (-sin * isy) * cx + (1 - cos * isy) * cy - ty,
          1,
        ];
        const ftLoc = gl.getUniformLocation(program, 'u_homography');
        if (ftLoc) gl.uniformMatrix3fv(ftLoc, false, new Float32Array(mat));
        break;
      }
      case 'mesh_warp': {
        const grid = (p.grid as number[]) ?? [];
        const gridLoc = gl.getUniformLocation(program, 'u_meshGrid');
        if (gridLoc && grid.length > 0) gl.uniform2fv(gridLoc, new Float32Array(grid));
        const sizeLoc = gl.getUniformLocation(program, 'u_gridSize');
        if (sizeLoc) gl.uniform1i(sizeLoc, (p.gridSize as number) ?? 4);
        break;
      }
      case 'vignette': {
        const aLoc = gl.getUniformLocation(program, 'u_amount');
        const mLoc = gl.getUniformLocation(program, 'u_midpoint');
        const rLoc = gl.getUniformLocation(program, 'u_roundness');
        const fLoc = gl.getUniformLocation(program, 'u_feather');
        if (aLoc) gl.uniform1f(aLoc, ((p.amount as number) ?? 0) / 100);
        if (mLoc) gl.uniform1f(mLoc, ((p.midpoint as number) ?? 50) / 100);
        if (rLoc) gl.uniform1f(rLoc, ((p.roundness as number) ?? 50) / 100);
        if (fLoc) gl.uniform1f(fLoc, ((p.feather as number) ?? 50) / 100);
        break;
      }
      case 'tint': {
        const col = p.color as { r?: number; g?: number; b?: number } | undefined;
        const cLoc = gl.getUniformLocation(program, 'u_tintColor');
        const sLoc = gl.getUniformLocation(program, 'u_strength');
        if (cLoc) gl.uniform3f(cLoc, Number(col?.r ?? 1), Number(col?.g ?? 0.9), Number(col?.b ?? 0.8));
        if (sLoc) gl.uniform1f(sLoc, ((p.strength as number) ?? 0) / 100);
        break;
      }
      case 'split_toning': {
        const sc = p.shadowColor as { r?: number; g?: number; b?: number } | undefined;
        const hc = p.highlightColor as { r?: number; g?: number; b?: number } | undefined;
        const scLoc = gl.getUniformLocation(program, 'u_shadowColor');
        const ssLoc = gl.getUniformLocation(program, 'u_shadowStrength');
        const hcLoc = gl.getUniformLocation(program, 'u_highlightColor');
        const hsLoc = gl.getUniformLocation(program, 'u_highlightStrength');
        const bLoc = gl.getUniformLocation(program, 'u_balance');
        if (scLoc) gl.uniform3f(scLoc, Number(sc?.r ?? 0.8), Number(sc?.g ?? 0.6), Number(sc?.b ?? 0.3));
        if (ssLoc) gl.uniform1f(ssLoc, ((p.shadowStrength as number) ?? 0) / 100);
        if (hcLoc) gl.uniform3f(hcLoc, Number(hc?.r ?? 0.3), Number(hc?.g ?? 0.5), Number(hc?.b ?? 0.8));
        if (hsLoc) gl.uniform1f(hsLoc, ((p.highlightStrength as number) ?? 0) / 100);
        if (bLoc) gl.uniform1f(bLoc, ((p.balance as number) ?? 0) / 100);
        break;
      }
      case 'color_channels': {
        const rLoc = gl.getUniformLocation(program, 'u_red');
        const gLoc = gl.getUniformLocation(program, 'u_green');
        const bLoc = gl.getUniformLocation(program, 'u_blue');
        const plLoc = gl.getUniformLocation(program, 'u_preserveLum');
        if (rLoc) gl.uniform1f(rLoc, ((p.red as number) ?? 100) / 100);
        if (gLoc) gl.uniform1f(gLoc, ((p.green as number) ?? 100) / 100);
        if (bLoc) gl.uniform1f(bLoc, ((p.blue as number) ?? 100) / 100);
        if (plLoc) gl.uniform1f(plLoc, (p.preserveLum as boolean) ? 1.0 : 0.0);
        break;
      }
      case 'grain': {
        const aLoc = gl.getUniformLocation(program, 'u_amount');
        const szLoc = gl.getUniformLocation(program, 'u_size');
        const rLoc = gl.getUniformLocation(program, 'u_roughness');
        const seedLoc = gl.getUniformLocation(program, 'u_seed');
        if (aLoc) gl.uniform1f(aLoc, ((p.amount as number) ?? 0) / 100);
        if (szLoc) gl.uniform1f(szLoc, 1 + ((p.size as number) ?? 25) / 25); // 1-5 range
        if (rLoc) gl.uniform1f(rLoc, ((p.roughness as number) ?? 50) / 100);
        if (seedLoc) gl.uniform1f(seedLoc, (p._seed as number) ?? Math.random() * 1000);
        break;
      }
      case 'replace_color': {
        const sc = p.sourceColor as { r?: number; g?: number; b?: number } | undefined;
        const tc = p.targetColor as { r?: number; g?: number; b?: number } | undefined;
        const scLoc = gl.getUniformLocation(program, 'u_sourceColor');
        const tcLoc = gl.getUniformLocation(program, 'u_targetColor');
        const tolLoc = gl.getUniformLocation(program, 'u_tolerance');
        const fLoc = gl.getUniformLocation(program, 'u_feather');
        const hLoc = gl.getUniformLocation(program, 'u_hueOnly');
        if (scLoc) gl.uniform3f(scLoc, Number(sc?.r ?? 1), Number(sc?.g ?? 0), Number(sc?.b ?? 0));
        if (tcLoc) gl.uniform3f(tcLoc, Number(tc?.r ?? 0), Number(tc?.g ?? 0), Number(tc?.b ?? 1));
        if (tolLoc) gl.uniform1f(tolLoc, ((p.tolerance as number) ?? 20) / 100);
        if (fLoc) gl.uniform1f(fLoc, ((p.feather as number) ?? 10) / 100);
        if (hLoc) gl.uniform1f(hLoc, (p.hueOnly as boolean) ? 1.0 : 0.0);
        break;
      }
      case 'polarization': {
        const aLoc = gl.getUniformLocation(program, 'u_angle');
        const sLoc = gl.getUniformLocation(program, 'u_strength');
        const tLoc = gl.getUniformLocation(program, 'u_threshold');
        const dLoc = gl.getUniformLocation(program, 'u_dehaze');
        if (aLoc) gl.uniform1f(aLoc, ((p.angle as number) ?? 0) * Math.PI / 180); // degrees to radians
        if (sLoc) gl.uniform1f(sLoc, ((p.strength as number) ?? 0) / 100);
        if (tLoc) gl.uniform1f(tLoc, ((p.threshold as number) ?? 70) / 100);
        if (dLoc) gl.uniform1f(dLoc, ((p.dehaze as number) ?? 0) / 100);
        break;
      }
      case 'dehaze': {
        const amtLoc = gl.getUniformLocation(program, 'u_amount');
        const airLoc = gl.getUniformLocation(program, 'u_airlight');
        // Amount can be negative (add haze) or positive (remove haze)
        if (amtLoc) gl.uniform1f(amtLoc, ((p.amount as number) ?? 0) / 100);
        if (airLoc) gl.uniform1f(airLoc, ((p.airlight as number) ?? 80) / 100);
        break;
      }
      case 'dust_scratches': {
        const rLoc = gl.getUniformLocation(program, 'u_radius');
        const tLoc = gl.getUniformLocation(program, 'u_threshold');
        if (rLoc) gl.uniform1i(rLoc, (p.radius as number) ?? 1);
        if (tLoc) gl.uniform1f(tLoc, ((p.threshold as number) ?? 0) / 255);
        break;
      }
      case 'scale': {
        const s = (p.scale as number) ?? 1;
        const ox = (p.offsetX as number) ?? 0; // normalized -0.5..0.5
        const oy = (p.offsetY as number) ?? 0;
        const is = 1 / s;
        // Inverse-scale + translate homography centered at (0.5, 0.5) — column-major 3x3
        // Maps output UV → source UV: scale down around center, then shift by offset
        const scaleMat = [
          is, 0, 0,
          0, is, 0,
          0.5 * (1 - is) - ox, 0.5 * (1 - is) - oy, 1,
        ];
        const sLoc = gl.getUniformLocation(program, 'u_homography');
        if (sLoc) gl.uniformMatrix3fv(sLoc, false, new Float32Array(scaleMat));
        break;
      }
      case 'definition':
      case 'texture': {
        const loc = gl.getUniformLocation(program, 'u_amount');
        if (loc) gl.uniform1f(loc, ((p.amount as number) ?? 0) / 100);
        break;
      }
    }
  }

  /** Set neutral defaults for all linear-light uber shader uniforms */
  private setLinearLightDefaults(program: WebGLProgram): void {
    const { gl } = this;
    gl.uniform1i(gl.getUniformLocation(program, 'u_wbActive'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'u_exposureActive'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'u_contrastActive'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'u_levelsActive'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'u_curvesActive'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'u_primaryActive'), 0);
  }

  /** Set linear-light uber shader uniforms for a single tonal op */
  private setLinearLightUniforms(program: WebGLProgram, op: CmsEditGraphOp): void {
    const { gl } = this;
    const p = op.params;

    switch (op.op) {
      case 'white_balance': {
        this.computeWbMatrix(p);
        break;
      }
      case 'exposure': {
        this.uploadExposureLut(p);
        break;
      }
      case 'contrast': {
        this.uploadContrastLut(p);
        break;
      }
      case 'levels': {
        this.uploadLevelsLut(p);
        break;
      }
      case 'curves':
      case 'curves_v1':
      case 'curves_v2': {
        const version: 'v1' | 'v2' = op.op === 'curves_v1' ? 'v1' : 'v2';
        this.uploadCurvesLuts(p, version);
        break;
      }
    }
  }

  /**
   * Compute the Bradford chromatic adaptation matrix for white balance.
   *
   * Uses the same deterministic algorithm as the server proof kernel.
   * Caches by a hash of temp_k/tint to avoid recomputing every frame.
   * The matrix is uploaded to the shader as a column-major Float32Array.
   */
  private computeWbMatrix(params: Record<string, unknown>): void {
    const mode = String(params.mode ?? 'temp');
    const tempK = Number(params.temp_k ?? params.temperature ?? params.temp ?? 6500);
    const tint = Number(params.tint ?? 0);
    const rMul = Number(params.r_mul ?? 1);
    const gMul = Number(params.g_mul ?? 1);
    const bMul = Number(params.b_mul ?? 1);

    const hash = JSON.stringify({ mode, tempK, tint, rMul, gMul, bMul });
    if (hash === this.wbMatrixHash) return;
    this.wbMatrixHash = hash;

    const A = mode === 'multipliers'
      ? [
        [Number.isFinite(rMul) ? rMul : 1, 0, 0],
        [0, Number.isFinite(gMul) ? gMul : 1, 0],
        [0, 0, Number.isFinite(bMul) ? bMul : 1],
      ]
      : buildWhiteBalanceMatrix(tempK, tint);

    // GLSL mat3 expects column-major order
    this.wbMatrix = new Float32Array([
      A[0][0], A[1][0], A[2][0], // column 0
      A[0][1], A[1][1], A[2][1], // column 1
      A[0][2], A[1][2], A[2][2], // column 2
    ]);
  }

  /**
   * Build and upload a 16-bit exposure LUT texture.
   *
   * Uses the same deterministic LUT builder as the server proof kernel.
   * Single texture (same mapping for all R/G/B channels).
   * Caches by a hash of the ev param.
   */
  private uploadExposureLut(params: Record<string, unknown>): void {
    const ev = Number(params.ev ?? 0);
    const gamma = Number(params.gamma ?? 1);
    const whites = Number(params.whites ?? 0);
    const blacks = Number(params.blacks ?? 0);
    const highlights = Number(params.highlights ?? 0);
    const midtones = Number(params.midtones ?? 0);
    const shadows = Number(params.shadows ?? 0);

    const hash = JSON.stringify({ ev, gamma, whites, blacks, highlights, midtones, shadows });
    if (hash === this.exposureLutHash) return;
    this.exposureLutHash = hash;

    const lut = buildExposureLut16({ ev, gamma, whites, blacks, highlights, midtones, shadows });
    this.exposureLutTex = createOrUpdateLutTexture(this.gl, this.exposureLutTex, packLut16ToRGBA8(lut));
  }

  /**
   * Build and upload a 16-bit contrast LUT texture.
   *
   * Uses the same deterministic sigmoid LUT builder as the server proof kernel.
   * Single texture (same mapping for all R/G/B channels).
   * Caches by a hash of the contrast params.
   */
  private uploadContrastLut(params: Record<string, unknown>): void {
    const { gl } = this;

    const contrast = Number(params.amount ?? params.contrast ?? 0);
    const pivot = Number(params.pivot ?? 0.5);

    const hash = JSON.stringify({ contrast, pivot });
    if (hash === this.contrastLutHash) return;
    this.contrastLutHash = hash;

    const lut = buildContrastLut16({ contrast, pivot });
    this.contrastLutTex = createOrUpdateLutTexture(gl, this.contrastLutTex, packLut16ToRGBA8(lut));
  }

  /**
   * Build and upload a 16-bit levels LUT texture.
   *
   * Uses the same deterministic LUT builder as the server proof kernel.
   * Single texture (same mapping for all R/G/B channels).
   * Caches by a hash of the levels params.
   */
  private uploadLevelsLut(params: Record<string, unknown>): void {
    const { gl } = this;

    // Normalize params: accepts legacy aliases for stored graphs.
    const blackIn = params.black_in != null
      ? Number(params.black_in)
      : (params.black_point != null
        ? Number(params.black_point) / 255
        : (params.black != null ? Number(params.black) / 255 : 0));
    const whiteIn = params.white_in != null
      ? Number(params.white_in)
      : (params.white_point != null
        ? Number(params.white_point) / 255
        : (params.white != null ? Number(params.white) / 255 : 1));
    const gamma = Number(params.gamma ?? params.midtone ?? params.mid ?? 1);
    const blackOutRaw = params.black_out != null
      ? Number(params.black_out)
      : (params.out_black != null ? Number(params.out_black) / 255 : 0);
    const whiteOutRaw = params.white_out != null
      ? Number(params.white_out)
      : (params.out_white != null ? Number(params.out_white) / 255 : 1);
    const blackOut = Math.max(0, Math.min(1, Number.isFinite(blackOutRaw) ? blackOutRaw : 0));
    const whiteOut = Math.max(
      blackOut + 1 / 65535,
      Math.min(1, Number.isFinite(whiteOutRaw) ? whiteOutRaw : 1),
    );

    const hash = JSON.stringify({ blackIn, whiteIn, gamma, blackOut, whiteOut });
    if (hash === this.levelsLutHash) return;
    this.levelsLutHash = hash;

    const lut = buildLevelsLut16({ black_in: blackIn, white_in: whiteIn, gamma, black_out: blackOut, white_out: whiteOut });
    this.levelsLutTex = createOrUpdateLutTexture(gl, this.levelsLutTex, packLut16ToRGBA8(lut));
  }

  private normalizeReproductionWorkingSpace(value: unknown): string {
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (raw === 'hasselblad_lstar_rgb') return 'hasselblad_lstar_rgb';
    if (raw === 'hasselblad_rgb') return 'hasselblad_rgb';
    if (raw === 'srgb') return 'srgb';
    if (raw === 'prophoto_rgb' || raw === 'prophotorgb' || raw === 'prophoto') return 'prophoto_rgb';
    if (raw === 'adobe_rgb_1998' || raw === 'adobergb1998' || raw === 'adobe-rgb-1998') return 'adobe_rgb_1998';
    return 'adobe_rgb_1998';
  }

  /**
   * Build and upload per-channel 16-bit curves LUT textures.
   *
   * Uses the same PCHIP/linear builders as the server proof kernel,
   * generating 65536-entry Uint16Array LUTs and packing them into
   * 256×256 RGBA8 textures for exact 16-bit parity.
   *
   * Caches by a hash of the curve params to avoid re-uploading
   * every frame when nothing has changed.
   */
  private uploadCurvesLuts(params: Record<string, unknown>, version: 'v1' | 'v2'): void {
    const { gl } = this;

    // Build a simple hash to detect changes
    const hash = JSON.stringify({ version, pts: params.points, r: params.r_points, g: params.g_points, b: params.b_points, mode: params.mode });
    if (hash === this.curvesLutHash) return; // already uploaded
    this.curvesLutHash = hash;

    // Select LUT builder based on version
    const build = version === 'v1' ? buildCurveLut16Linear : buildCurveLut16Pchip;

    // Parse point arrays
    const toPoints = (raw: unknown): CurvePoint[] => {
      if (!Array.isArray(raw)) return [];
      return (raw as Array<{ x: number; y: number } | [number, number]>).map((p) => {
        if (Array.isArray(p)) return { x: Number(p[0]), y: Number(p[1]) };
        return { x: Number(p.x), y: Number(p.y) };
      });
    };

    const masterPts = toPoints(params.points);
    const rPts = toPoints(params.r_points);
    const gPts = toPoints(params.g_points);
    const bPts = toPoints(params.b_points);

    // Build master LUT
    const identityLut = buildIdentityLut16();
    const masterLut = masterPts.length >= 2 ? build(masterPts) : identityLut;

    // Per-channel: fall back to master if no channel-specific points
    const lutR = rPts.length >= 2 ? build(rPts) : masterLut;
    const lutG = gPts.length >= 2 ? build(gPts) : masterLut;
    const lutB = bPts.length >= 2 ? build(bPts) : masterLut;

    // Pack and upload
    this.curvesLutR = createOrUpdateLutTexture(gl, this.curvesLutR, packLut16ToRGBA8(lutR));
    this.curvesLutG = createOrUpdateLutTexture(gl, this.curvesLutG, packLut16ToRGBA8(lutG));
    this.curvesLutB = createOrUpdateLutTexture(gl, this.curvesLutB, packLut16ToRGBA8(lutB));
  }

  /** Get or create a compiled shader program (invalidates cache if source changed) */
  private programSourceHash = new Map<string, string>();
  private getOrCreateProgram(key: string, fragSrc: string, vertSrc?: string): WebGLProgram {
    const cached = this.programCache.get(key);
    if (cached && this.programSourceHash.get(key) === fragSrc) return cached;
    if (cached) {
      this.gl.deleteProgram(cached);
      this.programCache.delete(key);
    }
    let program: WebGLProgram;

    const { gl } = this;
    const vs = this.compileShader(gl.VERTEX_SHADER, vertSrc ?? FULLSCREEN_VERTEX);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fragSrc);

    program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`Shader link error (${key}): ${log}`);
    }

    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.programCache.set(key, program);
    this.programSourceHash.set(key, fragSrc);
    return program;
  }

  private compileShader(type: number, source: string): WebGLShader {
    const { gl } = this;
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader compile error: ${log}`);
    }
    return shader;
  }

  /** Render inputTexture into a differently-sized FBO for image resize preview */
  private applyResizePass(gl: WebGL2RenderingContext, inputTexture: WebGLTexture, fullscreenVAO: WebGLVertexArrayObject): void {
    const rw = this.activeResize!.width;
    const rh = this.activeResize!.height;

    // Allocate / resize dedicated resize FBO
    if (!this.resizeFbo || !this.resizeTex || this.resizeFboW !== rw || this.resizeFboH !== rh) {
      if (this.resizeTex) gl.deleteTexture(this.resizeTex);
      if (this.resizeFbo) gl.deleteFramebuffer(this.resizeFbo);
      this.resizeTex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, this.resizeTex);
      const ext = gl.getExtension('EXT_color_buffer_half_float');
      if (ext) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, rw, rh, 0, gl.RGBA, gl.HALF_FLOAT, null);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, rw, rh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      this.resizeFbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.resizeFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.resizeTex, 0);
      this.resizeFboW = rw;
      this.resizeFboH = rh;
    }

    // Draw current output into resize FBO at new dimensions (bilinear via LINEAR filter)
    const prog = this.getOrCreateProgram('_passthrough_resize', `#version 300 es
precision mediump float;
uniform sampler2D u_texture;
in vec2 v_texCoord;
out vec4 fragColor;
void main() { fragColor = texture(u_texture, v_texCoord); }
`);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.resizeFbo);
    gl.viewport(0, 0, rw, rh);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inputTexture);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_texture'), 0);
    gl.bindVertexArray(fullscreenVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Render inputTexture onto a larger/smaller canvas with fill color + anchor positioning */
  private applyCanvasPass(
    gl: WebGL2RenderingContext,
    inputTexture: WebGLTexture,
    srcW: number, srcH: number,
    params: Record<string, unknown>,
    fullscreenVAO: WebGLVertexArrayObject,
  ): void {
    const cw = this.activeCanvasResize!.width;
    const ch = this.activeCanvasResize!.height;
    const anchor = (params.anchor as string) ?? 'mc';
    const fillColor = (params.fillColor as string) ?? 'transparent';

    // Allocate / resize dedicated canvas FBO
    if (!this.canvasFbo || !this.canvasTex || this.canvasFboW !== cw || this.canvasFboH !== ch) {
      if (this.canvasTex) gl.deleteTexture(this.canvasTex);
      if (this.canvasFbo) gl.deleteFramebuffer(this.canvasFbo);
      this.canvasTex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, this.canvasTex);
      const ext = gl.getExtension('EXT_color_buffer_half_float');
      if (ext) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, cw, ch, 0, gl.RGBA, gl.HALF_FLOAT, null);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cw, ch, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      this.canvasFbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.canvasFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.canvasTex, 0);
      this.canvasFboW = cw;
      this.canvasFboH = ch;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.canvasFbo);
    gl.viewport(0, 0, cw, ch);

    // Clear with fill color
    const [fr, fg, fb, fa] = this.parseFillColor(fillColor);
    gl.clearColor(fr, fg, fb, fa);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // Compute image placement based on anchor
    // Anchor codes: t=top, m=middle, b=bottom, l=left, c=center, r=right
    const row = anchor[0]; // t, m, b
    const col = anchor[1]; // l, c, r
    let ox: number, oy: number;

    // Horizontal offset
    if (col === 'l') ox = 0;
    else if (col === 'r') ox = cw - srcW;
    else ox = Math.round((cw - srcW) / 2); // center

    // Vertical offset — anchor 't' means image stays at top, 'b' means bottom
    // In GL coords, y=0 is bottom, so we need to flip
    if (row === 't') oy = ch - srcH; // image at top → high GL y
    else if (row === 'b') oy = 0;     // image at bottom → low GL y
    else oy = Math.round((ch - srcH) / 2); // middle

    // Draw the source image at the computed position using scissored viewport
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.max(0, ox), Math.max(0, oy), srcW, srcH);
    gl.viewport(ox, oy, srcW, srcH);

    const prog = this.getOrCreateProgram('_passthrough_resize', `#version 300 es
precision mediump float;
uniform sampler2D u_texture;
in vec2 v_texCoord;
out vec4 fragColor;
void main() { fragColor = texture(u_texture, v_texCoord); }
`);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inputTexture);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_texture'), 0);
    gl.bindVertexArray(fullscreenVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);

    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Parse CSS fill color string to [r, g, b, a] in 0-1 range */
  private parseFillColor(color: string): [number, number, number, number] {
    if (color === 'transparent') return [0, 0, 0, 0];
    // Parse hex (#rrggbb)
    if (color.startsWith('#') && color.length === 7) {
      const r = parseInt(color.slice(1, 3), 16) / 255;
      const g = parseInt(color.slice(3, 5), 16) / 255;
      const b = parseInt(color.slice(5, 7), 16) / 255;
      return [r, g, b, 1];
    }
    return [0, 0, 0, 1]; // fallback to black
  }

  /** Ensure we have enough FBOs for the pipeline */
  private ensureFBOs(count: number, width: number, height: number): void {
    const { gl } = this;
    // Create additional FBOs as needed
    while (this.fbos.length < count) {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      const ext = gl.getExtension('EXT_color_buffer_half_float');
      if (ext) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

      this.fbos.push(fbo);
      this.fboTextures.push(tex);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private getPass(index: number, width: number, height: number): { fbo: WebGLFramebuffer; texture: WebGLTexture } {
    return { fbo: this.fbos[index], texture: this.fboTextures[index] };
  }

  destroy(): void {
    const { gl } = this;
    for (const [, program] of this.programCache) {
      gl.deleteProgram(program);
    }
    for (const fbo of this.fbos) gl.deleteFramebuffer(fbo);
    for (const tex of this.fboTextures) gl.deleteTexture(tex);

    // Release resize FBO
    if (this.resizeTex) gl.deleteTexture(this.resizeTex);
    if (this.resizeFbo) gl.deleteFramebuffer(this.resizeFbo);
    this.resizeTex = null;
    this.resizeFbo = null;

    // Release canvas FBO
    if (this.canvasTex) gl.deleteTexture(this.canvasTex);
    if (this.canvasFbo) gl.deleteFramebuffer(this.canvasFbo);
    this.canvasTex = null;
    this.canvasFbo = null;

    // Release WB matrix cache
    this.wbMatrix = null;
    this.wbMatrixHash = null;

    // Release primary matrix
    this.primaryMatrix = null;
    this.primaryActive = false;

    // Release LUT textures
    if (this.exposureLutTex) gl.deleteTexture(this.exposureLutTex);
    this.exposureLutTex = null;
    this.exposureLutHash = null;

    if (this.contrastLutTex) gl.deleteTexture(this.contrastLutTex);
    this.contrastLutTex = null;
    this.contrastLutHash = null;

    if (this.levelsLutTex) gl.deleteTexture(this.levelsLutTex);
    this.levelsLutTex = null;
    this.levelsLutHash = null;

    if (this.curvesLutR) gl.deleteTexture(this.curvesLutR);
    if (this.curvesLutG) gl.deleteTexture(this.curvesLutG);
    if (this.curvesLutB) gl.deleteTexture(this.curvesLutB);
    this.curvesLutR = null;
    this.curvesLutG = null;
    this.curvesLutB = null;
    this.curvesLutHash = null;

    // Release adjustment LUT resources
    this.adjLutTexture = null;
    this.adjLutEnabled = false;
    this.adjLutProgram = null;

    // Release frozen base resources
    this.clearFrozenBase();

    // Release soft-proof + gamut warning resources
    // (3D LUT texture is owned by TextureManager, just null our ref)
    this.softProofLut = null;
    this.softProofEnabled = false;
    this.softProofProgram = null;
    this.gamutWarningEnabled = false;

    // Release layer compositor resources
    if (this.layerFboA) gl.deleteFramebuffer(this.layerFboA);
    if (this.layerTexA) gl.deleteTexture(this.layerTexA);
    if (this.layerFboB) gl.deleteFramebuffer(this.layerFboB);
    if (this.layerTexB) gl.deleteTexture(this.layerTexB);
    this.layerFboA = null;
    this.layerTexA = null;
    this.layerFboB = null;
    this.layerTexB = null;
    this.compositorProgram = null;
    for (const [, entry] of this.layerMaskEntries) {
      gl.deleteTexture(entry.final);
      gl.deleteTexture(entry.add);
      gl.deleteTexture(entry.sub);
    }
    this.layerMaskEntries.clear();

    // Layer apply kernel LUT cache (only delete locally-owned textures)
    for (const [, cache] of this.layerLutCache) {
      if (cache.curvesLut && !cache.curvesPinned) gl.deleteTexture(cache.curvesLut);
      if (cache.hslLut2D && !cache.hslPinned) gl.deleteTexture(cache.hslLut2D);
    }
    this.layerLutCache.clear();
    this.layerApplyKernelProgram = null;
    if (this.whiteMaskTex) gl.deleteTexture(this.whiteMaskTex);
    this.whiteMaskTex = null;

    // GPU mask stamp resources
    if (this.maskStampFbo) gl.deleteFramebuffer(this.maskStampFbo);
    if (this.maskStampTex) gl.deleteTexture(this.maskStampTex);
    this.maskStampFbo = null;
    this.maskStampTex = null;
    this.maskStampProgram = null;
    this.maskStampVAO = null;

    // Mask thumbnail resources
    if (this.thumbFbo) gl.deleteFramebuffer(this.thumbFbo);
    if (this.thumbTex) gl.deleteTexture(this.thumbTex);
    this.thumbFbo = null;
    this.thumbTex = null;

    this.programCache.clear();
    this.fbos = [];
    this.fboTextures = [];
  }
}
