# CMA Editor — Full Digital Painting Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the placeholder CMA editor into a complete digital painting studio with a New Artwork dialog (landscape-first presets), full editor chrome (contextual top bar, 10-tool left sidebar, HSB color panel, full layers panel), and a functional round brush that paints on a WebGL2 paint layer with undo/redo.

**Architecture:** Editor state lives in a single `useEditorState` hook. The `BrushEngine` class in `@arc/chroma-engine` manages the paint-layer FBO and dab rendering. All UI components are props-driven / dumb. The canvas handles pointer-to-doc-coordinate conversion internally and calls `BrushEngine.addDab` on pointer move.

**Tech Stack:** Next.js 15, React 19, TypeScript, WebGL2, Tailwind CSS v4, Vitest + Testing Library

**Spec:** `docs/superpowers/specs/2026-03-26-cma-editor-studio.md`

---

## Codebase Context

The project is an npm workspaces monorepo rooted at `arc-core/web/`. Key packages:
- `web/chroma-artist-portal/` — Next.js 15 app (`@arc/chroma-artist`) at port 3510
- `web/chroma-engine/src/` — shared WebGL2 engine (`@arc/chroma-engine`), no build step
- `web/shared/` — shared components/hooks (`@arc/shared`)

**Running the portal dev server:** from `arc-core/web/`: `npm run dev:cma`

**Running tests:** from `arc-core/web/`: `npx vitest run <test-file-path>`

**Type-checking the portal:** from `arc-core/web/chroma-artist-portal/`: `npx tsc --noEmit`

**Existing editor files to understand before starting:**
- `web/chroma-artist-portal/app/artist/[docId]/page.tsx` — current editor page (placeholder toolbar)
- `web/chroma-artist-portal/components/CmaCanvas.tsx` — WebGL2 canvas component
- `web/chroma-engine/src/EngineCore.ts` — WebGL2 bootstrap (createProgram, createFBO, drawWithViewport, resize)
- `web/chroma-engine/src/ViewportController.ts` — pan/zoom state machine (pan values in CSS pixels)

**Vitest config:** `web/vitest.config.mts` — includes `**/tests/**/*.test.{ts,tsx}`. Only aliases `@arc/shared`. Tests for this feature go in `web/chroma-artist-portal/tests/`.

---

## Task 1: `useEditorState` Hook

**Why first:** All UI components depend on the types this hook exports. Get the types and logic right before building UI.

**Files:**
- Create: `web/chroma-artist-portal/hooks/useEditorState.ts`
- Create: `web/chroma-artist-portal/tests/useEditorState.test.ts`

- [ ] **Step 1.1: Create the test file**

```typescript
// web/chroma-artist-portal/tests/useEditorState.test.ts
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useEditorState } from '../hooks/useEditorState';

describe('useEditorState', () => {
  it('initialises with brush tool active', () => {
    const { result } = renderHook(() => useEditorState(3600, 4800));
    expect(result.current.activeTool).toBe('brush');
  });

  it('setActiveTool changes the active tool', () => {
    const { result } = renderHook(() => useEditorState(3600, 4800));
    act(() => result.current.setActiveTool('eraser'));
    expect(result.current.activeTool).toBe('eraser');
  });

  it('undo returns null when stack is empty', () => {
    const { result } = renderHook(() => useEditorState(3600, 4800));
    let undone: any;
    act(() => { undone = result.current.undo(); });
    expect(undone).toBeNull();
  });

  it('pushUndo then undo returns the pushed entry', () => {
    const { result } = renderHook(() => useEditorState(3600, 4800));
    const entry = { layerId: 'layer-1', pixels: new Uint8Array([1, 2, 3, 4]) };
    act(() => result.current.pushUndo(entry));
    let restored: any;
    act(() => { restored = result.current.undo(); });
    expect(restored).toEqual(entry);
  });

  it('undo clears redo; redo restores', () => {
    const { result } = renderHook(() => useEditorState(3600, 4800));
    const entry = { layerId: 'layer-1', pixels: new Uint8Array(4) };
    act(() => result.current.pushUndo(entry));
    act(() => result.current.undo());
    let redone: any;
    act(() => { redone = result.current.redo(); });
    expect(redone).toEqual(entry);
  });

  it('undo stack capped at 50 for small docs (< 4M px)', () => {
    const { result } = renderHook(() => useEditorState(100, 100)); // 10000 px
    act(() => {
      for (let i = 0; i < 51; i++) {
        result.current.pushUndo({ layerId: 'layer-1', pixels: new Uint8Array(4) });
      }
    });
    expect(result.current.undoStack.length).toBe(50);
  });

  it('undo stack capped at 20 for large docs (> 4M px)', () => {
    const { result } = renderHook(() => useEditorState(4800, 3600)); // 17.28M px
    act(() => {
      for (let i = 0; i < 21; i++) {
        result.current.pushUndo({ layerId: 'layer-1', pixels: new Uint8Array(4) });
      }
    });
    expect(result.current.undoStack.length).toBe(20);
  });

  it('addLayer creates a new layer with unique id', () => {
    const { result } = renderHook(() => useEditorState(100, 100));
    act(() => result.current.addLayer());
    expect(result.current.layers.length).toBe(2);
    expect(result.current.layers[1].id).not.toBe(result.current.layers[0].id);
  });

  it('deleteLayer removes the layer (minimum 1 kept)', () => {
    const { result } = renderHook(() => useEditorState(100, 100));
    const originalId = result.current.layers[0].id;
    act(() => result.current.addLayer());
    act(() => result.current.deleteLayer(originalId));
    expect(result.current.layers.length).toBe(1);
    expect(result.current.layers[0].id).not.toBe(originalId);
  });

  it('setActiveLayerId changes active layer', () => {
    const { result } = renderHook(() => useEditorState(100, 100));
    act(() => result.current.addLayer());
    const newId = result.current.layers[1].id;
    act(() => result.current.setActiveLayerId(newId));
    expect(result.current.activeLayerId).toBe(newId);
  });

  it('addSwatch appends hex; removeSwatch removes by index', () => {
    const { result } = renderHook(() => useEditorState(100, 100));
    const initialLen = result.current.swatches.length;
    act(() => result.current.addSwatch('#ff0000'));
    expect(result.current.swatches.length).toBe(initialLen + 1);
    act(() => result.current.removeSwatch(initialLen));
    expect(result.current.swatches.length).toBe(initialLen);
  });
});
```

- [ ] **Step 1.2: Run tests — verify they fail**

```bash
cd /path/to/arc-core/web
npx vitest run chroma-artist-portal/tests/useEditorState.test.ts
```
Expected: FAIL — "Cannot find module '../hooks/useEditorState'"

- [ ] **Step 1.3: Create the hook**

```typescript
// web/chroma-artist-portal/hooks/useEditorState.ts
'use client';
import { useState, useCallback } from 'react';

export type Tool =
  | 'brush' | 'eraser' | 'move' | 'eyedropper'
  | 'fill'  | 'marquee' | 'lasso' | 'rect' | 'text' | 'crop';

export type BlendMode =
  | 'normal' | 'multiply' | 'screen' | 'overlay'
  | 'soft-light' | 'hard-light' | 'color-dodge' | 'color-burn'
  | 'darken' | 'lighten' | 'difference' | 'exclusion';

export interface BrushSettings {
  size: number;
  opacity: number;
  hardness: number;
  flow: number;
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
}

export interface UndoEntry {
  layerId: string;
  pixels: Uint8Array;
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
  const undoCap = docWidth * docHeight > 4_000_000 ? 20 : 50;

  const [activeTool, setActiveTool] = useState<Tool>('brush');
  const [brushSettings, setBrushSettingsState] = useState<BrushSettings>({
    size: 30, opacity: 100, hardness: 80, flow: 100,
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
  const [layers, setLayers] = useState<Layer[]>(() => [makeLayer()]);
  const [activeLayerId, setActiveLayerIdState] = useState<string>(
    () => layers[0]?.id ?? ''
  );
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [redoStack, setRedoStack] = useState<UndoEntry[]>([]);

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
    setLayers(prev => [...prev, layer]);
    setActiveLayerIdState(layer.id);
  }, []);

  const deleteLayer = useCallback((id: string) => {
    setLayers(prev => {
      if (prev.length <= 1) return prev;
      return prev.filter(l => l.id !== id);
    });
    setActiveLayerIdState(prev => {
      // If we just deleted the active layer, pick the last remaining
      if (prev !== id) return prev;
      return layers.find(l => l.id !== id)?.id ?? '';
    });
  }, [layers]);

  const setActiveLayerId = useCallback((id: string) => {
    setActiveLayerIdState(id);
  }, []);

  const reorderLayer = useCallback((id: string, newIndex: number) => {
    setLayers(prev => {
      const arr = [...prev];
      const oldIndex = arr.findIndex(l => l.id === id);
      if (oldIndex === -1) return prev;
      const [item] = arr.splice(oldIndex, 1);
      arr.splice(newIndex, 0, item);
      return arr;
    });
  }, []);

  const setLayerOpacity = useCallback((id: string, opacity: number) => {
    setLayers(prev => prev.map(l => l.id === id ? { ...l, opacity } : l));
  }, []);

  const setLayerBlendMode = useCallback((id: string, blendMode: BlendMode) => {
    setLayers(prev => prev.map(l => l.id === id ? { ...l, blendMode } : l));
  }, []);

  const toggleLayerVisibility = useCallback((id: string) => {
    setLayers(prev => prev.map(l => l.id === id ? { ...l, visible: !l.visible } : l));
  }, []);

  const renameLayer = useCallback((id: string, name: string) => {
    setLayers(prev => prev.map(l => l.id === id ? { ...l, name } : l));
  }, []);

  const pushUndo = useCallback((entry: UndoEntry) => {
    setUndoStack(prev => [...prev, entry].slice(-undoCap));
    setRedoStack([]);
  }, [undoCap]);

  const undo = useCallback((): UndoEntry | null => {
    let entry: UndoEntry | null = null;
    setUndoStack(prev => {
      if (prev.length === 0) return prev;
      entry = prev[prev.length - 1];
      const next = prev.slice(0, -1);
      setRedoStack(r => [...r, entry!]);
      return next;
    });
    return entry;
  }, []);

  const redo = useCallback((): UndoEntry | null => {
    let entry: UndoEntry | null = null;
    setRedoStack(prev => {
      if (prev.length === 0) return prev;
      entry = prev[prev.length - 1];
      const next = prev.slice(0, -1);
      setUndoStack(u => [...u, entry!].slice(-undoCap));
      return next;
    });
    return entry;
  }, [undoCap]);

  return {
    activeTool, setActiveTool,
    brushSettings, setBrushSettings,
    foregroundColor, setForegroundColor,
    swatches, addSwatch, removeSwatch,
    layers, activeLayerId,
    addLayer, deleteLayer, setActiveLayerId,
    reorderLayer, setLayerOpacity, setLayerBlendMode,
    toggleLayerVisibility, renameLayer,
    undoStack, redoStack,
    pushUndo, undo, redo,
  };
}
```

- [ ] **Step 1.4: Run tests — verify they pass**

```bash
cd /path/to/arc-core/web
npx vitest run chroma-artist-portal/tests/useEditorState.test.ts
```
Expected: All 10 tests PASS

- [ ] **Step 1.5: Type-check**

```bash
cd /path/to/arc-core/web/chroma-artist-portal
npx tsc --noEmit
```
Expected: No errors

- [ ] **Step 1.6: Commit**

```bash
git add web/chroma-artist-portal/hooks/useEditorState.ts \
        web/chroma-artist-portal/tests/useEditorState.test.ts
git commit -m "feat(cma): add useEditorState hook with undo/redo and layer management"
```

---

## Task 2: New Artwork Dialog

**Why second:** Fixes the orientation complaint immediately. Independent of the engine.

**Files:**
- Create: `web/chroma-artist-portal/components/NewArtworkDialog.tsx`
- Create: `web/chroma-artist-portal/tests/NewArtworkDialog.test.tsx`
- Modify: `web/chroma-artist-portal/app/artist/page.tsx`

- [ ] **Step 2.1: Create the test file**

```tsx
// web/chroma-artist-portal/tests/NewArtworkDialog.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NewArtworkDialog } from '../components/NewArtworkDialog';

describe('NewArtworkDialog', () => {
  it('renders when open=true', () => {
    render(<NewArtworkDialog open onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(screen.getByText('New Artwork')).toBeInTheDocument();
  });

  it('does not render when open=false', () => {
    render(<NewArtworkDialog open={false} onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(screen.queryByText('New Artwork')).toBeNull();
  });

  it('first preset is landscape 4800×3600 and selected by default', () => {
    render(<NewArtworkDialog open onClose={vi.fn()} onCreated={vi.fn()} />);
    // The first preset label contains '4800 × 3600'
    expect(screen.getByText(/4800\s*[×x]\s*3600/)).toBeInTheDocument();
  });

  it('calls onClose when Cancel is clicked', () => {
    const onClose = vi.fn();
    render(<NewArtworkDialog open onClose={onClose} onCreated={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
```

- [ ] **Step 2.2: Run tests — verify they fail**

```bash
cd /path/to/arc-core/web
npx vitest run chroma-artist-portal/tests/NewArtworkDialog.test.tsx
```
Expected: FAIL — module not found

- [ ] **Step 2.3: Create `NewArtworkDialog.tsx`**

```tsx
// web/chroma-artist-portal/components/NewArtworkDialog.tsx
'use client';
import { useState } from 'react';
import { api } from '@arc/shared/lib/api-client';
import type { CmaDocument } from '@arc/shared/lib/types';

interface Preset {
  label: string;
  subLabel: string;
  width: number;
  height: number;
  dpi: number;
}

const PRESETS: Preset[] = [
  { label: 'Landscape 16×12"', subLabel: '4800 × 3600 · 300 DPI', width: 4800, height: 3600, dpi: 300 },
  { label: 'Landscape 24×18"', subLabel: '7200 × 5400 · 300 DPI', width: 7200, height: 5400, dpi: 300 },
  { label: 'Portrait 12×16"',  subLabel: '3600 × 4800 · 300 DPI', width: 3600, height: 4800, dpi: 300 },
  { label: 'Square 12×12"',    subLabel: '3600 × 3600 · 300 DPI', width: 3600, height: 3600, dpi: 300 },
  { label: 'Custom',           subLabel: 'Set your own dimensions', width: 0, height: 0, dpi: 300 },
];

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (docId: string) => void;
}

export function NewArtworkDialog({ open, onClose, onCreated }: Props) {
  const [title, setTitle] = useState('Untitled Artwork');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [customW, setCustomW] = useState(3000);
  const [customH, setCustomH] = useState(2000);
  const [customDpi, setCustomDpi] = useState(300);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const preset = PRESETS[selectedIndex];
  const isCustom = selectedIndex === PRESETS.length - 1;
  const finalW = isCustom ? customW : preset.width;
  const finalH = isCustom ? customH : preset.height;
  const finalDpi = isCustom ? customDpi : preset.dpi;

  async function handleCreate() {
    setCreating(true);
    setError(null);
    try {
      const doc = await api.cma.createDocument({
        title: title.trim() || 'Untitled Artwork',
        canvas_width_px: finalW,
        canvas_height_px: finalH,
        canvas_dpi: finalDpi,
      }) as CmaDocument;
      onCreated(doc.doc_id);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to create artwork');
      setCreating(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-arc-bg-1 border border-arc-border-1 rounded-xl shadow-2xl w-full max-w-lg mx-4">
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-arc-border-1">
          <h2 className="text-base font-semibold text-arc-text-1">New Artwork</h2>
          <p className="text-xs text-arc-text-3 mt-0.5">Choose a canvas size to get started</p>
        </div>

        {/* Body */}
        <div className="px-6 py-4 space-y-4">
          {/* Title */}
          <div>
            <label className="block text-[0.65rem] font-semibold text-arc-text-3 uppercase tracking-wide mb-1.5">
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="w-full bg-arc-bg-2 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 focus:outline-none focus:border-[#67e8f9]/60"
            />
          </div>

          {/* Preset grid */}
          <div>
            <label className="block text-[0.65rem] font-semibold text-arc-text-3 uppercase tracking-wide mb-1.5">
              Canvas Size
            </label>
            <div className="grid grid-cols-2 gap-2">
              {PRESETS.map((p, i) => (
                <button
                  key={i}
                  onClick={() => setSelectedIndex(i)}
                  className={[
                    'flex flex-col text-left px-3 py-2.5 rounded-lg border transition-colors text-xs',
                    selectedIndex === i
                      ? 'border-[#67e8f9]/60 bg-[#67e8f9]/8 text-arc-text-1'
                      : 'border-arc-border-1 bg-arc-bg-2 text-arc-text-2 hover:border-arc-border-2',
                  ].join(' ')}
                >
                  <span className="font-medium">{p.label}</span>
                  <span className="text-[0.6rem] text-arc-text-3 mt-0.5">{p.subLabel}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Custom inputs */}
          {isCustom && (
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Width (px)', value: customW, onChange: setCustomW },
                { label: 'Height (px)', value: customH, onChange: setCustomH },
                { label: 'DPI', value: customDpi, onChange: setCustomDpi },
              ].map(({ label, value, onChange }) => (
                <div key={label}>
                  <label className="block text-[0.6rem] text-arc-text-3 mb-1">{label}</label>
                  <input
                    type="number"
                    min={1}
                    value={value}
                    onChange={e => onChange(Number(e.target.value))}
                    className="w-full bg-arc-bg-2 border border-arc-border-1 rounded px-2 py-1.5 text-xs text-arc-text-1 focus:outline-none focus:border-[#67e8f9]/60"
                  />
                </div>
              ))}
            </div>
          )}

          {error && (
            <p className="text-xs text-red-400 bg-red-950/40 border border-red-800/50 rounded px-3 py-2">
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-arc-border-1 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleCreate}
            disabled={creating}
            className="px-4 py-2 bg-[#67e8f9] text-arc-black text-sm font-semibold rounded-lg hover:bg-[#a5f3fc] disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
          >
            {creating && (
              <span className="w-3.5 h-3.5 border-2 border-arc-black/30 border-t-arc-black rounded-full animate-spin" />
            )}
            Create
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2.4: Run tests — verify they pass**

```bash
cd /path/to/arc-core/web
npx vitest run chroma-artist-portal/tests/NewArtworkDialog.test.tsx
```
Expected: 4 tests PASS

- [ ] **Step 2.5: Wire dialog into `app/artist/page.tsx`**

Replace the `createDocument` function body and add dialog state. The relevant section to change is lines ~30–44 and the "New Artwork" button:

```tsx
// Add to imports:
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { NewArtworkDialog } from '@/components/NewArtworkDialog';

// Replace createDocument + button:
const [dialogOpen, setDialogOpen] = useState(false);

// Remove the createDocument function entirely.
// Replace the New Artwork button onClick with:
onClick={() => setDialogOpen(true)}
// Remove disabled={creating} — no more local creating state

// Add before closing </div>:
<NewArtworkDialog
  open={dialogOpen}
  onClose={() => setDialogOpen(false)}
  onCreated={(docId) => router.push(`/artist/${docId}`)}
/>
```

The full modified `app/artist/page.tsx` should replace both `createDocument` calls (button in header AND button in empty state) with `() => setDialogOpen(true)`.

- [ ] **Step 2.6: Type-check**

```bash
cd /path/to/arc-core/web/chroma-artist-portal && npx tsc --noEmit
```
Expected: No errors

- [ ] **Step 2.7: Smoke test manually**
Start the dev server (`npm run dev:cma` from `arc-core/web`), go to `/artist`, click "New Artwork". Verify the dialog opens with "Landscape 16×12"" selected, click Cancel, verify it closes.

- [ ] **Step 2.8: Commit**

```bash
git add web/chroma-artist-portal/components/NewArtworkDialog.tsx \
        web/chroma-artist-portal/tests/NewArtworkDialog.test.tsx \
        web/chroma-artist-portal/app/artist/page.tsx
git commit -m "feat(cma): add New Artwork dialog with landscape-first presets"
```

---

## Task 3: Left Toolbar

**Files:**
- Create: `web/chroma-artist-portal/components/editor/LeftToolbar.tsx`
- Create: `web/chroma-artist-portal/tests/LeftToolbar.test.tsx`

- [ ] **Step 3.1: Create the test file**

```tsx
// web/chroma-artist-portal/tests/LeftToolbar.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LeftToolbar } from '../components/editor/LeftToolbar';

describe('LeftToolbar', () => {
  const defaultProps = {
    activeTool: 'brush' as const,
    onToolChange: vi.fn(),
    onBrushSizeChange: vi.fn(),
    isPanningRef: { current: false },
  };

  it('renders all 10 tool buttons', () => {
    render(<LeftToolbar {...defaultProps} />);
    expect(screen.getAllByRole('button').length).toBe(10);
  });

  it('clicking a tool calls onToolChange', () => {
    const onToolChange = vi.fn();
    render(<LeftToolbar {...defaultProps} onToolChange={onToolChange} />);
    fireEvent.click(screen.getByTitle(/eraser/i));
    expect(onToolChange).toHaveBeenCalledWith('eraser');
  });

  it('active tool button has aria-pressed=true', () => {
    render(<LeftToolbar {...defaultProps} activeTool="brush" />);
    expect(screen.getByTitle(/brush/i)).toHaveAttribute('aria-pressed', 'true');
  });
});
```

- [ ] **Step 3.2: Run tests — verify they fail**

```bash
npx vitest run chroma-artist-portal/tests/LeftToolbar.test.tsx
```

- [ ] **Step 3.3: Create the component**

Create directory: `web/chroma-artist-portal/components/editor/`

```tsx
// web/chroma-artist-portal/components/editor/LeftToolbar.tsx
'use client';
import { useEffect, useRef } from 'react';
import type { Tool } from '@/hooks/useEditorState';

interface Props {
  activeTool: Tool;
  onToolChange: (tool: Tool) => void;
  onBrushSizeChange: (delta: number) => void;
  isPanningRef: React.MutableRefObject<boolean>;
}

const TOOLS: { tool: Tool; label: string; key: string; icon: React.ReactNode }[] = [
  {
    tool: 'brush', label: 'Brush (B)', key: 'b',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M9.53 16.122a3 3 0 00-5.78 1.128 2.25 2.25 0 01-2.4 2.245 4.5 4.5 0 008.4-2.245c0-.399-.078-.78-.22-1.128zm0 0a15.998 15.998 0 003.388-1.62m-5.043-.025a15.994 15.994 0 011.622-3.395m3.42 3.42a15.995 15.995 0 004.764-4.648l3.876-5.814a1.151 1.151 0 00-1.597-1.597L14.146 6.32a15.996 15.996 0 00-4.649 4.763m3.42 3.42a6.776 6.776 0 00-3.42-3.42" />
      </svg>
    ),
  },
  {
    tool: 'eraser', label: 'Eraser (E)', key: 'e',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916" />
      </svg>
    ),
  },
  {
    tool: 'move', label: 'Move (V)', key: 'v',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" />
      </svg>
    ),
  },
  {
    tool: 'eyedropper', label: 'Eyedropper (I)', key: 'i',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
      </svg>
    ),
  },
  {
    tool: 'fill', label: 'Fill (G)', key: 'g',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M15.232 5.232l3.536 3.536M9 11l6-6 3.536 3.536L12.5 15H9v-3z" />
        <path d="M3 21s1.5-1.5 3-1.5 3 1.5 3 1.5-1.5 1.5-3 1.5S3 21 3 21z" />
      </svg>
    ),
  },
  {
    tool: 'marquee', label: 'Marquee (M)', key: 'm',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="3 2">
        <rect x="3" y="3" width="18" height="18" rx="1" />
      </svg>
    ),
  },
  {
    tool: 'lasso', label: 'Lasso (L)', key: 'l',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 4C7 4 3 7.5 3 12c0 3 2 5.5 5 6.5M21 12c0-4.4-4-8-9-8" />
        <path d="M8 18.5C9.5 20 11 21 12 21c2.5 0 4.5-1.5 4.5-4 0-2-1.5-3-4.5-3" />
      </svg>
    ),
  },
  {
    tool: 'rect', label: 'Rectangle (R)', key: 'r',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="6" width="18" height="12" rx="1" />
      </svg>
    ),
  },
  {
    tool: 'text', label: 'Text (T)', key: 't',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 6h16M12 6v13M8 19h8" />
      </svg>
    ),
  },
  {
    tool: 'crop', label: 'Crop (C)', key: 'c',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 2v14a2 2 0 002 2h14M18 22V8a2 2 0 00-2-2H2" />
      </svg>
    ),
  },
];

const KEY_MAP: Record<string, Tool> = Object.fromEntries(
  TOOLS.map(t => [t.key, t.tool])
);

export function LeftToolbar({ activeTool, onToolChange, onBrushSizeChange, isPanningRef }: Props) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === ' ') {
        e.preventDefault();
        isPanningRef.current = true;
        return;
      }
      if (e.key === '[') { onBrushSizeChange(-5); return; }
      if (e.key === ']') { onBrushSizeChange(5); return; }
      const tool = KEY_MAP[e.key.toLowerCase()];
      if (tool) onToolChange(tool);
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.key === ' ') isPanningRef.current = false;
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onToolChange, onBrushSizeChange, isPanningRef]);

  return (
    <div className="w-12 bg-arc-bg-1 border-r border-arc-border-1 shrink-0 flex flex-col items-center py-2 gap-1">
      {TOOLS.map(({ tool, label, icon }) => {
        const isActive = activeTool === tool;
        return (
          <button
            key={tool}
            title={label}
            aria-pressed={isActive}
            onClick={() => onToolChange(tool)}
            className={[
              'w-8 h-8 rounded flex items-center justify-center transition-colors',
              '[&_svg]:w-[18px] [&_svg]:h-[18px]',
              isActive
                ? 'bg-[#67e8f9]/15 border border-[#67e8f9]/50 text-[#67e8f9]'
                : 'text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-1 border border-transparent',
            ].join(' ')}
          >
            {icon}
          </button>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 3.4: Run tests — verify they pass**

```bash
npx vitest run chroma-artist-portal/tests/LeftToolbar.test.tsx
```
Expected: 3 tests PASS

- [ ] **Step 3.5: Commit**

```bash
git add web/chroma-artist-portal/components/editor/LeftToolbar.tsx \
        web/chroma-artist-portal/tests/LeftToolbar.test.tsx
git commit -m "feat(cma): add LeftToolbar with 10 tools and keyboard shortcuts"
```

---

## Task 4: Tool Options Bar

**Files:**
- Create: `web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx`
- Create: `web/chroma-artist-portal/tests/ToolOptionsBar.test.tsx`

- [ ] **Step 4.1: Create the test file**

```tsx
// web/chroma-artist-portal/tests/ToolOptionsBar.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ToolOptionsBar } from '../components/editor/ToolOptionsBar';

const brushSettings = { size: 30, opacity: 100, hardness: 80, flow: 100 };

describe('ToolOptionsBar', () => {
  it('shows brush controls when brush tool is active', () => {
    render(<ToolOptionsBar activeTool="brush" brushSettings={brushSettings} onBrushChange={vi.fn()} />);
    expect(screen.getByText(/size/i)).toBeInTheDocument();
    expect(screen.getByText(/opacity/i)).toBeInTheDocument();
    expect(screen.getByText(/hardness/i)).toBeInTheDocument();
    expect(screen.getByText(/flow/i)).toBeInTheDocument();
  });

  it('shows brush controls when eraser tool is active', () => {
    render(<ToolOptionsBar activeTool="eraser" brushSettings={brushSettings} onBrushChange={vi.fn()} />);
    expect(screen.getByText(/size/i)).toBeInTheDocument();
  });

  it('shows no-options message for text tool', () => {
    render(<ToolOptionsBar activeTool="text" brushSettings={brushSettings} onBrushChange={vi.fn()} />);
    expect(screen.getByText(/no options/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 4.2: Run tests — verify they fail**

```bash
npx vitest run chroma-artist-portal/tests/ToolOptionsBar.test.tsx
```

- [ ] **Step 4.3: Create the component**

```tsx
// web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx
'use client';
import type { Tool, BrushSettings } from '@/hooks/useEditorState';

interface Props {
  activeTool: Tool;
  brushSettings: BrushSettings;
  onBrushChange: (patch: Partial<BrushSettings>) => void;
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  onChange: (v: number) => void;
}

function Slider({ label, value, min, max, unit = '%', onChange }: SliderProps) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide w-14 shrink-0">
        {label}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
        className="w-24 accent-[#67e8f9] h-1"
      />
      <span className="text-[0.6rem] text-arc-text-2 w-8 text-right">
        {value}{unit}
      </span>
    </div>
  );
}

export function ToolOptionsBar({ activeTool, brushSettings, onBrushChange }: Props) {
  const showBrush = activeTool === 'brush' || activeTool === 'eraser';

  return (
    <div className="h-9 bg-arc-bg-1 border-b border-arc-border-1 shrink-0 flex items-center px-4 gap-6">
      {showBrush ? (
        <>
          <Slider label="Size" value={brushSettings.size} min={1} max={500} unit="px"
            onChange={v => onBrushChange({ size: v })} />
          <Slider label="Opacity" value={brushSettings.opacity} min={0} max={100}
            onChange={v => onBrushChange({ opacity: v })} />
          <Slider label="Hardness" value={brushSettings.hardness} min={0} max={100}
            onChange={v => onBrushChange({ hardness: v })} />
          <Slider label="Flow" value={brushSettings.flow} min={0} max={100}
            onChange={v => onBrushChange({ flow: v })} />
        </>
      ) : activeTool === 'marquee' || activeTool === 'lasso' ? (
        <Slider label="Feather" value={0} min={0} max={100} unit="px" onChange={() => {}} />
      ) : (
        <span className="text-[0.6rem] text-arc-text-3">— no options —</span>
      )}
    </div>
  );
}
```

- [ ] **Step 4.4: Run tests — verify they pass**

```bash
npx vitest run chroma-artist-portal/tests/ToolOptionsBar.test.tsx
```
Expected: 3 tests PASS

- [ ] **Step 4.5: Commit**

```bash
git add web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx \
        web/chroma-artist-portal/tests/ToolOptionsBar.test.tsx
git commit -m "feat(cma): add contextual ToolOptionsBar"
```

---

## Task 5: Color Panel

**Files:**
- Create: `web/chroma-artist-portal/components/editor/ColorPanel.tsx`
- Create: `web/chroma-artist-portal/tests/ColorPanel.test.tsx`

- [ ] **Step 5.1: Create the test file**

```tsx
// web/chroma-artist-portal/tests/ColorPanel.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ColorPanel, hsbToHex, hexToHsb } from '../components/editor/ColorPanel';

describe('hsbToHex', () => {
  it('black → #000000', () => expect(hsbToHex(0, 0, 0)).toBe('#000000'));
  it('white → #ffffff', () => expect(hsbToHex(0, 0, 100)).toBe('#ffffff'));
  it('pure red → #ff0000', () => expect(hsbToHex(0, 100, 100)).toBe('#ff0000'));
});

describe('hexToHsb', () => {
  it('#000000 → [0,0,0]', () => expect(hexToHsb('#000000')).toEqual([0, 0, 0]));
  it('#ffffff → [0,0,100]', () => expect(hexToHsb('#ffffff')).toEqual([0, 0, 100]));
  it('#ff0000 → [0,100,100]', () => expect(hexToHsb('#ff0000')).toEqual([0, 100, 100]));
});

describe('ColorPanel', () => {
  const color = { h: 0, s: 0, b: 0, a: 100 };

  it('renders sliders for H, S, B, A', () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByTitle('Hue')).toBeInTheDocument();
    expect(screen.getByTitle('Saturation')).toBeInTheDocument();
    expect(screen.getByTitle('Brightness')).toBeInTheDocument();
    expect(screen.getByTitle('Alpha')).toBeInTheDocument();
  });

  it('renders swatch add button', () => {
    render(<ColorPanel color={color} swatches={['#ff0000']} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByTitle('Add current color')).toBeInTheDocument();
  });

  it('clicking add swatch calls onAddSwatch', () => {
    const onAddSwatch = vi.fn();
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={onAddSwatch} onRemoveSwatch={vi.fn()} />);
    fireEvent.click(screen.getByTitle('Add current color'));
    expect(onAddSwatch).toHaveBeenCalledOnce();
  });
});
```

- [ ] **Step 5.2: Run tests — verify they fail**

```bash
npx vitest run chroma-artist-portal/tests/ColorPanel.test.tsx
```

- [ ] **Step 5.3: Create the component**

```tsx
// web/chroma-artist-portal/components/editor/ColorPanel.tsx
'use client';
import { useRef, useEffect, useCallback } from 'react';
import type { HsbColor } from '@/hooks/useEditorState';

// ── Color math ────────────────────────────────────────────────────
export function hsbToRgb(h: number, s: number, b: number): [number, number, number] {
  s /= 100; b /= 100;
  const k = (n: number) => (n + h / 60) % 6;
  const f = (n: number) => b * (1 - s * Math.max(0, Math.min(k(n), 4 - k(n), 1)));
  return [Math.round(f(5) * 255), Math.round(f(3) * 255), Math.round(f(1) * 255)];
}

export function hsbToHex(h: number, s: number, b: number): string {
  const [r, g, bl] = hsbToRgb(h, s, b);
  return '#' + [r, g, bl].map(v => v.toString(16).padStart(2, '0')).join('');
}

export function hexToHsb(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [Math.round(h), max ? Math.round(d / max * 100) : 0, Math.round(max * 100)];
}

interface Props {
  color: HsbColor;
  swatches: string[];
  onChange: (c: HsbColor) => void;
  onAddSwatch: () => void;
  onRemoveSwatch: (i: number) => void;
}

interface TrackSliderProps {
  title: string;
  value: number;
  min: number;
  max: number;
  gradient: string;
  onChange: (v: number) => void;
}

function TrackSlider({ title, value, min, max, gradient, onChange }: TrackSliderProps) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[0.6rem] text-arc-text-3 w-3 shrink-0 uppercase">{title[0]}</span>
      <div className="relative flex-1 h-3 flex items-center">
        <div className="absolute inset-0 rounded-full" style={{ background: gradient }} />
        <input
          type="range" title={title} min={min} max={max} value={value}
          onChange={e => onChange(Number(e.target.value))}
          className="relative w-full h-3 appearance-none bg-transparent cursor-pointer
            [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4
            [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full
            [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2
            [&::-webkit-slider-thumb]:border-[#444] [&::-webkit-slider-thumb]:shadow-sm"
        />
      </div>
      <span className="text-[0.6rem] text-arc-text-2 w-7 text-right tabular-nums">{value}</span>
    </div>
  );
}

export function ColorPanel({ color, swatches, onChange, onAddSwatch, onRemoveSwatch }: Props) {
  const wheelRef = useRef<HTMLCanvasElement>(null);
  const { h, s, b, a } = color;
  const hex = hsbToHex(h, s, b);

  // Draw HSB wheel
  useEffect(() => {
    const canvas = wheelRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const cx = canvas.width / 2, cy = canvas.height / 2, r = cx - 2;

    // Hue ring
    for (let angle = 0; angle < 360; angle++) {
      const start = (angle - 1) * Math.PI / 180;
      const end = (angle + 1) * Math.PI / 180;
      const grad = ctx.createLinearGradient(cx, cy, cx + Math.cos(start) * r, cy + Math.sin(start) * r);
      grad.addColorStop(0, `hsl(${angle},80%,55%)`);
      grad.addColorStop(1, `hsl(${angle + 1},80%,55%)`);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, end);
      ctx.fillStyle = `hsl(${angle},80%,55%)`;
      ctx.fill();
    }

    // White overlay for inner circle
    const innerR = r * 0.62;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fillStyle = '#161616';
    ctx.fill();

    // Draw SB square inside wheel
    const sqR = innerR * 0.88;
    const sqX = cx - sqR, sqY = cy - sqR, sqW = sqR * 2;
    const imgData = ctx.createImageData(Math.ceil(sqW), Math.ceil(sqW));
    for (let py = 0; py < sqW; py++) {
      for (let px = 0; px < sqW; px++) {
        const sv = (px / sqW) * 100;
        const bv = (1 - py / sqW) * 100;
        const [rr, gg, bb] = hsbToRgb(h, sv, bv);
        const idx = (py * Math.ceil(sqW) + px) * 4;
        imgData.data[idx] = rr; imgData.data[idx+1] = gg; imgData.data[idx+2] = bb; imgData.data[idx+3] = 255;
      }
    }
    ctx.putImageData(imgData, sqX, sqY);

    // Cursor on SB square
    const dotX = sqX + (s / 100) * sqW;
    const dotY = sqY + (1 - b / 100) * sqW;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 5, 0, Math.PI * 2);
    ctx.strokeStyle = b > 50 ? '#000' : '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }, [h, s, b]);

  const handleWheelClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = wheelRef.current!;
    const rect = canvas.getBoundingClientRect();
    const cx = canvas.width / 2, cy = canvas.height / 2;
    const r = cx - 2;
    const innerR = r * 0.62;
    const sqR = innerR * 0.88;
    const px = (e.clientX - rect.left) * (canvas.width / rect.width);
    const py = (e.clientY - rect.top) * (canvas.height / rect.height);
    const dx = px - cx, dy = py - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist > innerR) {
      // Clicked hue ring
      const angle = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
      onChange({ ...color, h: Math.round(angle) });
    } else if (Math.abs(dx) <= sqR && Math.abs(dy) <= sqR) {
      // Clicked SB square
      const newS = Math.round(((px - (cx - sqR)) / (sqR * 2)) * 100);
      const newB = Math.round((1 - (py - (cy - sqR)) / (sqR * 2)) * 100);
      onChange({ ...color, s: Math.max(0, Math.min(100, newS)), b: Math.max(0, Math.min(100, newB)) });
    }
  }, [color, onChange]);

  const hueGrad = `linear-gradient(to right, hsl(0,80%,55%), hsl(60,80%,55%), hsl(120,80%,55%), hsl(180,80%,55%), hsl(240,80%,55%), hsl(300,80%,55%), hsl(360,80%,55%))`;
  const satGrad = `linear-gradient(to right, hsl(${h},0%,${b / 2 + 25}%), hsl(${h},80%,${b / 2 + 25}%))`;
  const briGrad = `linear-gradient(to right, #000, hsl(${h},80%,50%))`;
  const alphaGrad = `linear-gradient(to right, transparent, ${hex})`;

  return (
    <div className="p-3 space-y-3">
      {/* HSB Wheel */}
      <canvas
        ref={wheelRef}
        width={152}
        height={152}
        onClick={handleWheelClick}
        className="w-full aspect-square cursor-crosshair rounded"
      />

      {/* Sliders */}
      <div className="space-y-2">
        <TrackSlider title="Hue" value={h} min={0} max={360} gradient={hueGrad}
          onChange={v => onChange({ ...color, h: v })} />
        <TrackSlider title="Saturation" value={s} min={0} max={100} gradient={satGrad}
          onChange={v => onChange({ ...color, s: v })} />
        <TrackSlider title="Brightness" value={b} min={0} max={100} gradient={briGrad}
          onChange={v => onChange({ ...color, b: v })} />
        <TrackSlider title="Alpha" value={a} min={0} max={100} gradient={alphaGrad}
          onChange={v => onChange({ ...color, a: v })} />
      </div>

      {/* Hex input */}
      <div className="flex items-center gap-2">
        <div className="w-6 h-6 rounded border border-arc-border-1 shrink-0" style={{ background: hex }} />
        <input
          type="text"
          defaultValue={hex}
          key={hex}
          onBlur={e => {
            const val = e.target.value;
            if (/^#[0-9a-f]{6}$/i.test(val)) {
              const [nh, ns, nb] = hexToHsb(val.toLowerCase());
              onChange({ ...color, h: nh, s: ns, b: nb });
            }
          }}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          className="flex-1 bg-arc-bg-2 border border-arc-border-1 rounded px-2 py-1 text-[0.65rem] font-mono text-arc-text-1 focus:outline-none focus:border-[#67e8f9]/60 uppercase"
        />
      </div>

      {/* Swatches */}
      <div>
        <p className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide mb-1.5">Swatches</p>
        <div className="flex flex-wrap gap-1.5">
          {swatches.map((sw, i) => (
            <button
              key={`${sw}-${i}`}
              title={sw}
              onClick={() => { const [nh, ns, nb] = hexToHsb(sw); onChange({ ...color, h: nh, s: ns, b: nb }); }}
              onContextMenu={e => { e.preventDefault(); onRemoveSwatch(i); }}
              className="w-5 h-5 rounded border border-arc-border-1 hover:scale-110 transition-transform"
              style={{ background: sw }}
            />
          ))}
          <button
            title="Add current color"
            onClick={() => onAddSwatch(hex)}
            className="w-5 h-5 rounded border border-dashed border-arc-border-2 flex items-center justify-center text-arc-text-3 hover:text-arc-text-1 hover:border-arc-border-1 text-xs transition-colors"
          >
            +
          </button>
        </div>
        <p className="text-[0.55rem] text-arc-text-3 mt-1">Right-click swatch to remove</p>
      </div>
    </div>
  );
}
```

**Correction required:** In the `ColorPanel` code above, change `onAddSwatch(hex)` → `onAddSwatch()` on the `+` button, and change `onAddSwatch: (hex: string) => void` → `onAddSwatch: () => void` in the `Props` interface. The parent (`RightPanel` → editor page) derives the hex from `state.foregroundColor` and calls `state.addSwatch(hsbToHex(...))`. The component just signals "save current color". Make this change before running tests — the test file uses the `() => void` form.

- [ ] **Step 5.4: Run tests — verify they pass**

```bash
npx vitest run chroma-artist-portal/tests/ColorPanel.test.tsx
```
Expected: All 6 tests PASS

- [ ] **Step 5.5: Commit**

```bash
git add web/chroma-artist-portal/components/editor/ColorPanel.tsx \
        web/chroma-artist-portal/tests/ColorPanel.test.tsx
git commit -m "feat(cma): add ColorPanel with HSB wheel, sliders, and swatches"
```

---

## Task 6: Layers Panel

**Files:**
- Create: `web/chroma-artist-portal/components/editor/LayersPanel.tsx`
- Create: `web/chroma-artist-portal/tests/LayersPanel.test.tsx`

- [ ] **Step 6.1: Create the test file**

```tsx
// web/chroma-artist-portal/tests/LayersPanel.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LayersPanel } from '../components/editor/LayersPanel';
import type { Layer } from '../hooks/useEditorState';

const layers: Layer[] = [
  { id: 'l1', name: 'Layer 1', opacity: 100, blendMode: 'normal', visible: true },
  { id: 'l2', name: 'Background', opacity: 100, blendMode: 'normal', visible: true },
];

const baseProps = {
  layers,
  activeLayerId: 'l1',
  onSelect: vi.fn(),
  onAdd: vi.fn(),
  onDelete: vi.fn(),
  onReorder: vi.fn(),
  onOpacityChange: vi.fn(),
  onBlendModeChange: vi.fn(),
  onVisibilityToggle: vi.fn(),
  onRename: vi.fn(),
  getLayerTexture: vi.fn(() => null),
};

describe('LayersPanel', () => {
  it('renders all layer names', () => {
    render(<LayersPanel {...baseProps} />);
    expect(screen.getByText('Layer 1')).toBeInTheDocument();
    expect(screen.getByText('Background')).toBeInTheDocument();
  });

  it('clicking add layer calls onAdd', () => {
    const onAdd = vi.fn();
    render(<LayersPanel {...baseProps} onAdd={onAdd} />);
    fireEvent.click(screen.getByTitle('Add layer'));
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it('clicking a layer calls onSelect with its id', () => {
    const onSelect = vi.fn();
    render(<LayersPanel {...baseProps} onSelect={onSelect} />);
    fireEvent.click(screen.getByText('Background'));
    expect(onSelect).toHaveBeenCalledWith('l2');
  });

  it('visibility toggle calls onVisibilityToggle', () => {
    const onVisibilityToggle = vi.fn();
    render(<LayersPanel {...baseProps} onVisibilityToggle={onVisibilityToggle} />);
    fireEvent.click(screen.getAllByTitle(/toggle visibility/i)[0]);
    expect(onVisibilityToggle).toHaveBeenCalledWith('l1');
  });
});
```

- [ ] **Step 6.2: Run tests — verify they fail**

```bash
npx vitest run chroma-artist-portal/tests/LayersPanel.test.tsx
```

- [ ] **Step 6.3: Create the component**

```tsx
// web/chroma-artist-portal/components/editor/LayersPanel.tsx
'use client';
import { useRef, useState } from 'react';
import type { Layer, BlendMode } from '@/hooks/useEditorState';

const BLEND_MODES: { value: BlendMode; label: string }[] = [
  { value: 'normal',      label: 'Normal' },
  { value: 'multiply',    label: 'Multiply' },
  { value: 'screen',      label: 'Screen' },
  { value: 'overlay',     label: 'Overlay' },
  { value: 'soft-light',  label: 'Soft Light' },
  { value: 'hard-light',  label: 'Hard Light' },
  { value: 'color-dodge', label: 'Color Dodge' },
  { value: 'color-burn',  label: 'Color Burn' },
  { value: 'darken',      label: 'Darken' },
  { value: 'lighten',     label: 'Lighten' },
  { value: 'difference',  label: 'Difference' },
  { value: 'exclusion',   label: 'Exclusion' },
];

interface Props {
  layers: Layer[];
  activeLayerId: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onDelete: (id: string) => void;
  onReorder: (id: string, newIndex: number) => void;
  onOpacityChange: (id: string, opacity: number) => void;
  onBlendModeChange: (id: string, mode: BlendMode) => void;
  onVisibilityToggle: (id: string) => void;
  onRename: (id: string, name: string) => void;
  getLayerTexture: (id: string) => WebGLTexture | null;
}

function LayerRow({ layer, isActive, onSelect, onDelete, onOpacityChange, onBlendModeChange, onVisibilityToggle, onRename, canDelete }: {
  layer: Layer;
  isActive: boolean;
  canDelete: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onOpacityChange: (v: number) => void;
  onBlendModeChange: (mode: BlendMode) => void;
  onVisibilityToggle: () => void;
  onRename: (name: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [hovered, setHovered] = useState(false);

  return (
    <div
      onClick={onSelect}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={[
        'px-2 py-1.5 cursor-pointer transition-colors',
        isActive ? 'bg-[#67e8f9]/10 border-l-2 border-[#67e8f9]/50' : 'hover:bg-arc-bg-2 border-l-2 border-transparent',
      ].join(' ')}
    >
      <div className="flex items-center gap-1.5">
        {/* Visibility */}
        <button
          title="Toggle visibility"
          onClick={e => { e.stopPropagation(); onVisibilityToggle(); }}
          className="text-arc-text-3 hover:text-arc-text-1 shrink-0"
        >
          <svg className={['w-3.5 h-3.5', !layer.visible && 'opacity-30'].filter(Boolean).join(' ')}
            fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </button>

        {/* Thumbnail placeholder */}
        <div className="w-7 h-7 bg-white rounded-sm border border-arc-border-1 shrink-0 overflow-hidden" />

        {/* Name */}
        <div className="flex-1 min-w-0">
          {editing ? (
            <input
              autoFocus
              defaultValue={layer.name}
              onBlur={e => { onRename(e.target.value); setEditing(false); }}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              onClick={e => e.stopPropagation()}
              className="w-full bg-arc-bg-2 border border-[#67e8f9]/50 rounded px-1 text-[0.65rem] text-arc-text-1 focus:outline-none"
            />
          ) : (
            <span
              onDoubleClick={e => { e.stopPropagation(); setEditing(true); }}
              className="text-[0.65rem] text-arc-text-1 truncate block"
            >
              {layer.name}
            </span>
          )}
        </div>

        {/* Delete (hover + active + canDelete) */}
        {hovered && isActive && canDelete && (
          <button
            title="Delete layer"
            onClick={e => { e.stopPropagation(); onDelete(); }}
            className="text-arc-text-3 hover:text-red-400 shrink-0"
          >
            <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      {/* Opacity + Blend mode */}
      <div className="flex items-center gap-1.5 mt-1 ml-5">
        <input
          type="number" min={0} max={100} value={layer.opacity}
          onClick={e => e.stopPropagation()}
          onChange={e => onOpacityChange(Math.max(0, Math.min(100, Number(e.target.value))))}
          className="w-10 bg-arc-bg-2 border border-arc-border-1 rounded px-1 py-0.5 text-[0.6rem] text-arc-text-2 text-right focus:outline-none"
        />
        <span className="text-[0.55rem] text-arc-text-3">%</span>
        <select
          value={layer.blendMode}
          onClick={e => e.stopPropagation()}
          onChange={e => onBlendModeChange(e.target.value as BlendMode)}
          className="flex-1 bg-arc-bg-2 border border-arc-border-1 rounded px-1 py-0.5 text-[0.6rem] text-arc-text-2 focus:outline-none"
        >
          {BLEND_MODES.map(m => (
            <option key={m.value} value={m.value}>{m.label}</option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function LayersPanel({ layers, activeLayerId, onSelect, onAdd, onDelete, onReorder, onOpacityChange, onBlendModeChange, onVisibilityToggle, onRename, getLayerTexture }: Props) {
  const dragId = useRef<string | null>(null);

  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between px-3 py-2 border-b border-arc-border-1">
        <span className="text-[0.6rem] font-semibold text-arc-text-2 uppercase tracking-wide">Layers</span>
        <button title="Add layer" onClick={onAdd} className="text-[#67e8f9] hover:text-[#a5f3fc] text-sm leading-none">+</button>
      </div>
      <div className="overflow-y-auto">
        {[...layers].reverse().map((layer, reverseIdx) => {
          const realIdx = layers.length - 1 - reverseIdx;
          return (
            <div
              key={layer.id}
              draggable
              onDragStart={() => { dragId.current = layer.id; }}
              onDragOver={e => e.preventDefault()}
              onDrop={() => {
                if (dragId.current && dragId.current !== layer.id) {
                  onReorder(dragId.current, realIdx);
                }
                dragId.current = null;
              }}
            >
              <LayerRow
                layer={layer}
                isActive={layer.id === activeLayerId}
                canDelete={layers.length > 1}
                onSelect={() => onSelect(layer.id)}
                onDelete={() => onDelete(layer.id)}
                onOpacityChange={v => onOpacityChange(layer.id, v)}
                onBlendModeChange={m => onBlendModeChange(layer.id, m)}
                onVisibilityToggle={() => onVisibilityToggle(layer.id)}
                onRename={name => onRename(layer.id, name)}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
```

- [ ] **Step 6.4: Run tests — verify they pass**

```bash
npx vitest run chroma-artist-portal/tests/LayersPanel.test.tsx
```
Expected: 4 tests PASS

- [ ] **Step 6.5: Commit**

```bash
git add web/chroma-artist-portal/components/editor/LayersPanel.tsx \
        web/chroma-artist-portal/tests/LayersPanel.test.tsx
git commit -m "feat(cma): add LayersPanel with blend modes, drag-to-reorder, and visibility"
```

---

## Task 7: Right Panel Wrapper

**Files:**
- Create: `web/chroma-artist-portal/components/editor/RightPanel.tsx`

Short task — just wires ColorPanel + LayersPanel.

- [ ] **Step 7.1: Create the component**

```tsx
// web/chroma-artist-portal/components/editor/RightPanel.tsx
'use client';
import { ColorPanel, hsbToHex } from './ColorPanel';
import { LayersPanel } from './LayersPanel';
import type { HsbColor, Layer, BlendMode } from '@/hooks/useEditorState';

interface Props {
  // Color
  color: HsbColor;
  swatches: string[];
  onColorChange: (c: HsbColor) => void;
  onAddSwatch: () => void;
  onRemoveSwatch: (i: number) => void;
  // Layers
  layers: Layer[];
  activeLayerId: string;
  onLayerSelect: (id: string) => void;
  onLayerAdd: () => void;
  onLayerDelete: (id: string) => void;
  onLayerReorder: (id: string, newIndex: number) => void;
  onLayerOpacity: (id: string, opacity: number) => void;
  onLayerBlendMode: (id: string, mode: BlendMode) => void;
  onLayerVisibility: (id: string) => void;
  onLayerRename: (id: string, name: string) => void;
  getLayerTexture: (id: string) => WebGLTexture | null;
}

export function RightPanel(props: Props) {
  const {
    color, swatches, onColorChange, onAddSwatch, onRemoveSwatch,
    layers, activeLayerId, onLayerSelect, onLayerAdd, onLayerDelete,
    onLayerReorder, onLayerOpacity, onLayerBlendMode, onLayerVisibility,
    onLayerRename, getLayerTexture,
  } = props;

  return (
    <div className="w-56 bg-arc-bg-1 border-l border-arc-border-1 shrink-0 flex flex-col overflow-hidden">
      {/* Color section */}
      <div className="flex-1 overflow-y-auto border-b border-arc-border-1 min-h-0">
        <div className="sticky top-0 bg-arc-bg-1 z-10 px-3 py-2 border-b border-arc-border-1">
          <p className="text-[0.6rem] font-semibold text-arc-text-2 uppercase tracking-wide">Color</p>
        </div>
        <ColorPanel
          color={color}
          swatches={swatches}
          onChange={onColorChange}
          onAddSwatch={onAddSwatch}
          onRemoveSwatch={onRemoveSwatch}
        />
      </div>

      {/* Layers section */}
      <div className="h-56 overflow-hidden flex flex-col">
        <LayersPanel
          layers={layers}
          activeLayerId={activeLayerId}
          onSelect={onLayerSelect}
          onAdd={onLayerAdd}
          onDelete={onLayerDelete}
          onReorder={onLayerReorder}
          onOpacityChange={onLayerOpacity}
          onBlendModeChange={onLayerBlendMode}
          onVisibilityToggle={onLayerVisibility}
          onRename={onLayerRename}
          getLayerTexture={getLayerTexture}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 7.2: Type-check**

```bash
cd /path/to/arc-core/web/chroma-artist-portal && npx tsc --noEmit
```
Expected: No errors

- [ ] **Step 7.3: Commit**

```bash
git add web/chroma-artist-portal/components/editor/RightPanel.tsx
git commit -m "feat(cma): add RightPanel wrapper for Color and Layers"
```

---

## Task 8: BrushEngine (WebGL2)

**Files:**
- Create: `web/chroma-engine/src/BrushEngine.ts`
- Modify: `web/chroma-engine/src/index.ts`

No unit tests (WebGL2 not available in jsdom). Type-checking verifies correctness.

- [ ] **Step 8.1: Create `BrushEngine.ts`**

```typescript
// web/chroma-engine/src/BrushEngine.ts
import type { EngineCore } from './EngineCore';

const DAB_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
out vec2 v_texCoord;
void main() {
  v_texCoord = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const DAB_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform vec2  u_dabCenter;  // 0..1 UV in doc space
uniform float u_radius;     // radius in 0..1 UV space
uniform float u_hardness;   // 0=soft, 1=hard
uniform vec4  u_color;      // RGBA premultiplied
uniform float u_flow;       // 0..1
void main() {
  float d = distance(v_texCoord, u_dabCenter);
  float edge = u_radius;
  float soft = edge * (1.0 - u_hardness);
  float alpha = 1.0 - smoothstep(edge - soft, edge, d);
  alpha *= u_flow;
  fragColor = vec4(u_color.rgb * alpha, alpha);
}
`;

export class BrushEngine {
  private engine: EngineCore;
  private docWidth: number;
  private docHeight: number;
  private paintFBO: ReturnType<EngineCore['createFBO']>;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;

  // Cached uniform locations
  private uDabCenter: WebGLUniformLocation | null;
  private uRadius: WebGLUniformLocation | null;
  private uHardness: WebGLUniformLocation | null;
  private uColor: WebGLUniformLocation | null;
  private uFlow: WebGLUniformLocation | null;

  private lastDabPos: [number, number] | null = null;

  constructor(engine: EngineCore, docWidth: number, docHeight: number) {
    this.engine = engine;
    this.docWidth = docWidth;
    this.docHeight = docHeight;

    this.paintFBO = engine.createFBO(docWidth, docHeight);
    this.program = engine.createProgram(DAB_VERT, DAB_FRAG);

    const { gl } = engine;
    const positions = new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.uDabCenter = gl.getUniformLocation(this.program, 'u_dabCenter');
    this.uRadius    = gl.getUniformLocation(this.program, 'u_radius');
    this.uHardness  = gl.getUniformLocation(this.program, 'u_hardness');
    this.uColor     = gl.getUniformLocation(this.program, 'u_color');
    this.uFlow      = gl.getUniformLocation(this.program, 'u_flow');
  }

  beginStroke(): void {
    this.lastDabPos = null;
  }

  addDab(
    docX: number,
    docY: number,
    radiusPx: number,
    hardness: number,
    color: [number, number, number, number],
    flow: number,
    isEraser = false,
  ): void {
    const { gl } = this.engine;
    const uvX = docX / this.docWidth;
    const uvY = docY / this.docHeight;
    const uvR = radiusPx / Math.min(this.docWidth, this.docHeight);

    // Interpolate dabs along stroke for smooth lines
    const dabs: [number, number][] = [];
    if (this.lastDabPos) {
      const [lx, ly] = this.lastDabPos;
      const dist = Math.hypot(uvX - lx, uvY - ly);
      const spacing = uvR * 0.25;
      if (dist > spacing) {
        const steps = Math.floor(dist / spacing);
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          dabs.push([lx + (uvX - lx) * t, ly + (uvY - ly) * t]);
        }
      }
    }
    dabs.push([uvX, uvY]);
    this.lastDabPos = [uvX, uvY];

    // Bind paint FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.paintFBO.framebuffer);
    gl.viewport(0, 0, this.docWidth, this.docHeight);
    gl.enable(gl.BLEND);

    if (isEraser) {
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    } else {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    gl.useProgram(this.program);
    gl.uniform1f(this.uRadius, uvR);
    gl.uniform1f(this.uHardness, hardness / 100);
    gl.uniform1f(this.uFlow, flow / 100);

    const a = color[3] / 255;
    gl.uniform4f(this.uColor,
      color[0] / 255 * a,
      color[1] / 255 * a,
      color[2] / 255 * a,
      a,
    );

    gl.bindVertexArray(this.vao);
    for (const [cx, cy] of dabs) {
      gl.uniform2f(this.uDabCenter, cx, 1.0 - cy); // flip Y for GL
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Restore screen viewport
    const { canvas } = this.engine;
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  endStroke(): Uint8Array {
    const { gl } = this.engine;
    const { width, height, framebuffer } = this.paintFBO;
    const pixels = new Uint8Array(width * height * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.lastDabPos = null;
    return pixels;
  }

  getTexture(): WebGLTexture {
    return this.paintFBO.texture;
  }

  restoreSnapshot(pixels: Uint8Array): void {
    const { gl } = this.engine;
    const { width, height, texture } = this.paintFBO;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  destroy(): void {
    const { gl } = this.engine;
    this.engine.destroyFBO(this.paintFBO);
    gl.deleteProgram(this.program);
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.vbo);
  }
}
```

- [ ] **Step 8.2: Export from `index.ts`**

Open `web/chroma-engine/src/index.ts` and add:
```typescript
export { BrushEngine } from './BrushEngine';
```

- [ ] **Step 8.3: Type-check the engine package**

```bash
cd /path/to/arc-core/web/chroma-engine && npx tsc --noEmit
```
Expected: No errors

- [ ] **Step 8.4: Commit**

```bash
git add web/chroma-engine/src/BrushEngine.ts \
        web/chroma-engine/src/index.ts
git commit -m "feat(chroma-engine): add BrushEngine with dab interpolation and eraser mode"
```

---

## Task 9: Canvas Integration

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

Replaces the existing `CmaCanvas.tsx`. Read the current file before editing — it's at `web/chroma-artist-portal/components/CmaCanvas.tsx`.

- [ ] **Step 9.1: Rewrite `CmaCanvas.tsx`**

```tsx
// web/chroma-artist-portal/components/CmaCanvas.tsx
'use client';
import { useEffect, useRef } from 'react';
import { EngineCore } from '@arc/chroma-engine';
import { BrushEngine } from '@arc/chroma-engine';
import type { Tool, BrushSettings, HsbColor, Layer, UndoEntry } from '@/hooks/useEditorState';
import { hsbToRgb } from './editor/ColorPanel';

interface Props {
  docWidth: number;
  docHeight: number;
  activeTool: Tool;
  brushSettings: BrushSettings;
  foregroundColor: HsbColor;
  isPanningRef: React.MutableRefObject<boolean>;
  layers: Layer[];
  activeLayerId: string;
  onReady?: (engine: EngineCore, brush: BrushEngine) => void;
  onStrokeEnd?: (entry: UndoEntry) => void;
  onColorPicked?: (color: HsbColor) => void;
}

// Keep active props in a ref so the render loop and pointer handlers
// always see the latest values without re-mounting.
interface LiveProps {
  activeTool: Tool;
  brushSettings: BrushSettings;
  foregroundColor: HsbColor;
  isPanningRef: React.MutableRefObject<boolean>;
  activeLayerId: string;
  onStrokeEnd?: (entry: UndoEntry) => void;
  onColorPicked?: (color: HsbColor) => void;
}

export function CmaCanvas({
  docWidth, docHeight,
  activeTool, brushSettings, foregroundColor,
  isPanningRef, layers, activeLayerId,
  onReady, onStrokeEnd, onColorPicked,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<EngineCore | null>(null);
  const brushRef  = useRef<BrushEngine | null>(null);
  const liveRef   = useRef<LiveProps>({ activeTool, brushSettings, foregroundColor, isPanningRef, activeLayerId, onStrokeEnd, onColorPicked });
  const onReadyRef = useRef(onReady);

  // Keep live ref up-to-date every render
  useEffect(() => { onReadyRef.current = onReady; });
  useEffect(() => {
    liveRef.current = { activeTool, brushSettings, foregroundColor, isPanningRef, activeLayerId, onStrokeEnd, onColorPicked };
  });

  // Mount / unmount effect (runs once per docWidth/docHeight change)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let engine: EngineCore;
    let brush: BrushEngine;
    try {
      engine = new EngineCore(canvas);
      brush  = new BrushEngine(engine, docWidth, docHeight);
    } catch (e) {
      console.error('[CmaCanvas] init failed:', e);
      return;
    }
    engineRef.current = engine;
    brushRef.current  = brush;

    engine.viewport.setImageSize(docWidth, docHeight);
    engine.viewport.attach(canvas, () => {});

    let fitted = false;
    const ro = new ResizeObserver(entries => {
      const { width, height } = entries[0]?.contentRect ?? {};
      if (!width || !height) return;
      engine.resize(width, height);
      if (!fitted) { engine.viewport.fit(); fitted = true; }
    });
    ro.observe(canvas.parentElement ?? canvas);

    // White background texture
    const bgPixels = new Uint8Array(docWidth * docHeight * 4).fill(255);
    const bgTex = engine.textures.loadRawPixels('doc_bg', bgPixels, docWidth, docHeight);

    // Pointer events for painting
    let painting = false;

    function pointerDown(e: PointerEvent) {
      const { activeTool, isPanningRef } = liveRef.current;
      if (isPanningRef.current) return; // ViewportController handles pan
      if (activeTool !== 'brush' && activeTool !== 'eraser') return;
      painting = true;
      canvas.setPointerCapture(e.pointerId);
      brush.beginStroke();
      paintDab(e);
    }

    function pointerMove(e: PointerEvent) {
      if (!painting) return;
      paintDab(e);
    }

    function pointerUp(e: PointerEvent) {
      if (!painting) return;
      painting = false;
      paintDab(e);
      const pixels = brush.endStroke();
      liveRef.current.onStrokeEnd?.({
        layerId: liveRef.current.activeLayerId,
        pixels,
      });
    }

    function paintDab(e: PointerEvent) {
      const { brushSettings, foregroundColor, activeTool } = liveRef.current;
      const doc = engine.screenToDoc(e.clientX, e.clientY);
      if (!doc) return;
      const [r, g, bl] = hsbToRgb(foregroundColor.h, foregroundColor.s, foregroundColor.b);
      const alpha = Math.round(foregroundColor.a / 100 * 255);
      brush.addDab(
        doc.x, doc.y,
        brushSettings.size / 2,
        brushSettings.hardness,
        [r, g, bl, alpha],
        (brushSettings.flow / 100) * (brushSettings.opacity / 100) * 100, // 0–100 range; BrushEngine divides by 100 internally
        activeTool === 'eraser',
      );
    }

    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', pointerUp);

    // Render loop
    const { gl } = engine;
    engine.startRenderLoop(() => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.1, 0.1, 0.1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      engine.drawCheckerboard();
      engine.drawWithViewport(bgTex.texture, docWidth, docHeight);
      engine.drawWithViewport(brush.getTexture(), docWidth, docHeight);
    });

    onReadyRef.current?.(engine, brush);

    return () => {
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      ro.disconnect();
      engine.viewport.detach(canvas);
      brush.destroy();
      engine.destroy();
      engineRef.current = null;
      brushRef.current  = null;
    };
  }, [docWidth, docHeight]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full"
      style={{ display: 'block', cursor: activeTool === 'brush' || activeTool === 'eraser' ? 'crosshair' : 'default' }}
    />
  );
}
```

- [ ] **Step 9.2: Type-check**

```bash
cd /path/to/arc-core/web/chroma-artist-portal && npx tsc --noEmit
```
Expected: No errors

- [ ] **Step 9.3: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx
git commit -m "feat(cma): wire CmaCanvas to BrushEngine with pointer painting"
```

---

## Task 10: Editor Page Assembly

**Files:**
- Modify: `web/chroma-artist-portal/app/artist/[docId]/page.tsx`

Replaces the entire file. Read current content first.

- [ ] **Step 10.1: Rewrite `app/artist/[docId]/page.tsx`**

```tsx
// web/chroma-artist-portal/app/artist/[docId]/page.tsx
'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@arc/shared/lib/api-client';
import type { CmaDocument } from '@arc/shared/lib/types';
import type { EngineCore } from '@arc/chroma-engine';
import type { BrushEngine } from '@arc/chroma-engine';
import { CmaCanvas } from '@/components/CmaCanvas';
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

  const engineRef = useRef<EngineCore | null>(null);
  const brushRef  = useRef<BrushEngine | null>(null);
  const isPanningRef = useRef(false);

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
        </div>
      </div>

      {/* ── Tool Options Bar ───────────────────────────────────────── */}
      <ToolOptionsBar
        activeTool={state.activeTool}
        brushSettings={state.brushSettings}
        onBrushChange={state.setBrushSettings}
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
        />
      </div>
    </>
  );
}
```

- [ ] **Step 10.2: Type-check**

```bash
cd /path/to/arc-core/web/chroma-artist-portal && npx tsc --noEmit
```
Expected: No errors

- [ ] **Step 10.3: Run all tests**

```bash
cd /path/to/arc-core/web && npm test
```
Expected: All tests PASS

- [ ] **Step 10.4: Smoke test the full editor**

1. Start backend: `npm run dev:api` from `arc-core/`
2. Start portal: `npm run dev:cma` from `arc-core/web/`
3. Open `http://localhost:3510/login`, sign in as `artist1` / `DevArtist!2026`
4. Click "New Artwork" → verify dialog opens with "Landscape 16×12"" selected
5. Click "Create" → verify editor opens in landscape (wider than tall canvas)
6. Verify left toolbar has 10 icon buttons
7. Verify top bar shows Size/Opacity/Hardness/Flow sliders
8. Verify right panel shows color wheel + layers
9. Paint on canvas with mouse → verify brush strokes appear
10. Press Ctrl+Z → verify last stroke undoes
11. Press `E` → verify eraser tool activates; paint → should erase

- [ ] **Step 10.5: Commit**

```bash
git add web/chroma-artist-portal/app/artist/[docId]/page.tsx
git commit -m "feat(cma): assemble full painting studio editor with all panels wired"
```

---

## Summary

All 10 tasks implement the full spec. Run the complete test suite one final time:

```bash
cd /path/to/arc-core/web && npm test
```

Expected: All tests pass. The editor should now be a functional landscape-default painting studio with proper tool icons, color picker, layer panel, and a working round brush with undo/redo.
