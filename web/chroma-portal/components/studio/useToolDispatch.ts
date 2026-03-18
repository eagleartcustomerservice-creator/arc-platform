'use client';

import { useRef, useCallback, useEffect, useState } from 'react';
import type { MutableRefObject } from 'react';
import type { WebGLEngine } from '../../lib/webgl/WebGLEngine';
import type { ToolId } from './ToolPalette';
import { BrushTool } from '../../lib/paint/BrushTool';
import { EraserTool } from '../../lib/paint/EraserTool';
import { MarqueeTool } from '../../lib/selection/MarqueeTool';
import { LassoTool, type LassoVariant } from '../../lib/selection/LassoTool';
import { MagicWandTool } from '../../lib/selection/MagicWandTool';
import { QuickSelectTool } from '../../lib/selection/QuickSelectTool';
import { CloneStampTool } from '../../lib/paint/CloneStampTool';
import type { BrushDab } from '../../lib/paint/BrushEngine';
import { DodgeBurnTool, type DodgeBurnMode, type TonalRange } from '../../lib/paint/DodgeBurnTool';
import { HealingBrush } from '../../lib/retouch/HealingBrush';
import { SpotHealingBrush } from '../../lib/retouch/SpotHealingBrush';
import { FreeTransform, type HandlePosition } from '../../lib/transform/FreeTransform';
import { PerspectiveTransform, type PerspectiveCorners } from '../../lib/transform/PerspectiveTransform';
import type { BlendMode } from '../../lib/paint/BrushPresets';
import type { LayerMaskStroke } from '../../lib/layers/LayerStack';
import { SelectionMask } from '../../lib/selection/SelectionMask';
import { brushRadiusToNormalized, defaultSpacingN } from '../../lib/webgl/mask/resample';

/** Blend mode string → shader int */
const BLEND_MODE_INT: Record<BlendMode, number> = {
  normal: 0,
  multiply: 1,
  screen: 2,
  overlay: 3,
  softLight: 4,
};

/** Tools that paint (suppress viewport pan, show brush cursor) */
const PAINT_TOOLS = new Set<ToolId>(['brush', 'eraser', 'gradientMask', 'cloneStamp', 'healingBrush', 'spotHealing', 'dodgeBurn', 'quickSelect']);
const SELECTION_TOOLS = new Set<ToolId>(['marquee', 'lasso', 'magicWand', 'quickSelect']);
/** Tools that interact on-canvas but don't paint (suppress viewport pan, no brush cursor) */
const CANVAS_INTERACT_TOOLS = new Set<ToolId>([
  'wbPicker', 'exposureDrag', 'patchSampler', 'colorPickerMask', 'crop', 'straighten', 'ruler',
  'freeTransform', 'perspective',
  'levelsTool', 'curvesTool', 'hslTool', 'colorGrading',
  'lumaRangeMask', 'chromaRangeMask',
]);

export interface EyedropperColor {
  r: number;
  g: number;
  b: number;
}

/** Normalized crop rect (0–1 of image dimensions) */
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Two-point line result for straighten/ruler */
export interface LineResult {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  angle: number;     // degrees from horizontal
  distance: number;  // pixels
}

export interface UseToolDispatchArgs {
  activeTool: ToolId;
  engineRef: MutableRefObject<WebGLEngine | null>;
  brushColor: [number, number, number];
  brushSize: number;
  brushHardness: number;
  brushOpacity: number;
  brushFlow: number;
  blendMode: BlendMode;
  /** When true, brush/eraser strokes produce mask data instead of painting */
  maskMode?: boolean;
  /** Called when a mask stroke completes (only in maskMode) */
  onMaskStroke?: (stroke: LayerMaskStroke) => void;
  /** Eyedropper color readback */
  onEyedropperSample?: (color: EyedropperColor) => void;
  /** Exposure drag delta (EV stops) — called during drag */
  onExposureChange?: (deltaEV: number) => void;
  /** Exposure drag committed on pointer up */
  onExposureCommit?: (deltaEV: number) => void;
  /** Crop rect changed */
  onCropChange?: (rect: CropRect) => void;
  /** Straighten line drawn */
  onStraightenResult?: (result: LineResult) => void;
  /** Ruler measurement */
  onRulerResult?: (result: LineResult) => void;
  /** Op change for on-canvas tools (levels, curves, HSL, colorGrading) */
  onOpChange?: (op: string, params: Record<string, unknown>) => void;
  /** Read current op params from the edit graph (used by curves to read existing points) */
  getOpParams?: (op: string) => Record<string, unknown> | undefined;
  // ── Marquee options ──
  marqueeShape?: 'rectangle' | 'ellipse';
  marqueeFeather?: number;
  marqueeFixedRatio?: boolean;
  marqueeMode?: 'new' | 'add' | 'subtract' | 'intersect';
  // ── Lasso options ──
  lassoVariant?: LassoVariant;
  lassoFeather?: number;
  lassoAntiAlias?: boolean;
  lassoMode?: 'new' | 'add' | 'subtract' | 'intersect';
  // ── Magic wand options ──
  magicWandTolerance?: number;
  magicWandContiguous?: boolean;
  magicWandFeather?: number;
  magicWandMode?: 'new' | 'add' | 'subtract' | 'intersect';
  // ── Quick select options ──
  quickSelectMode?: 'new' | 'add' | 'subtract' | 'intersect';
  // ── Clone stamp / Healing options ──
  cloneAligned?: boolean;
  /** When true, next click sets clone/healing source instead of painting */
  cloneSourcePickMode?: boolean;
  /** Called after source is set (to exit pick mode) */
  onCloneSourceSet?: () => void;
  // ── Zoom mode ──
  zoomMode?: 'in' | 'out';
  // ── White balance picker ──
  wbSampleRadius?: number;
  // ── Dodge/Burn options ──
  dodgeBurnMode?: DodgeBurnMode;
  dodgeBurnRange?: TonalRange;
  dodgeBurnExposure?: number;
  // ── Range mask options ──
  rangeMaskMin?: number;
  rangeMaskMax?: number;
  rangeMaskSmoothness?: number;
  /** Called when user clicks on canvas in range mask mode — provides sampled value */
  onRangeMaskSample?: (value: number) => void;
  // ── Gradient mask options ──
  gradientType?: 'linear' | 'radial';
  gradientDirection?: 'angular' | 'horizontal' | 'vertical';
  // ── Color picker mask options ──
  colorPickerTolerance?: number;
  // ── Curves channel ──
  curvesChannel?: string;
  // ── HSL target hue ──
  hslTargetHue?: number;
}

export interface UseToolDispatchReturn {
  onPointerDown: (e: PointerEvent, imgX: number, imgY: number) => void;
  onPointerMove: (e: PointerEvent, imgX: number, imgY: number) => void;
  onPointerUp: (e: PointerEvent) => void;
  brushCursorSize: number;
  showBrushCursor: boolean;
  /** Current marquee preview rect in image space (for overlay rendering) */
  marqueePreviewRect: { x1: number; y1: number; x2: number; y2: number } | null;
  /** Current line drawing for straighten/ruler in image space */
  linePreview: { x1: number; y1: number; x2: number; y2: number } | null;
  /** Lasso points for overlay drawing */
  lassoPoints: Array<{ x: number; y: number }>;
  /** Clone stamp / healing brush source position for overlay */
  cloneSourcePos: { x: number; y: number } | null;
  /** Clone stamp / healing brush current source sampling position */
  cloneCurrentSourcePos: { x: number; y: number } | null;
  /** Free transform state for overlay */
  freeTransformState: { x: number; y: number; width: number; height: number; rotation: number; handles: Array<{ handle: HandlePosition; x: number; y: number }> } | null;
  /** Perspective corners for overlay */
  perspectiveCorners: PerspectiveCorners | null;
  /** On-canvas color tool zone label */
  colorToolZone: string | null;
  /** Gradient mask preview (start/end points + type) for overlay rendering */
  gradientPreview: { start: { x: number; y: number }; end: { x: number; y: number }; type: 'linear' | 'radial' } | null;
}

export function useToolDispatch({
  activeTool,
  engineRef,
  brushColor,
  brushSize,
  brushHardness,
  brushOpacity,
  brushFlow,
  blendMode,
  maskMode,
  onMaskStroke,
  onEyedropperSample,
  onExposureChange,
  onExposureCommit,
  onCropChange,
  onStraightenResult,
  onRulerResult,
  onOpChange,
  getOpParams,
  marqueeShape,
  marqueeFeather,
  marqueeFixedRatio,
  marqueeMode,
  lassoVariant,
  lassoFeather,
  lassoAntiAlias,
  lassoMode,
  magicWandTolerance,
  magicWandContiguous,
  magicWandFeather,
  magicWandMode,
  quickSelectMode,
  cloneAligned,
  cloneSourcePickMode,
  onCloneSourceSet,
  zoomMode,
  wbSampleRadius,
  dodgeBurnMode,
  dodgeBurnRange,
  dodgeBurnExposure,
  rangeMaskMin,
  rangeMaskMax,
  rangeMaskSmoothness,
  onRangeMaskSample,
  gradientType,
  gradientDirection,
  colorPickerTolerance,
  curvesChannel,
  hslTargetHue,
}: UseToolDispatchArgs): UseToolDispatchReturn {
  // Lazily instantiated tool refs
  const brushToolRef = useRef<BrushTool | null>(null);

  const eraserToolRef = useRef<EraserTool | null>(null);
  const marqueeToolRef = useRef<MarqueeTool | null>(null);
  const lassoToolRef = useRef<LassoTool | null>(null);
  const magicWandToolRef = useRef<MagicWandTool | null>(null);
  const quickSelectToolRef = useRef<QuickSelectTool | null>(null);
  const cloneStampRef = useRef<CloneStampTool | null>(null);
  const healingBrushRef = useRef<HealingBrush | null>(null);
  const spotHealingRef = useRef<SpotHealingBrush | null>(null);
  const dodgeBurnRef = useRef<DodgeBurnTool | null>(null);
  const freeTransformRef = useRef<FreeTransform | null>(null);
  const perspectiveRef = useRef<PerspectiveTransform | null>(null);

  // Quick select accumulating mask
  const quickSelectMaskRef = useRef<SelectionMask | null>(null);

  // Internal state for drag-based tools
  const exposureStartY = useRef(0);
  const exposureDelta = useRef(0);
  const isDragging = useRef(false);
  const rotateStartAngle = useRef(0);
  const rotateBaseAngle = useRef(0);
  const lineStart = useRef<{ x: number; y: number } | null>(null);
  const lineEnd = useRef<{ x: number; y: number } | null>(null);
  const cropStart = useRef<{ x: number; y: number } | null>(null);
  const cropCurrent = useRef<CropRect | null>(null);
  const cropHandle = useRef<string | null>(null);
  const marqueeRect = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const currentSelectionRef = useRef<SelectionMask | null>(null);

  // Gradient mask start/end for linear/radial
  const gradientStartRef = useRef<{ x: number; y: number } | null>(null);
  const gradientEndRef = useRef<{ x: number; y: number } | null>(null);
  const [gradientPreview, setGradientPreview] = useState<UseToolDispatchReturn['gradientPreview']>(null);

  // Clone/healing source overlay state
  const [cloneSourcePos, setCloneSourcePos] = useState<{ x: number; y: number } | null>(null);
  const [cloneCurrentSourcePos, setCloneCurrentSourcePos] = useState<{ x: number; y: number } | null>(null);

  // Lasso overlay state
  const [lassoPoints, setLassoPoints] = useState<Array<{ x: number; y: number }>>([]);
  const lassoLastClickRef = useRef<{ x: number; y: number; time: number } | null>(null);
  // Tracks modifier-key selection mode override captured at pointer-down
  const lassoModeOverrideRef = useRef<'new' | 'add' | 'subtract' | 'intersect'>('new');

  // Transform overlay state
  const [freeTransformState, setFreeTransformState] = useState<UseToolDispatchReturn['freeTransformState']>(null);
  const [perspectiveCorners, setPerspectiveCorners] = useState<PerspectiveCorners | null>(null);

  // On-canvas color tool zone
  const [colorToolZone, setColorToolZone] = useState<string | null>(null);

  // On-canvas color tool drag state
  const colorToolStartRef = useRef<{ x: number; y: number; luma: number } | null>(null);

  // Spot healing accumulated dabs
  const spotHealingDabsRef = useRef<BrushDab[]>([]);

  const getBrushTool = useCallback((): BrushTool => {
    if (!brushToolRef.current) brushToolRef.current = new BrushTool();
    return brushToolRef.current;
  }, []);


  const getEraserTool = useCallback((): EraserTool => {
    if (!eraserToolRef.current) eraserToolRef.current = new EraserTool();
    return eraserToolRef.current;
  }, []);

  const getMarqueeTool = useCallback((): MarqueeTool => {
    if (!marqueeToolRef.current) marqueeToolRef.current = new MarqueeTool();
    return marqueeToolRef.current;
  }, []);

  const getLassoTool = useCallback((): LassoTool => {
    if (!lassoToolRef.current) lassoToolRef.current = new LassoTool();
    return lassoToolRef.current;
  }, []);

  const getMagicWandTool = useCallback((): MagicWandTool => {
    if (!magicWandToolRef.current) magicWandToolRef.current = new MagicWandTool();
    return magicWandToolRef.current;
  }, []);

  const getQuickSelectTool = useCallback((): QuickSelectTool => {
    if (!quickSelectToolRef.current) quickSelectToolRef.current = new QuickSelectTool();
    return quickSelectToolRef.current;
  }, []);

  const getCloneStamp = useCallback((): CloneStampTool => {
    if (!cloneStampRef.current) cloneStampRef.current = new CloneStampTool();
    return cloneStampRef.current;
  }, []);

  const getHealingBrush = useCallback((): HealingBrush => {
    if (!healingBrushRef.current) healingBrushRef.current = new HealingBrush();
    return healingBrushRef.current;
  }, []);

  const getSpotHealing = useCallback((): SpotHealingBrush => {
    if (!spotHealingRef.current) spotHealingRef.current = new SpotHealingBrush();
    return spotHealingRef.current;
  }, []);

  const getDodgeBurn = useCallback((): DodgeBurnTool => {
    if (!dodgeBurnRef.current) dodgeBurnRef.current = new DodgeBurnTool();
    return dodgeBurnRef.current;
  }, []);

  // Sync brush params into tool instances when they change
  useEffect(() => {
    if (brushToolRef.current) {
      brushToolRef.current.setColor(brushColor[0], brushColor[1], brushColor[2]);
      brushToolRef.current.setSize(brushSize);
      brushToolRef.current.setHardness(brushHardness);
      brushToolRef.current.setOpacity(brushOpacity);
      brushToolRef.current.setFlow(brushFlow);
    }
    if (eraserToolRef.current) {
      eraserToolRef.current.setSize(brushSize);
      eraserToolRef.current.setHardness(brushHardness);
      eraserToolRef.current.setOpacity(brushOpacity);
    }
  }, [brushColor, brushSize, brushHardness, brushOpacity, brushFlow]);

  // Sync lasso options
  useEffect(() => {
    if (lassoToolRef.current) {
      if (lassoVariant != null) lassoToolRef.current.variant = lassoVariant;
      if (lassoFeather != null) lassoToolRef.current.feather = lassoFeather;
      if (lassoAntiAlias != null) lassoToolRef.current.antiAlias = lassoAntiAlias;
    }
  }, [lassoVariant, lassoFeather, lassoAntiAlias]);

  // Sync magic wand options
  useEffect(() => {
    if (magicWandToolRef.current) {
      if (magicWandTolerance != null) magicWandToolRef.current.tolerance = magicWandTolerance;
      if (magicWandContiguous != null) magicWandToolRef.current.contiguous = magicWandContiguous;
    }
  }, [magicWandTolerance, magicWandContiguous]);

  // Sync dodge/burn options
  useEffect(() => {
    if (dodgeBurnRef.current) {
      if (dodgeBurnMode != null) dodgeBurnRef.current.mode = dodgeBurnMode;
      if (dodgeBurnRange != null) dodgeBurnRef.current.range = dodgeBurnRange;
      if (dodgeBurnExposure != null) dodgeBurnRef.current.setExposure(dodgeBurnExposure);
    }
  }, [dodgeBurnMode, dodgeBurnRange, dodgeBurnExposure]);

  // Sync clone/healing aligned
  useEffect(() => {
    if (cloneStampRef.current && cloneAligned != null) cloneStampRef.current.aligned = cloneAligned;
    if (healingBrushRef.current && cloneAligned != null) healingBrushRef.current.aligned = cloneAligned;
  }, [cloneAligned]);

  // Init free transform when tool activates
  useEffect(() => {
    if (activeTool === 'freeTransform') {
      const engine = engineRef.current;
      if (engine) {
        const state = engine.viewport.getState();
        freeTransformRef.current = new FreeTransform(0, 0, state.imageWidth, state.imageHeight);
        const ft = freeTransformRef.current;
        setFreeTransformState({
          x: ft.state.x, y: ft.state.y,
          width: ft.state.width, height: ft.state.height,
          rotation: ft.state.rotation,
          handles: ft.getHandles(),
        });
      }
    } else {
      freeTransformRef.current = null;
      setFreeTransformState(null);
    }
  }, [activeTool, engineRef]);

  // Reset quick select mask when switching away from quick select
  useEffect(() => {
    if (activeTool !== 'quickSelect') {
      quickSelectMaskRef.current = null;
    }
  }, [activeTool]);

  // Reset lasso double-click tracking when switching away
  useEffect(() => {
    if (activeTool !== 'lasso') {
      lassoLastClickRef.current = null;
    }
  }, [activeTool]);

  // Init perspective when tool activates
  useEffect(() => {
    if (activeTool === 'perspective') {
      const engine = engineRef.current;
      if (engine) {
        const state = engine.viewport.getState();
        perspectiveRef.current = new PerspectiveTransform(state.imageWidth, state.imageHeight);
        setPerspectiveCorners(perspectiveRef.current.getCorners());
      }
    } else {
      perspectiveRef.current = null;
      setPerspectiveCorners(null);
    }
  }, [activeTool, engineRef]);

  // Generate range masks when parameters change
  useEffect(() => {
    if (activeTool !== 'lumaRangeMask' && activeTool !== 'chromaRangeMask') return;
    const engine = engineRef.current;
    if (!engine || !engine.imageLoaded) return;

    const debounce = setTimeout(() => {
      const source = engine.readPixels(engine.sourceWidth, engine.sourceHeight);
      if (!source) return;
      const w = engine.sourceWidth;
      const h = engine.sourceHeight;
      const maskData = new Float32Array(w * h);
      const min = rangeMaskMin ?? 0;
      const max = rangeMaskMax ?? 1;
      const smooth = rangeMaskSmoothness ?? 0.1;

      for (let i = 0; i < w * h; i++) {
        const ri = i * 4;
        const r = source[ri] / 255;
        const g = source[ri + 1] / 255;
        const b = source[ri + 2] / 255;

        let val: number;
        if (activeTool === 'lumaRangeMask') {
          val = 0.299 * r + 0.587 * g + 0.114 * b;
        } else {
          // Chroma: max(R,G,B) - min(R,G,B) normalized
          val = Math.max(r, g, b) - Math.min(r, g, b);
        }

        const low = smoothstep(min - smooth, min, val);
        const high = 1 - smoothstep(max, max + smooth, val);
        maskData[i] = low * high;
      }

      engine.setSelectionMaskWithPipeline(maskData, w, h);
    }, 100);

    return () => clearTimeout(debounce);
  }, [activeTool, engineRef, rangeMaskMin, rangeMaskMax, rangeMaskSmoothness]);

  // Toggle viewport pan suppression based on active tool
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const suppressPan = PAINT_TOOLS.has(activeTool) || SELECTION_TOOLS.has(activeTool) || CANVAS_INTERACT_TOOLS.has(activeTool);
    engine.viewport.allowPrimaryPan = !suppressPan;
  }, [activeTool, engineRef]);

  /** Sample a pixel from the engine output texture */
  const samplePixel = useCallback((engine: WebGLEngine, imgX: number, imgY: number): EyedropperColor | null => {
    const outputTex = engine.pipeline.getOutputTexture();
    if (!outputTex) return null;
    const rgba = engine.samplePixelAt(imgX, imgY, outputTex);
    if (!rgba) return null;
    return { r: rgba[0], g: rgba[1], b: rgba[2] };
  }, []);

  /** Get luminance of pixel at position (0-1) */
  const sampleLuma = useCallback((engine: WebGLEngine, imgX: number, imgY: number): number => {
    const c = samplePixel(engine, imgX, imgY);
    if (!c) return 0.5;
    return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
  }, [samplePixel]);

  const onPointerDown = useCallback((e: PointerEvent, imgX: number, imgY: number) => {
    const engine = engineRef.current;
    if (!engine) return;

    // Don't intercept if space is held (let viewport pan)
    if (engine.viewport.isSpaceHeld) return;

    const pressure = e.pressure > 0 ? e.pressure : 0.5;

    if (activeTool === 'brush') {
      const tool = getBrushTool();
      tool.setColor(brushColor[0], brushColor[1], brushColor[2]);
      tool.setSize(brushSize);
      tool.setHardness(brushHardness);
      tool.setOpacity(brushOpacity);
      tool.setFlow(brushFlow);
      engine.clearScratch();
      const dabs = tool.onPointerDown(imgX, imgY, pressure);
      if (dabs.length > 0) {
        engine.paintDabs(dabs, brushColor, brushHardness);
      }
    } else if (activeTool === 'eraser') {
      const tool = getEraserTool();
      tool.setSize(brushSize);
      tool.setHardness(brushHardness);
      tool.setOpacity(brushOpacity);
      engine.clearScratch();
      const dabs = tool.onPointerDown(imgX, imgY, pressure);
      if (dabs.length > 0) {
        engine.paintDabs(dabs, [1, 1, 1], brushHardness);
      }
    } else if (activeTool === 'zoom') {
      // Alt key inverts the current zoom mode
      const wantOut = (zoomMode === 'out') !== e.altKey;
      const factor = wantOut ? 0.667 : 1.5;
      engine.viewport.zoomAt(e.clientX, e.clientY, factor);
    } else if (activeTool === 'marquee') {
      const tool = getMarqueeTool();
      if (marqueeShape) tool.shape = marqueeShape;
      if (marqueeFeather != null) tool.feather = marqueeFeather;
      if (marqueeMode) tool.mode = marqueeMode;
      const constrain = e.shiftKey || (marqueeFixedRatio ?? false);
      const fromCenter = e.altKey;
      tool.startDrag(imgX, imgY, constrain, fromCenter);
    } else if (activeTool === 'lasso') {
      const tool = getLassoTool();
      if (lassoVariant != null) tool.variant = lassoVariant;
      if (lassoFeather != null) tool.feather = lassoFeather;
      // Modifier keys override selection mode: Shift=add, Alt=subtract, Shift+Alt=intersect
      const effectiveLassoMode = (e.shiftKey && e.altKey) ? 'intersect'
        : e.shiftKey ? 'add'
        : e.altKey ? 'subtract'
        : lassoMode ?? 'new';
      lassoModeOverrideRef.current = effectiveLassoMode;
      if (tool.variant === 'polygonal') {
        // Double-click to close polygon and generate mask
        const now = Date.now();
        const lastClick = lassoLastClickRef.current;
        if (lastClick && now - lastClick.time < 400 &&
            Math.abs(imgX - lastClick.x) < 10 && Math.abs(imgY - lastClick.y) < 10) {
          // Double-click: close polygon
          const mask = tool.endDraw(engine.sourceWidth, engine.sourceHeight);
          if (mask) {
            const feathered = applyFeatherToMask(mask.data, mask.width, mask.height, lassoFeather ?? 0);
            const combined = combineSelectionMask(
              { data: feathered, width: mask.width, height: mask.height },
              engine, effectiveLassoMode,
            );
            engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);
          }
          setLassoPoints([]);
          lassoLastClickRef.current = null;
          return;
        }
        lassoLastClickRef.current = { x: imgX, y: imgY, time: now };
        if (!tool.isActive()) {
          tool.startDraw(imgX, imgY);
        }
        tool.addPoint(imgX, imgY);
        setLassoPoints([...tool.getPoints()]);
      } else {
        // Freehand or magnetic
        if (tool.variant === 'magnetic') {
          const pixels = engine.readPixels(engine.sourceWidth, engine.sourceHeight);
          if (pixels) {
            tool.setPixelData(pixels, engine.sourceWidth, engine.sourceHeight);
          }
        }
        tool.startDraw(imgX, imgY);
      }
    } else if (activeTool === 'magicWand') {
      const tool = getMagicWandTool();
      if (magicWandTolerance != null) tool.tolerance = magicWandTolerance;
      if (magicWandContiguous != null) tool.contiguous = magicWandContiguous;
      // Modifier keys override selection mode: Shift=add, Alt=subtract, Shift+Alt=intersect
      const effectiveWandMode = (e.shiftKey && e.altKey) ? 'intersect'
        : e.shiftKey ? 'add'
        : e.altKey ? 'subtract'
        : magicWandMode ?? 'new';
      const sw = engine.sourceWidth;
      const sh = engine.sourceHeight;
      // Use source pixel cache for flood fill — avoids sampling post-adjustment
      // colors which change with active edits/selection, causing compound artifacts
      // (red tint, inaccurate boundaries). Source data is stable and matches the
      // original image content regardless of current adjustments.
      const pixels = engine.readFullPixels();
      if (pixels) {
        const mask = tool.select(pixels, sw, sh, Math.floor(imgX), Math.floor(imgY));
        const feathered = applyFeatherToMask(mask.data, mask.width, mask.height, magicWandFeather ?? 0);
        const combined = combineSelectionMask(
          { data: feathered, width: mask.width, height: mask.height },
          engine, effectiveWandMode,
        );
        engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);
      }
    } else if (activeTool === 'quickSelect') {
      const tool = getQuickSelectTool();
      tool.brushSize = brushSize;
      const mode = quickSelectMode ?? 'new';
      // 'new' mode clears previous selection
      if (mode === 'new') quickSelectMaskRef.current = null;
      const qsw = engine.sourceWidth;
      const qsh = engine.sourceHeight;
      // Use source pixel cache for stable selection (same fix as magic wand)
      const pixels = engine.readFullPixels();
      if (pixels) {
        const mask = tool.applyStroke(
          pixels, qsw, qsh,
          imgX, imgY, (mode === 'new' ? undefined : quickSelectMaskRef.current ?? undefined),
        );
        if (mode === 'subtract') {
          // Subtract the new stroke from existing selection
          const existing = quickSelectMaskRef.current;
          if (existing) {
            const subtracted = new SelectionMask(mask.width, mask.height);
            for (let i = 0; i < existing.data.length; i++) {
              subtracted.data[i] = Math.max(0, existing.data[i] - mask.data[i]);
            }
            quickSelectMaskRef.current = subtracted;
            engine.setSelectionMaskWithPipeline(subtracted.data, subtracted.width, subtracted.height);
          }
        } else {
          quickSelectMaskRef.current = mask;
          engine.setSelectionMaskWithPipeline(mask.data, mask.width, mask.height);
        }
      }
      isDragging.current = true;
    } else if (activeTool === 'cloneStamp') {
      const tool = getCloneStamp();
      tool.setSize(brushSize);
      if (cloneAligned != null) tool.aligned = cloneAligned;
      // Set source: Alt+click, pick mode, or auto on first use with no source
      if (e.altKey || cloneSourcePickMode || !tool.hasSource()) {
        tool.setSource(imgX, imgY);
        setCloneSourcePos({ x: imgX, y: imgY });
        onCloneSourceSet?.();
        return;
      }
      engine.clearScratch();
      const result = tool.onPointerDown(imgX, imgY, pressure);
      if (result && result.dabs.length > 0) {
        engine.paintCloneDabs(result.dabs, result.sourceOffset, brushHardness);
        setCloneCurrentSourcePos({ x: imgX + result.sourceOffset.x, y: imgY + result.sourceOffset.y });
      }
    } else if (activeTool === 'healingBrush') {
      const tool = getHealingBrush();
      tool.setSize(brushSize);
      if (cloneAligned != null) tool.aligned = cloneAligned;
      // Set source: Alt+click, pick mode, or auto on first use with no source
      if (e.altKey || cloneSourcePickMode || !tool.hasSource()) {
        tool.setSource(imgX, imgY);
        setCloneSourcePos({ x: imgX, y: imgY });
        onCloneSourceSet?.();
        return;
      }
      engine.clearScratch();
      const result = tool.onPointerDown(imgX, imgY, pressure);
      if (result && result.dabs.length > 0) {
        engine.paintHealDabs(result.dabs, result.offset, brushHardness);
        setCloneCurrentSourcePos({ x: imgX + result.offset.x, y: imgY + result.offset.y });
      }
    } else if (activeTool === 'spotHealing') {
      const tool = getSpotHealing();
      tool.setSize(brushSize);
      engine.clearScratch();
      const dabs = tool.onPointerDown(imgX, imgY, pressure);
      spotHealingDabsRef.current = dabs;
      if (dabs.length > 0) {
        // Paint visible preview dabs while collecting stroke
        engine.paintDabs(dabs, [0.5, 0.5, 0.5], brushHardness);
      }
    } else if (activeTool === 'dodgeBurn') {
      const tool = getDodgeBurn();
      tool.setSize(brushSize);
      if (dodgeBurnMode != null) tool.mode = dodgeBurnMode;
      if (dodgeBurnRange != null) tool.range = dodgeBurnRange;
      if (dodgeBurnExposure != null) tool.setExposure(dodgeBurnExposure);
      engine.clearScratch();
      const dabs = tool.onPointerDown(imgX, imgY, pressure);
      if (dabs.length > 0) {
        engine.paintDodgeBurnDabs(dabs, tool.mode, tool.range, tool.exposure, brushHardness);
      }
    } else if (activeTool === 'freeTransform') {
      const ft = freeTransformRef.current;
      if (!ft) return;
      // Hit-test handles (10px tolerance)
      const handles = ft.getHandles();
      const hitRadius = 10 / (engine.viewport.getState().zoom || 1);
      let hitHandle: HandlePosition | 'body' = 'body';
      for (const h of handles) {
        const dx = imgX - h.x;
        const dy = imgY - h.y;
        if (dx * dx + dy * dy < hitRadius * hitRadius) {
          hitHandle = h.handle;
          break;
        }
      }
      // Rotation handle: above top-center
      const tc = handles.find((h) => h.handle === 'tc')!;
      const rotDist = Math.sqrt((imgX - tc.x) ** 2 + (imgY - (tc.y - 30 / (engine.viewport.getState().zoom || 1))) ** 2);
      if (rotDist < hitRadius) hitHandle = 'rotate';

      ft.startDrag(hitHandle, imgX, imgY);
    } else if (activeTool === 'perspective') {
      const pt = perspectiveRef.current;
      if (!pt) return;
      const corners = pt.getCorners();
      const hitRadius = 10 / (engine.viewport.getState().zoom || 1);
      for (const key of ['tl', 'tr', 'bl', 'br'] as const) {
        const c = corners[key];
        const dx = imgX - c.x;
        const dy = imgY - c.y;
        if (dx * dx + dy * dy < hitRadius * hitRadius) {
          pt.startDrag(key);
          break;
        }
      }
    } else if (activeTool === 'eyedropper') {
      const color = samplePixel(engine, imgX, imgY);
      if (color) onEyedropperSample?.(color);
      isDragging.current = true;
    } else if (activeTool === 'wbPicker') {
      window.dispatchEvent(new CustomEvent('cms:wb-sample', { detail: { x: Math.round(imgX), y: Math.round(imgY), radius: wbSampleRadius ?? 5 } }));
    } else if (activeTool === 'exposureDrag') {
      exposureStartY.current = e.clientY;
      exposureDelta.current = 0;
      isDragging.current = true;
    } else if (activeTool === 'crop') {
      // Normalize against viewport imageWidth/imageHeight — these reflect the
      // effective output dimensions (including any committed scale/resize ops).
      // The overlay draws crop using vp.imageWidth, so normalization must match.
      const state = engine.viewport.getState();
      const normX = imgX / state.imageWidth;
      const normY = imgY / state.imageHeight;
      cropStart.current = { x: normX, y: normY };
      cropCurrent.current = { x: normX, y: normY, w: 0, h: 0 };
      cropHandle.current = 'create';
      isDragging.current = true;
    } else if (activeTool === 'rotateView') {
      const center = engine.viewport.getCanvasCenter();
      const rect = (e.target as HTMLElement).getBoundingClientRect();
      const dx = e.clientX - rect.left - center.x;
      const dy = e.clientY - rect.top - center.y;
      rotateStartAngle.current = Math.atan2(dy, dx);
      rotateBaseAngle.current = engine.viewport.getRotation();
      isDragging.current = true;
    } else if (activeTool === 'straighten' || activeTool === 'ruler') {
      lineStart.current = { x: imgX, y: imgY };
      lineEnd.current = { x: imgX, y: imgY };
      isDragging.current = true;
    } else if (activeTool === 'patchSampler') {
      window.dispatchEvent(new CustomEvent('cms:patch-sample', { detail: { x: Math.round(imgX), y: Math.round(imgY) } }));
    } else if (activeTool === 'colorPickerMask') {
      // Full color picker mask implementation: generate mask from sampled color
      const pixels = engine.readPixels(engine.sourceWidth, engine.sourceHeight);
      if (pixels) {
        const w = engine.sourceWidth;
        const h = engine.sourceHeight;
        const cx = Math.floor(imgX);
        const cy = Math.floor(imgY);
        if (cx >= 0 && cx < w && cy >= 0 && cy < h) {
          const refIdx = (cy * w + cx) * 4;
          const refR = pixels[refIdx];
          const refG = pixels[refIdx + 1];
          const refB = pixels[refIdx + 2];
          const tol = colorPickerTolerance ?? 32;
          const feather = Math.max(1, tol * 0.2);
          const maskData = new Float32Array(w * h);

          for (let i = 0; i < w * h; i++) {
            const ri = i * 4;
            const dr = pixels[ri] - refR;
            const dg = pixels[ri + 1] - refG;
            const db = pixels[ri + 2] - refB;
            const dist = Math.sqrt(dr * dr + dg * dg + db * db);
            maskData[i] = 1 - smoothstep(tol - feather, tol, dist);
          }

          // Shift+click: add to existing mask (max blend)
          if (e.shiftKey) {
            const existingPixels = engine.readPixels(w, h);
            if (existingPixels) {
              for (let i = 0; i < w * h; i++) {
                maskData[i] = Math.max(maskData[i], existingPixels[i * 4] / 255);
              }
            }
          }

          engine.setSelectionMaskWithPipeline(maskData, w, h);
        }
      }
      window.dispatchEvent(new CustomEvent('cms:color-picker-mask', { detail: { x: Math.round(imgX), y: Math.round(imgY) } }));
    } else if (activeTool === 'gradientMask') {
      gradientStartRef.current = { x: imgX, y: imgY };
      isDragging.current = true;
      setGradientPreview({ start: { x: imgX, y: imgY }, end: { x: imgX, y: imgY }, type: gradientType ?? 'linear' });
    } else if (activeTool === 'lumaRangeMask' || activeTool === 'chromaRangeMask') {
      // Click to sample: set range center from clicked pixel
      const c = samplePixel(engine, imgX, imgY);
      if (c) {
        let val: number;
        if (activeTool === 'lumaRangeMask') {
          val = (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
        } else {
          const r01 = c.r / 255, g01 = c.g / 255, b01 = c.b / 255;
          val = Math.max(r01, g01, b01) - Math.min(r01, g01, b01);
        }
        onRangeMaskSample?.(val);
      }
    } else if (activeTool === 'levelsTool') {
      const luma = sampleLuma(engine, imgX, imgY);
      let zone: string;
      if (luma < 0.33) zone = 'Black Point';
      else if (luma < 0.66) zone = 'Midtone';
      else zone = 'White Point';
      setColorToolZone(zone);
      colorToolStartRef.current = { x: imgX, y: imgY, luma };
      isDragging.current = true;
    } else if (activeTool === 'curvesTool') {
      const luma = sampleLuma(engine, imgX, imgY);
      setColorToolZone(`Point at ${Math.round(luma * 255)}`);
      colorToolStartRef.current = { x: imgX, y: imgY, luma };
      isDragging.current = true;
    } else if (activeTool === 'hslTool') {
      const c = samplePixel(engine, imgX, imgY);
      if (c) {
        const hue = rgbToHue(c.r, c.g, c.b);
        setColorToolZone(hueToLabel(hue));
        colorToolStartRef.current = { x: imgX, y: imgY, luma: hue / 360 };
      }
      isDragging.current = true;
    } else if (activeTool === 'colorGrading') {
      const luma = sampleLuma(engine, imgX, imgY);
      let zone: string;
      if (luma < 0.33) zone = 'Shadows';
      else if (luma < 0.66) zone = 'Midtones';
      else zone = 'Highlights';
      setColorToolZone(zone);
      colorToolStartRef.current = { x: imgX, y: imgY, luma };
      isDragging.current = true;
    }
    // move: handled by ViewportController directly
    // softProof, gamutWarning, commitRecipe: no pointer dispatch
  }, [activeTool, engineRef, brushColor, brushSize, brushHardness, brushOpacity, brushFlow,
    getBrushTool, getEraserTool, getMarqueeTool, getLassoTool, getMagicWandTool, getQuickSelectTool,
    getCloneStamp, getHealingBrush, getSpotHealing, getDodgeBurn,
    samplePixel, sampleLuma, onEyedropperSample,
    marqueeShape, marqueeFeather, marqueeFixedRatio, marqueeMode,
    lassoVariant, lassoFeather, magicWandTolerance, magicWandContiguous,
    cloneAligned, cloneSourcePickMode, onCloneSourceSet,
    dodgeBurnMode, dodgeBurnRange, dodgeBurnExposure, quickSelectMode,
    colorPickerTolerance, lassoMode, magicWandFeather, magicWandMode, wbSampleRadius, onRangeMaskSample,
    zoomMode,
  ]);

  const onPointerMove = useCallback((e: PointerEvent, imgX: number, imgY: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.viewport.isSpaceHeld) return;

    const pressure = e.pressure > 0 ? e.pressure : 0.5;

    if (activeTool === 'brush') {
      const tool = getBrushTool();
      if (tool.isActive()) {
        const dabs = tool.onPointerMove(imgX, imgY, pressure);
        if (dabs.length > 0) {
          engine.paintDabs(dabs, brushColor, brushHardness);
        }
      }
    } else if (activeTool === 'eraser') {
      const tool = getEraserTool();
      if (tool.isActive()) {
        const dabs = tool.onPointerMove(imgX, imgY, pressure);
        if (dabs.length > 0) {
          engine.paintDabs(dabs, [1, 1, 1], brushHardness);
        }
      }
    } else if (activeTool === 'gradientMask' && isDragging.current && gradientStartRef.current) {
      // Track endpoint during drag — mask is generated on pointerUp to avoid
      // intermediate small-radius masks that revert active adjustments.
      gradientEndRef.current = { x: imgX, y: imgY };
      setGradientPreview({ start: gradientStartRef.current, end: { x: imgX, y: imgY }, type: gradientType ?? 'linear' });
    } else if (activeTool === 'marquee') {
      const tool = getMarqueeTool();
      if (tool.isActive()) {
        tool.updateDrag(imgX, imgY, e.shiftKey, e.altKey);
        marqueeRect.current = tool.getPreviewRect();
      }
    } else if (activeTool === 'lasso') {
      const tool = getLassoTool();
      if (tool.isActive()) {
        if (tool.variant === 'freehand' || tool.variant === 'magnetic') {
          tool.trackPoint(imgX, imgY);
          setLassoPoints([...tool.getPoints()]);
        } else if (tool.variant === 'polygonal') {
          // Show preview line from last added point to current cursor
          const pts = tool.getPoints();
          if (pts.length > 0) {
            setLassoPoints([...pts, { x: imgX, y: imgY }]);
          }
        }
      }
    } else if (activeTool === 'quickSelect' && isDragging.current) {
      const tool = getQuickSelectTool();
      tool.brushSize = brushSize;
      const pixels = engine.readPixels(engine.sourceWidth, engine.sourceHeight);
      if (pixels) {
        const mask = tool.applyStroke(
          pixels, engine.sourceWidth, engine.sourceHeight,
          imgX, imgY, quickSelectMaskRef.current ?? undefined,
        );
        quickSelectMaskRef.current = mask;
        engine.setSelectionMaskWithPipeline(mask.data, mask.width, mask.height);
      }
    } else if (activeTool === 'cloneStamp') {
      const tool = getCloneStamp();
      if (tool.isActive()) {
        const result = tool.onPointerMove(imgX, imgY, pressure);
        if (result.dabs.length > 0) {
          engine.paintCloneDabs(result.dabs, result.sourceOffset, brushHardness);
          setCloneCurrentSourcePos({ x: imgX + result.sourceOffset.x, y: imgY + result.sourceOffset.y });
        }
      }
    } else if (activeTool === 'healingBrush') {
      const tool = getHealingBrush();
      if (tool.isActive()) {
        const result = tool.onPointerMove(imgX, imgY, pressure);
        if (result.dabs.length > 0) {
          engine.paintHealDabs(result.dabs, result.offset, brushHardness);
          setCloneCurrentSourcePos({ x: imgX + result.offset.x, y: imgY + result.offset.y });
        }
      }
    } else if (activeTool === 'spotHealing') {
      const tool = getSpotHealing();
      if (tool.isActive()) {
        const dabs = tool.onPointerMove(imgX, imgY, pressure);
        spotHealingDabsRef.current.push(...dabs);
        if (dabs.length > 0) {
          // Preview dabs while painting
          engine.paintDabs(dabs, [0.5, 0.5, 0.5], brushHardness);
        }
      }
    } else if (activeTool === 'dodgeBurn') {
      const tool = getDodgeBurn();
      if (tool.isActive()) {
        const dabs = tool.onPointerMove(imgX, imgY, pressure);
        if (dabs.length > 0) {
          engine.paintDodgeBurnDabs(dabs, tool.mode, tool.range, tool.exposure, brushHardness);
        }
      }
    } else if (activeTool === 'freeTransform') {
      const ft = freeTransformRef.current;
      if (ft?.isActive()) {
        ft.updateDrag(imgX, imgY, e.shiftKey);
        setFreeTransformState({
          x: ft.state.x, y: ft.state.y,
          width: ft.state.width, height: ft.state.height,
          rotation: ft.state.rotation,
          handles: ft.getHandles(),
        });
      }
    } else if (activeTool === 'perspective') {
      const pt = perspectiveRef.current;
      if (pt?.isActive()) {
        pt.updateDrag(imgX, imgY);
        setPerspectiveCorners({ ...pt.getCorners() });
      }
    } else if (activeTool === 'eyedropper') {
      const color = samplePixel(engine, imgX, imgY);
      if (color) onEyedropperSample?.(color);
    } else if (activeTool === 'exposureDrag' && isDragging.current) {
      const deltaEV = -(e.clientY - exposureStartY.current) / 150;
      exposureDelta.current = deltaEV;
      onExposureChange?.(deltaEV);
    } else if (activeTool === 'crop' && isDragging.current && cropStart.current) {
      // Normalize against viewport dimensions (same as pointerDown) — must match
      // the overlay's toScreen which uses vp.imageWidth/imageHeight.
      const state = engine.viewport.getState();
      const normX = Math.max(0, Math.min(1, imgX / state.imageWidth));
      const normY = Math.max(0, Math.min(1, imgY / state.imageHeight));
      const x = Math.min(cropStart.current.x, normX);
      const y = Math.min(cropStart.current.y, normY);
      const w = Math.abs(normX - cropStart.current.x);
      const h = Math.abs(normY - cropStart.current.y);
      cropCurrent.current = { x, y, w, h };
      onCropChange?.({ x, y, w, h });
    } else if (activeTool === 'rotateView' && isDragging.current) {
      const center = engine.viewport.getCanvasCenter();
      const rect = (e.target as HTMLElement).getBoundingClientRect();
      const dx = e.clientX - rect.left - center.x;
      const dy = e.clientY - rect.top - center.y;
      const currentAngle = Math.atan2(dy, dx);
      const delta = currentAngle - rotateStartAngle.current;
      engine.viewport.setRotation(rotateBaseAngle.current + delta);
    } else if ((activeTool === 'straighten' || activeTool === 'ruler') && isDragging.current) {
      lineEnd.current = { x: imgX, y: imgY };
    } else if (activeTool === 'levelsTool' && isDragging.current && colorToolStartRef.current) {
      const dx = imgX - colorToolStartRef.current.x;
      const scale = 0.5; // mapping scale
      const luma = colorToolStartRef.current.luma;
      if (luma < 0.33) {
        onOpChange?.('levels', { blackPoint: Math.max(0, Math.min(255, 0 + dx * scale)) });
      } else if (luma < 0.66) {
        onOpChange?.('levels', { midtone: Math.max(0.1, Math.min(10, 1 + dx * 0.01)) });
      } else {
        onOpChange?.('levels', { whitePoint: Math.max(0, Math.min(255, 255 + dx * scale)) });
      }
    } else if (activeTool === 'curvesTool' && isDragging.current && colorToolStartRef.current) {
      const dy = -(imgY - colorToolStartRef.current.y) / 200;
      const inputVal = colorToolStartRef.current.luma;
      const outputVal = Math.max(0, Math.min(1, inputVal + dy));
      // Map channel to the param key uploadCurvesLuts expects
      const ch = curvesChannel ?? 'rgb';
      const pointsKey = ch === 'rgb' ? 'points' : `${ch}_points`;
      // Get existing points from current op, add/update the new point
      const curveParams = getOpParams?.('curves');
      const existingPts = Array.isArray(curveParams?.[pointsKey])
        ? [...curveParams![pointsKey] as Array<{ x: number; y: number }>]
        : [{ x: 0, y: 0 }, { x: 1, y: 1 }]; // default identity curve
      // Replace or insert point at this input value (snap to nearest existing)
      const snapIdx = existingPts.findIndex((p: { x: number }) => Math.abs(p.x - inputVal) < 0.02);
      if (snapIdx >= 0) {
        existingPts[snapIdx] = { x: inputVal, y: outputVal };
      } else {
        existingPts.push({ x: inputVal, y: outputVal });
        existingPts.sort((a: { x: number }, b: { x: number }) => a.x - b.x);
      }
      onOpChange?.('curves', { [pointsKey]: existingPts });
    } else if (activeTool === 'hslTool' && isDragging.current && colorToolStartRef.current) {
      const dx = imgX - colorToolStartRef.current.x;
      const dy = -(imgY - colorToolStartRef.current.y);
      // Map sampled hue (0-360) to nearest HSL channel name
      const hue = hslTargetHue ?? 0;
      const HSL_CHANNELS = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'] as const;
      const hueAnchors = [0, 30, 60, 120, 180, 240, 280, 320]; // approximate hue centers
      let closest = 0;
      let minDist = 360;
      for (let i = 0; i < hueAnchors.length; i++) {
        const dist = Math.min(Math.abs(hue - hueAnchors[i]), 360 - Math.abs(hue - hueAnchors[i]));
        if (dist < minDist) { minDist = dist; closest = i; }
      }
      const channelName = HSL_CHANNELS[closest];
      // Horizontal → hue shift (±180°), Vertical → saturation shift (±100)
      onOpChange?.('hsl', {
        [channelName]: { hue: dx * 0.5, saturation: dy * 0.5, lightness: 0 },
      });
    } else if (activeTool === 'colorGrading' && isDragging.current && colorToolStartRef.current) {
      const dx = (imgX - colorToolStartRef.current.x) * 0.5;
      const dy = -(imgY - colorToolStartRef.current.y) * 0.5;
      const luma = colorToolStartRef.current.luma;
      const zone = luma < 0.33 ? 'lift' : luma < 0.66 ? 'gamma' : 'gain';
      // dx maps to red↔cyan (r-shift), dy maps to green↔magenta (g-shift)
      onOpChange?.('color_grading', {
        [zone]: { r: dx, g: dy, b: -dx },
      });
    }
  }, [activeTool, engineRef, brushColor, brushHardness, brushSize,
    getBrushTool, getEraserTool, getMarqueeTool, getLassoTool, getQuickSelectTool,
    getCloneStamp, getHealingBrush, getSpotHealing, getDodgeBurn,
    samplePixel, onEyedropperSample, onExposureChange, onCropChange, onOpChange, getOpParams,
    curvesChannel, hslTargetHue, gradientType,
  ]);

  const onPointerUp = useCallback((e: PointerEvent) => {
    const engine = engineRef.current;
    if (!engine) return;

    if (activeTool === 'brush') {
      const tool = getBrushTool();
      if (tool.isActive()) {
        tool.onPointerUp();
        if (maskMode && onMaskStroke) {
          const points = tool.getCollectedPoints();
          const { zoom, imageWidth } = engine.viewport.getState();
          const radiusN = brushRadiusToNormalized(brushSize / 2, zoom, imageWidth);
          onMaskStroke({
            tool: 'brush',
            color: 1.0,
            hardness: brushHardness,
            size: brushSize,
            opacity: brushOpacity,
            flow: brushFlow,
            radius_n: radiusN,
            spacing_n: defaultSpacingN(radiusN),
            points,
          });
          engine.clearScratch();
        } else {
          engine.composeScratch(BLEND_MODE_INT[blendMode]);
        }
      }
    } else if (activeTool === 'eraser') {
      const tool = getEraserTool();
      if (tool.isActive()) {
        tool.onPointerUp();
        if (maskMode && onMaskStroke) {
          const points = tool.getCollectedPoints();
          const { zoom, imageWidth } = engine.viewport.getState();
          const radiusN = brushRadiusToNormalized(brushSize / 2, zoom, imageWidth);
          onMaskStroke({
            tool: 'eraser',
            color: 0.0,
            hardness: brushHardness,
            size: brushSize,
            opacity: 1.0,
            flow: 1.0,
            radius_n: radiusN,
            spacing_n: defaultSpacingN(radiusN),
            points,
          });
          engine.clearScratch();
        } else {
          engine.composeScratch(0);
        }
      }
    } else if (activeTool === 'gradientMask' && isDragging.current) {
      isDragging.current = false;
      const start = gradientStartRef.current;
      const end = gradientEndRef.current;
      gradientStartRef.current = null;
      gradientEndRef.current = null;
      setGradientPreview(null);

      // Generate mask on pointerUp with the finalized gradient shape
      if (start && end) {
        const w = engine.sourceWidth;
        const h = engine.sourceHeight;
        const dragDist = Math.sqrt((end.x - start.x) ** 2 + (end.y - start.y) ** 2);
        if (dragDist >= 5) {
          const maskData = new Float32Array(w * h);
          const gType = gradientType ?? 'linear';

          if (gType === 'radial') {
            for (let py = 0; py < h; py++) {
              for (let px = 0; px < w; px++) {
                const dist = Math.sqrt((px - start.x) ** 2 + (py - start.y) ** 2);
                maskData[py * w + px] = Math.max(0, Math.min(1, 1 - dist / dragDist));
              }
            }
          } else {
            const dir = gradientDirection ?? 'angular';
            let dx: number, dy: number, ox: number, oy: number, len2: number;

            if (dir === 'horizontal') {
              // Left-to-right gradient using only the X span of the drag
              dx = end.x - start.x;
              dy = 0;
              ox = Math.min(start.x, end.x);
              oy = 0;
              len2 = dx * dx || 1;
            } else if (dir === 'vertical') {
              // Top-to-bottom gradient using only the Y span of the drag
              dx = 0;
              dy = end.y - start.y;
              ox = 0;
              oy = Math.min(start.y, end.y);
              len2 = dy * dy || 1;
            } else {
              // Angular: freeform drag direction (original behavior)
              dx = end.x - start.x;
              dy = end.y - start.y;
              ox = start.x;
              oy = start.y;
              len2 = dx * dx + dy * dy;
            }

            for (let py = 0; py < h; py++) {
              for (let px = 0; px < w; px++) {
                const t = ((px - ox) * dx + (py - oy) * dy) / len2;
                maskData[py * w + px] = Math.max(0, Math.min(1, t));
              }
            }
          }
          engine.setSelectionMaskWithPipeline(maskData, w, h);
        }
      }
    } else if (activeTool === 'marquee') {
      const tool = getMarqueeTool();
      if (tool.isActive()) {
        const mask = tool.endDrag(engine.sourceWidth, engine.sourceHeight);
        if (mask) {
          const mode = marqueeMode ?? 'new';
          if (mode !== 'new' && currentSelectionRef.current) {
            currentSelectionRef.current.compose(mask, mode);
            engine.setSelectionMaskWithPipeline(currentSelectionRef.current.data, currentSelectionRef.current.width, currentSelectionRef.current.height);
          } else {
            currentSelectionRef.current = mask;
            engine.setSelectionMaskWithPipeline(mask.data, mask.width, mask.height);
          }
        }
        marqueeRect.current = null;
      }
    } else if (activeTool === 'lasso') {
      const tool = getLassoTool();
      if (tool.isActive()) {
        if (tool.variant === 'freehand' || tool.variant === 'magnetic') {
          const mask = tool.endDraw(engine.sourceWidth, engine.sourceHeight);
          if (mask) {
            const feathered = applyFeatherToMask(mask.data, mask.width, mask.height, lassoFeather ?? 0);
            const combined = combineSelectionMask(
              { data: feathered, width: mask.width, height: mask.height },
              engine, lassoModeOverrideRef.current,
            );
            engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);
          }
          setLassoPoints([]);
        }
        // Polygonal: don't end on single click — wait for double-click
      }
    } else if (activeTool === 'quickSelect') {
      isDragging.current = false;
    } else if (activeTool === 'cloneStamp') {
      const tool = getCloneStamp();
      if (tool.isActive()) {
        tool.onPointerUp();
        // Clone stamp writes directly to source (no scratch layer), so just
        // end the stroke — no composeScratch needed.
        engine.clearScratch(); // resets cloneStrokeActive for next stroke
        engine.render();
        setCloneCurrentSourcePos(null);
      }
    } else if (activeTool === 'healingBrush') {
      const tool = getHealingBrush();
      if (tool.isActive()) {
        tool.onPointerUp();
        // Use Poisson blend for seamless healing
        engine.composeScratchWithPoissonBlend(8);
        setCloneCurrentSourcePos(null);
      }
    } else if (activeTool === 'spotHealing') {
      const tool = getSpotHealing();
      if (tool.isActive()) {
        tool.onPointerUp();
        // Read pixels and compute best-match source positions for each dab
        const allDabs = spotHealingDabsRef.current;
        if (allDabs.length > 0) {
          const pixels = engine.readFullPixels();
          if (pixels) {
            const w = engine.sourceWidth;
            const h = engine.sourceHeight;
            const healingData = tool.computeHealing(allDabs, pixels, w, h);
            // Clear preview dabs and repaint with actual clone source data
            engine.clearScratch();
            for (const { dab, sampleX, sampleY } of healingData) {
              const sourceOffset = { x: sampleX - dab.x, y: sampleY - dab.y };
              engine.paintHealDabs([dab], sourceOffset, brushHardness);
            }
            // Poisson blend for seamless result
            engine.composeScratchWithPoissonBlend(8);
          } else {
            // Fallback: simple compose if pixel read fails
            engine.composeScratch(0);
          }
        } else {
          engine.composeScratch(0);
        }
        spotHealingDabsRef.current = [];
      }
    } else if (activeTool === 'dodgeBurn') {
      const tool = getDodgeBurn();
      if (tool.isActive()) {
        tool.onPointerUp();
        // Soft light blend for dodge/burn
        engine.composeScratch(BLEND_MODE_INT.softLight);
      }
    } else if (activeTool === 'freeTransform') {
      const ft = freeTransformRef.current;
      if (ft?.isActive()) {
        ft.endDrag();
        setFreeTransformState({
          x: ft.state.x, y: ft.state.y,
          width: ft.state.width, height: ft.state.height,
          rotation: ft.state.rotation,
          handles: ft.getHandles(),
        });
        // Commit transform to edit graph
        const s = ft.state;
        const state = engine.viewport.getState();
        onOpChange?.('free_transform', {
          x: s.x / state.imageWidth,
          y: s.y / state.imageHeight,
          scaleX: s.width / state.imageWidth,
          scaleY: s.height / state.imageHeight,
          rotation: s.rotation,
        });
      }
    } else if (activeTool === 'perspective') {
      const pt = perspectiveRef.current;
      if (pt?.isActive()) {
        pt.endDrag();
        // Compute and apply homography
        const state = engine.viewport.getState();
        const homography = pt.getHomography(state.imageWidth, state.imageHeight);
        onOpChange?.('perspective', { homography });
        setPerspectiveCorners({ ...pt.getCorners() });
      }
    } else if (activeTool === 'eyedropper') {
      isDragging.current = false;
    } else if (activeTool === 'exposureDrag' && isDragging.current) {
      onExposureCommit?.(exposureDelta.current);
      isDragging.current = false;
      exposureDelta.current = 0;
    } else if (activeTool === 'crop' && isDragging.current) {
      isDragging.current = false;
      cropHandle.current = null;
      // Finalize preview rect — user clicks Apply to commit
      if (cropCurrent.current && (cropCurrent.current.w < 0.01 || cropCurrent.current.h < 0.01)) {
        cropCurrent.current = null;
        onCropChange?.(null as unknown as CropRect);
      }
    } else if (activeTool === 'rotateView' && isDragging.current) {
      const current = engine.viewport.getRotation();
      const snap15 = Math.round(current / (Math.PI / 12)) * (Math.PI / 12);
      const diff = Math.abs(current - snap15);
      if (diff < (2 * Math.PI) / 180) {
        engine.viewport.setRotation(snap15);
      }
      isDragging.current = false;
    } else if (activeTool === 'straighten' && isDragging.current && lineStart.current && lineEnd.current) {
      const dx = lineEnd.current.x - lineStart.current.x;
      const dy = lineEnd.current.y - lineStart.current.y;
      const angle = Math.atan2(dy, dx) * (180 / Math.PI);
      const distance = Math.sqrt(dx * dx + dy * dy);
      onStraightenResult?.({
        x1: lineStart.current.x, y1: lineStart.current.y,
        x2: lineEnd.current.x, y2: lineEnd.current.y,
        angle, distance,
      });
      isDragging.current = false;
      lineStart.current = null;
      lineEnd.current = null;
    } else if (activeTool === 'ruler' && isDragging.current && lineStart.current && lineEnd.current) {
      const dx = lineEnd.current.x - lineStart.current.x;
      const dy = lineEnd.current.y - lineStart.current.y;
      const angle = Math.atan2(dy, dx) * (180 / Math.PI);
      const distance = Math.sqrt(dx * dx + dy * dy);
      onRulerResult?.({
        x1: lineStart.current.x, y1: lineStart.current.y,
        x2: lineEnd.current.x, y2: lineEnd.current.y,
        angle, distance,
      });
      isDragging.current = false;
    } else if (
      (activeTool === 'levelsTool' || activeTool === 'curvesTool' ||
       activeTool === 'hslTool' || activeTool === 'colorGrading') && isDragging.current
    ) {
      isDragging.current = false;
      colorToolStartRef.current = null;
      setColorToolZone(null);
    }
  }, [activeTool, engineRef, blendMode, maskMode, onMaskStroke, brushHardness, brushSize, brushOpacity, brushFlow,
    getBrushTool, getEraserTool, getMarqueeTool, getLassoTool, getQuickSelectTool,
    getCloneStamp, getHealingBrush, getSpotHealing, getDodgeBurn,
    onExposureCommit, onStraightenResult, onRulerResult, onOpChange,
    lassoFeather, lassoMode, gradientType, gradientDirection,
  ]);

  // Handle double-click for polygonal lasso close
  useEffect(() => {
    if (activeTool !== 'lasso') return;
    const handler = () => {
      const tool = lassoToolRef.current;
      const engine = engineRef.current;
      if (!tool || !engine || !tool.isActive()) return;
      if (tool.variant !== 'polygonal') return;
      const mask = tool.endDraw(engine.sourceWidth, engine.sourceHeight);
      if (mask) {
        const feathered = applyFeatherToMask(mask.data, mask.width, mask.height, lassoFeather ?? 0);
        const combined = combineSelectionMask(
          { data: feathered, width: mask.width, height: mask.height },
          engine, lassoModeOverrideRef.current,
        );
        engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);
      }
      setLassoPoints([]);
    };
    window.addEventListener('dblclick', handler);
    return () => window.removeEventListener('dblclick', handler);
  }, [activeTool, engineRef, lassoFeather, lassoMode]);

  const isPaintTool = PAINT_TOOLS.has(activeTool);
  const zoomLevel = engineRef.current?.viewport.getState().zoom ?? 1;
  const brushCursorSize = isPaintTool ? brushSize * zoomLevel : 0;
  const showBrushCursor = isPaintTool;

  // Build line preview from refs (straighten/ruler)
  const linePreview = (activeTool === 'straighten' || activeTool === 'ruler')
    && lineStart.current && lineEnd.current
    ? { x1: lineStart.current.x, y1: lineStart.current.y, x2: lineEnd.current.x, y2: lineEnd.current.y }
    : null;

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    brushCursorSize,
    showBrushCursor,
    marqueePreviewRect: marqueeRect.current,
    linePreview,
    lassoPoints,
    cloneSourcePos,
    cloneCurrentSourcePos,
    freeTransformState,
    perspectiveCorners,
    colorToolZone,
    gradientPreview,
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function rgbToHue(r: number, g: number, b: number): number {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return h;
}

function hueToLabel(hue: number): string {
  const labels = ['Red', 'Orange', 'Yellow', 'Green', 'Cyan', 'Blue', 'Purple', 'Magenta'];
  const idx = Math.round((hue / 360) * 8) % 8;
  return labels[idx];
}

/** Combine a new selection mask with existing mask based on selection mode */
export function combineSelectionMask(
  newMask: { data: Float32Array; width: number; height: number },
  engine: WebGLEngine,
  mode: 'new' | 'add' | 'subtract' | 'intersect',
): Float32Array {
  if (mode === 'new') return newMask.data;

  // Read existing mask from stored CPU-side copy
  const existing = engine.selectionMaskData;
  if (!existing || existing.length !== newMask.data.length) return newMask.data;

  const result = new Float32Array(newMask.width * newMask.height);
  for (let i = 0; i < result.length; i++) {
    const oldVal = existing[i];
    const newVal = newMask.data[i];
    switch (mode) {
      case 'add': result[i] = Math.max(oldVal, newVal); break;
      case 'subtract': result[i] = Math.max(0, oldVal - newVal); break;
      case 'intersect': result[i] = Math.min(oldVal, newVal); break;
    }
  }
  return result;
}

/** Apply feather (Gaussian blur) to a selection mask */
function applyFeatherToMask(data: Float32Array, width: number, height: number, feather: number): Float32Array {
  if (feather <= 0) return data;

  // Simple box blur approximation (3 passes ≈ Gaussian)
  const radius = Math.ceil(feather);
  let src = new Float32Array(data);
  let dst = new Float32Array(width * height);

  for (let pass = 0; pass < 3; pass++) {
    // Horizontal pass
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        let count = 0;
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          if (nx >= 0 && nx < width) {
            sum += src[y * width + nx];
            count++;
          }
        }
        dst[y * width + x] = sum / count;
      }
    }
    // Vertical pass
    const tmp = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        let count = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          const ny = y + dy;
          if (ny >= 0 && ny < height) {
            sum += dst[ny * width + x];
            count++;
          }
        }
        tmp[y * width + x] = sum / count;
      }
    }
    src = tmp;
  }
  return src;
}
