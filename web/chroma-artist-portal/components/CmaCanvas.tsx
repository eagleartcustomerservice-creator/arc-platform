// web/chroma-artist-portal/components/CmaCanvas.tsx
'use client';
import { useEffect, useRef, useCallback, useState } from 'react';
import { EngineCore, BrushEngine, LayerManager, LayerCompositor, AutoSave, TextureManager } from '@arc/chroma-engine';
import type { SaveStatus } from '@arc/chroma-engine';
import type { Tool, BrushSettings, HsbColor, Layer, UndoEntry, SelectionShape, ClipboardData } from '@/hooks/useEditorState';
import { hsbToRgb, rgbaToHsb } from './editor/ColorPanel';
import { api } from '@arc/shared/lib/api-client';

/** Maps a grain asset ID to its browser URL. Exported for unit testing. */
export function resolveGrainUrl(
  assetList: { asset_id: string; file_path: string }[],
  assetId: string,
): string | null {
  const asset = assetList.find(a => a.asset_id === assetId);
  if (!asset) return null;
  const fp = asset.file_path;
  return fp.startsWith('/') ? fp : `/${fp}`;
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

/** Even-odd ray casting — returns true if (px, py) is inside the polygon. */
function pointInPolygon(px: number, py: number, points: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function isInsideSel(px: number, py: number, sel: NonNullable<SelectionShape>): boolean {
  let inside: boolean;
  if (sel.kind === 'rect') {
    inside = px >= sel.x && px < sel.x + sel.w && py >= sel.y && py < sel.y + sel.h;
  } else {
    inside = pointInPolygon(px, py, sel.points);
  }
  return sel.inverted ? !inside : inside;
}

// ─── Pure pixel helpers (exported for unit testing) ───────────────────────────

/** Zero alpha of pixels outside the selection. Mutates in place. No-op when selection is null. */
export function applySelectionMask(
  pixels: Uint8Array,
  selection: SelectionShape,
  w: number,
  h: number,
): void {
  if (!selection) return;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!isInsideSel(x, y, selection)) {
        pixels[(y * w + x) * 4 + 3] = 0;
      }
    }
  }
}

/** Fill pixels inside the selection with (r, g, b, a). Mutates in place. */
export function fillSelectionPixels(
  pixels: Uint8Array,
  selection: SelectionShape,
  r: number, g: number, b: number, a: number,
  w: number,
  h: number,
): void {
  if (!selection) return;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (isInsideSel(x, y, selection)) {
        const i = (y * w + x) * 4;
        pixels[i] = r; pixels[i + 1] = g; pixels[i + 2] = b; pixels[i + 3] = a;
      }
    }
  }
}

/**
 * Extract pixels inside the selection bounding box.
 * For polygon selections, pixels outside the polygon (but inside the bounding box) have alpha=0.
 */
export function extractRegionPixels(
  pixels: Uint8Array,
  selection: SelectionShape,
  w: number,
  h: number,
): ClipboardData {
  if (!selection) {
    return { pixels: new Uint8Array(pixels), w, h, originX: 0, originY: 0 };
  }
  let minX: number, minY: number, maxX: number, maxY: number;
  if (selection.kind === 'rect') {
    minX = Math.max(0, Math.floor(selection.x));
    minY = Math.max(0, Math.floor(selection.y));
    maxX = Math.min(w - 1, Math.ceil(selection.x + selection.w) - 1);
    maxY = Math.min(h - 1, Math.ceil(selection.y + selection.h) - 1);
  } else {
    let pMinX = Infinity, pMinY = Infinity, pMaxX = -Infinity, pMaxY = -Infinity;
    for (const [px, py] of selection.points) {
      if (px < pMinX) pMinX = px;
      if (py < pMinY) pMinY = py;
      if (px > pMaxX) pMaxX = px;
      if (py > pMaxY) pMaxY = py;
    }
    minX = Math.max(0, Math.floor(pMinX));
    minY = Math.max(0, Math.floor(pMinY));
    maxX = Math.min(w - 1, Math.floor(pMaxX));
    maxY = Math.min(h - 1, Math.floor(pMaxY));
  }
  const clipW = Math.max(0, maxX - minX + 1);
  const clipH = Math.max(0, maxY - minY + 1);
  const out = new Uint8Array(clipW * clipH * 4);
  for (let cy = 0; cy < clipH; cy++) {
    for (let cx = 0; cx < clipW; cx++) {
      const docX = minX + cx;
      const docY = minY + cy;
      if (!isInsideSel(docX, docY, selection)) continue;
      const srcI = (docY * w + docX) * 4;
      const dstI = (cy * clipW + cx) * 4;
      out[dstI] = pixels[srcI]; out[dstI + 1] = pixels[srcI + 1];
      out[dstI + 2] = pixels[srcI + 2]; out[dstI + 3] = pixels[srcI + 3];
    }
  }
  return { pixels: out, w: clipW, h: clipH, originX: minX, originY: minY };
}

/** Alpha-composite clip.pixels into dst at (clip.originX, clip.originY). Clips at canvas bounds. */
export function blendRegionInto(
  dst: Uint8Array,
  clip: ClipboardData,
  dstW: number,
  dstH: number,
): void {
  for (let cy = 0; cy < clip.h; cy++) {
    for (let cx = 0; cx < clip.w; cx++) {
      const docX = Math.round(clip.originX) + cx;
      const docY = Math.round(clip.originY) + cy;
      if (docX < 0 || docX >= dstW || docY < 0 || docY >= dstH) continue;
      const srcI = (cy * clip.w + cx) * 4;
      const dstI = (docY * dstW + docX) * 4;
      const sA = clip.pixels[srcI + 3] / 255;
      if (sA === 0) continue;
      const dA = dst[dstI + 3] / 255;
      const outA = sA + dA * (1 - sA);
      dst[dstI]     = Math.round((clip.pixels[srcI]     * sA + dst[dstI]     * dA * (1 - sA)) / outA);
      dst[dstI + 1] = Math.round((clip.pixels[srcI + 1] * sA + dst[dstI + 1] * dA * (1 - sA)) / outA);
      dst[dstI + 2] = Math.round((clip.pixels[srcI + 2] * sA + dst[dstI + 2] * dA * (1 - sA)) / outA);
      dst[dstI + 3] = Math.round(outA * 255);
    }
  }
}

function shiftSelection(sel: SelectionShape, dx: number, dy: number): SelectionShape {
  if (!sel) return null;
  if (sel.kind === 'rect') return { ...sel, x: sel.x + dx, y: sel.y + dy };
  return { ...sel, points: sel.points.map(([px, py]) => [px + dx, py + dy] as [number, number]) };
}

export interface SelectionOps {
  deleteContents: () => void;
  fillContents: () => void;
  copyContents: () => void;
  cutContents: () => void;
  pasteContents: () => void;
  invertSelection: () => void;
  moveContents: (startDocX: number, startDocY: number) => {
    onMove: (docX: number, docY: number) => void;
    onCommit: (docX: number, docY: number) => void;
    onCancel: () => void;
  };
}

interface Props {
  docId: string;
  docWidth: number;
  docHeight: number;
  activeTool?: Tool;
  brushSettings?: BrushSettings;
  foregroundColor?: HsbColor;
  isPanningRef?: React.MutableRefObject<boolean>;
  layers?: Layer[];
  activeLayerId?: string;
  onReady?: (engine: EngineCore, brush: BrushEngine) => void;
  onStrokeEnd?: (entry: UndoEntry) => void;
  onColorPicked?: (color: HsbColor) => void;
  onLayersLoaded?: (layers: Layer[]) => void;
  onSaveStatusChange?: (status: SaveStatus) => void;
  onGradientApply?: (registerMerge: (pixels: Uint8Array) => void) => void;
  selection?: SelectionShape;
  onSelectionChange?: (s: SelectionShape) => void;
  onSelectionOpsReady?: (ops: SelectionOps) => void;
  clipboard?: ClipboardData | null;
  onClipboardChange?: (c: ClipboardData) => void;
}

interface LiveProps {
  activeTool: Tool;
  brushSettings: BrushSettings;
  foregroundColor: HsbColor;
  isPanningRef: React.MutableRefObject<boolean>;
  activeLayerId: string;
  layers: Layer[];
  onStrokeEnd?: (entry: UndoEntry) => void;
  onColorPicked?: (color: HsbColor) => void;
  onSaveStatusChange?: (status: SaveStatus) => void;
  loadGrainTexture?: (assetId: string) => Promise<void>;
  selection: SelectionShape;
  clipboard: ClipboardData | null;
  onSelectionChange?: (s: SelectionShape) => void;
  onClipboardChange?: (c: ClipboardData) => void;
}

const DEFAULT_BRUSH: BrushSettings = {
  size: 30, opacity: 100, hardness: 80, flow: 100,
  tipShape: 'circle', tipAspect: 1.0, tipAngle: 0,
  scatter: 0, spacing: 0.25, angleJitter: 0,
  grainAssetId: null, grainScale: 1.0, grainDepth: 0,
  presetId: null,
};
const DEFAULT_COLOR: HsbColor = { h: 0, s: 0, b: 0, a: 100 };
const DEFAULT_PANNING_REF: React.MutableRefObject<boolean> = { current: false };

// ─── TextOverlay ──────────────────────────────────────────────────────────────

interface TextAnchorState {
  docX: number; docY: number;
  cssX: number; cssY: number;
  zoom: number;
}

function TextOverlay({
  anchor, fontSize, onCommit, onCancel,
}: {
  anchor: TextAnchorState;
  fontSize: number;
  onCommit: (text: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const visualSize = Math.max(8, fontSize) * anchor.zoom;

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') { e.preventDefault(); onCommit(value); }
    else if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
  }
  function handleBlur() {
    if (value.trim()) onCommit(value); else onCancel();
  }

  return (
    <input
      ref={inputRef}
      type="text"
      value={value}
      onChange={e => setValue(e.target.value)}
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
      placeholder="Type…"
      style={{
        position: 'absolute',
        left: anchor.cssX,
        top: anchor.cssY,
        fontSize: `${visualSize}px`,
        fontFamily: 'sans-serif',
        lineHeight: 1,
        background: 'transparent',
        border: 'none',
        outline: '1px dashed rgba(255,255,255,0.4)',
        padding: '0 2px',
        minWidth: 80,
        color: 'white',
        caretColor: 'white',
        zIndex: 10,
      }}
    />
  );
}

// ─── CmaCanvas ────────────────────────────────────────────────────────────────

export function CmaCanvas({
  docId,
  docWidth, docHeight,
  activeTool = 'brush',
  brushSettings = DEFAULT_BRUSH,
  foregroundColor = DEFAULT_COLOR,
  isPanningRef = DEFAULT_PANNING_REF,
  layers = [],
  activeLayerId = '',
  selection = null,
  clipboard = null,
  onReady, onStrokeEnd, onColorPicked, onLayersLoaded, onSaveStatusChange,
  onGradientApply, onSelectionChange, onSelectionOpsReady, onClipboardChange,
}: Props) {
  const canvasRef    = useRef<HTMLCanvasElement>(null);
  const overlayRef   = useRef<HTMLCanvasElement>(null);
  const engineRef    = useRef<EngineCore | null>(null);
  const brushRef     = useRef<BrushEngine | null>(null);
  const layerMgrRef  = useRef<LayerManager | null>(null);
  const compositorRef = useRef<LayerCompositor | null>(null);
  const autoSaveRef  = useRef<AutoSave | null>(null);
  const liveRef      = useRef<LiveProps>({
    activeTool, brushSettings, foregroundColor,
    isPanningRef, activeLayerId, layers, onStrokeEnd, onColorPicked, onSaveStatusChange,
    selection, clipboard, onSelectionChange, onClipboardChange,
  });
  const onReadyRef        = useRef(onReady);
  const onLayersLoadedRef = useRef(onLayersLoaded);
  const onGradientApplyRef = useRef(onGradientApply);
  const onSelectionOpsReadyRef = useRef(onSelectionOpsReady);

  // Text tool state
  const [textAnchor, setTextAnchor] = useState<TextAnchorState | null>(null);

  // Keep live refs fresh every render
  useEffect(() => { onReadyRef.current = onReady; });
  useEffect(() => { onLayersLoadedRef.current = onLayersLoaded; });
  useEffect(() => { onGradientApplyRef.current = onGradientApply; });
  useEffect(() => { onSelectionOpsReadyRef.current = onSelectionOpsReady; });
  useEffect(() => {
    liveRef.current = {
      activeTool, brushSettings, foregroundColor,
      isPanningRef, activeLayerId, layers, onStrokeEnd, onColorPicked, onSaveStatusChange,
      selection, clipboard, onSelectionChange, onClipboardChange,
    };
  });

  // Trigger lazy grain texture load when the selected grain asset changes
  useEffect(() => {
    if (brushSettings.grainAssetId) {
      liveRef.current.loadGrainTexture?.(brushSettings.grainAssetId);
    }
  }, [brushSettings.grainAssetId]);

  // Commit typed text onto the active layer
  const commitText = useCallback((text: string) => {
    if (!text.trim()) { setTextAnchor(null); return; }
    const anchor = textAnchor;
    if (!anchor) return;
    const layerMgr = layerMgrRef.current;
    const engine   = engineRef.current;
    const autoSave = autoSaveRef.current;
    if (!layerMgr || !engine || !autoSave) { setTextAnchor(null); return; }
    const { activeLayerId, brushSettings, foregroundColor, onStrokeEnd, onSaveStatusChange } = liveRef.current;
    if (!activeLayerId) { setTextAnchor(null); return; }

    const before = layerMgr.serialize(activeLayerId);
    const offscreen = new OffscreenCanvas(docWidth, docHeight);
    const ctx = offscreen.getContext('2d')!;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(before), docWidth, docHeight), 0, 0);

    const fontSize = Math.max(8, brushSettings.size);
    const [r, g, b] = hsbToRgb(foregroundColor.h, foregroundColor.s, foregroundColor.b);
    ctx.font = `${fontSize}px sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${foregroundColor.a / 100})`;
    ctx.fillText(text, anchor.docX, anchor.docY);

    const newPixels = new Uint8Array(ctx.getImageData(0, 0, docWidth, docHeight).data.buffer);
    layerMgr.loadLayer(activeLayerId, newPixels, engine.gl);
    onStrokeEnd?.({ layerId: activeLayerId, pixels: before });
    autoSave.markDirty(activeLayerId);
    onSaveStatusChange?.(autoSave.getStatus());
    setTextAnchor(null);
  }, [textAnchor, docWidth, docHeight]);

  // Sync layer metadata changes into LayerManager every render.
  // Also adds new layers (raster or adjustment) that don't yet exist in LayerManager.
  useEffect(() => {
    const mgr = layerMgrRef.current;
    const gl = engineRef.current?.gl ?? null;
    // gl may be null on first render (mount effect runs after sync effect).
    // Raster layers added before GL is ready are registered CPU-only; the mount
    // effect's loadLayer() call will upload the GPU texture once GL is available.
    if (!mgr) return;
    const registeredIds = new Set(mgr.getLayers().map(l => l.id));
    for (const layer of layers) {
      if (!registeredIds.has(layer.id)) {
        // New layer — register it in LayerManager
        const isAdj = layer.layerType === 'adjustment';
        mgr.addLayer({
          id: layer.id,
          name: layer.name,
          opacity: layer.opacity,
          blendMode: layer.blendMode as any,
          visible: layer.visible,
          layerType: layer.layerType ?? 'raster',
          adjustmentType: layer.adjustmentType,
          adjustmentParams: layer.adjustmentParams,
        }, isAdj ? undefined : (gl ?? undefined)); // addLayer takes gl? not gl|null
      } else {
        mgr.setOpacity(layer.id, layer.opacity);
        mgr.setBlendMode(layer.id, layer.blendMode as any);
        mgr.setVisible(layer.id, layer.visible);
        if (layer.layerType === 'adjustment' && layer.adjustmentParams !== undefined) {
          mgr.setAdjustmentParams(layer.id, layer.adjustmentParams);
        }
      }
    }
    mgr.reorderLayers(layers.map(l => l.id));
  }, [layers]);

  // Mount / unmount (once per docWidth/docHeight)
  useEffect(() => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;

    let engine: EngineCore;
    let brush: BrushEngine;
    let layerMgr: LayerManager;
    let compositor: LayerCompositor;
    let autoSave: AutoSave;

    try {
      engine    = new EngineCore(canvas);
      brush     = new BrushEngine(engine, docWidth, docHeight);
      layerMgr  = new LayerManager(engine, docWidth, docHeight);
      compositor = new LayerCompositor(engine, docWidth, docHeight);
      autoSave  = new AutoSave(
        docId,
        layerMgr,
        800,
        async (dId, lId, pixels) => {
          await (api.cma as any).putLayerPixels(dId, lId, pixels);
          liveRef.current.onSaveStatusChange?.(autoSave.getStatus());
        },
      );
    } catch (e) {
      console.error('[CmaCanvas] init failed:', e);
      return;
    }

    engineRef.current    = engine;
    brushRef.current     = brush;
    layerMgrRef.current  = layerMgr;
    compositorRef.current = compositor;
    autoSaveRef.current  = autoSave;

    engine.viewport.setImageSize(docWidth, docHeight);
    engine.viewport.attach(canvas, () => {});
    // Disable left-click pan so brush/eraser tools get pointer events.
    // Space+drag and middle-button pan are still handled by ViewportController internally.
    engine.viewport.allowPrimaryPan = false;

    let fitted = false;
    const ro = new ResizeObserver(entries => {
      const { width, height } = entries[0]?.contentRect ?? {};
      if (!width || !height) return;
      engine.resize(width, height);
      const overlay = overlayRef.current;
      if (overlay) {
        overlay.width = Math.round(width);
        overlay.height = Math.round(height);
      }
      if (!fitted) { engine.viewport.fit(); fitted = true; }
    });
    ro.observe(canvas.parentElement ?? canvas);

    // Load layers from server
    (async () => {
      try {
        const result = await (api.cma as any).listLayers(docId);
        const serverLayers: any[] = result?.data ?? [];

        if (serverLayers.length === 0) {
          // New document — create a default layer on the server
          const defaultLayer: Layer = {
            id: `layer-${Date.now()}-1`,
            name: 'Layer 1',
            opacity: 100,
            blendMode: 'normal',
            visible: true,
          };
          await (api.cma as any).upsertLayer(docId, {
            layer_id: defaultLayer.id,
            name: defaultLayer.name,
            opacity: defaultLayer.opacity,
            blend_mode: defaultLayer.blendMode,
            visible: 1,
            sort_order: 0,
          });
          layerMgr.addLayer(defaultLayer, engine.gl);
          onLayersLoadedRef.current?.([defaultLayer]);
        } else {
          // Hydrate from server
          const loadedLayers: Layer[] = serverLayers.map((sl: any) => ({
            id: sl.layer_id,
            name: sl.name,
            opacity: sl.opacity,
            blendMode: sl.blend_mode as any,
            visible: Boolean(sl.visible),
          }));
          // Add all layer slots first
          for (const layer of loadedLayers) {
            layerMgr.addLayer(layer, engine.gl);
          }
          layerMgr.reorderLayers(loadedLayers.map(l => l.id));
          // Load pixel data in parallel
          await Promise.all(
            loadedLayers.map(async layer => {
              try {
                const pixels = await (api.cma as any).getLayerPixels(docId, layer.id);
                if (pixels) layerMgr.loadLayer(layer.id, pixels, engine.gl);
              } catch { /* empty layer — leave transparent */ }
            }),
          );
          onLayersLoadedRef.current?.(loadedLayers);
        }
      } catch (e) {
        console.warn('[CmaCanvas] layer load failed:', e);
      }
    })();

    // Pointer events
    let painting = false;
    let movePanning = false;
    let moveLastX = 0;
    let moveLastY = 0;
    let selectionDragStart: { x: number; y: number } | null = null;
    let lassoPoints: [number, number][] = [];
    let lassoLastDoc: { x: number; y: number } | null = null;
    const LASSO_MIN_DIST = 4;
    let moveHandle: ReturnType<SelectionOps['moveContents']> | null = null;

    function pointerDown(e: PointerEvent) {
      const { activeTool, isPanningRef } = liveRef.current;
      if (isPanningRef.current) return; // space held — ViewportController handles it

      // Move tool: manually drive viewport pan for left-button drag
      if (activeTool === 'move') {
        const { selection } = liveRef.current;
        const doc = engine.screenToDoc(e.clientX, e.clientY);
        if (selection && doc) {
          moveHandle = selectionOps.moveContents(doc.x, doc.y);
          canvas.setPointerCapture(e.pointerId);
          return;
        }
        movePanning = true;
        moveLastX = e.clientX;
        moveLastY = e.clientY;
        canvas.setPointerCapture(e.pointerId);
        return;
      }

      if (activeTool === 'text') {
        const rect = canvas.getBoundingClientRect();
        const doc  = engine.screenToDoc(e.clientX, e.clientY);
        if (doc) {
          const zoom = engine.viewport.getState().zoom;
          setTextAnchor({ docX: doc.x, docY: doc.y, cssX: e.clientX - rect.left, cssY: e.clientY - rect.top, zoom });
        }
        return;
      }

      if (activeTool === 'eyedropper') {
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const glX = Math.floor((e.clientX - rect.left) * dpr);
        const glY = Math.floor((rect.height - (e.clientY - rect.top)) * dpr);
        const px = new Uint8Array(4);
        engine.gl.readPixels(glX, glY, 1, 1, engine.gl.RGBA, engine.gl.UNSIGNED_BYTE, px);
        const [h, s, bv] = rgbaToHsb(px[0], px[1], px[2]);
        liveRef.current.onColorPicked?.({ h, s, b: bv, a: Math.round(px[3] / 255 * 100) });
        return;
      }

      if (activeTool === 'marquee') {
        const doc = engine.screenToDoc(e.clientX, e.clientY);
        if (!doc) return;
        selectionDragStart = { x: doc.x, y: doc.y };
        canvas.setPointerCapture(e.pointerId);
        return;
      }

      if (activeTool === 'lasso') {
        const doc = engine.screenToDoc(e.clientX, e.clientY);
        if (!doc) return;
        lassoPoints = [[doc.x, doc.y]];
        lassoLastDoc = { x: doc.x, y: doc.y };
        canvas.setPointerCapture(e.pointerId);
        return;
      }

      if (activeTool !== 'brush' && activeTool !== 'eraser') return;
      painting = true;
      canvas.setPointerCapture(e.pointerId);
      brush.beginStroke();
      paintDab(e);
    }

    function pointerMove(e: PointerEvent) {
      const { activeTool } = liveRef.current;

      if (selectionDragStart && activeTool === 'marquee') {
        const doc = engine.screenToDoc(e.clientX, e.clientY);
        if (!doc) return;
        const x = Math.min(selectionDragStart.x, doc.x);
        const y = Math.min(selectionDragStart.y, doc.y);
        const w = Math.abs(doc.x - selectionDragStart.x);
        const h = Math.abs(doc.y - selectionDragStart.y);
        liveRef.current.onSelectionChange?.({ kind: 'rect', x, y, w, h });
        return;
      }

      if (lassoPoints.length > 0 && activeTool === 'lasso') {
        const doc = engine.screenToDoc(e.clientX, e.clientY);
        if (!doc) return;
        if (!lassoLastDoc) return;
        const dx = doc.x - lassoLastDoc.x;
        const dy = doc.y - lassoLastDoc.y;
        if (Math.sqrt(dx * dx + dy * dy) >= LASSO_MIN_DIST) {
          lassoPoints.push([doc.x, doc.y]);
          lassoLastDoc = { x: doc.x, y: doc.y };
          liveRef.current.onSelectionChange?.({ kind: 'polygon', points: [...lassoPoints] });
        }
        return;
      }

      if (moveHandle) {
        const doc = engine.screenToDoc(e.clientX, e.clientY);
        if (doc) moveHandle.onMove(doc.x, doc.y);
        return;
      }

      if (movePanning) {
        engine.viewport.panBy(e.clientX - moveLastX, e.clientY - moveLastY);
        moveLastX = e.clientX;
        moveLastY = e.clientY;
        return;
      }
      if (!painting) return;
      paintDab(e);
    }

    function pointerUp(e: PointerEvent) {
      const { activeTool } = liveRef.current;

      if (selectionDragStart && activeTool === 'marquee') {
        const doc = engine.screenToDoc(e.clientX, e.clientY);
        const moved = doc &&
          (Math.abs(doc.x - selectionDragStart.x) > 2 || Math.abs(doc.y - selectionDragStart.y) > 2);
        if (!moved) liveRef.current.onSelectionChange?.(null); // click without drag → clear
        selectionDragStart = null;
        return;
      }

      if (lassoPoints.length > 0 && activeTool === 'lasso') {
        if (lassoPoints.length < 3) liveRef.current.onSelectionChange?.(null);
        lassoPoints = [];
        lassoLastDoc = null;
        return;
      }

      if (moveHandle) {
        const doc = engine.screenToDoc(e.clientX, e.clientY);
        if (doc) moveHandle.onCommit(doc.x, doc.y);
        else moveHandle.onCancel();
        moveHandle = null;
        return;
      }

      if (movePanning) { movePanning = false; return; }
      if (!painting) return;
      painting = false;
      paintDab(e);
      commitStroke();
    }

    function pointerCancel() {
      if (moveHandle) { moveHandle.onCancel(); moveHandle = null; }
      movePanning = false;
      if (!painting) return;
      painting = false;
      brush.endStroke(); // discard; beginStroke already cleared FBO
    }

    function paintDab(e: PointerEvent) {
      const { brushSettings, foregroundColor, activeTool } = liveRef.current;
      const doc = engine.screenToDoc(e.clientX, e.clientY);
      if (!doc) return;
      const [r, g, b] = hsbToRgb(foregroundColor.h, foregroundColor.s, foregroundColor.b);
      const alpha = Math.round(foregroundColor.a / 100 * 255);
      const grainAssetId = brushSettings.grainAssetId;
      const grainTex = grainAssetId
        ? (textureMgr.get(grainAssetId)?.texture ?? null)
        : null;
      brush.addDab({
        docX: doc.x,
        docY: doc.y,
        radiusPx: brushSettings.size / 2,
        hardness: brushSettings.hardness,
        color: [r, g, b, alpha],
        flow: (brushSettings.flow / 100) * (brushSettings.opacity / 100) * 100,
        isEraser: activeTool === 'eraser',
        tipAspect: brushSettings.tipAspect,
        tipAngle: brushSettings.tipAngle,
        scatter: brushSettings.scatter,
        grainTexture: grainTex,
        grainScale: brushSettings.grainScale,
        grainDepth: brushSettings.grainDepth / 100,
      });
    }

    function commitStroke() {
      const { activeLayerId, activeTool, selection, onStrokeEnd, onSaveStatusChange } = liveRef.current;
      const before = layerMgr.serialize(activeLayerId);   // capture BEFORE merge
      const scratchPixels = brush.endStroke();
      if (selection) {
        applySelectionMask(scratchPixels, selection, docWidth, docHeight);
      }
      layerMgr.mergeStroke(activeLayerId, scratchPixels, activeTool === 'eraser', engine.gl);
      onStrokeEnd?.({ layerId: activeLayerId, pixels: before });  // push BEFORE snapshot
      autoSave.markDirty(activeLayerId);
      onSaveStatusChange?.(autoSave.getStatus());
    }

    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', pointerCancel);

    // Render loop
    const { gl } = engine;
    engine.startRenderLoop(() => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.1, 0.1, 0.1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);

      engine.drawCheckerboard();

      const { activeLayerId: activeId } = liveRef.current;
      const layerStates = layerMgr.getLayers();

      // Pass scratch texture only while painting
      const { activeTool: currentTool } = liveRef.current;
      const scratchTex = painting ? brush.getTexture() : null;
      const composited = compositor.draw(layerStates, scratchTex, activeId, currentTool === 'eraser');
      engine.drawWithViewport(composited, docWidth, docHeight);
    });

    // ─── Grain texture loading ─────────────────────────────────────────────────
    const textureMgr = new TextureManager(engine.gl);
    const grainLoading = new Map<string, Promise<void>>();
    let assetMetaCache: { asset_id: string; file_path: string }[] | null = null;

    async function loadGrainTexture(assetId: string): Promise<void> {
      if (textureMgr.get(assetId)) return;
      if (grainLoading.has(assetId)) return;

      const p = (async () => {
        if (!assetMetaCache) {
          const res = await fetch('/v1/chroma-artist/assets/textures');
          const json = await res.json();
          assetMetaCache = (json.data ?? []) as { asset_id: string; file_path: string }[];
        }
        const url = resolveGrainUrl(assetMetaCache, assetId);
        if (!url) return;
        await new Promise<void>((resolve, reject) => {
          const img = new Image();
          img.onload = () => { textureMgr.loadImage(assetId, img); resolve(); };
          img.onerror = () => reject(new Error(`grain texture load failed: ${url}`));
          img.src = url;
        });
      })();

      grainLoading.set(assetId, p);
      try { await p; } catch (err) {
        console.warn('[CmaCanvas] grain texture error:', err);
        grainLoading.delete(assetId);
      }
    }

    liveRef.current.loadGrainTexture = loadGrainTexture;
    // ───────────────────────────────────────────────────────────────────────────

    // ─── Overlay canvas + marching ants ───────────────────────────────────────────
    function docToOverlay(docX: number, docY: number): { x: number; y: number } {
      const { zoom, panX, panY } = engine.viewport.getState();
      return { x: docX * zoom + panX, y: docY * zoom + panY };
    }

    let currentMovePreview: { clip: ClipboardData; dx: number; dy: number; canvas: OffscreenCanvas } | null = null;

    function drawMovePreview(clip: ClipboardData, dx: number, dy: number): void {
      if (!currentMovePreview || currentMovePreview.clip !== clip) {
        // Clip changed (new move started) — create canvas once
        const canvas = new OffscreenCanvas(clip.w, clip.h);
        const tmpCtx = canvas.getContext('2d')!;
        tmpCtx.putImageData(
          new ImageData(new Uint8ClampedArray(clip.pixels), clip.w, clip.h),
          0, 0,
        );
        currentMovePreview = { clip, dx, dy, canvas };
      } else {
        currentMovePreview = { ...currentMovePreview, dx, dy };
      }
    }

    function clearMovePreview(): void {
      currentMovePreview = null;
      const overlay = overlayRef.current;
      if (!overlay) return;
      overlay.getContext('2d')?.clearRect(0, 0, overlay.width, overlay.height);
    }

    let dashOffset = 0;
    const antsInterval = setInterval(() => {
      const overlay = overlayRef.current;
      if (!overlay) return;
      const ctx = overlay.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, overlay.width, overlay.height);

      const sel = liveRef.current.selection;
      if (sel) {
        for (const [color, offset] of [['black', 0], ['white', 6]] as [string, number][]) {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.setLineDash([6, 4]);
          ctx.lineDashOffset = -(dashOffset + offset);
          if (sel.kind === 'rect') {
            const tl = docToOverlay(sel.x, sel.y);
            const br = docToOverlay(sel.x + sel.w, sel.y + sel.h);
            ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
          } else {
            ctx.beginPath();
            sel.points.forEach(([px, py], i) => {
              const { x, y } = docToOverlay(px, py);
              i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
            });
            ctx.closePath();
            ctx.stroke();
          }
        }
        dashOffset = (dashOffset + 1) % 10;
      }

      if (currentMovePreview) {
        const { clip, dx, dy, canvas } = currentMovePreview;
        const { zoom, panX, panY } = engine.viewport.getState();
        const sx = (clip.originX + dx) * zoom + panX;
        const sy = (clip.originY + dy) * zoom + panY;
        ctx.drawImage(canvas, sx, sy, clip.w * zoom, clip.h * zoom);
      }
    }, 60);
    // ───────────────────────────────────────────────────────────────────────────────

    // ─── SelectionOps ─────────────────────────────────────────────────────────────
    const selectionOps: SelectionOps = {
      deleteContents() {
        const { selection, activeLayerId, onStrokeEnd, onSaveStatusChange } = liveRef.current;
        if (!selection || !activeLayerId) return;
        const before = layerMgr.serialize(activeLayerId);
        const pixels = new Uint8Array(before);
        fillSelectionPixels(pixels, selection, 0, 0, 0, 0, docWidth, docHeight);
        layerMgr.loadLayer(activeLayerId, pixels, engine.gl);
        onStrokeEnd?.({ layerId: activeLayerId, pixels: before });
        autoSave.markDirty(activeLayerId);
        onSaveStatusChange?.(autoSave.getStatus());
      },

      fillContents() {
        const { selection, activeLayerId, foregroundColor, onStrokeEnd, onSaveStatusChange } = liveRef.current;
        if (!selection || !activeLayerId) return;
        const [r, g, b] = hsbToRgb(foregroundColor.h, foregroundColor.s, foregroundColor.b);
        const a = Math.round(foregroundColor.a / 100 * 255);
        const before = layerMgr.serialize(activeLayerId);
        const pixels = new Uint8Array(before);
        fillSelectionPixels(pixels, selection, r, g, b, a, docWidth, docHeight);
        layerMgr.loadLayer(activeLayerId, pixels, engine.gl);
        onStrokeEnd?.({ layerId: activeLayerId, pixels: before });
        autoSave.markDirty(activeLayerId);
        onSaveStatusChange?.(autoSave.getStatus());
      },

      copyContents() {
        const { selection, activeLayerId } = liveRef.current;
        if (!selection || !activeLayerId) return;
        const pixels = layerMgr.serialize(activeLayerId);
        const clip = extractRegionPixels(pixels, selection, docWidth, docHeight);
        liveRef.current.onClipboardChange?.(clip);
      },

      cutContents() {
        selectionOps.copyContents();
        selectionOps.deleteContents();
      },

      pasteContents() {
        const { clipboard, activeLayerId, onStrokeEnd, onSaveStatusChange } = liveRef.current;
        if (!clipboard || !activeLayerId) return;
        const before = layerMgr.serialize(activeLayerId);
        const pixels = new Uint8Array(before);
        blendRegionInto(pixels, clipboard, docWidth, docHeight);
        layerMgr.loadLayer(activeLayerId, pixels, engine.gl);
        onStrokeEnd?.({ layerId: activeLayerId, pixels: before });
        autoSave.markDirty(activeLayerId);
        onSaveStatusChange?.(autoSave.getStatus());
      },

      invertSelection() {
        const { selection, onSelectionChange } = liveRef.current;
        if (!selection) {
          onSelectionChange?.({ kind: 'rect', x: 0, y: 0, w: docWidth, h: docHeight });
          return;
        }
        onSelectionChange?.({ ...selection, inverted: !selection.inverted });
      },

      moveContents(startDocX, startDocY) {
        const { selection, activeLayerId, onStrokeEnd, onSaveStatusChange } = liveRef.current;
        if (!selection || !activeLayerId) {
          return { onMove: () => {}, onCommit: () => {}, onCancel: () => {} };
        }
        const before = layerMgr.serialize(activeLayerId);
        const moveBuffer = extractRegionPixels(before, selection, docWidth, docHeight);
        const cutPixels = new Uint8Array(before);
        fillSelectionPixels(cutPixels, selection, 0, 0, 0, 0, docWidth, docHeight);
        layerMgr.loadLayer(activeLayerId, cutPixels, engine.gl);

        return {
          onMove(docX, docY) {
            drawMovePreview(moveBuffer, docX - startDocX, docY - startDocY);
          },
          onCommit(docX, docY) {
            const dx = Math.round(docX - startDocX);
            const dy = Math.round(docY - startDocY);
            const movedClip = { ...moveBuffer, originX: moveBuffer.originX + dx, originY: moveBuffer.originY + dy };
            const result = new Uint8Array(cutPixels);
            blendRegionInto(result, movedClip, docWidth, docHeight);
            layerMgr.loadLayer(activeLayerId, result, engine.gl);
            onStrokeEnd?.({ layerId: activeLayerId, pixels: before });
            autoSave.markDirty(activeLayerId);
            onSaveStatusChange?.(autoSave.getStatus());
            clearMovePreview();
            liveRef.current.onSelectionChange?.(shiftSelection(selection, dx, dy));
          },
          onCancel() {
            layerMgr.loadLayer(activeLayerId, before, engine.gl);
            clearMovePreview();
          },
        };
      },
    };

    onSelectionOpsReadyRef.current?.(selectionOps);
    // ─────────────────────────────────────────────────────────────────────────────

    onReadyRef.current?.(engine, brush);

    function mergeGradient(pixels: Uint8Array) {
      const { activeLayerId: aId, onStrokeEnd: ose, onSaveStatusChange: osc } = liveRef.current;
      if (!aId) return;
      const before = layerMgr.serialize(aId);
      layerMgr.loadLayer(aId, pixels, engine.gl);
      ose?.({ layerId: aId, pixels: before });
      autoSave.markDirty(aId);
      osc?.(autoSave.getStatus());
    }
    onGradientApplyRef.current?.(mergeGradient);

    return () => {
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerCancel);
      ro.disconnect();
      clearInterval(antsInterval);
      engine.viewport.detach(canvas);
      autoSave.destroy();
      compositor.destroy();
      textureMgr.destroy();
      layerMgr.destroy(engine.gl);
      brush.destroy();
      engine.destroy();
      liveRef.current.loadGrainTexture = undefined;
      engineRef.current = layerMgrRef.current = compositorRef.current = autoSaveRef.current = brushRef.current = null;
    };
  }, [docId, docWidth, docHeight]);

  return (
    <>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full"
        style={{
          display: 'block',
          cursor: activeTool === 'text' ? 'text'
            : activeTool === 'brush' || activeTool === 'eraser' ? 'crosshair'
            : activeTool === 'marquee' || activeTool === 'lasso' ? 'crosshair'
            : 'default',
        }}
      />
      <canvas
        ref={overlayRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />
      {textAnchor && (
        <TextOverlay
          anchor={textAnchor}
          fontSize={brushSettings.size}
          onCommit={commitText}
          onCancel={() => setTextAnchor(null)}
        />
      )}
    </>
  );
}
