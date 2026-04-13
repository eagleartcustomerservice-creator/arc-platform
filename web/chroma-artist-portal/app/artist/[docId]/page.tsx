// web/chroma-artist-portal/app/artist/[docId]/page.tsx
'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@arc/shared/lib/api-client';
import type { CmaDocument } from '@arc/shared/lib/types';
import type { EngineCore } from '@arc/chroma-engine';
import type { BrushEngine } from '@arc/chroma-engine';
import type { SaveStatus } from '@arc/chroma-engine';
import { ADJUSTMENT_DEFAULTS } from '@arc/chroma-engine';
import { CmaCanvas, type SelectionOps } from '@/components/CmaCanvas';
import { LeftToolbar } from '@/components/editor/LeftToolbar';
import { ToolOptionsBar } from '@/components/editor/ToolOptionsBar';
import { RightPanel } from '@/components/editor/RightPanel';
import { useEditorState } from '@/hooks/useEditorState';
import { hsbToHex } from '@/components/editor/ColorPanel';

export default function EditorPage() {
  const { docId } = useParams<{ docId: string }>();
  const router = useRouter();
  const [doc, setDoc] = useState<CmaDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');

  const engineRef = useRef<EngineCore | null>(null);
  const brushRef  = useRef<BrushEngine | null>(null);
  const isPanningRef = useRef(false);
  const mergeGradientRef = useRef<((p: Uint8Array) => void) | null>(null);
  const selectionOpsRef = useRef<SelectionOps | null>(null);

  const load = useCallback(async () => {
    if (!docId) return;
    try {
      const result = await api.cma.getDocument(docId) as CmaDocument;
      setDoc(result);
    } catch (e: any) {
      setError(e?.message ?? 'Document not found');
    } finally {
      setLoading(false);
    }
  }, [docId]);

  useEffect(() => { load(); }, [load]);

  // Editor state — instantiated only when doc is loaded
  const state = useEditorState(doc?.canvas_width_px ?? 100, doc?.canvas_height_px ?? 100);

  // Undo/redo keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const meta = e.metaKey || e.ctrlKey;
      if (!meta) return;
      if (e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        const entry = state.undo();
        if (entry) brushRef.current?.restoreSnapshot(entry.pixels);
      } else if ((e.key === 'z' && e.shiftKey) || e.key === 'y') {
        e.preventDefault();
        const entry = state.redo();
        if (entry) brushRef.current?.restoreSnapshot(entry.pixels);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state]);

  // Selection / clipboard keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!doc) return; // doc may not be loaded yet
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement).isContentEditable) return;

      if (e.key === 'Escape') {
        state.setSelection(null);
        return;
      }
      const meta = e.ctrlKey || e.metaKey;
      if (meta && e.key === 'a') {
        e.preventDefault();
        state.setSelection({ kind: 'rect', x: 0, y: 0, w: doc.canvas_width_px, h: doc.canvas_height_px });
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (state.selection) { selectionOpsRef.current?.deleteContents(); }
        return;
      }
      if (meta && !e.shiftKey && e.key === 'c') { e.preventDefault(); selectionOpsRef.current?.copyContents(); return; }
      if (meta && !e.shiftKey && e.key === 'x') { e.preventDefault(); selectionOpsRef.current?.cutContents(); return; }
      if (meta && !e.shiftKey && e.key === 'v') { e.preventDefault(); selectionOpsRef.current?.pasteContents(); return; }
      if (meta && e.shiftKey && (e.key === 'I' || e.key === 'i')) {
        e.preventDefault();
        selectionOpsRef.current?.invertSelection();
        return;
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [doc, state]);

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-arc-black">
        <div className="w-6 h-6 border-2 border-arc-border-1 border-t-[#67e8f9] rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !doc) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 bg-arc-black">
        <p className="text-arc-text-2 text-sm">{error ?? 'Document not found'}</p>
        <button onClick={() => router.push('/artist')} className="text-xs text-[#67e8f9] hover:underline">
          Back to artworks
        </button>
      </div>
    );
  }

  return (
    <>
      {/* ── Menubar ────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between h-10 px-3 bg-arc-bg-1 border-b border-arc-border-1 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push('/artist')}
            className="text-arc-text-3 hover:text-arc-text-1 transition-colors"
            aria-label="Back to documents"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
            </svg>
          </button>
          <span className="text-xs font-medium text-arc-text-1">{doc.title}</span>
          <span className="text-[0.6875rem] text-arc-text-3">
            {doc.canvas_width_px} × {doc.canvas_height_px}
          </span>
          <span className={`text-[10px] font-medium ${
            saveStatus === 'saved'   ? 'text-emerald-400' :
            saveStatus === 'saving'  ? 'text-arc-text-3' :
            saveStatus === 'error'   ? 'text-red-400' :
            'text-arc-text-3'
          }`}>
            {saveStatus === 'saved'   ? '● Saved' :
             saveStatus === 'saving'  ? '● Saving…' :
             saveStatus === 'error'   ? '● Save failed' :
             '● Unsaved'}
          </span>
        </div>
      </div>

      {/* ── Tool Options Bar ───────────────────────────────────────── */}
      <ToolOptionsBar
        activeTool={state.activeTool}
        brushSettings={state.brushSettings}
        onBrushChange={state.setBrushSettings}
        onGradientApply={(px) => mergeGradientRef.current?.(px)}
        docWidth={doc.canvas_width_px}
        docHeight={doc.canvas_height_px}
      />

      {/* ── Studio Body ────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left toolbar */}
        <LeftToolbar
          activeTool={state.activeTool}
          onToolChange={state.setActiveTool}
          onBrushSizeChange={(delta) =>
            state.setBrushSettings({
              size: Math.max(1, Math.min(500, state.brushSettings.size + delta)),
            })
          }
          isPanningRef={isPanningRef}
        />

        {/* Canvas */}
        <div className="flex-1 bg-[#1a1a1a] overflow-hidden relative">
          <CmaCanvas
            docId={docId}
            docWidth={doc.canvas_width_px}
            docHeight={doc.canvas_height_px}
            activeTool={state.activeTool}
            brushSettings={state.brushSettings}
            foregroundColor={state.foregroundColor}
            isPanningRef={isPanningRef}
            layers={state.layers}
            activeLayerId={state.activeLayerId}
            onReady={(engine, brush) => {
              engineRef.current = engine;
              brushRef.current  = brush;
            }}
            onStrokeEnd={(entry) => state.pushUndo(entry)}
            onColorPicked={(color) => state.setForegroundColor(color)}
            onLayersLoaded={(serverLayers) => state.setLayers(serverLayers)}
            onSaveStatusChange={setSaveStatus}
            onGradientApply={(fn) => { mergeGradientRef.current = fn; }}
            selection={state.selection}
            onSelectionChange={state.setSelection}
            onSelectionOpsReady={(ops) => { selectionOpsRef.current = ops; }}
            clipboard={state.clipboard}
            onClipboardChange={state.setClipboard}
          />
        </div>

        {/* Right panel */}
        <RightPanel
          color={state.foregroundColor}
          swatches={state.swatches}
          onColorChange={state.setForegroundColor}
          onAddSwatch={() => state.addSwatch(hsbToHex(state.foregroundColor.h, state.foregroundColor.s, state.foregroundColor.b))}
          onRemoveSwatch={state.removeSwatch}
          layers={state.layers}
          activeLayerId={state.activeLayerId}
          onLayerSelect={state.setActiveLayerId}
          onLayerAdd={state.addLayer}
          onLayerDelete={state.deleteLayer}
          onLayerReorder={state.reorderLayer}
          onLayerOpacity={state.setLayerOpacity}
          onLayerBlendMode={state.setLayerBlendMode}
          onLayerVisibility={state.toggleLayerVisibility}
          onLayerRename={state.renameLayer}
          getLayerTexture={(id) => brushRef.current?.getTexture() ?? null}
          selectedLayer={state.layers.find(l => l.id === state.activeLayerId) ?? null}
          onUpdateAdjustmentParams={state.updateAdjustmentParams}
          onAddAdjustment={(type) => state.addAdjustmentLayer(type, ADJUSTMENT_DEFAULTS[type])}
        />
      </div>
    </>
  );
}
