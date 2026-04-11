'use client';
import { useState, useCallback, useRef, useMemo } from 'react';
import type { AdjustmentType } from '@arc/chroma-engine';

export type Tool =
  | 'brush' | 'eraser' | 'move' | 'eyedropper'
  | 'fill'  | 'marquee' | 'lasso' | 'rect' | 'text' | 'crop' | 'gradient';

export type BlendMode =
  | 'normal' | 'multiply' | 'screen' | 'overlay'
  | 'soft-light' | 'hard-light' | 'color-dodge' | 'color-burn'
  | 'darken' | 'lighten' | 'difference' | 'exclusion';

export interface BrushSettings {
  size: number;
  opacity: number;
  hardness: number;
  flow: number;
  tipShape: 'circle' | 'ellipse';
  tipAspect: number;    // 0.1–1.0
  tipAngle: number;     // 0–360
  scatter: number;      // 0–50
  spacing: number;      // 0.05–1.0
  angleJitter: number;  // 0–180
  grainAssetId: string | null;
  grainScale: number;   // 0.1–5.0
  grainDepth: number;   // 0–100
  presetId: string | null;
}

export interface HsbColor {
  h: number; // 0–360
  s: number; // 0–100
  b: number; // 0–100
  a: number; // 0–100
}

export interface Layer {
  id: string;
  name: string;
  opacity: number;
  blendMode: BlendMode;
  visible: boolean;
  // 'vector' and 'texture' from the engine's LayerType are not yet exposed in the portal (Phase 5A).
  layerType?: 'raster' | 'adjustment';
  adjustmentType?: AdjustmentType;
  adjustmentParams?: Record<string, unknown>;
}

export interface UndoEntry {
  layerId: string;
  pixels: Uint8Array;
}

export type SelectionShape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; inverted?: boolean }
  | { kind: 'polygon'; points: [number, number][]; inverted?: boolean }
  | null;

export interface ClipboardData {
  pixels: Uint8Array;
  w: number;
  h: number;
  originX: number; // doc-space X where pixels were copied from
  originY: number; // doc-space Y where pixels were copied from
}

const DEFAULT_SWATCHES = [
  '#000000', '#ffffff', '#e8825a', '#4a7fc1',
  '#5ab87a', '#c8a87a', '#8b5cf6', '#f0d060',
];

let layerCounter = 1;

function makeLayer(): Layer {
  return {
    id: `layer-${Date.now()}-${layerCounter++}`,
    name: `Layer ${layerCounter - 1}`,
    opacity: 100,
    blendMode: 'normal',
    visible: true,
  };
}

export function useEditorState(docWidth: number, docHeight: number) {
  const undoCap = useMemo(
    () => (docWidth * docHeight > 4_000_000 ? 20 : 50),
    [docWidth, docHeight]
  );

  const [activeTool, setActiveTool] = useState<Tool>('brush');
  const [brushSettings, setBrushSettingsState] = useState<BrushSettings>({
    size: 30, opacity: 100, hardness: 80, flow: 100,
    tipShape: 'circle', tipAspect: 1.0, tipAngle: 0,
    scatter: 0, spacing: 0.25, angleJitter: 0,
    grainAssetId: null, grainScale: 1.0, grainDepth: 0,
    presetId: null,
  });
  const [foregroundColor, setForegroundColor] = useState<HsbColor>({
    h: 0, s: 0, b: 0, a: 100,
  });
  const [swatches, setSwatches] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('arc-cma-swatches');
      return saved ? JSON.parse(saved) : DEFAULT_SWATCHES;
    } catch { return DEFAULT_SWATCHES; }
  });
  const [layers, setLayers_state] = useState<Layer[]>(() => [makeLayer()]);
  const [activeLayerId, setActiveLayerIdState] = useState<string>(
    () => layers[0]?.id ?? ''
  );
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [redoStack, setRedoStack] = useState<UndoEntry[]>([]);
  const [softProof, setSoftProof] = useState(false);
  const [selection, setSelection] = useState<SelectionShape>(null);
  const [clipboard, setClipboard] = useState<ClipboardData | null>(null);
  // Undo/redo stacks are maintained in both useState (for UI re-renders) and useRef
  // (for synchronous return values — React 19 concurrent rendering does not guarantee
  // that a value captured inside a setState updater is the committed state by the time
  // the function returns). INVARIANT: every mutation must update BOTH the ref and call
  // the corresponding setState. Never update one without the other.
  const undoStackRef = useRef<UndoEntry[]>([]);
  const redoStackRef = useRef<UndoEntry[]>([]);

  const setBrushSettings = useCallback((patch: Partial<BrushSettings>) => {
    setBrushSettingsState(prev => ({ ...prev, ...patch }));
  }, []);

  const addSwatch = useCallback((hex: string) => {
    setSwatches(prev => {
      const next = [...prev, hex].slice(0, 32);
      try { localStorage.setItem('arc-cma-swatches', JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);

  const removeSwatch = useCallback((index: number) => {
    setSwatches(prev => {
      const next = prev.filter((_, i) => i !== index);
      try { localStorage.setItem('arc-cma-swatches', JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);

  const addLayer = useCallback(() => {
    const layer = makeLayer();
    setLayers_state(prev => [...prev, layer]);
    setActiveLayerIdState(layer.id);
  }, []);

  const addAdjustmentLayer = useCallback((
    type: AdjustmentType,
    params: Record<string, unknown>,
  ) => {
    const layer: Layer = {
      id: `adj-${Date.now()}-${layerCounter++}`,
      name: type.replace(/_/g, '/').replace(/\b\w/g, c => c.toUpperCase()),
      opacity: 100,
      blendMode: 'normal',
      visible: true,
      layerType: 'adjustment',
      adjustmentType: type,
      adjustmentParams: params,
    };
    setLayers_state(prev => [...prev, layer]);
    setActiveLayerIdState(layer.id);
  }, []);

  const updateAdjustmentParams = useCallback((id: string, params: Record<string, unknown>) => {
    setLayers_state(prev => prev.map(l => l.id === id ? { ...l, adjustmentParams: params } : l));
  }, []);

  const setLayers = useCallback((incoming: Layer[]) => {
    setLayers_state(incoming);
    if (incoming.length > 0) {
      setActiveLayerIdState(incoming[incoming.length - 1].id);
    }
  }, []);

  const deleteLayer = useCallback((id: string) => {
    let newActiveId: string | null = null;
    setLayers_state(prev => {
      if (prev.length <= 1) return prev;
      const next = prev.filter(l => l.id !== id);
      newActiveId = next[next.length - 1]?.id ?? '';
      return next;
    });
    setActiveLayerIdState(prev => {
      if (prev !== id) return prev;
      return newActiveId ?? '';
    });
  }, []);

  const setActiveLayerId = useCallback((id: string) => {
    setActiveLayerIdState(id);
  }, []);

  const reorderLayer = useCallback((id: string, newIndex: number) => {
    setLayers_state(prev => {
      const arr = [...prev];
      const oldIndex = arr.findIndex(l => l.id === id);
      if (oldIndex === -1) return prev;
      const [item] = arr.splice(oldIndex, 1);
      arr.splice(newIndex, 0, item);
      return arr;
    });
  }, []);

  const setLayerOpacity = useCallback((id: string, opacity: number) => {
    setLayers_state(prev => prev.map(l => l.id === id ? { ...l, opacity } : l));
  }, []);

  const setLayerBlendMode = useCallback((id: string, blendMode: BlendMode) => {
    setLayers_state(prev => prev.map(l => l.id === id ? { ...l, blendMode } : l));
  }, []);

  const toggleLayerVisibility = useCallback((id: string) => {
    setLayers_state(prev => prev.map(l => l.id === id ? { ...l, visible: !l.visible } : l));
  }, []);

  const renameLayer = useCallback((id: string, name: string) => {
    setLayers_state(prev => prev.map(l => l.id === id ? { ...l, name } : l));
  }, []);

  const pushUndo = useCallback((entry: UndoEntry) => {
    const next = [...undoStackRef.current, entry].slice(-undoCap);
    undoStackRef.current = next;
    redoStackRef.current = [];
    setUndoStack(next);
    setRedoStack([]);
  }, [undoCap]);

  const undo = useCallback((): UndoEntry | null => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return null;
    const entry = stack[stack.length - 1];
    const nextUndo = stack.slice(0, -1);
    const nextRedo = [...redoStackRef.current, entry];
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    return entry;
  }, []);

  const redo = useCallback((): UndoEntry | null => {
    const stack = redoStackRef.current;
    if (stack.length === 0) return null;
    const entry = stack[stack.length - 1];
    const nextRedo = stack.slice(0, -1);
    const nextUndo = [...undoStackRef.current, entry].slice(-undoCap);
    redoStackRef.current = nextRedo;
    undoStackRef.current = nextUndo;
    setRedoStack(nextRedo);
    setUndoStack(nextUndo);
    return entry;
  }, [undoCap]);

  return {
    activeTool, setActiveTool,
    brushSettings, setBrushSettings,
    foregroundColor, setForegroundColor,
    swatches, addSwatch, removeSwatch,
    layers, activeLayerId,
    addLayer, addAdjustmentLayer, setLayers, deleteLayer, setActiveLayerId,
    updateAdjustmentParams,
    reorderLayer, setLayerOpacity, setLayerBlendMode,
    toggleLayerVisibility, renameLayer,
    undoStack, redoStack,
    pushUndo, undo, redo,
    softProof, setSoftProof,
    selection, setSelection,
    clipboard, setClipboard,
  };
}
