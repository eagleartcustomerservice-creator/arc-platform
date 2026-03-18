'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { api, configureApi, request } from '@arc/shared/lib/api-client';
import type {
  CmsSession,
  CmsEditGraph,
  CmsEditGraphV2,
  CmsEditGraphOp,
  CmsEditOpName,
  CmsRender,
  CmsManifest,
  CmsAnyGraph,
} from '@arc/shared/lib/types';
import { isCmsEditGraphV2 } from '@arc/shared/lib/types';
import { useRouter } from 'next/navigation';
import { useStudioMode } from './StudioModeContext';
import { StudioToolbar, type ParityStatus } from './StudioToolbar';
import { StudioTabs } from './StudioTabs';
import { CanvasArea } from './CanvasArea';
import { ZoomBar } from './ZoomBar';
import { CapturePanel } from './CapturePanel';
import { EditSidebar } from './EditSidebar';
import { PhotomergePanel } from './PhotomergePanel';
import { ExportStatusPanel } from './ExportStatusPanel';
import { ScopesDock } from './ScopesDock';
import { HistoryPanel } from './HistoryPanel';
import { ShortcutOverlay } from './ShortcutOverlay';
import { ToolPalette, type ToolId, isImplementedTool, isBackendSafeTool } from './ToolPalette';
import { ToolOptionsBar } from './ToolOptionsBar';
import { LayerPanel } from './LayerPanel';
import { ProofEnginePanel } from './ProofEnginePanel';
import { WebGLEngine } from '../../lib/webgl/WebGLEngine';
import type { HistogramData } from '../../lib/webgl/HistogramComputer';
import { PixelInspector } from '../../lib/color/PixelInspector';
import { useToolDispatch, combineSelectionMask, type EyedropperColor, type CropRect, type LineResult } from './useToolDispatch';
import { detectSubject, detectBackground, detectForeground, detectSky } from '../../lib/selection/SubjectDetector';
import { postprocessMask } from '../../lib/selection/onnxSegmenter';
import { selectColor } from '../../lib/selection/SelectColorTool';
import { SelectMenu } from './SelectMenu';
import { SelectColorDialog } from './SelectColorDialog';
import type { OverlayDrawFn, ScaleTransform } from './CanvasArea';
import type { BlendMode } from '../../lib/paint/BrushPresets';
import type { LayerMaskStroke } from '../../lib/layers/LayerStack';
import type { HistoryEntry } from '../../lib/history/HistoryManager';
import { HistoryManager } from '../../lib/history/HistoryManager';
import { ShortcutManager } from '../../lib/shortcuts/ShortcutManager';
import { DEFAULT_BINDINGS } from '../../lib/shortcuts/defaultBindings';
import { LayerStack, type AdjustmentPreset } from '../../lib/layers/LayerStack';
import { GuideManager } from '../../lib/guides/GuideManager';
import { SoftProofEngine } from '../../lib/color/SoftProofEngine';
import { decodeTiff, type ProfileHint } from '../../lib/decodeTiff';
import {
  inferWorkingSpaceFromImageBuffer,
  inferWorkingSpaceFromProfileName,
  type ReproductionWorkingSpace,
} from '../../lib/color/sourceWorkingSpace';
import { putImage, getImage } from '../../lib/persistence/studioIndexedDb';
import { LutBakeManager, HSL_DRAFT_SIZE, HSL_FINAL_SIZE } from '../../lib/lut/LutBakeManager';
import {
  computeLayerLutStatuses,
  isCommitBlocked,
  markOpStale,
  markOpBaking,
  markOpFresh,
  type OpStatus,
  type LayerStatus,
  type LutBakeStatus,
} from '../../lib/lut/computeLayerLutStatuses';
import {
  saveUiState,
  loadUiState,
  saveDemoGraph,
  loadDemoGraph,
  type StudioUiState,
} from '../../lib/persistence/studioSessionStorage';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

export type StudioMode = 'capture' | 'edit';

/* ── LUT Status Model (delegated to LutBakeManager) ────── */

export type LutStatus = LutBakeStatus;
export type OpLutState = OpStatus;
export type LayerLutState = LayerStatus;

/** Ops that require a baked LUT for commit */
const LUT_DEPENDENT_OPS = new Set(['curves_v2', 'hsl']);

/** Ops currently parity-safe for backend render/proof/export (non-demo guardrail). */
const BACKEND_SAFE_GRAPH_OPS = new Set<CmsEditOpName>([
  'white_balance',
  'exposure',
  'curves',
  'curves_v1',
  'curves_v2',
  'levels',
  'hsl',
  'saturation',
  'contrast',
  'clarity',
  'crop',
  'rotate',
  'sharpen',
  'reproduction',
]);

const BACKEND_UNSAFE_LAYER_PRESETS = new Set<AdjustmentPreset>([
  'vibrance',
  'color_grading',
  'split_toning',
  'vignette',
  'grain',
]);

function isBackendSafeGraphOp(op: string): op is CmsEditOpName {
  return BACKEND_SAFE_GRAPH_OPS.has(op as CmsEditOpName);
}

function sanitizeGraphForBackendParity(
  graph: CmsEditGraph | CmsEditGraphV2,
): CmsEditGraph | CmsEditGraphV2 {
  if (isCmsEditGraphV2(graph)) {
    return {
      ...graph,
      base_ops: graph.base_ops.filter((op) => isBackendSafeGraphOp(op.op)),
      layers: graph.layers.map((layer) => ({
        ...layer,
        ops: layer.ops.filter((op) => isBackendSafeGraphOp(op.op)),
      })),
    };
  }

  return {
    ...graph,
    ops: graph.ops.filter((op) => isBackendSafeGraphOp(op.op)),
  };
}

/** Canonical JSON stringify — deterministic key ordering, handles nested objects/arrays */
function canonicalStringify(obj: unknown): string {
  if (obj === null || obj === undefined) return 'null';
  if (typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) return '[' + obj.map(canonicalStringify).join(',') + ']';
  const keys = Object.keys(obj as Record<string, unknown>).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalStringify((obj as Record<string, unknown>)[k])).join(',') + '}';
}

/** FNV-1a 32-bit hash → 8-char hex string */
function fnv1a32Hex(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Hash curves points with schema prefix for domain separation */
function hashCurvesPoints(points: unknown): string {
  return fnv1a32Hex(canonicalStringify({ schema: 'curves.v2', points }));
}

/** Hash HSL params with schema prefix for domain separation */
function hashHslParams(params: unknown): string {
  return fnv1a32Hex(canonicalStringify({ schema: 'hsl_lut_v1', params }));
}

/** Write a LUT meta entry into a draft graph (mutates in place) */
function setMetaLut(
  graph: Record<string, any>,
  layerId: string,
  opType: string,
  entry: import('@arc/shared/lib/types').CmsLutMetaEntry,
): void {
  if (!graph.meta) graph.meta = { schema: 'chroma.edit_graph.meta.v1', luts: {} };
  if (!graph.meta.luts) graph.meta.luts = {};
  if (!graph.meta.luts[layerId]) graph.meta.luts[layerId] = {};
  graph.meta.luts[layerId][opType] = entry;
}

interface StudioShellProps {
  sessionId: string;
}

const DEFAULT_GRAPH: CmsEditGraph = {
  working_space: 'AdobeRGB1998',
  ops: [],
};

/** Map working_space / profileHint → shader profile mode (0=sRGB, 1=Adobe RGB, 2=ProPhoto) */
const PROFILE_MODE_MAP: Record<string, 0 | 1 | 2> = {
  sRGB: 0,
  srgb: 0,
  AdobeRGB1998: 1,
  adobe_rgb: 1,
  adobe_rgb_1998: 1,
  ProPhotoRGB: 2,
  prophoto: 2,
};

function profileHintToMode(hint: ProfileHint): 0 | 1 | 2 {
  return PROFILE_MODE_MAP[hint] ?? 0;
}

function workingSpaceToMode(ws: string | undefined): 0 | 1 | 2 {
  if (!ws) return 0;
  return PROFILE_MODE_MAP[ws] ?? 0;
}

/** Map ProfileHint → CmsWorkingSpace for graph-level working_space field */
function profileHintToWorkingSpace(hint: ProfileHint): 'AdobeRGB1998' | 'sRGB' | 'ProPhotoRGB' {
  switch (hint) {
    case 'adobe_rgb': return 'AdobeRGB1998';
    case 'prophoto':  return 'ProPhotoRGB';
    case 'srgb':      return 'sRGB';
    default:          return 'AdobeRGB1998'; // Camera source — assume Adobe RGB (1998)
  }
}

function buildDetectedReproductionOp(space: ReproductionWorkingSpace): CmsEditGraphOp | null {
  if (space === 'adobe_rgb_1998') return null;
  return {
    op: 'reproduction',
    params: {
      working_space: space,
      working_space_profile_ref: null,
      color_calibration: 'factory',
      input_profile: 'factory',
      response: 'standard',
    },
  };
}

export function StudioShell({ sessionId }: StudioShellProps) {
  const router = useRouter();
  const { addTab, closeTab, activeTab, tabs, minimizeStudio } = useStudioMode();
  const [mode, setMode] = useState<StudioMode>('edit');
  const [session, setSession] = useState<CmsSession | null>(null);
  const [editGraph, setEditGraph] = useState<CmsEditGraph>(DEFAULT_GRAPH);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);
  const [zoomMode, setZoomMode] = useState<'in' | 'out'>('in');
  const [isRendering, setIsRendering] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportDone, setExportDone] = useState(false);
  const [exportManifest, setExportManifest] = useState<CmsManifest | null>(null);
  const [exportRender, setExportRender] = useState<CmsRender | null>(null);
  const [showExportPanel, setShowExportPanel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Parity + Proof
  const [parityStatus, setParityStatus] = useState<ParityStatus>(null);
  const [isCommitting, setIsCommitting] = useState(false);
  const [proofStatus, setProofStatus] = useState<string | null>(null);
  const [proofRenderId, setProofRenderId] = useState<string | null>(null);
  const proofPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [commitModal, setCommitModal] = useState(false);

  // WebGL engine
  const engineRef = useRef<WebGLEngine | null>(null);
  const segmentRequestIdRef = useRef(0);
  const selectionModifiedSinceSegmentRef = useRef(false);

  // Scopes — throttled analysis pixels + histogram for EditSidebar
  const [analysisPixels, setAnalysisPixels] = useState<Uint8Array | null>(null);
  const lastAnalysisMsRef = useRef(0);
  const analysisDirtyRef = useRef(true);
  const [histogramData, setHistogramData] = useState<HistogramData | null>(null);

  // Pixel Inspector
  const pixelInspectorRef = useRef(new PixelInspector());
  const [softProofEnabled, setSoftProofEnabled] = useState(false);
  const [gamutWarningEnabled, setGamutWarningEnabled] = useState(false);
  const softProofEngineRef = useRef(new SoftProofEngine());
  const [gradientType, setGradientType] = useState<'linear' | 'radial'>('linear');
  const [gradientDirection, setGradientDirection] = useState<'angular' | 'horizontal' | 'vertical'>('angular');
  const [cropAspect, setCropAspect] = useState('free');

  // Tool-specific option state
  const [wbSampleRadius, setWbSampleRadius] = useState(5);
  const [curvesChannel, setCurvesChannel] = useState<'rgb' | 'r' | 'g' | 'b'>('rgb');
  const [hslTargetHue, setHslTargetHue] = useState(0);
  const [rangeMaskMin, setRangeMaskMin] = useState(0);
  const [rangeMaskMax, setRangeMaskMax] = useState(1);
  const [rangeMaskSmoothness, setRangeMaskSmoothness] = useState(0.1);
  const [colorPickerTolerance, setColorPickerTolerance] = useState(32);

  // Marquee options
  const [marqueeShape, setMarqueeShape] = useState<'rectangle' | 'ellipse'>('rectangle');
  const [marqueeFeather, setMarqueeFeather] = useState(0);
  const [marqueeFixedRatio, setMarqueeFixedRatio] = useState(false);
  const [marqueeMode, setMarqueeMode] = useState<'new' | 'add' | 'subtract' | 'intersect'>('new');

  // Lasso options
  const [lassoVariant, setLassoVariant] = useState<'freehand' | 'polygonal' | 'magnetic'>('freehand');
  const [lassoFeather, setLassoFeather] = useState(0);
  const [lassoAntiAlias, setLassoAntiAlias] = useState(true);
  const [lassoMode, setLassoMode] = useState<'new' | 'add' | 'subtract' | 'intersect'>('new');

  // Magic wand options
  const [magicWandTolerance, setMagicWandTolerance] = useState(32);
  const [magicWandContiguous, setMagicWandContiguous] = useState(true);
  const [magicWandFeather, setMagicWandFeather] = useState(0);
  const [magicWandMode, setMagicWandMode] = useState<'new' | 'add' | 'subtract' | 'intersect'>('new');

  // Quick select options
  const [quickSelectMode, setQuickSelectMode] = useState<'new' | 'add' | 'subtract' | 'intersect'>('new');

  // Select color pick mode
  const [selectColorPickMode, setSelectColorPickMode] = useState(false);
  const [selectColorTarget, setSelectColorTarget] = useState<{ r: number; g: number; b: number; screenX: number; screenY: number } | null>(null);
  const [isSelectingSubject, setIsSelectingSubject] = useState(false);

  // Clone stamp / healing options
  const [cloneAligned, setCloneAligned] = useState(true);
  const [cloneSourcePickMode, setCloneSourcePickMode] = useState(false);

  // Dodge/Burn options
  const [dodgeBurnMode, setDodgeBurnMode] = useState<'dodge' | 'burn'>('dodge');
  const [dodgeBurnRange, setDodgeBurnRange] = useState<'shadows' | 'midtones' | 'highlights'>('midtones');
  const [dodgeBurnExposure, setDodgeBurnExposure] = useState(50);

  // Tool-interaction state (eyedropper, crop, straighten, ruler)
  const [eyedropperColor, setEyedropperColor] = useState<EyedropperColor | null>(null);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [straightenResult, setStraightenResult] = useState<LineResult | null>(null);
  const [rulerResult, setRulerResult] = useState<LineResult | null>(null);
  const exposureBaseEV = useRef(0);

  // History
  const historyRef = useRef(new HistoryManager(100));
  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Shortcuts
  const shortcutsRef = useRef(new ShortcutManager());
  const [showShortcuts, setShowShortcuts] = useState(false);

  // NL command bar
  const [showNlBar, setShowNlBar] = useState(false);
  const [showProofPanel, setShowProofPanel] = useState(false);
  const [showPhotomerge, setShowPhotomerge] = useState(false);
  const [nlCommand, setNlCommand] = useState('');
  const [nlProcessing, setNlProcessing] = useState(false);
  const [nlResult, setNlResult] = useState<{ ops: any[]; confidence: number; reasoning: string } | null>(null);

  // Cmd+/ toggle for NL bar
  useEffect(() => {
    const handleNlKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '/') {
        e.preventDefault();
        setShowNlBar((v) => !v);
      }
    };
    window.addEventListener('keydown', handleNlKey);
    return () => window.removeEventListener('keydown', handleNlKey);
  }, []);

  const handleNlSubmit = useCallback(async () => {
    if (!nlCommand.trim() || nlProcessing || !session?.session_id) return;
    setNlProcessing(true);
    setNlResult(null);
    try {
      const res = await api.cms.nlEdit(session.session_id, nlCommand.trim());
      if (res.ok && res.ops?.length > 0 && res.confidence > 0.3) {
        setNlResult({ ops: res.ops, confidence: res.confidence, reasoning: res.reasoning });
        // Auto-apply ops to edit graph
        setEditGraph((prev: any) => {
          if (!prev) return prev;
          const existing = Array.isArray(prev.ops) ? prev.ops : (prev.ops_json ? JSON.parse(prev.ops_json) : []);
          const merged = [...existing];
          for (const op of res.ops) {
            const idx = merged.findIndex((e: any) => e.op === op.op);
            if (idx >= 0) merged[idx] = op;
            else merged.push(op);
          }
          return { ...prev, ops: merged };
        });
      } else {
        setNlResult({ ops: res.ops ?? [], confidence: res.confidence ?? 0, reasoning: res.reasoning ?? 'No matching operations' });
      }
    } catch { /* ignore */ }
    setNlProcessing(false);
    setNlCommand('');
  }, [nlCommand, nlProcessing, session?.session_id]);

  // Tools
  const [activeTool, setActiveTool] = useState<ToolId>('move');

  // Brush parameters
  const [brushColor, setBrushColor] = useState<[number, number, number]>([0, 0, 0]);
  const [brushSize, setBrushSize] = useState(20);
  const [brushHardness, setBrushHardness] = useState(0.5);
  const [brushOpacity, setBrushOpacity] = useState(1);
  const [brushFlow, setBrushFlow] = useState(1);
  const [blendMode, setBlendMode] = useState<BlendMode>('normal');

  // Layers
  const layerStackRef = useRef(new LayerStack());
  const [layers, setLayers] = useState(layerStackRef.current.getLayers());
  const [activeLayerIdx, setActiveLayerIdx] = useState(0);
  const [maskEditMode, setMaskEditMode] = useState(false);
  const [maskThumbnails, setMaskThumbnails] = useState<Map<string, string>>(new Map());
  const [maskViewEnabled, setMaskViewEnabled] = useState(false);
  const [maskViewOpacity, setMaskViewOpacity] = useState(0.55);
  const [maskViewMode, setMaskViewMode] = useState<'final' | 'add' | 'sub'>('final');
  const [maskViewEdge, setMaskViewEdge] = useState(true);
  const [showAllMasks, setShowAllMasks] = useState(false);
  const [renderViewMode, setRenderViewMode] = useState<'normal' | 'solo_isolate' | 'solo_effect'>('normal');
  const [deltaMode, setDeltaMode] = useState<'abs' | 'signed' | 'luma' | 'chroma'>('abs');
  const [deltaGain, setDeltaGain] = useState(2.0);

  // LUT status tracking + auto-bake control
  const [lutStates, setLutStates] = useState<Record<string, LayerLutState>>({});
  const [isUnpinned, setIsUnpinned] = useState(false);
  const [fallbackFlags, setFallbackFlags] = useState<Map<string, { curvesFallback: boolean; hslFallback: boolean }>>(new Map());
  const [autoBake, setAutoBake] = useState(true);
  const [bakeAllBusy, setBakeAllBusy] = useState(false);
  const [bakeAllProgress, setBakeAllProgress] = useState<{ done: number; total: number } | null>(null);
  /** Monotonic counter incremented by LutBakeManager.onChange to trigger status recomputation */
  const [lutGeneration, setLutGeneration] = useState(0);

  // ── Unified LUT Bake Manager ────────────────────────────
  const lutMgr = useMemo(() => {
    const mgr = new LutBakeManager(
      {
        bakeCurves: async (layerId, opIndex, points, sourceHash) => {
          const res = await request<{
            kind: string;
            identity: boolean;
            object_key: string | null;
            sha256: string | null;
            size?: number;
            format?: string;
          }>('/cms/luts/curves', { method: 'POST', body: { points } });
          if (!res.object_key) return;

          const { object_key: objectKey, sha256, size, format } = res;

          setEditGraph((prev) => {
            const next = structuredClone(prev) as CmsEditGraph & { meta?: any };
            const lyrs = layerStackRef.current.getLayers();
            const layer = lyrs.find((l) => l.id === layerId);
            if (layer && layer.ops[opIndex]) {
              layer.ops[opIndex] = {
                ...layer.ops[opIndex],
                params: { ...layer.ops[opIndex].params, lut_object_key: objectKey },
              };
            } else {
              const cOp = next.ops.find((o) => o.op === 'curves_v2');
              if (cOp) cOp.params = { ...cOp.params, lut_object_key: objectKey };
            }

            setMetaLut(next, layerId, 'curves_v2', {
              object_key: objectKey!,
              sha256: sha256 ?? undefined,
              baked_at: new Date().toISOString(),
              size: size ?? 4096,
              format: format ?? 'u16le_rgb_4096',
              source_hash: sourceHash,
            });

            engineRef.current?.updateGraph(next);
            return next;
          });
        },

        bakeHsl: async (layerId, opIndex, params, size, sourceHash) => {
          const res = await request<{
            kind: string;
            object_key: string;
            params_hash: string;
            width: number;
            height: number;
            size?: number;
          }>('/cms/luts/hsl', { method: 'POST', body: { params, size } });
          if (!res.object_key) return;

          const { object_key: objectKey, params_hash } = res;
          const resolvedSize = res.size ?? size;
          const sizeSlot = `lut_object_key_${resolvedSize}`;

          setEditGraph((prev) => {
            const next = structuredClone(prev) as CmsEditGraph & { meta?: any };
            const lyrs = layerStackRef.current.getLayers();
            const layer = lyrs.find((l) => l.id === layerId);

            if (layer && layer.ops[opIndex]) {
              const prevParams = layer.ops[opIndex].params ?? {};
              layer.ops[opIndex] = {
                ...layer.ops[opIndex],
                params: {
                  ...prevParams,
                  [sizeSlot]: objectKey,
                  lut_object_key: resolvedSize === HSL_FINAL_SIZE
                    ? objectKey
                    : (prevParams.lut_object_key_33 as string | undefined) ?? objectKey,
                },
              };
            } else {
              const hOp = next.ops.find((o) => o.op === 'hsl');
              if (hOp) {
                const prevParams = hOp.params ?? {};
                hOp.params = {
                  ...prevParams,
                  [sizeSlot]: objectKey,
                  lut_object_key: resolvedSize === HSL_FINAL_SIZE
                    ? objectKey
                    : (prevParams.lut_object_key_33 as string | undefined) ?? objectKey,
                };
              }
            }

            setMetaLut(next, layerId, 'hsl', {
              object_key: objectKey,
              params_hash,
              baked_at: new Date().toISOString(),
              size: resolvedSize,
              format: 'RGBA8_3DLUT_2D',
              source_hash: sourceHash,
            });

            engineRef.current?.updateGraph(next);
            return next;
          });
        },
      },
      {
        hashCurves: hashCurvesPoints,
        hashHsl: hashHslParams,
      },
    );
    mgr.onChange = (event) => {
      // Synchronous status transitions — immediate, same call frame as bake lifecycle
      if (event.phase === 'start') {
        setLutStates((prev) => markOpBaking(prev, event.layerId, event.opType, event.quality));
      } else if (event.phase === 'done') {
        setLutStates((prev) => markOpFresh(prev, event.layerId, event.opType, event.quality));
      }
      // All phases (start/done/error) bump generation to trigger full useEffect recomputation
      setLutGeneration((n) => n + 1);
    };
    return mgr;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleMaskStroke = useCallback((stroke: LayerMaskStroke) => {
    layerStackRef.current.appendStrokeToMask(activeLayerIdx, stroke);
  }, [activeLayerIdx]);

  // Stable ref for handleOpChange (defined later) so early callbacks can use it
  const handleOpChangeRef = useRef<(op: CmsEditOpName, params: Record<string, unknown> | null) => void>(() => {});

  // Exposure drag handler — live preview during drag
  const handleExposureChange = useCallback((deltaEV: number) => {
    const currentEV = exposureBaseEV.current + deltaEV;
    engineRef.current?.updateOps(
      editGraphRef.current.ops.map((o) =>
        o.op === 'exposure' ? { ...o, params: { ...o.params, ev: currentEV } } : o,
      ),
    );
  }, []);

  // Exposure drag commit
  const handleExposureCommit = useCallback((deltaEV: number) => {
    if (Math.abs(deltaEV) < 0.01) return;
    const existingOp = editGraphRef.current.ops.find((o) => o.op === 'exposure');
    const baseEV = (existingOp?.params?.ev as number) ?? 0;
    const newEV = baseEV + deltaEV;
    exposureBaseEV.current = newEV;
    handleOpChangeRef.current('exposure', { ev: newEV });
  }, []);

  // Crop change handler (live preview during drag)
  const handleCropChange = useCallback((rect: CropRect) => {
    setCropRect(rect);
  }, []);

  // Crop apply — commit preview rect to edit graph and fit to cropped image
  const handleCropApply = useCallback(() => {
    if (!cropRect || cropRect.w < 0.01 || cropRect.h < 0.01) return;
    handleOpChangeRef.current('crop', { enabled: true, rect: cropRect });
    setCropRect(null);
    // After the next render, the engine updates quad/viewport to cropped dims — fit to show it
    requestAnimationFrame(() => {
      engineRef.current?.viewport.fit();
    });
  }, [cropRect]);

  // Crop cancel — discard preview rect
  const handleCropCancel = useCallback(() => {
    setCropRect(null);
  }, []);

  // Crop clear — remove crop op and reset viewport to full image
  const handleCropClear = useCallback(() => {
    handleOpChangeRef.current('crop', null);
    setCropRect(null);
    engineRef.current?.viewport.fit();
  }, []);

  // Straighten result handler — apply as rotation via rotate op
  // The rotate shader rotates the UV (inverse transform), so to correct a
  // measured tilt of +N° we pass +N° (the shader's forward UV rotation
  // produces the opposite visual rotation, cancelling the tilt).
  const handleStraightenResult = useCallback((result: LineResult) => {
    setStraightenResult(result);
    handleOpChangeRef.current('rotate', { degrees: result.angle });
  }, []);

  // Ruler result handler
  const handleRulerResult = useCallback((result: LineResult) => {
    setRulerResult(result);
  }, []);

  // Ruler → Straighten: apply measured angle as rotation correction
  const handleRulerStraighten = useCallback(() => {
    if (!rulerResult) return;
    handleOpChangeRef.current('rotate', { degrees: rulerResult.angle });
  }, [rulerResult]);

  // Ruler → Remove rotation
  const handleRulerUnrotate = useCallback(() => {
    handleOpChangeRef.current('rotate', null);
  }, []);

  const hasRotation = editGraph.ops.some((o) => o.op === 'rotate');

  // Scale edit-op transform — used to map screen coords ↔ source-texture coords
  const scaleTransform: ScaleTransform | undefined = (() => {
    const scaleOp = editGraph.ops.find((o) => o.op === 'scale');
    if (!scaleOp) return undefined;
    const s = (scaleOp.params.scale as number) ?? 1;
    if (s === 1) return undefined;
    return {
      scale: s,
      offsetX: (scaleOp.params.offsetX as number) ?? 0,
      offsetY: (scaleOp.params.offsetY as number) ?? 0,
    };
  })();

  // On-canvas op change handler (for levels, curves, HSL, colorGrading, perspective)
  const handleOnCanvasOpChange = useCallback((op: string, params: Record<string, unknown>) => {
    // Merge with existing op params instead of replacing (on-canvas tools emit partial params)
    setEditGraph((prev) => {
      const existing = prev.ops.find((o) => o.op === op);
      const merged = { ...(existing?.params ?? {}), ...params };
      const next = {
        ...prev,
        ops: [...prev.ops.filter((o) => o.op !== op), { op: op as CmsEditOpName, params: merged }],
      };
      historyRef.current.push(next, `Adjust ${op}`);
      engineRef.current?.updateOps(next.ops);
      analysisDirtyRef.current = true;
      return next;
    });
  }, []);

  // Tool dispatch — routes pointer events to active tool + engine
  const {
    onPointerDown: toolPointerDown,
    onPointerMove: toolPointerMove,
    onPointerUp: toolPointerUp,
    brushCursorSize,
    showBrushCursor,
    marqueePreviewRect,
    linePreview,
    lassoPoints,
    cloneSourcePos,
    cloneCurrentSourcePos,
    freeTransformState,
    perspectiveCorners,
    colorToolZone,
    gradientPreview,
  } = useToolDispatch({
    activeTool,
    engineRef,
    brushColor,
    brushSize,
    brushHardness,
    brushOpacity,
    brushFlow,
    blendMode,
    maskMode: maskEditMode,
    onMaskStroke: handleMaskStroke,
    onEyedropperSample: setEyedropperColor,
    onExposureChange: handleExposureChange,
    onExposureCommit: handleExposureCommit,
    onCropChange: handleCropChange,
    onStraightenResult: handleStraightenResult,
    onRulerResult: handleRulerResult,
    onOpChange: handleOnCanvasOpChange,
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
    onCloneSourceSet: useCallback(() => setCloneSourcePickMode(false), []),
    zoomMode,
    wbSampleRadius,
    dodgeBurnMode,
    dodgeBurnRange,
    dodgeBurnExposure,
    rangeMaskMin,
    rangeMaskMax,
    rangeMaskSmoothness,
    onRangeMaskSample: useCallback((val: number) => {
      // Set range to ±0.15 around sampled value
      const spread = rangeMaskSmoothness + 0.05;
      setRangeMaskMin(Math.max(0, val - spread));
      setRangeMaskMax(Math.min(1, val + spread));
    }, [rangeMaskSmoothness]),
    gradientType,
    gradientDirection,
    colorPickerTolerance,
    curvesChannel,
    hslTargetHue,
    getOpParams: useCallback((op: string) => {
      return editGraph.ops.find((o) => o.op === op)?.params as Record<string, unknown> | undefined;
    }, [editGraph]),
  });

  // Guides
  const guideManagerRef = useRef(new GuideManager());
  const [guides, setGuides] = useState<import('../../lib/guides/GuideManager').Guide[]>([]);

  // Persistence — deferred image reload after engine init
  const pendingImageRef = useRef<string | File | null>(null);
  const pendingImagePromiseRef = useRef<Promise<File | null> | null>(null);
  const pendingGraphRef = useRef<CmsEditGraph | null>(null);
  const editGraphRef = useRef<CmsEditGraph>(DEFAULT_GRAPH);
  const graphSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uiSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── Init ─────────────────────────────────────────────── */

  // Load session on mount + hydrate persisted state
  const isDemo = sessionId === 'demo';
  const isDerivative = activeTab?.kind === 'derivative';
  const isLocal = activeTab?.kind === 'local';
  const isLocalSession = isDemo || isDerivative || isLocal;

  // Cmd+Shift+P toggle for proof panel
  useEffect(() => {
    const handleProofKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'p') {
        e.preventDefault();
        setShowProofPanel((v) => !v);
      }
    };
    window.addEventListener('keydown', handleProofKey);
    return () => window.removeEventListener('keydown', handleProofKey);
  }, []);

  useEffect(() => {
    // Restore UI state (both modes)
    const savedUi = loadUiState(sessionId);
    if (savedUi) {
      const savedToolUsable =
        isImplementedTool(savedUi.activeTool) && (isLocalSession || isBackendSafeTool(savedUi.activeTool));
      setActiveTool(savedToolUsable ? savedUi.activeTool : 'move');
      setZoom(savedUi.zoom);
      setBrushSize(savedUi.brushSize);
      setBrushHardness(savedUi.brushHardness);
      setBrushOpacity(savedUi.brushOpacity);
      setBrushFlow(savedUi.brushFlow);
      setBlendMode(savedUi.blendMode);
    }

    // Local sessions (demo + derivatives) — load image from IndexedDB, graph from sessionStorage
    if (isLocalSession) {
      setSession({
        session_id: sessionId,
        status: 'draft',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as CmsSession);

      // Restore graph from sessionStorage if present (tab-switch resume or derivative).
      // On a fresh demo open there's no saved graph, so this is a no-op.
      const savedGraph = loadDemoGraph(sessionId);
      if (savedGraph && savedGraph.ops.length > 0) {
        const migratedOps = savedGraph.ops.filter((o) =>
          o.op !== 'rotate' && o.op !== 'crop',
        );
        const migrated = { ...savedGraph, ops: migratedOps };
        setEditGraph(migrated);
        pendingGraphRef.current = migrated;
        historyRef.current.push(migrated, 'Restored session');
      }

      // Restore image from IndexedDB if present.
      // - Derivative tabs always have their image stored (copied from parent on creation).
      // - Demo/master tabs get their image stored on tab-switch unmount, so on resume
      //   it's available here. On first open there's nothing stored → user picks a file.
      const imageKey = isDemo ? 'demo' : sessionId;
      const imagePromise = getImage(imageKey)
        .then((stored) => {
          if (stored) {
            const file = new File([stored.blob], stored.filename, { type: stored.mime });
            pendingImageRef.current = file;
            sourceFileRef.current = file;
            return file;
          }
          return null;
        })
        .catch(() => null);
      pendingImagePromiseRef.current = imagePromise;

      return;
    }

    // Backend mode — fetch session + latest graph
    api.cms.getSession(sessionId).then((s) => {
      if (!s) return;
      setSession(s);
      pendingImageRef.current = s.input_object_key;

      api.cms.listGraphs(sessionId).then((graphs) => {
        const hasStoredGraph = graphs.length > 0;
        let restoredGraph: CmsEditGraph | null = null;
        if (hasStoredGraph) {
          const latest = [...graphs].sort((a, b) => b.version - a.version)[0];
          try {
            const parsed = (
              typeof latest.graph_json === 'string'
                ? JSON.parse(latest.graph_json)
                : latest.graph
            ) as CmsAnyGraph;

            if (isCmsEditGraphV2(parsed)) {
              const paritySafeGraph = sanitizeGraphForBackendParity(parsed) as CmsEditGraphV2;
              layerStackRef.current.fromV2Graph(paritySafeGraph);
              const hydratedLayers = layerStackRef.current.getLayers();
              setLayers([...hydratedLayers]);
              setActiveLayerIdx(layerStackRef.current.getActiveLayerIndex());
              engineRef.current?.updateLayers(hydratedLayers);

              const v1View: CmsEditGraph = {
                working_space: paritySafeGraph.working_space ?? DEFAULT_GRAPH.working_space,
                ...(paritySafeGraph.global ? { global: paritySafeGraph.global } : {}),
                ops: Array.isArray(paritySafeGraph.base_ops) ? paritySafeGraph.base_ops : [],
              };
              restoredGraph = v1View;
              setEditGraph(v1View);
              pendingGraphRef.current = v1View;
              historyRef.current.push(paritySafeGraph, 'Restored session');
            } else {
              const rawV1: CmsEditGraph = {
                ...(parsed?.schema ? { schema: parsed.schema } : {}),
                ...(typeof parsed?.seed === 'number' ? { seed: parsed.seed } : {}),
                working_space: parsed?.working_space ?? DEFAULT_GRAPH.working_space,
                ...(parsed?.global ? { global: parsed.global } : {}),
                ops: Array.isArray(parsed?.ops) ? parsed.ops : [],
              };
              restoredGraph = sanitizeGraphForBackendParity(rawV1) as CmsEditGraph;
              if (restoredGraph.ops.length > 0) {
                setEditGraph(restoredGraph);
                pendingGraphRef.current = restoredGraph;
                historyRef.current.push(restoredGraph, 'Restored session');
              }
            }
          } catch {
            // Malformed graph JSON — start fresh
          }
        }

        // Backend mode: do not auto-inject reproduction op.
        // It is currently preview-only and would immediately break parity-safe flows.
        if (hasStoredGraph) return;
      });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, isLocalSession]);

  // ── Smart selection handlers ──

  const handleSelectSubject = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    setIsSelectingSubject(true);
    const pixels = engine.readFullPixels();
    if (!pixels) {
      setIsSelectingSubject(false);
      return;
    }

    const requestId = ++segmentRequestIdRef.current;
    selectionModifiedSinceSegmentRef.current = false;

    try {
      const mask = await detectSubject(pixels, engine.sourceWidth, engine.sourceHeight);
      if (segmentRequestIdRef.current !== requestId) return;

      const combined = combineSelectionMask(
        { data: mask.data, width: mask.width, height: mask.height },
        engine, magicWandMode,
      );
      engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);

      // Server refinement for backend sessions
      if (!isLocalSession && sessionId) {
        api.cms.segmentSession(sessionId).then((buf) => {
          if (segmentRequestIdRef.current !== requestId) return;
          if (selectionModifiedSinceSegmentRef.current) return;
          const serverMask = new Float32Array(buf);
          const maskW = engine.sourceWidth;
          const maskH = engine.sourceHeight;
          const modelSize = Math.round(Math.sqrt(serverMask.length));
          const refined = postprocessMask(serverMask, modelSize, modelSize, maskW, maskH);
          const refinedCombined = combineSelectionMask(
            { data: refined, width: maskW, height: maskH },
            engine, magicWandMode,
          );
          engine.setSelectionMaskWithPipeline(refinedCombined, maskW, maskH);
        }).catch((err) => {
          console.warn('[StudioShell] Server refinement failed (keeping browser mask):', err);
        });
      }
    } catch (err) {
      console.warn('[StudioShell] Select Subject failed:', err);
    } finally {
      if (segmentRequestIdRef.current === requestId) {
        setIsSelectingSubject(false);
      }
    }
  }, [magicWandMode, isLocalSession, sessionId]);

  const handleSelectBackground = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    setIsSelectingSubject(true);
    const pixels = engine.readFullPixels();
    if (!pixels) {
      setIsSelectingSubject(false);
      return;
    }

    const requestId = ++segmentRequestIdRef.current;
    selectionModifiedSinceSegmentRef.current = false;

    try {
      const mask = await detectBackground(pixels, engine.sourceWidth, engine.sourceHeight);
      if (segmentRequestIdRef.current !== requestId) return;

      const combined = combineSelectionMask(
        { data: mask.data, width: mask.width, height: mask.height },
        engine, magicWandMode,
      );
      engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);

      // Server refinement for backend sessions
      if (!isLocalSession && sessionId) {
        api.cms.segmentSession(sessionId).then((buf) => {
          if (segmentRequestIdRef.current !== requestId) return;
          if (selectionModifiedSinceSegmentRef.current) return;
          const serverMask = new Float32Array(buf);
          const maskW = engine.sourceWidth;
          const maskH = engine.sourceHeight;
          const modelSize = Math.round(Math.sqrt(serverMask.length));
          const refined = postprocessMask(serverMask, modelSize, modelSize, maskW, maskH);
          // Invert for background
          for (let i = 0; i < refined.length; i++) refined[i] = 1 - refined[i];
          const refinedCombined = combineSelectionMask(
            { data: refined, width: maskW, height: maskH },
            engine, magicWandMode,
          );
          engine.setSelectionMaskWithPipeline(refinedCombined, maskW, maskH);
        }).catch((err) => {
          console.warn('[StudioShell] Server refinement failed (keeping browser mask):', err);
        });
      }
    } catch (err) {
      console.warn('[StudioShell] Select Background failed:', err);
    } finally {
      if (segmentRequestIdRef.current === requestId) {
        setIsSelectingSubject(false);
      }
    }
  }, [magicWandMode, isLocalSession, sessionId]);

  const handleSelectForeground = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    setIsSelectingSubject(true);
    const pixels = engine.readFullPixels();
    if (!pixels) {
      setIsSelectingSubject(false);
      return;
    }

    const requestId = ++segmentRequestIdRef.current;
    selectionModifiedSinceSegmentRef.current = false;

    try {
      const mask = await detectForeground(pixels, engine.sourceWidth, engine.sourceHeight);
      if (segmentRequestIdRef.current !== requestId) return;

      const combined = combineSelectionMask(
        { data: mask.data, width: mask.width, height: mask.height },
        engine, magicWandMode,
      );
      engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);

      // Server refinement for backend sessions
      if (!isLocalSession && sessionId) {
        api.cms.segmentSession(sessionId).then((buf) => {
          if (segmentRequestIdRef.current !== requestId) return;
          if (selectionModifiedSinceSegmentRef.current) return;
          const serverMask = new Float32Array(buf);
          const maskW = engine.sourceWidth;
          const maskH = engine.sourceHeight;
          const modelSize = Math.round(Math.sqrt(serverMask.length));
          const refined = postprocessMask(serverMask, modelSize, modelSize, maskW, maskH);
          const refinedCombined = combineSelectionMask(
            { data: refined, width: maskW, height: maskH },
            engine, magicWandMode,
          );
          engine.setSelectionMaskWithPipeline(refinedCombined, maskW, maskH);
        }).catch((err) => {
          console.warn('[StudioShell] Server refinement failed (keeping browser mask):', err);
        });
      }
    } catch (err) {
      console.warn('[StudioShell] Select Foreground failed:', err);
    } finally {
      if (segmentRequestIdRef.current === requestId) {
        setIsSelectingSubject(false);
      }
    }
  }, [magicWandMode, isLocalSession, sessionId]);

  const handleSelectSky = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    setIsSelectingSubject(true);
    const pixels = engine.readFullPixels();
    if (!pixels) {
      setIsSelectingSubject(false);
      return;
    }

    const requestId = ++segmentRequestIdRef.current;
    selectionModifiedSinceSegmentRef.current = false;

    try {
      const mask = await detectSky(pixels, engine.sourceWidth, engine.sourceHeight);
      if (segmentRequestIdRef.current !== requestId) return;

      const combined = combineSelectionMask(
        { data: mask.data, width: mask.width, height: mask.height },
        engine, magicWandMode,
      );
      engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);
    } catch (err) {
      console.warn('[StudioShell] Select Sky failed:', err);
    } finally {
      if (segmentRequestIdRef.current === requestId) {
        setIsSelectingSubject(false);
      }
    }
  }, [magicWandMode]);

  const handleSelectColorStart = useCallback(() => {
    setSelectColorPickMode(true);
  }, []);

  const handleSelectColorApply = useCallback((tolerance: number) => {
    const engine = engineRef.current;
    const target = selectColorTarget;
    if (!engine || !target) return;
    const pixels = engine.readFullPixels();
    if (pixels) {
      const mask = selectColor(
        pixels, engine.sourceWidth, engine.sourceHeight,
        target.r, target.g, target.b,
        { tolerance },
      );
      const combined = combineSelectionMask(
        { data: mask.data, width: mask.width, height: mask.height },
        engine, magicWandMode,
      );
      engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);
    }
    setSelectColorTarget(null);
    setSelectColorPickMode(false);
  }, [selectColorTarget, magicWandMode]);

  const handleSelectColorCancel = useCallback(() => {
    setSelectColorTarget(null);
    setSelectColorPickMode(false);
  }, []);

  const handleSelectAll = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const w = engine.scratchWidth;
    const h = engine.scratchHeight;
    engine.setSelectionMaskWithPipeline(new Float32Array(w * h).fill(1), w, h);
  }, []);

  const handleDeselect = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setSelectionMaskWithPipeline(null, engine.scratchWidth, engine.scratchHeight);
  }, []);

  const handleInvertSelection = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const existing = engine.selectionMaskData;
    const w = engine.selectionMaskWidth ?? engine.scratchWidth;
    const h = engine.selectionMaskHeight ?? engine.scratchHeight;
    if (!existing) {
      engine.setSelectionMaskWithPipeline(new Float32Array(w * h).fill(1), w, h);
      return;
    }
    const inverted = new Float32Array(existing.length);
    for (let i = 0; i < existing.length; i++) inverted[i] = 1 - existing[i];
    engine.setSelectionMaskWithPipeline(inverted, w, h);
  }, []);

  // Refs for shortcut manager (avoids re-registering on state change)
  const handleSelectSubjectRef = useRef(handleSelectSubject);
  handleSelectSubjectRef.current = handleSelectSubject;
  const handleSelectBackgroundRef = useRef(handleSelectBackground);
  handleSelectBackgroundRef.current = handleSelectBackground;
  const handleSelectForegroundRef = useRef(handleSelectForeground);
  handleSelectForegroundRef.current = handleSelectForeground;
  const handleSelectSkyRef = useRef(handleSelectSky);
  handleSelectSkyRef.current = handleSelectSky;
  const handleSelectColorStartRef = useRef(handleSelectColorStart);
  handleSelectColorStartRef.current = handleSelectColorStart;

  // Setup shortcuts
  useEffect(() => {
    const mgr = shortcutsRef.current;
    const setToolIfImplemented = (tool: ToolId) => {
      if (!isImplementedTool(tool)) return;
      if (!isLocalSession && !isBackendSafeTool(tool)) return;
      setActiveTool(tool);
    };
    mgr.registerBindings(DEFAULT_BINDINGS);
    mgr.attach();

    mgr.onAction('undo', () => handleUndo());
    mgr.onAction('redo', () => handleRedo());
    mgr.onAction('fit', () => engineRef.current?.viewport.fit());
    mgr.onAction('actual', () => engineRef.current?.viewport.actual());
    mgr.onAction('zoomIn', () => setZoom((z) => Math.min(400, z + 25)));
    mgr.onAction('zoomOut', () => setZoom((z) => Math.max(25, z - 25)));
    // Scope toggles now handled by ScopesDock tabs — shortcuts kept as stubs
    mgr.onAction('toggleHistogram', () => {});
    mgr.onAction('toggleWaveform', () => {});
    mgr.onAction('toggleVectorscope', () => {});
    mgr.onAction('showHelp', () => setShowShortcuts(true));
    // Navigation
    mgr.onAction('tool_move', () => setToolIfImplemented('move'));
    mgr.onAction('tool_zoom', () => setToolIfImplemented('zoom'));
    mgr.onAction('tool_rotateView', () => setToolIfImplemented('rotateView'));
    mgr.onAction('tool_eyedropper', () => setToolIfImplemented('eyedropper'));
    // Masking
    mgr.onAction('tool_brush', () => setToolIfImplemented('brush'));
    mgr.onAction('tool_eraser', () => setToolIfImplemented('eraser'));
    mgr.onAction('tool_gradientMask', () => setToolIfImplemented('gradientMask'));
    mgr.onAction('tool_colorPickerMask', () => setToolIfImplemented('colorPickerMask'));
    mgr.onAction('tool_lumaRangeMask', () => setToolIfImplemented('lumaRangeMask'));
    mgr.onAction('tool_chromaRangeMask', () => setToolIfImplemented('chromaRangeMask'));
    mgr.onAction('tool_marquee', () => setToolIfImplemented('marquee'));
    // Color (on-canvas)
    mgr.onAction('tool_wbPicker', () => setToolIfImplemented('wbPicker'));
    mgr.onAction('tool_exposureDrag', () => setToolIfImplemented('exposureDrag'));
    mgr.onAction('tool_levelsTool', () => setToolIfImplemented('levelsTool'));
    mgr.onAction('tool_curvesTool', () => setToolIfImplemented('curvesTool'));
    mgr.onAction('tool_colorGrading', () => setToolIfImplemented('colorGrading'));
    mgr.onAction('tool_hslTool', () => setToolIfImplemented('hslTool'));
    // Geometry
    mgr.onAction('tool_crop', () => setToolIfImplemented('crop'));
    mgr.onAction('tool_straighten', () => setToolIfImplemented('straighten'));
    mgr.onAction('tool_perspective', () => setToolIfImplemented('perspective'));
    mgr.onAction('tool_freeTransform', () => setToolIfImplemented('freeTransform'));
    // QA
    mgr.onAction('tool_softProof', () => setToolIfImplemented('softProof'));
    mgr.onAction('tool_gamutWarning', () => setToolIfImplemented('gamutWarning'));
    mgr.onAction('tool_patchSampler', () => setToolIfImplemented('patchSampler'));
    mgr.onAction('tool_ruler', () => setToolIfImplemented('ruler'));
    // Legacy (v2 tools — not yet implemented, kept for shortcut overlay)
    mgr.onAction('tool_cloneStamp', () => setToolIfImplemented('cloneStamp'));
    mgr.onAction('tool_dodgeBurn', () => setToolIfImplemented('dodgeBurn'));
    mgr.onAction('tool_spotHealing', () => setToolIfImplemented('spotHealing'));
    mgr.onAction('tool_lasso', () => setToolIfImplemented('lasso'));
    mgr.onAction('tool_magicWand', () => setToolIfImplemented('magicWand'));
    // Workflow
    mgr.onAction('commitRecipe', () => window.dispatchEvent(new CustomEvent('cms:open-commit-modal')));
    mgr.onAction('raiseIncident', () => window.dispatchEvent(new CustomEvent('cms:raise-incident')));
    mgr.onAction('toggleMaskView', () => setMaskViewEnabled((v) => !v));
    mgr.onAction('cycleRenderViewMode', () => {
      setRenderViewMode((m) =>
        m === 'normal' ? 'solo_isolate' : m === 'solo_isolate' ? 'solo_effect' : 'normal',
      );
    });
    mgr.onAction('cycleDeltaMode', () => {
      setDeltaMode((m) =>
        m === 'abs' ? 'signed' : m === 'signed' ? 'luma' : m === 'luma' ? 'chroma' : 'abs',
      );
    });

    // Brush size/hardness shortcuts
    mgr.onAction('brushSizeDown', () => setBrushSize((s) => Math.max(1, s - 5)));
    mgr.onAction('brushSizeUp', () => setBrushSize((s) => Math.min(500, s + 5)));
    mgr.onAction('brushHardnessDown', () => setBrushHardness((h) => Math.max(0, h - 0.1)));
    mgr.onAction('brushHardnessUp', () => setBrushHardness((h) => Math.min(1, h + 0.1)));

    // Selection shortcuts
    mgr.onAction('selectAll', () => {
      const engine = engineRef.current;
      if (!engine) return;
      const w = engine.scratchWidth;
      const h = engine.scratchHeight;
      const mask = new Float32Array(w * h).fill(1);
      engine.setSelectionMaskWithPipeline(mask, w, h);
    });
    mgr.onAction('deselect', () => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.setSelectionMaskWithPipeline(null, engine.scratchWidth, engine.scratchHeight);
    });
    mgr.onAction('invertSelection', () => {
      const engine = engineRef.current;
      if (!engine) return;
      const existing = engine.selectionMaskData;
      const w = engine.selectionMaskWidth ?? engine.scratchWidth;
      const h = engine.selectionMaskHeight ?? engine.scratchHeight;
      if (!existing) {
        // No selection → invert means select all
        engine.setSelectionMaskWithPipeline(new Float32Array(w * h).fill(1), w, h);
        return;
      }
      const inverted = new Float32Array(existing.length);
      for (let i = 0; i < existing.length; i++) inverted[i] = 1 - existing[i];
      engine.setSelectionMaskWithPipeline(inverted, w, h);
    });

    mgr.onAction('selectSubject', () => handleSelectSubjectRef.current());
    mgr.onAction('selectBackground', () => handleSelectBackgroundRef.current());
    mgr.onAction('selectForeground', () => handleSelectForegroundRef.current());
    mgr.onAction('selectSky', () => handleSelectSkyRef.current());
    mgr.onAction('selectColor', () => handleSelectColorStartRef.current());

    // Layer shortcuts
    mgr.onAction('newLayer', () => {
      layerStackRef.current.addAdjustmentLayer('New Layer', []);
    });
    mgr.onAction('mergeDown', () => {
      layerStackRef.current.mergeDown();
    });
    mgr.onAction('flattenLayers', () => {
      layerStackRef.current.flatten();
    });

    // Soft proof toggle (Cmd+Y)
    mgr.onAction('toggleSoftProof', () => setSoftProofEnabled((v) => !v));

    // View toggles (no-ops until rulers/guides/grid are built)
    mgr.onAction('toggleRulers', () => {});
    mgr.onAction('toggleGuides', () => {});
    mgr.onAction('toggleGrid', () => {});

    return () => mgr.detach();
  }, [isDemo]);

  // WB Picker — listen for cms:wb-sample events and compute temperature/tint correction.
  // Samples the SOURCE texture (not output) so existing edits don't compound.
  // Uses McCamy's approximation to derive Kelvin + tint from the sampled neutral point.
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { x: number; y: number; radius?: number };
      const engine = engineRef.current;
      if (!engine) return;

      // Sample the SOURCE texture (not the processed output) so existing
      // WB/exposure edits don't compound on each click.
      const inspection = engine.inspectPixel(detail.x, detail.y);
      if (!inspection) return;

      const [r, g, b] = inspection.source;
      if (Math.max(r, g, b) < 1) return; // avoid division by zero on pure black

      // The sampled pixel should be neutral gray. Its RGB reveals the color cast.
      // Normalize channels to the max so we measure imbalance, not brightness.
      const maxCh = Math.max(r, g, b);
      const normR = r / maxCh;
      const normG = g / maxCh;
      const normB = b / maxCh;

      // Temperature: blue-vs-red ratio maps to warm/cool shift around 6500K daylight.
      // log(B/R) > 0 = blue-biased (scene is cool → raise temp to warm it)
      // log(B/R) < 0 = red-biased (scene is warm → lower temp to cool it)
      const logRatio = Math.log(normB / normR);
      const tempK = Math.round(Math.min(12000, Math.max(2000, 6500 + logRatio * 5700)));

      // Tint: green deviation from the red-blue average.
      // Positive = too much green → shift toward magenta.
      const avgRB = (normR + normB) / 2;
      const tintRaw = avgRB > 0.01 ? ((normG - avgRB) / avgRB) * -50 : 0;
      const tint = Math.round(Math.min(100, Math.max(-100, tintRaw)));

      handleOpChangeRef.current('white_balance', {
        mode: 'temp',
        temperature: tempK,
        tint,
      });
    };
    window.addEventListener('cms:wb-sample', handler);
    return () => window.removeEventListener('cms:wb-sample', handler);
  }, []);

  // Patch Sampler — listen for cms:patch-sample events and pin color samples
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { x: number; y: number };
      // Sample the pixel at the patch location, then pin it
      pixelInspectorRef.current.sampleAt(detail.x, detail.y);
      pixelInspectorRef.current.pinCurrent();
    };
    window.addEventListener('cms:patch-sample', handler);
    return () => window.removeEventListener('cms:patch-sample', handler);
  }, []);

  // Setup history change handler
  useEffect(() => {
    historyRef.current.setChangeHandler((entry, entries, index) => {
      setHistoryEntries([...entries]);
      setHistoryIndex(index);
    });
  }, []);

  // Setup layer change handler
  useEffect(() => {
    layerStackRef.current.setChangeHandler(() => {
      const currentLayers = layerStackRef.current.getLayers();
      setLayers([...currentLayers]);
      setActiveLayerIdx(layerStackRef.current.getActiveLayerIndex());
      // Update WebGL layer compositor for real-time preview
      engineRef.current?.updateLayers(currentLayers);
      // Regenerate mask thumbnails for layers with masks
      const engine = engineRef.current;
      if (engine) {
        const thumbs = new Map<string, string>();
        for (const l of currentLayers) {
          if (l.mask && l.mask.strokes.length > 0) {
            const url = engine.getLayerMaskThumbnail(l);
            if (url) thumbs.set(l.id, url);
          }
        }
        setMaskThumbnails(thumbs);
      }
    });
  }, []);

  // Push mask view state to engine when it changes
  useEffect(() => {
    const activeLayer = layerStackRef.current.getActiveLayer();
    engineRef.current?.setMaskView({
      enabled: maskViewEnabled,
      opacity: maskViewOpacity,
      layerId: activeLayer?.id ?? null,
      mode: maskViewMode,
      edge: maskViewEdge,
      showAll: showAllMasks,
    });
  }, [maskViewEnabled, maskViewOpacity, maskViewMode, maskViewEdge, showAllMasks, activeLayerIdx]);

  // Push render view mode + active layer ID to engine
  useEffect(() => {
    const activeLayer = layerStackRef.current.getActiveLayer();
    engineRef.current?.setActiveLayerId(activeLayer?.id ?? null);
    engineRef.current?.setRenderViewMode(renderViewMode);
  }, [renderViewMode, activeLayerIdx]);

  // Push delta view settings to engine
  useEffect(() => {
    engineRef.current?.setDeltaView({ mode: deltaMode, gain: deltaGain });
  }, [deltaMode, deltaGain]);

  // Soft proof toggle — delegates to SoftProofEngine which manages LUT + pipeline
  useEffect(() => {
    const sp = softProofEngineRef.current;
    if (softProofEnabled) {
      // If a config was previously set, re-enable; otherwise toggle is a no-op until profile is loaded
      if (sp.getConfig()) sp.enable(sp.getConfig()!);
    } else {
      sp.disable();
    }
  }, [softProofEnabled]);

  // Gamut warning toggle — pipeline-level flag
  useEffect(() => {
    const pipeline = engineRef.current?.pipeline;
    if (!pipeline) return;
    if (gamutWarningEnabled) {
      pipeline.enableGamutWarning();
    } else {
      pipeline.disableGamutWarning();
    }
    engineRef.current?.render();
  }, [gamutWarningEnabled]);

  // Cleanup polling + debounce timers on unmount
  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      if (proofPollRef.current) clearInterval(proofPollRef.current);
      if (graphSaveTimerRef.current) clearTimeout(graphSaveTimerRef.current);
      if (uiSaveTimerRef.current) clearTimeout(uiSaveTimerRef.current);
      lutMgr.destroy();
      engineRef.current?.destroy();
      engineRef.current = null;
    };
  }, []);

  /* ── Local image loading (no backend needed) ──────────────── */

  const [hasImage, setHasImage] = useState(false);
  const [asShotTemp, setAsShotTemp] = useState(5500);
  const [asShotTint, setAsShotTint] = useState(0);
  const [localImageName, setLocalImageName] = useState<string | null>(null);
  /** Keep a ref to the loaded File so we can persist it to IndexedDB on demand (tab switch / derivative) */
  const sourceFileRef = useRef<File | null>(null);

  /** Compute as-shot white balance by sampling the source texture center region.
   *  Uses a 5x5 grid of samples around the image center, averages the RGB,
   *  then derives temperature + tint via McCamy's approximation. */
  const computeAsShotWb = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const w = engine.sourceWidth;
    const h = engine.sourceHeight;
    if (!w || !h) return;

    let totalR = 0, totalG = 0, totalB = 0, count = 0;
    // Sample a 5x5 grid in the center 20% of the image
    for (let gy = 0; gy < 5; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        const sx = Math.round(w * (0.4 + gx * 0.04));
        const sy = Math.round(h * (0.4 + gy * 0.04));
        const inspection = engine.inspectPixel(sx, sy);
        if (inspection) {
          totalR += inspection.source[0];
          totalG += inspection.source[1];
          totalB += inspection.source[2];
          count++;
        }
      }
    }
    if (count === 0) return;

    const r = totalR / count;
    const g = totalG / count;
    const b = totalB / count;
    const maxCh = Math.max(r, g, b, 1);
    const normR = r / maxCh;
    const normG = g / maxCh;
    const normB = b / maxCh;

    const logRatio = Math.log(Math.max(normB, 0.001) / Math.max(normR, 0.001));
    const tempK = Math.round(Math.min(12000, Math.max(2000, 6500 + logRatio * 5700)));
    const avgRB = (normR + normB) / 2;
    const tintRaw = avgRB > 0.01 ? ((normG - avgRB) / avgRB) * -50 : 0;
    const tintVal = Math.round(Math.min(100, Math.max(-100, tintRaw)));

    setAsShotTemp(tempK);
    setAsShotTint(tintVal);
  }, []);

  useEffect(() => {
    editGraphRef.current = editGraph;
  }, [editGraph]);

  const applyDetectedWorkingSpace = useCallback((space: ReproductionWorkingSpace | null) => {
    const detected = space ?? 'adobe_rgb_1998';

    if (!isDemo) {
      // Backend mode: ensure preview-only reproduction op is not injected from local profile detection.
      setEditGraph((prev) => {
        if (!prev.ops.some((o) => o.op === 'reproduction')) return prev;
        const next: CmsEditGraph = {
          ...prev,
          ops: prev.ops.filter((o) => o.op !== 'reproduction'),
        };
        editGraphRef.current = next;
        engineRef.current?.updateOps(next.ops);
        analysisDirtyRef.current = true;
        return next;
      });
      return;
    }

    setEditGraph((prev) => {
      const withoutReproduction = prev.ops.filter((o) => o.op !== 'reproduction');
      const reproductionOp = buildDetectedReproductionOp(detected);
      const nextOps = reproductionOp ? [...withoutReproduction, reproductionOp] : withoutReproduction;
      const next: CmsEditGraph = {
        ...prev,
        ops: nextOps,
      };
      editGraphRef.current = next;
      engineRef.current?.updateOps(next.ops);
      analysisDirtyRef.current = true;
      return next;
    });
  }, [isDemo]);

  const handleLocalImageLoad = useCallback((file: File) => {
    setError(null);
    sourceFileRef.current = file;

    const isTiff = file.type === 'image/tiff' || /\.tiff?$/i.test(file.name);
    file.arrayBuffer()
      .then((buffer) => {
        const detectedWorkingSpace =
          inferWorkingSpaceFromImageBuffer(buffer, file.type, file.name)
          ?? inferWorkingSpaceFromProfileName(file.name);
        applyDetectedWorkingSpace(detectedWorkingSpace);

        if (isTiff) {
          // Browser can't decode TIFF natively — use utif2 + direct GPU upload
          const { width, height, rgba, profileHint } = decodeTiff(buffer);
          if (!engineRef.current) {
            setError('Rendering engine not ready — please reload the page');
            return;
          }
          // Set source profile for correct linearization + primary conversion
          const mode = profileHint !== 'unknown'
            ? profileHintToMode(profileHint)
            : workingSpaceToMode(editGraphRef.current.working_space);
          engineRef.current.setSourceProfile(mode);

          // Sync graph-level working_space to match detected primaries.
          // This ensures the server proof kernel and export use the correct TF + matrix.
          const detectedWs = profileHintToWorkingSpace(profileHint);
          setEditGraph((prev) => {
            if (prev.working_space === detectedWs) return prev;
            const next = { ...prev, working_space: detectedWs };
            editGraphRef.current = next;
            return next;
          });

          // Upload raw RGBA bytes directly to GPU — bypasses Canvas2D entirely
          engineRef.current.loadRawPixels(rgba, width, height);
          const ops = pendingGraphRef.current?.ops ?? editGraphRef.current.ops;
          engineRef.current.updateOps(ops);
          engineRef.current.updateLayers(layerStackRef.current.getLayers());
          pendingGraphRef.current = null;
          analysisDirtyRef.current = true;
          setLocalImageName(file.name);
          setHasImage(true);
          setPreviewUrl(null);
          return;
        }

        // Standard browser-decodable formats (JPEG, PNG, WebP)
        // Browser's Image element applies sRGB by default
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          if (!engineRef.current) {
            console.error('[Studio] Engine not initialized when image loaded');
            setError('Rendering engine not ready — please reload the page');
            URL.revokeObjectURL(url);
            return;
          }
          // Set source profile based on detected ICC or default to Adobe RGB
          const detectedMode = workingSpaceToMode(editGraphRef.current.working_space);
          engineRef.current.setSourceProfile(detectedMode);

          engineRef.current.loadImageElement(img);
          const ops = pendingGraphRef.current?.ops ?? editGraphRef.current.ops;
          engineRef.current.updateOps(ops);
          engineRef.current.updateLayers(layerStackRef.current.getLayers());
          pendingGraphRef.current = null;
          analysisDirtyRef.current = true;
          setLocalImageName(file.name);
          setHasImage(true);
          requestAnimationFrame(() => computeAsShotWb());
          setPreviewUrl(url);
          URL.revokeObjectURL(url);
        };
        img.onerror = () => {
          console.error('[Studio] Failed to decode image:', file.name, file.type);
          setError(`Cannot decode "${file.name}" — try JPEG, PNG, TIFF, or WebP`);
          URL.revokeObjectURL(url);
        };
        img.src = url;
      })
      .catch((err) => {
        const label = isTiff ? 'TIFF decode failed' : 'Image decode failed';
        console.error(`[Studio] ${label}:`, err);
        setError(`Failed to decode "${file.name}": ${err instanceof Error ? err.message : 'unknown error'}`);
      });
  }, [applyDetectedWorkingSpace, isDemo]);

  /* ── WebGL Canvas ──────────────────────────────────────── */

  const handleCanvasReady = useCallback((canvas: HTMLCanvasElement) => {
    // If a previous engine exists but was destroyed (React Strict Mode remount), discard it
    if (engineRef.current && !engineRef.current.destroyed) return;
    engineRef.current = null;
    try {
      const engine = new WebGLEngine(canvas);
      engineRef.current = engine;

      // Force an initial render so the canvas is painted immediately
      engine.render();

      // Attach pixel inspector and soft proof engine
      pixelInspectorRef.current.attach(engine);
      softProofEngineRef.current.attach(engine);

      // Throttled analysis pixel readback (10 Hz, dirty-gated) — ScopesDock handles computation
      engine.onAfterRender(() => {
        if (!analysisDirtyRef.current) return;
        const now = Date.now();
        if (now - lastAnalysisMsRef.current < 100) return;
        lastAnalysisMsRef.current = now;
        analysisDirtyRef.current = false;
        const analysis = engine.readAnalysisPixels();
        if (analysis) {
          setAnalysisPixels(analysis.pixels);
        }
      });

      // Init layer stack with source texture
      layerStackRef.current.initBackground('source');

      // Deferred image reload from persisted state
      const loadPending = (pending: string | File) => {
        pendingImageRef.current = null;
        if (typeof pending === 'string') {
          // Backend object key — server proxy images come back as sRGB JPEGs
          engine.setSourceProfile(0);
          engine.loadImage(pending).then(() => {
            setHasImage(true);
            requestAnimationFrame(() => computeAsShotWb());
            const ops = pendingGraphRef.current?.ops ?? editGraphRef.current.ops;
            engine.updateOps(ops);
            engine.updateLayers(layerStackRef.current.getLayers());
            pendingGraphRef.current = null;
            analysisDirtyRef.current = true;
          }).catch(() => {});
        } else {
          // File (from IndexedDB) — reuse local image load path
          handleLocalImageLoad(pending);
        }
      };

      const pending = pendingImageRef.current;
      if (pending) {
        loadPending(pending);
      } else if (pendingImagePromiseRef.current) {
        // IndexedDB read hasn't resolved yet — wait for it
        pendingImagePromiseRef.current.then((file) => {
          pendingImagePromiseRef.current = null;
          if (file && engineRef.current) {
            loadPending(file);
          }
        });
      }
    } catch (err) {
      console.error('[Studio] WebGL engine init failed:', err);
      setError('WebGL2 not available — cannot render image');
    }
  }, [handleLocalImageLoad]);

  /* ── v2 graph orchestration ──────────────────────────────── */

  /** Build the active graph: falls back to v1 when no meaningful layers */
  const toActiveGraph = useCallback((): CmsEditGraph | CmsEditGraphV2 => {
    const stack = layerStackRef.current;
    const rawGraph: CmsEditGraph | CmsEditGraphV2 = !stack.hasMeaningfulLayers()
      ? editGraph
      : stack.toV2Graph(
      editGraph.ops,
      editGraph.working_space ?? 'AdobeRGB1998',
      editGraph.global,
    );
    return isLocalSession ? rawGraph : sanitizeGraphForBackendParity(rawGraph);
  }, [editGraph, isLocalSession]);

  /* ── Auto-save edit graph ──────────────────────────────────── */

  useEffect(() => {
    if (editGraph.ops.length === 0 && !layerStackRef.current.hasMeaningfulLayers()) return;

    if (graphSaveTimerRef.current) clearTimeout(graphSaveTimerRef.current);
    graphSaveTimerRef.current = setTimeout(() => {
      const graphToSave = toActiveGraph();
      if (isLocalSession) {
        // Local sessions (demo + derivative) save v1 to sessionStorage
        saveDemoGraph(sessionId, editGraph);
      } else {
        api.cms.submitGraph(sessionId, graphToSave as any).catch(() => {});
      }
    }, isLocalSession ? 400 : 800);
  }, [editGraph, sessionId, isLocalSession, layers, toActiveGraph]);

  // Flush graph + UI state to sessionStorage on unmount (tab switch)
  useEffect(() => {
    return () => {
      if (isLocalSession) {
        saveDemoGraph(sessionId, editGraphRef.current);
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, isLocalSession]);

  /* ── Parity check — debounced after graph changes ─────────── */

  useEffect(() => {
    if (isLocalSession) return;
    if (editGraph.ops.length === 0 && !layerStackRef.current.hasMeaningfulLayers()) return;
    const timer = setTimeout(() => {
      api.cms.getParity(sessionId).then((p) => {
        if (p) setParityStatus(p);
      }).catch(() => {});
    }, 1200); // debounce 1.2s after last op change
    return () => clearTimeout(timer);
  }, [editGraph, layers, sessionId, isLocalSession]);

  /* ── Commit for Proof — Transaction Orchestrator ──────── */

  /** Persist graph, create + commit recipe, queue proof render, poll for result. */
  const finalizeCommit = useCallback(async () => {
    if (isCommitting || isDemo) return;
    if (parityStatus?.parity === 'preview_only') {
      const blockers = parityStatus.blockers.length > 0
        ? parityStatus.blockers.join(', ')
        : 'graph contains preview-only operations';
      setError(`Commit for proof blocked: ${blockers}`);
      return;
    }

    setIsCommitting(true);
    setProofStatus(null);
    setProofRenderId(null);
    setError(null);

    try {
      // 1. Save the current graph
      const graphToSubmit = toActiveGraph();
      const { graph } = await api.cms.submitGraph(sessionId, graphToSubmit as any);

      // 2. Create edit recipe from current session state
      const recipe = await api.cms.createEditRecipe(sessionId);

      // 3. Commit the recipe
      await api.cms.commitEditRecipe(recipe.id);

      // 4. Queue proof render
      const { render } = await api.cms.queueProofRender(sessionId, recipe.id);
      const renderId = render.render_id;
      setProofRenderId(renderId);

      // 5. Poll for proof completion
      let elapsed = 0;
      const MAX_POLL = 120_000;
      const INTERVAL = 3_000;

      proofPollRef.current = setInterval(async () => {
        elapsed += INTERVAL;
        const updated = await api.cms.getRender(renderId);

        if (updated?.status === 'succeeded') {
          if (proofPollRef.current) clearInterval(proofPollRef.current);
          proofPollRef.current = null;
          setProofStatus('succeeded');
          setIsCommitting(false);
        } else if (updated?.status === 'failed' || elapsed >= MAX_POLL) {
          if (proofPollRef.current) clearInterval(proofPollRef.current);
          proofPollRef.current = null;
          setProofStatus('failed');
          setError(updated?.error_message || 'Proof render timed out');
          setIsCommitting(false);
        }
      }, INTERVAL);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Commit for proof failed');
      setProofStatus('failed');
      setIsCommitting(false);
    }
  }, [sessionId, isCommitting, isDemo, toActiveGraph, parityStatus]);

  /**
   * Intelligent commit handler — intercepts click, evaluates LUT blockers,
   * offers auto-remediation via bake-all, re-validates, then finalizes.
   */
  const handleCommitClick = useCallback(async () => {
    if (isCommitting || isDemo) return;

    const blocked = isCommitBlocked(lutStates);

    if (!blocked) {
      await finalizeCommit();
      return;
    }

    // Offer auto-remediation via modal
    setCommitModal(true);
  }, [isCommitting, isDemo, lutStates, finalizeCommit]);

  /** Bake all missing/stale, re-validate, then auto-commit if clean. */
  const handleBakeAndCommit = useCallback(async () => {
    setCommitModal(false);

    if (bakeAllBusy || isCommitting) return;

    // Run bake-all with progress tracking
    const allLayers = layerStackRef.current.getLayers();
    setBakeAllBusy(true);
    setBakeAllProgress(null);
    try {
      const { total, failures } = await lutMgr.bakeAllMissing(
        allLayers,
        lutStates,
        2,
        (done, t) => setBakeAllProgress({ done, total: t }),
      );

      if (failures > 0) {
        console.warn(`[BakeAndCommit] ${failures}/${total} bakes failed`);
      }
    } finally {
      setBakeAllBusy(false);
      setBakeAllProgress(null);
    }

    // Re-validate after bake — use fresh status computation since React state may not have flushed
    const freshLayers = layerStackRef.current.getLayers();
    const freshMeta = (editGraphRef.current as any)?.meta?.luts as Record<string, Record<string, any>> | undefined;
    const freshStatuses = computeLayerLutStatuses({
      layers: freshLayers,
      meta: freshMeta,
      engine: engineRef.current ? {
        hasCurvesLut: (k) => engineRef.current!.hasCurvesLut?.(k) ?? false,
        hasHslLut: (k) => engineRef.current!.hasHslLut?.(k) ?? false,
      } : null,
      mgr: {
        isBaking: (layerId, opType, quality) => lutMgr.isBaking(layerId, opType, quality),
        getError: (layerId, opType) => lutMgr.getError(layerId, opType),
      },
      hash: { hashCurves: hashCurvesPoints, hashHsl: hashHslParams },
    });

    if (isCommitBlocked(freshStatuses)) {
      setError('Some LUTs failed to bake. Resolve errors before committing.');
      return;
    }

    await finalizeCommit();
  }, [bakeAllBusy, isCommitting, lutStates, lutMgr, finalizeCommit]);

  /* ── Auto-save UI state ──────────────────────────────────── */

  useEffect(() => {
    if (uiSaveTimerRef.current) clearTimeout(uiSaveTimerRef.current);
    uiSaveTimerRef.current = setTimeout(() => {
      // Merge with existing state (ScopesDock saves its own fields)
      const existing = loadUiState(sessionId);
      const state: StudioUiState = {
        ...existing,
        activeTool,
        zoom,
        brushSize,
        brushHardness,
        brushOpacity,
        brushFlow,
        blendMode,
        showHistogram: existing?.showHistogram ?? true,
      };
      saveUiState(sessionId, state);
    }, 300);
  }, [activeTool, zoom, brushSize, brushHardness, brushOpacity, brushFlow, blendMode, sessionId]);

  /* ── Pixel inspector pointer integration ──────────────────── */

  const handleCanvasPointerMove = useCallback(
    (e: PointerEvent, imgX: number, imgY: number) => {
      toolPointerMove(e, imgX, imgY);
      pixelInspectorRef.current.sampleAt(imgX, imgY);
    },
    [toolPointerMove],
  );

  /* ── Overlay drawing ────────────────────────────────────────── */

  const overlayDraw: OverlayDrawFn = useCallback((ctx, vp) => {
    /** Convert source-texture image-space coordinates to screen-space.
     *  Applies inverse scale edit-op transform before viewport projection. */
    const toScreen = (ix: number, iy: number) => {
      let ox = ix;
      let oy = iy;
      // If scale edit-op is active, map source coords → output (display) coords
      // Inverse of: sourceUV = outputUV/s + 0.5*(1-1/s) - offset
      // → outputUV = (sourceUV - 0.5*(1-1/s) + offset) * s
      if (scaleTransform) {
        const { scale: s, offsetX: sox, offsetY: soy } = scaleTransform;
        const w = vp.imageWidth;
        const h = vp.imageHeight;
        const invS = 1 / s;
        const cx = 0.5 * (1 - invS);
        ox = (ix / w - cx + sox) * s * w;
        oy = (iy / h - cx + soy) * s * h;
      }
      return {
        x: ox * vp.zoom + vp.panX,
        y: oy * vp.zoom + vp.panY,
      };
    };

    // Marquee selection — dashed rectangle or ellipse (marching ants)
    if (marqueePreviewRect) {
      const p1 = toScreen(marqueePreviewRect.x1, marqueePreviewRect.y1);
      const p2 = toScreen(marqueePreviewRect.x2, marqueePreviewRect.y2);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      if (marqueeShape === 'ellipse') {
        const cx = (p1.x + p2.x) / 2;
        const cy = (p1.y + p2.y) / 2;
        const rx = Math.abs(p2.x - p1.x) / 2;
        const ry = Math.abs(p2.y - p1.y) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
      }
      ctx.setLineDash([]);
    }


    // Crop overlay — dim outside, white dashed border, rule-of-thirds grid.
    // Crop rect is in output-space (not source-space) because the crop shader
    // runs after scale in the pipeline. Use direct viewport projection (no scale transform).
    if (cropRect && activeTool === 'crop') {
      const toScreenDirect = (ix: number, iy: number) => ({
        x: ix * vp.zoom + vp.panX,
        y: iy * vp.zoom + vp.panY,
      });
      const cx = cropRect.x * vp.imageWidth;
      const cy = cropRect.y * vp.imageHeight;
      const cw = cropRect.w * vp.imageWidth;
      const ch = cropRect.h * vp.imageHeight;
      const p1 = toScreenDirect(cx, cy);
      const p2 = toScreenDirect(cx + cw, cy + ch);
      const sw = p2.x - p1.x;
      const sh = p2.y - p1.y;

      // Dim outside crop
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      const imgP1 = toScreenDirect(0, 0);
      const imgP2 = toScreenDirect(vp.imageWidth, vp.imageHeight);
      // Top
      ctx.fillRect(imgP1.x, imgP1.y, imgP2.x - imgP1.x, p1.y - imgP1.y);
      // Bottom
      ctx.fillRect(imgP1.x, p2.y, imgP2.x - imgP1.x, imgP2.y - p2.y);
      // Left
      ctx.fillRect(imgP1.x, p1.y, p1.x - imgP1.x, sh);
      // Right
      ctx.fillRect(p2.x, p1.y, imgP2.x - p2.x, sh);

      // Crop border
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(p1.x, p1.y, sw, sh);
      ctx.setLineDash([]);

      // Rule of thirds
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 0.5;
      for (let i = 1; i <= 2; i++) {
        const fx = p1.x + (sw * i) / 3;
        const fy = p1.y + (sh * i) / 3;
        ctx.beginPath(); ctx.moveTo(fx, p1.y); ctx.lineTo(fx, p2.y); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(p1.x, fy); ctx.lineTo(p2.x, fy); ctx.stroke();
      }

      // Corner handles (4px squares)
      ctx.fillStyle = '#fff';
      const hs = 4;
      for (const [hx, hy] of [[p1.x, p1.y], [p2.x, p1.y], [p1.x, p2.y], [p2.x, p2.y]]) {
        ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
      }
      // Edge midpoint handles
      for (const [hx, hy] of [
        [p1.x + sw / 2, p1.y], [p1.x + sw / 2, p2.y],
        [p1.x, p1.y + sh / 2], [p2.x, p1.y + sh / 2],
      ]) {
        ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
      }
    }

    // Straighten / Ruler line preview
    if (linePreview) {
      const s = toScreen(linePreview.x1, linePreview.y1);
      const e = toScreen(linePreview.x2, linePreview.y2);

      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(e.x, e.y);
      ctx.stroke();

      // Angle / distance label at midpoint
      const dx = linePreview.x2 - linePreview.x1;
      const dy = linePreview.y2 - linePreview.y1;
      const angle = Math.atan2(dy, dx) * (180 / Math.PI);
      const dist = Math.sqrt(dx * dx + dy * dy);
      const mx = (s.x + e.x) / 2;
      const my = (s.y + e.y) / 2;
      ctx.fillStyle = '#fff';
      ctx.font = '11px monospace';
      const label = activeTool === 'straighten'
        ? `${angle.toFixed(1)}°`
        : `${dist.toFixed(0)}px / ${angle.toFixed(1)}°`;
      ctx.fillText(label, mx + 8, my - 6);
    }

    // Lasso selection — polyline through points
    if (lassoPoints.length >= 2) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      const first = toScreen(lassoPoints[0].x, lassoPoints[0].y);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < lassoPoints.length; i++) {
        const p = toScreen(lassoPoints[i].x, lassoPoints[i].y);
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Close indicator — small circle when cursor near start
      if (lassoPoints.length > 3) {
        const startPt = toScreen(lassoPoints[0].x, lassoPoints[0].y);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.beginPath();
        ctx.arc(startPt.x, startPt.y, 6, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Clone stamp / healing brush — source crosshair
    if (cloneSourcePos && (activeTool === 'cloneStamp' || activeTool === 'healingBrush')) {
      const sp = toScreen(cloneSourcePos.x, cloneSourcePos.y);
      // Snap to half-pixel for crisp 1px lines on Canvas2D
      const sx = Math.round(sp.x) + 0.5;
      const sy = Math.round(sp.y) + 0.5;
      ctx.strokeStyle = '#DAA520'; // gold
      ctx.lineWidth = 1;
      const sz = 8;
      ctx.beginPath();
      ctx.moveTo(sx - sz, sy); ctx.lineTo(sx + sz, sy);
      ctx.moveTo(sx, sy - sz); ctx.lineTo(sx, sy + sz);
      ctx.stroke();
      // Small circle around crosshair center for visibility
      ctx.beginPath();
      ctx.arc(sx, sy, 3, 0, Math.PI * 2);
      ctx.stroke();

      // During painting: second crosshair at current source sampling pos
      if (cloneCurrentSourcePos) {
        const cp = toScreen(cloneCurrentSourcePos.x, cloneCurrentSourcePos.y);
        const cx = Math.round(cp.x) + 0.5;
        const cy = Math.round(cp.y) + 0.5;
        ctx.strokeStyle = 'rgba(218, 165, 32, 0.6)';
        ctx.beginPath();
        ctx.moveTo(cx - sz, cy); ctx.lineTo(cx + sz, cy);
        ctx.moveTo(cx, cy - sz); ctx.lineTo(cx, cy + sz);
        ctx.stroke();
      }
    }

    // Free transform — bounding box + handles
    if (freeTransformState && activeTool === 'freeTransform') {
      const ft = freeTransformState;
      const tl = toScreen(ft.x, ft.y);
      const br = toScreen(ft.x + ft.width, ft.y + ft.height);
      const w = br.x - tl.x;
      const h = br.y - tl.y;

      // Bounding box
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(tl.x, tl.y, w, h);
      ctx.setLineDash([]);

      // Handles (5x5 filled squares)
      ctx.fillStyle = '#fff';
      const hs = 5;
      for (const handle of ft.handles) {
        const hp = toScreen(handle.x, handle.y);
        ctx.fillRect(hp.x - hs / 2, hp.y - hs / 2, hs, hs);
      }

      // Rotation handle: circle above top-center
      const tcH = ft.handles.find((h) => h.handle === 'tc');
      if (tcH) {
        const tcp = toScreen(tcH.x, tcH.y);
        const rotY = tcp.y - 30;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(tcp.x, tcp.y);
        ctx.lineTo(tcp.x, rotY);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(tcp.x, rotY, 4, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Anchor crosshair at center
      const cx = (tl.x + br.x) / 2;
      const cy = (tl.y + br.y) / 2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy); ctx.lineTo(cx + 6, cy);
      ctx.moveTo(cx, cy - 6); ctx.lineTo(cx, cy + 6);
      ctx.stroke();

      // Rotation label
      if (Math.abs(ft.rotation) > 0.1) {
        ctx.fillStyle = '#fff';
        ctx.font = '11px monospace';
        ctx.fillText(`${ft.rotation.toFixed(1)}°`, cx + 10, cy - 10);
      }
    }

    // Perspective — quadrilateral + corner handles + grid
    if (perspectiveCorners && activeTool === 'perspective') {
      const c = perspectiveCorners;
      const corners = [
        toScreen(c.tl.x, c.tl.y),
        toScreen(c.tr.x, c.tr.y),
        toScreen(c.br.x, c.br.y),
        toScreen(c.bl.x, c.bl.y),
      ];

      // Quadrilateral outline
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);

      // 3x3 grid lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 0.5;
      for (let i = 1; i <= 2; i++) {
        const t = i / 3;
        // Horizontal lines
        const lx = corners[0].x + (corners[3].x - corners[0].x) * t;
        const ly = corners[0].y + (corners[3].y - corners[0].y) * t;
        const rx = corners[1].x + (corners[2].x - corners[1].x) * t;
        const ry = corners[1].y + (corners[2].y - corners[1].y) * t;
        ctx.beginPath();
        ctx.moveTo(lx, ly); ctx.lineTo(rx, ry);
        ctx.stroke();
        // Vertical lines
        const tx = corners[0].x + (corners[1].x - corners[0].x) * t;
        const ty = corners[0].y + (corners[1].y - corners[0].y) * t;
        const bx = corners[3].x + (corners[2].x - corners[3].x) * t;
        const by = corners[3].y + (corners[2].y - corners[3].y) * t;
        ctx.beginPath();
        ctx.moveTo(tx, ty); ctx.lineTo(bx, by);
        ctx.stroke();
      }

      // Corner handles (6x6 squares)
      ctx.fillStyle = '#fff';
      const hs = 6;
      for (const corner of corners) {
        ctx.fillRect(corner.x - hs / 2, corner.y - hs / 2, hs, hs);
      }
    }
    // On-canvas color tool zone indicator + drag origin crosshair
    if (colorToolZone && (activeTool === 'levelsTool' || activeTool === 'curvesTool'
      || activeTool === 'hslTool' || activeTool === 'colorGrading')) {
      // Draw zone label near top-left of canvas
      ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.fillRect(10, 10, 160, 28);
      ctx.fillStyle = '#FFD700';
      ctx.font = '13px monospace';
      ctx.fillText(`Zone: ${colorToolZone}`, 18, 30);
    }

    // Gradient mask preview — line (linear) or circle (radial)
    if (gradientPreview) {
      const s = toScreen(gradientPreview.start.x, gradientPreview.start.y);
      const e = toScreen(gradientPreview.end.x, gradientPreview.end.y);
      const dx = e.x - s.x;
      const dy = e.y - s.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      ctx.save();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);

      if (gradientPreview.type === 'radial') {
        // Circle from start with radius = drag distance
        ctx.beginPath();
        ctx.arc(s.x, s.y, dist, 0, Math.PI * 2);
        ctx.stroke();
        // Crosshair at center
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(s.x - 6, s.y); ctx.lineTo(s.x + 6, s.y);
        ctx.moveTo(s.x, s.y - 6); ctx.lineTo(s.x, s.y + 6);
        ctx.stroke();
      } else {
        // Line from start to end
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(e.x, e.y);
        ctx.stroke();
        // Start/end markers
        ctx.setLineDash([]);
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(s.x, s.y, 3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(e.x, e.y, 3, 0, Math.PI * 2); ctx.fill();
      }

      // Shadow pass for contrast against bright images
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = 6;
      if (gradientPreview.type === 'radial') {
        ctx.beginPath();
        ctx.arc(s.x, s.y, dist, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(e.x, e.y);
        ctx.stroke();
      }

      ctx.restore();
    }

    // Selection mask — marching ants along mask boundary
    const engine = engineRef.current;
    if (engine?.selectionMaskData) {
      const md = engine.selectionMaskData;
      const mw = engine.selectionMaskWidth;
      const mh = engine.selectionMaskHeight;

      // Determine visible image-space region to avoid scanning entire mask
      const visX0 = Math.max(0, Math.floor(-vp.panX / vp.zoom) - 1);
      const visY0 = Math.max(0, Math.floor(-vp.panY / vp.zoom) - 1);
      const visX1 = Math.min(mw, Math.ceil((ctx.canvas.width / (window.devicePixelRatio || 1) - vp.panX) / vp.zoom) + 1);
      const visY1 = Math.min(mh, Math.ceil((ctx.canvas.height / (window.devicePixelRatio || 1) - vp.panY) / vp.zoom) + 1);

      // Helper: is pixel selected?
      const sel = (x: number, y: number) =>
        x >= 0 && x < mw && y >= 0 && y < mh && md[y * mw + x] >= 0.5;

      // Collect horizontal and vertical boundary runs for connected line segments.
      // Horizontal edges: scan each row boundary for runs of consecutive edges
      ctx.save();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();

      // Horizontal boundary edges (between row y-1 and row y)
      for (let y = visY0; y <= visY1; y++) {
        let runStart = -1;
        for (let x = visX0; x <= visX1; x++) {
          const above = sel(x, y - 1);
          const below = sel(x, y);
          const isEdge = above !== below;
          if (isEdge && runStart < 0) {
            runStart = x;
          } else if (!isEdge && runStart >= 0) {
            const p0 = toScreen(runStart, y);
            const p1 = toScreen(x, y);
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            runStart = -1;
          }
        }
        if (runStart >= 0) {
          const p0 = toScreen(runStart, y);
          const p1 = toScreen(Math.min(visX1, mw), y);
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
        }
      }

      // Vertical boundary edges (between column x-1 and column x)
      for (let x = visX0; x <= visX1; x++) {
        let runStart = -1;
        for (let y = visY0; y <= visY1; y++) {
          const left = sel(x - 1, y);
          const right = sel(x, y);
          const isEdge = left !== right;
          if (isEdge && runStart < 0) {
            runStart = y;
          } else if (!isEdge && runStart >= 0) {
            const p0 = toScreen(x, runStart);
            const p1 = toScreen(x, y);
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            runStart = -1;
          }
        }
        if (runStart >= 0) {
          const p0 = toScreen(x, runStart);
          const p1 = toScreen(x, Math.min(visY1, mh));
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
        }
      }

      ctx.stroke();
      // Shadow pass for contrast
      ctx.strokeStyle = '#000';
      ctx.lineDashOffset = 4;
      ctx.stroke();
      ctx.restore();
    }

  }, [marqueePreviewRect, marqueeShape, cropRect, activeTool, linePreview,
    lassoPoints, cloneSourcePos, cloneCurrentSourcePos,
    freeTransformState, perspectiveCorners, colorToolZone, gradientPreview, engineRef,
    scaleTransform]);

  /* ── Edit graph mutation ─────────────────────────────────── */

  const handleOpChange = useCallback(
    (op: CmsEditOpName, params: Record<string, unknown> | null) => {
      if (!isLocalSession && params !== null && !BACKEND_SAFE_GRAPH_OPS.has(op)) {
        setError(`"${op}" is not supported by CMS backend render/export yet`);
        return;
      }

      setEditGraph((prev) => {
        const next = {
          ...prev,
          ops:
            params === null
              ? prev.ops.filter((o) => o.op !== op)
              : [...prev.ops.filter((o) => o.op !== op), { op, params }],
        };

        // Push to history (may be v1 or v2 depending on layers)
        const label = params === null ? `Remove ${op}` : `Adjust ${op}`;
        historyRef.current.push(next, label);

        // Update WebGL engine for instant preview
        engineRef.current?.updateOps(next.ops);
        analysisDirtyRef.current = true;

        return next;
      });

      // Clear proof status on new edits
      if (proofStatus) {
        setProofStatus(null);
        setProofRenderId(null);
      }
    },
    [isDemo, proofStatus],
  );

  // Keep ref in sync so early callbacks (exposure commit, straighten) can call it
  handleOpChangeRef.current = handleOpChange;

  /* ── Undo/Redo ──────────────────────────────────────────── */

  /** Restore state from a history entry (handles both v1 and v2 graphs) */
  const restoreFromHistory = useCallback((entry: HistoryEntry) => {
    const graph = entry.editGraph;
    if (isCmsEditGraphV2(graph)) {
      // v2 graph: restore layers + base ops
      layerStackRef.current.fromV2Graph(graph);
      const v1View: CmsEditGraph = {
        working_space: graph.working_space,
        ...(graph.global ? { global: graph.global } : {}),
        ops: graph.base_ops,
      };
      setEditGraph(v1View);
      engineRef.current?.updateOps(v1View.ops);
      engineRef.current?.updateLayers(layerStackRef.current.getLayers());
    } else {
      // v1 graph: clear layers, restore ops
      setEditGraph(graph);
      engineRef.current?.updateOps(graph.ops);
      engineRef.current?.updateLayers([]);
    }
    analysisDirtyRef.current = true;
  }, []);

  const handleUndo = useCallback(() => {
    const entry = historyRef.current.undo();
    if (entry) restoreFromHistory(entry);
  }, [restoreFromHistory]);

  const handleRedo = useCallback(() => {
    const entry = historyRef.current.redo();
    if (entry) restoreFromHistory(entry);
  }, [restoreFromHistory]);

  const handleHistoryJump = useCallback((index: number) => {
    const entry = historyRef.current.jumpTo(index);
    if (entry) restoreFromHistory(entry);
  }, [restoreFromHistory]);

  /* ── Zoom ──────────────────────────────────────────────── */

  const handleZoomChange = useCallback((newZoom: number) => {
    setZoom(newZoom);
    engineRef.current?.viewport.setZoom(newZoom);
  }, []);

  const handleFit = useCallback(() => {
    engineRef.current?.viewport.fit();
    const percent = engineRef.current?.viewport.getZoomPercent() ?? 100;
    setZoom(percent);
  }, []);

  const handleActual = useCallback(() => {
    engineRef.current?.viewport.actual();
    setZoom(100);
  }, []);

  /* ── Layer operations ──────────────────────────────────── */

  const handleAddLayerPreset = useCallback((preset: AdjustmentPreset) => {
    if (!isLocalSession && BACKEND_UNSAFE_LAYER_PRESETS.has(preset)) {
      setError(`"${preset}" layer preset is not backend parity-safe yet`);
      return;
    }
    layerStackRef.current.addAdjustmentPreset(preset);
  }, [isLocalSession]);

  const handleDeleteLayer = useCallback((index: number) => {
    layerStackRef.current.removeLayer(index);
  }, []);

  const handleToggleLayerVisibility = useCallback((index: number) => {
    const layer = layerStackRef.current.getLayer(index);
    if (layer) layerStackRef.current.updateLayer(index, { visible: !layer.visible });
  }, []);

  const handleToggleLayerLock = useCallback((index: number) => {
    const layer = layerStackRef.current.getLayer(index);
    if (layer) layerStackRef.current.updateLayer(index, { locked: !layer.locked });
  }, []);

  const handleRenameLayer = useCallback((index: number, name: string) => {
    layerStackRef.current.renameLayer(index, name);
  }, []);

  const handleToggleMaskVisible = useCallback((index: number) => {
    layerStackRef.current.toggleMaskVisible(index);
  }, []);

  const handleToggleSolo = useCallback((index: number) => {
    layerStackRef.current.toggleSolo(index);
  }, []);

  const handleToggleMute = useCallback((index: number) => {
    layerStackRef.current.toggleMute(index);
  }, []);

  const handleClearSolos = useCallback(() => {
    layerStackRef.current.clearAllSolos();
  }, []);

  /* ── Bake-and-inject (via LutBakeManager) ─────────────── */

  /**
   * Called on every parameter mutation (slider drag, numeric input, etc.).
   * Updates layer stack immediately for instant WebGL preview, then schedules
   * background LUT bakes:
   *   - HSL: draft (180ms) for responsive preview + final (600ms) for commit-ready state
   *   - Curves: final (180ms) — no draft tier
   *
   * This ensures commit is almost never blocked: even without an explicit
   * pointer-release, the debounced final bake fires automatically.
   */
  const handleLayerOpChange = useCallback((
    layerId: string,
    opIndex: number,
    op: string,
    params: Record<string, unknown>,
  ) => {
    // 1. Update layer stack + graph immediately (raw params, no lut_object_key yet)
    const lyrs = layerStackRef.current.getLayers();
    const layer = lyrs.find((l) => l.id === layerId);
    if (!layer) return;

    layer.ops[opIndex] = { op, params: { ...params } };
    engineRef.current?.updateLayers(layerStackRef.current.getLayers());
    analysisDirtyRef.current = true;

    // Synchronous stale propagation — instant status update, same call frame
    if (LUT_DEPENDENT_OPS.has(op)) {
      setLutStates((prev) => markOpStale(prev, layerId, op as 'curves_v2' | 'hsl'));
    }

    // 2. Schedule background bakes (self-healing: commit-ready without manual intervention)
    if (autoBake && LUT_DEPENDENT_OPS.has(op)) {
      if (op === 'curves_v2') {
        // Curves: single-tier — schedule final with short debounce
        lutMgr.scheduleBake(layerId, 'curves_v2', opIndex, params, 'final', 180);
      } else if (op === 'hsl') {
        // HSL: two-tier — fast draft for preview + slower final for commit readiness
        lutMgr.scheduleBake(layerId, 'hsl', opIndex, params, 'draft', 180);
        lutMgr.scheduleBake(layerId, 'hsl', opIndex, params, 'final', 600);
      }
    }
  }, [autoBake, lutMgr]);

  /**
   * Called on pointerUp/release — cancels pending debounced bakes and fires
   * immediate final bake with definitive params. This guarantees the fastest
   * path to commit-ready state.
   */
  const handleLayerOpRelease = useCallback((
    layerId: string,
    opIndex: number,
    op: string,
    params: Record<string, unknown>,
  ) => {
    if (!autoBake || !LUT_DEPENDENT_OPS.has(op)) return;

    if (op === 'curves_v2') {
      lutMgr.cancelPending(layerId, 'curves_v2', 'final');
      void lutMgr.bakeNow(layerId, 'curves_v2', opIndex, params, 'final');
    } else if (op === 'hsl') {
      // Cancel both draft and final debounced — fire immediate final
      lutMgr.cancelPending(layerId, 'hsl', 'draft');
      lutMgr.cancelPending(layerId, 'hsl', 'final');
      void lutMgr.bakeNow(layerId, 'hsl', opIndex, params, 'final');
    }
  }, [autoBake, lutMgr]);

  /* ── LUT Status Computation (canonical standalone function) ── */

  // Recompute LUT states whenever editGraph or layers change
  useEffect(() => {
    const allLayers = layerStackRef.current.getLayers();
    const meta = (editGraph as any)?.meta?.luts as Record<string, Record<string, any>> | undefined;

    const nextStates = computeLayerLutStatuses({
      layers: allLayers,
      meta,
      engine: engineRef.current ? {
        hasCurvesLut: (k) => engineRef.current!.hasCurvesLut?.(k) ?? false,
        hasHslLut: (k) => engineRef.current!.hasHslLut?.(k) ?? false,
      } : null,
      mgr: {
        isBaking: (layerId, opType, quality) => lutMgr.isBaking(layerId, opType, quality),
        getError: (layerId, opType) => lutMgr.getError(layerId, opType),
      },
      hash: {
        hashCurves: hashCurvesPoints,
        hashHsl: hashHslParams,
      },
    });

    setLutStates(nextStates);

    // Query engine for fallback flags (client-baked preview when pinned not yet loaded)
    const flags = engineRef.current?.getFallbackFlags?.() ?? new Map();
    setFallbackFlags(flags);
    setIsUnpinned(engineRef.current?.hasAnyFallback?.() ?? false);
  }, [editGraph, layers, lutMgr, lutGeneration]);

  /** Bake all missing LUTs across all layers (concurrency capped at 2) */
  const handleBakeAllMissing = useCallback(async () => {
    if (bakeAllBusy) return;
    const allLayers = layerStackRef.current.getLayers();
    setBakeAllBusy(true);
    setBakeAllProgress(null);
    try {
      const { total, failures } = await lutMgr.bakeAllMissing(
        allLayers,
        lutStates,
        2,
        (done, t) => setBakeAllProgress({ done, total: t }),
      );
      if (failures > 0) {
        console.warn(`[BakeAll] ${failures}/${total} bakes failed`);
      }
    } finally {
      setBakeAllBusy(false);
      setBakeAllProgress(null);
    }
  }, [lutStates, lutMgr, bakeAllBusy]);

  /** One-click bake for a specific layer's curves op */
  const handleBakeCurvesForLayer = useCallback((layerId: string) => {
    const layer = layerStackRef.current.getLayers().find((l) => l.id === layerId);
    if (!layer) return;
    const opIdx = layer.ops.findIndex((o) => o.op === 'curves_v2');
    if (opIdx >= 0) void lutMgr.bakeNow(layerId, 'curves_v2', opIdx, layer.ops[opIdx].params, 'final');
  }, [lutMgr]);

  /** One-click bake for a specific layer's HSL op (draft 17) */
  const handleBakeHsl17ForLayer = useCallback((layerId: string) => {
    const layer = layerStackRef.current.getLayers().find((l) => l.id === layerId);
    if (!layer) return;
    const opIdx = layer.ops.findIndex((o) => o.op === 'hsl');
    if (opIdx >= 0) void lutMgr.bakeNow(layerId, 'hsl', opIdx, layer.ops[opIdx].params, 'draft');
  }, [lutMgr]);

  /** One-click bake for a specific layer's HSL op (final 33) */
  const handleBakeHsl33ForLayer = useCallback((layerId: string) => {
    const layer = layerStackRef.current.getLayers().find((l) => l.id === layerId);
    if (!layer) return;
    const opIdx = layer.ops.findIndex((o) => o.op === 'hsl');
    if (opIdx >= 0) void lutMgr.bakeNow(layerId, 'hsl', opIdx, layer.ops[opIdx].params, 'final');
  }, [lutMgr]);

  /* ── Preview render ──────────────────────────────────────── */

  const handlePreview = useCallback(async () => {
    if (isRendering) return;
    if (!isDemo && parityStatus?.parity === 'preview_only') {
      const blockers = parityStatus.blockers.length > 0
        ? parityStatus.blockers.join(', ')
        : 'graph contains preview-only operations';
      setError(`Preview render blocked: ${blockers}`);
      return;
    }
    setIsRendering(true);
    setError(null);

    try {
      const graphToSubmit = toActiveGraph();
      const { graph } = await api.cms.submitGraph(sessionId, graphToSubmit as any);
      const { render } = await api.cms.queuePreview(sessionId, graph.graph_sha256, 2048);

      let elapsed = 0;
      const MAX_POLL = 60_000;
      const INTERVAL = 2_000;

      pollRef.current = setInterval(async () => {
        elapsed += INTERVAL;
        const updated = await api.cms.getRender(render.render_id);

        const outputObjectKey = updated?.output_object_key ?? updated?.out_object_key;
        if (updated?.status === 'succeeded' && outputObjectKey) {
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          setPreviewUrl(outputObjectKey);
          setIsRendering(false);
        } else if (updated?.status === 'failed' || elapsed >= MAX_POLL) {
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          setError(updated?.error_message || 'Preview render timed out');
          setIsRendering(false);
        }
      }, INTERVAL);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Preview failed');
      setIsRendering(false);
    }
  }, [sessionId, isRendering, toActiveGraph, isDemo, parityStatus]);

  /* ── Export Image (local save to desktop) ────────────────── */

  const handleExportImage = useCallback((format: 'png' | 'jpeg' | 'tiff' | 'webp') => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.render();
    const canvas = engine.canvas;
    if (!canvas) return;

    const mimeMap: Record<string, string> = {
      png: 'image/png',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      tiff: 'image/png', // browsers can't encode TIFF — export as PNG with .tiff hint
    };
    const extMap: Record<string, string> = { png: 'png', jpeg: 'jpg', tiff: 'tif', webp: 'webp' };
    const mime = mimeMap[format] ?? 'image/png';
    const ext = extMap[format] ?? 'png';
    const quality = format === 'jpeg' ? 0.95 : undefined;
    const ts = new Date().toISOString().slice(0, 19).replace(/[:.]/g, '-');

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chroma-export-${ts}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, mime, quality);
  }, []);

  /* ── Create Master (export) ──────────────────────────────── */

  const handleExport = useCallback(async () => {
    if (isExporting || exportDone) return;
    if (!isDemo && parityStatus?.parity === 'preview_only') {
      const blockers = parityStatus.blockers.length > 0
        ? parityStatus.blockers.join(', ')
        : 'graph contains preview-only operations';
      setError(`Create Master blocked: ${blockers}`);
      return;
    }
    setIsExporting(true);
    setShowExportPanel(true);
    setError(null);

    try {
      const graphToSubmit = toActiveGraph();
      const { graph } = await api.cms.submitGraph(sessionId, graphToSubmit as any);
      await api.cms.updateStatus(sessionId, 'exporting');
      const profileSha = session?.cpc_snapshot_sha256;
      if (!profileSha || !/^[a-f0-9]{64}$/i.test(profileSha)) {
        throw new Error('Session is missing a valid export profile hash (cpc_snapshot_sha256)');
      }
      const workingSpace = isCmsEditGraphV2(graphToSubmit)
        ? graphToSubmit.working_space
        : graphToSubmit.working_space;
      const exportSpec = {
        schema: 'cms.export_spec.v1',
        format: 'tiff',
        bit_depth: 16,
        color_space: workingSpace,
        embed_icc_profile_sha256: profileSha.toLowerCase(),
        dpi: { x: 300, y: 300 },
        resample: { enabled: false },
        no_stretch: true,
      };
      const { render } = await api.cms.exportMaster(sessionId, graph.graph_sha256, exportSpec);

      let elapsed = 0;
      const MAX_POLL = 180_000;
      const INTERVAL = 2_000;

      pollRef.current = setInterval(async () => {
        elapsed += INTERVAL;
        const updated = await api.cms.getRender(render.render_id);

        if (updated?.status === 'succeeded') {
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          setExportRender(updated);

          const manifests = await api.cms.listManifests(sessionId);
          if (manifests.length > 0) {
            const latestManifest = [...manifests].sort(
              (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
            )[0];
            setExportManifest(latestManifest);
          }

          setIsExporting(false);
          setExportDone(true);
        } else if (updated?.status === 'failed' || elapsed >= MAX_POLL) {
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          setError(updated?.error_message || 'Export timed out');
          setIsExporting(false);
        }
      }, INTERVAL);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Export failed');
      setIsExporting(false);
    }
  }, [sessionId, isExporting, exportDone, session, isDemo, parityStatus, toActiveGraph]);

  /* ── Open New File (as new tab) ────────────────────────────── */

  const handleOpenNewFile = useCallback(async (file: File) => {
    const newId = crypto.randomUUID();
    const label = file.name.replace(/\.[^.]+$/, '').slice(0, 24) || 'Untitled';

    // Store the file to IndexedDB so the new StudioShell instance picks it up
    try {
      await putImage(newId, file, { filename: file.name, mime: file.type || 'application/octet-stream' });

      // Also persist the current session's image so tab-switch back can restore it
      const currentFile = sourceFileRef.current;
      if (currentFile) {
        const currentKey = isDemo ? 'demo' : sessionId;
        await putImage(currentKey, currentFile, { filename: currentFile.name, mime: currentFile.type || 'application/octet-stream' });
      }
    } catch { /* IndexedDB may fail */ }

    // Open a new master tab — PersistentStudio remounts StudioShell with key={newId}
    addTab({ sessionId: newId, label, kind: 'local' });
  }, [sessionId, addTab, isDemo]);

  /* ── Create Derivative ────────────────────────────────────── */

  const handleCreateDerivative = useCallback(async () => {
    const newId = crypto.randomUUID();
    const label = `Derivative-${Date.now().toString(36).slice(-4)}`;

    // 1. Store the image blob to IndexedDB for the derivative + persist master for tab-switch resume
    try {
      const file = sourceFileRef.current;
      if (file) {
        // Store derivative's copy
        await putImage(newId, file, { filename: file.name, mime: file.type || 'application/octet-stream' });
        // Also persist the master/current session so tab-switch back can restore it
        const masterKey = isDemo ? 'demo' : sessionId;
        await putImage(masterKey, file, { filename: file.name, mime: file.type || 'application/octet-stream' });
      } else if (!isLocalSession && session?.input_object_key) {
        // Backend sessions — fetch the image from the server and store it for derivative
        const resp = await fetch(session.input_object_key);
        if (resp.ok) {
          const blob = await resp.blob();
          const filename = session.input_object_key.split('/').pop() ?? 'source';
          await putImage(newId, blob, { filename, mime: blob.type || 'application/octet-stream' });
        }
      }
    } catch { /* IndexedDB / fetch may fail */ }

    // 2. Copy the current edit graph to sessionStorage for the new session
    try {
      saveDemoGraph(newId, editGraph);
    } catch { /* sessionStorage may be unavailable */ }

    // 3. Open the derivative tab
    addTab({
      sessionId: newId,
      label,
      kind: 'derivative',
      parentSessionId: sessionId,
    });
  }, [sessionId, addTab, isDemo, isLocalSession, editGraph, session]);

  /* ── Transfer Assets ────────────────────────────────────── */

  const handleTransferAssets = useCallback(async () => {
    const transferId = sessionId;
    const parentId = activeTab?.parentSessionId ?? null;

    // 1. Store both image blobs under transfer keys in IndexedDB
    try {
      // Derivative image (current tab)
      const derivImg = await getImage(sessionId);
      if (derivImg) {
        await putImage(`transfer-deriv-${transferId}`, derivImg.blob, {
          filename: derivImg.filename,
          mime: derivImg.mime,
        });
      }
      // Master image (parent tab)
      if (parentId) {
        const masterKey = parentId === 'demo' ? 'demo' : parentId;
        const masterImg = await getImage(masterKey);
        if (masterImg) {
          await putImage(`transfer-master-${transferId}`, masterImg.blob, {
            filename: masterImg.filename,
            mime: masterImg.mime,
          });
        }
      }
    } catch { /* IndexedDB may fail */ }

    // 2. Store transfer metadata in sessionStorage
    try {
      const transferData = {
        sourceSessionId: sessionId,
        parentSessionId: parentId,
        label: activeTab?.label ?? 'Derivative',
        timestamp: new Date().toISOString(),
      };
      sessionStorage.setItem(`cms-transfer-${transferId}`, JSON.stringify(transferData));
    } catch { /* sessionStorage may be unavailable */ }

    // 3. Close the derivative tab and minimize the studio
    closeTab(sessionId);
    minimizeStudio();

    // 4. Navigate to asset intake with transfer param
    router.push(`/capture/new?transfer=${transferId}`);
  }, [sessionId, activeTab, closeTab, minimizeStudio, router]);

  /* ── Render ──────────────────────────────────────────────── */

  return (
    <div className="flex h-full flex-col bg-arc-black">
      {/* Top toolbar */}
      <StudioToolbar
        mode={mode}
        onModeChange={setMode}
        onCreateDerivative={handleCreateDerivative}
        onTransferAssets={handleTransferAssets}
        onCommitProof={handleCommitClick}
        isRendering={isRendering}
        isExporting={isExporting}
        isCommitting={isCommitting}
        isBaking={bakeAllBusy}
        exportDone={exportDone}
        sessionId={sessionId}
        canUndo={historyRef.current.canUndo()}
        canRedo={historyRef.current.canRedo()}
        onUndo={handleUndo}
        onRedo={handleRedo}
        parityStatus={parityStatus}
        proofRenderId={proofRenderId}
        proofStatus={proofStatus}
        isDerivativeTab={activeTab?.kind === 'derivative'}
        isDemo={isLocalSession}
        onToggleNlBar={() => setShowNlBar((v) => !v)}
        nlBarOpen={showNlBar}
        onOpenFile={handleOpenNewFile}
        workingSpace={editGraph.working_space}
        onGenerateProof={() => setShowProofPanel((v) => !v)}
        proofPanelOpen={showProofPanel}
        onExportImage={handleExportImage}
        onTogglePhotomerge={() => setShowPhotomerge((v) => !v)}
        photomergeOpen={showPhotomerge}
      />

      {/* Tab bar — only visible when multiple tabs */}
      <StudioTabs />

      {/* Main area: left sidebar (full height) + right content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left sidebar — extends from header to bottom */}
        <aside className={`w-[300px] shrink-0 overflow-y-auto border-r border-arc-border-1 bg-arc-bg-1 ${showProofPanel ? 'hidden' : ''}`}>
          {mode === 'capture' ? (
            <CapturePanel />
          ) : (
            <>
              {/* Scopes dock — tabbed histogram/waveform/vectorscope/inspector */}
              <ScopesDock
                analysisPixels={analysisPixels}
                analysisWidth={256}
                analysisHeight={256}
                pixelInspector={pixelInspectorRef.current}
                softProofEnabled={softProofEnabled}
                onHistogramUpdate={setHistogramData}
                sessionId={sessionId}
                session={session}
              />

              {/* Photomerge panel */}
              {showPhotomerge && (
                <div className="p-2">
                  <PhotomergePanel
                    onMergeComplete={(downloadUrl, fileName) => {
                      const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
                      const headers: Record<string, string> = {};
                      if (token) headers['Authorization'] = `Bearer ${token}`;
                      fetch(downloadUrl, { headers })
                        .then((res) => res.blob())
                        .then((blob) => {
                          const file = new File([blob], fileName, { type: 'image/tiff' });
                          handleLocalImageLoad(file);
                        })
                        .catch((err) => console.error('[Photomerge] Failed to load result:', err));
                    }}
                    onClose={() => setShowPhotomerge(false)}
                  />
                </div>
              )}

              {/* Edit panels */}
              <EditSidebar
                editGraph={editGraph}
                onChange={handleOpChange}
                histogramData={histogramData}
                backendSafeOnly={!isLocalSession}
                imageWidth={engineRef.current?.sourceWidth ?? 0}
                imageHeight={engineRef.current?.sourceHeight ?? 0}
                sessionId={sessionId}
                activeTool={activeTool}
                onSetTool={(tool) => setActiveTool(tool as any)}
                eyedropperColor={eyedropperColor}
                asShotTemp={asShotTemp}
                asShotTint={asShotTint}
              />

              {/* Layer panel */}
              <LayerPanel
                layers={layers}
                activeIndex={activeLayerIdx}
                onSelect={(i) => layerStackRef.current.setActiveLayer(i)}
                onToggleVisibility={handleToggleLayerVisibility}
                onToggleLock={handleToggleLayerLock}
                onOpacityChange={(i, o) => layerStackRef.current.updateLayer(i, { opacity: o })}
                onBlendModeChange={(i, m) => layerStackRef.current.updateLayer(i, { blendMode: m })}
                onAddLayerPreset={handleAddLayerPreset}
                onDeleteLayer={handleDeleteLayer}
                onMoveLayer={(f, t) => layerStackRef.current.moveLayer(f, t)}
                onRenameLayer={handleRenameLayer}
                onToggleMaskVisible={handleToggleMaskVisible}
                onToggleSolo={handleToggleSolo}
                onToggleMute={handleToggleMute}
                onClearSolos={handleClearSolos}
                onMergeDown={() => { layerStackRef.current.mergeDown(); engineRef.current?.render(); }}
                onFlatten={() => { layerStackRef.current.flatten(); engineRef.current?.render(); }}
                onAddMask={(i) => { layerStackRef.current.addMaskToLayer(i); }}
                maskThumbnails={maskThumbnails}
                lutStates={lutStates}
                fallbackFlags={fallbackFlags}
                onBakeCurves={handleBakeCurvesForLayer}
                onBakeHsl17={handleBakeHsl17ForLayer}
                onBakeHsl33={handleBakeHsl33ForLayer}
                onBakeAllMissing={handleBakeAllMissing}
                bakeAllBusy={bakeAllBusy}
                bakeAllProgress={bakeAllProgress}
                autoBake={autoBake}
                onAutoBakeChange={setAutoBake}
                backendSafeOnly={!isLocalSession}
              />

              {/* History panel */}
              <div className="border-t border-arc-border-1">
                <div className="px-3 py-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-arc-text-3">History</span>
                </div>
                <HistoryPanel
                  entries={historyEntries}
                  currentIndex={historyIndex}
                  onJumpTo={handleHistoryJump}
                />
              </div>
            </>
          )}
        </aside>

        {/* Right content: tool palette + canvas area */}
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* AI Edit bar — inline, only spans the canvas column */}
          {showNlBar && (
            <div className="shrink-0 flex items-center gap-3 h-9 px-3 bg-arc-bg-2 border-b border-arc-border-1">
              <div className="flex items-center gap-1.5 shrink-0">
                <svg className="h-3.5 w-3.5 text-arc-gold-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                </svg>
                <span className="text-[11px] text-arc-gold-1 font-semibold tracking-wide">AI</span>
              </div>
              <div className="flex-1 min-w-0 relative">
                <input
                  type="text"
                  value={nlCommand}
                  onChange={(e) => setNlCommand(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleNlSubmit();
                    if (e.key === 'Escape') setShowNlBar(false);
                  }}
                  placeholder="make it warmer, boost shadows, add contrast..."
                  autoFocus
                  disabled={nlProcessing}
                  className="w-full bg-arc-bg-3 border border-arc-border-1 focus:border-arc-gold-border rounded-[var(--arc-radius-small)] px-2.5 py-1 text-[11px] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none transition-colors"
                />
              </div>
              {nlProcessing && (
                <span className="w-3.5 h-3.5 shrink-0 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
              )}
              {nlResult && (
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${nlResult.confidence > 0.7 ? 'bg-arc-success-dim text-arc-success' : 'bg-arc-warning-dim text-arc-warning'}`}>
                  {Math.round(nlResult.confidence * 100)}% &middot; {nlResult.ops.length} op{nlResult.ops.length !== 1 ? 's' : ''}
                </span>
              )}
              <button
                onClick={() => setShowNlBar(false)}
                className="shrink-0 rounded-[var(--arc-radius-small)] border border-arc-border-1 bg-arc-bg-3 px-1.5 py-0.5 text-[10px] font-medium text-arc-text-3 hover:text-arc-text-1 hover:border-arc-text-3 transition-colors"
              >
                ESC
              </button>
            </div>
          )}

          {/* Tool palette — horizontal bar */}
          <ToolPalette
            activeTool={activeTool}
            onToolChange={setActiveTool}
            backendSafeOnly={!isLocalSession}
          />

          {/* Center canvas + tool options */}
          <div className="flex flex-1 flex-col overflow-hidden">
          <ToolOptionsBar
            activeTool={activeTool}
            brushSize={brushSize}
            onBrushSizeChange={setBrushSize}
            brushHardness={brushHardness}
            onBrushHardnessChange={setBrushHardness}
            brushOpacity={brushOpacity}
            onBrushOpacityChange={setBrushOpacity}
            brushFlow={brushFlow}
            onBrushFlowChange={setBrushFlow}
            blendMode={blendMode}
            onBlendModeChange={setBlendMode}
            gradientType={gradientType}
            onGradientTypeChange={setGradientType}
            gradientDirection={gradientDirection}
            onGradientDirectionChange={setGradientDirection}
            softProofEnabled={softProofEnabled}
            onSoftProofToggle={() => setSoftProofEnabled((v) => !v)}
            gamutWarningEnabled={gamutWarningEnabled}
            onGamutWarningToggle={() => setGamutWarningEnabled((v) => !v)}
            cropAspect={cropAspect}
            onCropAspectChange={setCropAspect}
            hasCropPreview={cropRect != null && cropRect.w > 0.01 && cropRect.h > 0.01}
            hasCropApplied={editGraph.ops.some((o) => o.op === 'crop')}
            onCropApply={handleCropApply}
            onCropCancel={handleCropCancel}
            onCropClear={handleCropClear}
            wbSampleRadius={wbSampleRadius}
            onWbSampleRadiusChange={setWbSampleRadius}
            curvesChannel={curvesChannel}
            onCurvesChannelChange={setCurvesChannel}
            hslTargetHue={hslTargetHue}
            onHslTargetHueChange={setHslTargetHue}
            rangeMaskMin={rangeMaskMin}
            rangeMaskMax={rangeMaskMax}
            onRangeMaskMinChange={setRangeMaskMin}
            onRangeMaskMaxChange={setRangeMaskMax}
            rangeMaskSmoothness={rangeMaskSmoothness}
            onRangeMaskSmoothnessChange={setRangeMaskSmoothness}
            colorPickerTolerance={colorPickerTolerance}
            onColorPickerToleranceChange={setColorPickerTolerance}
            eyedropperColor={eyedropperColor}
            straightenResult={straightenResult}
            rulerResult={rulerResult}
            onRulerStraighten={handleRulerStraighten}
            onRulerUnrotate={handleRulerUnrotate}
            hasRotation={hasRotation}
            marqueeShape={marqueeShape}
            onMarqueeShapeChange={setMarqueeShape}
            marqueeFeather={marqueeFeather}
            onMarqueeFeatherChange={setMarqueeFeather}
            marqueeFixedRatio={marqueeFixedRatio}
            onMarqueeFixedRatioChange={setMarqueeFixedRatio}
            marqueeMode={marqueeMode}
            onMarqueeModeChange={setMarqueeMode}
            lassoVariant={lassoVariant}
            onLassoVariantChange={setLassoVariant}
            lassoFeather={lassoFeather}
            onLassoFeatherChange={setLassoFeather}
            lassoAntiAlias={lassoAntiAlias}
            onLassoAntiAliasChange={setLassoAntiAlias}
            lassoMode={lassoMode}
            onLassoModeChange={setLassoMode}
            magicWandTolerance={magicWandTolerance}
            onMagicWandToleranceChange={setMagicWandTolerance}
            magicWandContiguous={magicWandContiguous}
            onMagicWandContiguousChange={setMagicWandContiguous}
            magicWandFeather={magicWandFeather}
            onMagicWandFeatherChange={setMagicWandFeather}
            magicWandMode={magicWandMode}
            onMagicWandModeChange={setMagicWandMode}
            quickSelectMode={quickSelectMode}
            onQuickSelectModeChange={setQuickSelectMode}
            cloneAligned={cloneAligned}
            onCloneAlignedChange={setCloneAligned}
            cloneSourceSet={cloneSourcePos != null}
            cloneSourcePos={cloneSourcePos}
            cloneSourcePickMode={cloneSourcePickMode}
            onCloneSourcePickModeToggle={() => setCloneSourcePickMode((v) => !v)}
            dodgeBurnMode={dodgeBurnMode}
            onDodgeBurnModeChange={setDodgeBurnMode}
            dodgeBurnRange={dodgeBurnRange}
            onDodgeBurnRangeChange={setDodgeBurnRange}
            dodgeBurnExposure={dodgeBurnExposure}
            onDodgeBurnExposureChange={setDodgeBurnExposure}
            freeTransformRotation={freeTransformState?.rotation}
            freeTransformScale={freeTransformState ? freeTransformState.width / (engineRef.current?.viewport.getState().imageWidth || 1) : undefined}
            onPerspectiveReset={() => {
              const engine = engineRef.current;
              if (engine) {
                handleOpChangeRef.current('perspective', null);
                // Reset will happen through useToolDispatch's perspective init.
                // Backend mode hides perspective because it is not schema-safe.
                setActiveTool('move');
                if (isDemo) setTimeout(() => setActiveTool('perspective'), 0);
              }
            }}
            colorToolZone={colorToolZone}
            zoomMode={zoomMode}
            onZoomModeChange={setZoomMode}
            onZoomFit={handleFit}
            onZoomActual={handleActual}
          >
            {/* Selection menu */}
            <SelectMenu
              onSelectSubject={handleSelectSubject}
              onSelectBackground={handleSelectBackground}
              onSelectForeground={handleSelectForeground}
              onSelectSky={handleSelectSky}
              onSelectColor={handleSelectColorStart}
              onSelectAll={handleSelectAll}
              onDeselect={handleDeselect}
              onInvertSelection={handleInvertSelection}
              disabled={!hasImage}
            />
            {selectColorPickMode && !selectColorTarget && (
              <span className="text-[10px] font-medium text-blue-400 animate-pulse">Click canvas to sample color...</span>
            )}
            <div className="h-3 w-px bg-arc-border-1" />
            {/* View controls — right-aligned inside ToolOptionsBar */}
            {maskViewEnabled && (
              <>
                <div className="h-3 w-px bg-arc-border-1" />
                <button
                  type="button"
                  onClick={() => setMaskViewEnabled(false)}
                  className="text-[10px] font-medium text-arc-gold-1 bg-arc-gold-1/10 px-2 py-0.5 rounded"
                >
                  Mask: ON
                </button>
                <select
                  value={maskViewMode}
                  onChange={(e) => setMaskViewMode(e.target.value as 'final' | 'add' | 'sub')}
                  className="text-[10px] bg-arc-bg-3 border border-arc-border-1 rounded px-1 py-0.5 text-arc-text-1"
                >
                  <option value="final">Final</option>
                  <option value="add">Add</option>
                  <option value="sub">Sub</option>
                </select>
                <label className="flex items-center gap-1 text-[10px] text-arc-text-2 cursor-pointer">
                  <input type="checkbox" checked={maskViewEdge} onChange={(e) => setMaskViewEdge(e.target.checked)} className="accent-arc-gold-1" />
                  <span>Edges</span>
                </label>
              </>
            )}
            <div className="h-3 w-px bg-arc-border-1" />
            <span className="text-[9px] font-bold uppercase tracking-widest text-arc-text-3">View</span>
            <select
              value={renderViewMode}
              onChange={(e) => setRenderViewMode(e.target.value as 'normal' | 'solo_isolate' | 'solo_effect')}
              className="text-[10px] bg-arc-bg-3 border border-arc-border-1 rounded px-1 py-0.5 text-arc-text-1"
            >
              <option value="normal">Normal</option>
              <option value="solo_isolate">Solo Isolate</option>
              <option value="solo_effect">Solo Effect</option>
            </select>
            {renderViewMode !== 'normal' && (
              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                renderViewMode === 'solo_isolate'
                  ? 'bg-yellow-500/20 text-yellow-400'
                  : 'bg-purple-500/20 text-purple-400'
              }`}>
                {renderViewMode === 'solo_isolate' ? 'SOLO' : 'EFFECT'}
              </span>
            )}
            {renderViewMode === 'solo_effect' && (
              <>
                <select
                  value={deltaMode}
                  onChange={(e) => setDeltaMode(e.target.value as 'abs' | 'signed' | 'luma' | 'chroma')}
                  className="text-[10px] bg-arc-bg-3 border border-arc-border-1 rounded px-1 py-0.5 text-arc-text-1"
                >
                  <option value="abs">Abs</option>
                  <option value="signed">Signed</option>
                  <option value="luma">Luma</option>
                  <option value="chroma">Chroma</option>
                </select>
                <label className="flex items-center gap-1 text-[10px] text-arc-text-2">
                  <span>Gain</span>
                  <input type="range" min={0.5} max={10} step={0.1} value={deltaGain} onChange={(e) => setDeltaGain(Number(e.target.value))} className="w-14 h-1 accent-arc-gold-1" />
                  <span className="w-8 text-right tabular-nums font-mono text-[9px]">{deltaGain.toFixed(1)}x</span>
                </label>
              </>
            )}
          </ToolOptionsBar>
          <div className="relative flex flex-1 flex-col min-h-0">
            {isUnpinned && (
              <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded bg-amber-500/90 text-black text-xs font-semibold tracking-wide pointer-events-none">
                PREVIEW: UNPINNED (bake pending)
              </div>
            )}
            <CanvasArea
              previewUrl={previewUrl}
              zoom={zoom}
              isRendering={isRendering}
              error={error}
              engineRef={engineRef}
              onCanvasReady={handleCanvasReady}
              activeTool={activeTool}
              onPointerDown={selectColorPickMode ? (e: PointerEvent, imgX: number, imgY: number) => {
                const engine = engineRef.current;
                if (engine) {
                  const px = Math.floor(imgX);
                  const py = Math.floor(imgY);
                  const pixels = engine.readFullPixels();
                  if (pixels && px >= 0 && px < engine.sourceWidth && py >= 0 && py < engine.sourceHeight) {
                    const idx = (py * engine.sourceWidth + px) * 4;
                    setSelectColorTarget({
                      r: pixels[idx], g: pixels[idx + 1], b: pixels[idx + 2],
                      screenX: e.clientX, screenY: e.clientY,
                    });
                  }
                }
              } : toolPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={toolPointerUp}
              brushCursorSize={brushCursorSize}
              showBrushCursor={showBrushCursor}
              onLocalImageLoad={handleLocalImageLoad}
              hasImage={hasImage}
              zoomMode={zoomMode}
              overlayDraw={overlayDraw}
              scaleTransform={scaleTransform}
              guides={guides}
              onGuideCreate={(orientation, position) => {
                guideManagerRef.current.addGuide(orientation, position);
                setGuides([...guideManagerRef.current.getGuides()]);
              }}
              onGuideRemove={(id) => {
                guideManagerRef.current.removeGuide(id);
                setGuides([...guideManagerRef.current.getGuides()]);
              }}
            />
            {selectColorTarget && (
              <SelectColorDialog
                targetR={selectColorTarget.r}
                targetG={selectColorTarget.g}
                targetB={selectColorTarget.b}
                posX={selectColorTarget.screenX}
                posY={selectColorTarget.screenY}
                onApply={handleSelectColorApply}
                onCancel={handleSelectColorCancel}
              />
            )}
          </div>
          <ZoomBar
            zoom={zoom}
            onZoomChange={handleZoomChange}
            onFit={handleFit}
            onActual={handleActual}
          />
        </div>
        </div>

        {/* Proof Engine Panel — right side */}
        {showProofPanel && (
          <ProofEnginePanel
            sessionId={sessionId}
            onClose={() => setShowProofPanel(false)}
            imageWidth={engineRef.current?.sourceWidth ?? 0}
            imageHeight={engineRef.current?.sourceHeight ?? 0}
            imageFilename={localImageName ?? undefined}
            workingSpace={editGraph.working_space}
          />
        )}
      </div>

      {/* Export status slide-in */}
      {showExportPanel && (
        <ExportStatusPanel
          isExporting={isExporting}
          exportDone={exportDone}
          render={exportRender}
          manifest={exportManifest}
          onDismiss={() => setShowExportPanel(false)}
        />
      )}

      {/* Commit remediation modal */}
      {commitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="w-96 rounded-xl border border-arc-border-1 bg-arc-bg-1 p-6 shadow-2xl">
            <h3 className="text-sm font-semibold text-arc-text-1">Commit requires LUT bake</h3>
            <p className="mt-2 text-xs leading-relaxed text-arc-text-3">
              Some LUTs are missing or stale. Bake automatically and continue with the commit?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-lg px-3 py-1.5 text-xs text-arc-text-3 transition-colors hover:bg-arc-bg-3 hover:text-arc-text-1"
                onClick={() => setCommitModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
                onClick={handleBakeAndCommit}
              >
                Bake &amp; Commit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shortcut overlay */}
      {showShortcuts && (
        <ShortcutOverlay
          bindings={shortcutsRef.current.getBindings()}
          onClose={() => setShowShortcuts(false)}
        />
      )}
    </div>
  );
}
