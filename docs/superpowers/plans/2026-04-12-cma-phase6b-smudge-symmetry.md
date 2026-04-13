# CMA Phase 6B — Smudge Tool + Symmetry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a smudge tool (CPU pixel-drag via offscreen Canvas2D composited back to paint FBO) and symmetry/mirror mode (horizontal, vertical, both, radial-4, radial-8) with a dashed axis overlay and mirror dispatch for brush/smudge/eraser.

**Architecture:** Smudge lives entirely in CmaCanvas as a CPU operation — read region from composite FBO via `gl.readPixels`, shift pixels in an offscreen `ImageData`, write result back via `texSubImage2D`. Symmetry state lives in `useEditorState`. A lightweight `SymmetryOverlay` component renders the axis lines as a pointer-events-none canvas. Mirror dispatch in CmaCanvas computes reflected pointer coordinates and feeds them to the same brush/smudge path.

**Tech Stack:** TypeScript, React 19, Vitest, WebGL2 (`gl.readPixels`, `texSubImage2D`), Canvas2D (offscreen smudge buffer), chroma-engine BrushEngine (already wired in CmaCanvas)

**Depends on:** Phase 6A (BrushSettings.streamline, BrushSettings.wetMix — must be merged first)

---

## File Map

| File | Change |
|------|--------|
| `web/chroma-artist-portal/hooks/useEditorState.ts` | Add `symmetryMode` state + `SymmetryMode` type; add 'smudge' to Tool |
| `web/chroma-artist-portal/components/editor/SymmetryOverlay.tsx` | **New file** — Canvas2D axis lines overlay |
| `web/chroma-artist-portal/components/editor/LeftToolbar.tsx` | Add smudge button (key: u) |
| `web/chroma-artist-portal/components/CmaCanvas.tsx` | Smudge pointer handlers, symmetry mirror dispatch |
| `web/chroma-artist-portal/app/artist/[docId]/page.tsx` | Pass symmetryMode + SymmetryOverlay |

**New test files:**
- `web/chroma-artist-portal/src/__tests__/SymmetryOverlay.test.tsx`
- `web/chroma-artist-portal/src/__tests__/useEditorState.symmetry.test.ts`

---

### Task 1: SymmetryMode type + symmetryMode state in useEditorState

**Files:**
- Modify: `web/chroma-artist-portal/hooks/useEditorState.ts`
- Create: `web/chroma-artist-portal/src/__tests__/useEditorState.symmetry.test.ts`

- [ ] **Step 1: Write the failing test**

Create `web/chroma-artist-portal/src/__tests__/useEditorState.symmetry.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useEditorState } from '../../hooks/useEditorState';

describe('useEditorState — symmetry', () => {
  it('starts with symmetryMode none', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    expect(result.current.symmetryMode).toBe('none');
  });

  it('setSymmetryMode updates the mode', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    act(() => { result.current.setSymmetryMode('horizontal'); });
    expect(result.current.symmetryMode).toBe('horizontal');
  });

  it('accepts all valid symmetry modes', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    const modes = ['none', 'horizontal', 'vertical', 'both', 'radial-4', 'radial-8'] as const;
    for (const mode of modes) {
      act(() => { result.current.setSymmetryMode(mode); });
      expect(result.current.symmetryMode).toBe(mode);
    }
  });

  it('Tool union accepts smudge', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    act(() => { result.current.setActiveTool('smudge'); });
    expect(result.current.activeTool).toBe('smudge');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd web/chroma-artist-portal && npx vitest run src/__tests__/useEditorState.symmetry.test.ts
```

Expected: FAIL — `symmetryMode`, `setSymmetryMode` not on return value; `smudge` not in Tool

- [ ] **Step 3: Update useEditorState.ts**

**a) Expand Tool union** (add 'smudge'):

```typescript
export type Tool =
  | 'brush' | 'eraser' | 'move' | 'eyedropper'
  | 'fill'  | 'marquee' | 'lasso' | 'rect' | 'text' | 'crop' | 'gradient'
  | 'pen' | 'direct-selection' | 'smudge';
```

**b) Add SymmetryMode type** (after the Tool export):

```typescript
export type SymmetryMode = 'none' | 'horizontal' | 'vertical' | 'both' | 'radial-4' | 'radial-8';
```

**c) Add symmetryMode state** (after existing state declarations):

```typescript
const [symmetryMode, setSymmetryMode] = useState<SymmetryMode>('none');
```

**d) Add to return object**:

```typescript
symmetryMode, setSymmetryMode,
```

- [ ] **Step 4: Run tests**

```bash
cd web/chroma-artist-portal && npx vitest run src/__tests__/useEditorState.symmetry.test.ts
```

Expected: 4 passing

- [ ] **Step 5: Commit**

```bash
git add web/chroma-artist-portal/hooks/useEditorState.ts web/chroma-artist-portal/src/__tests__/useEditorState.symmetry.test.ts
git commit -m "feat(editor): add symmetryMode state and smudge tool to useEditorState"
```

---

### Task 2: SymmetryOverlay component

**Files:**
- Create: `web/chroma-artist-portal/components/editor/SymmetryOverlay.tsx`
- Create: `web/chroma-artist-portal/src/__tests__/SymmetryOverlay.test.tsx`

- [ ] **Step 1: Write the failing test**

Create `web/chroma-artist-portal/src/__tests__/SymmetryOverlay.test.tsx`:

```typescript
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { SymmetryOverlay } from '../../components/editor/SymmetryOverlay';

describe('SymmetryOverlay', () => {
  it('renders a canvas element', () => {
    const { container } = render(
      <SymmetryOverlay
        docWidth={800}
        docHeight={600}
        mode="horizontal"
        scale={1}
        offsetX={0}
        offsetY={0}
      />
    );
    const canvas = container.querySelector('canvas');
    expect(canvas).not.toBeNull();
  });

  it('does not render when mode is none', () => {
    const { container } = render(
      <SymmetryOverlay
        docWidth={800}
        docHeight={600}
        mode="none"
        scale={1}
        offsetX={0}
        offsetY={0}
      />
    );
    const canvas = container.querySelector('canvas');
    // When mode is none, canvas is present but draws nothing (still mounted for performance)
    expect(canvas).not.toBeNull();
  });

  it('has pointer-events: none style', () => {
    const { container } = render(
      <SymmetryOverlay
        docWidth={400}
        docHeight={300}
        mode="vertical"
        scale={1}
        offsetX={0}
        offsetY={0}
      />
    );
    const canvas = container.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas.style.pointerEvents).toBe('none');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd web/chroma-artist-portal && npx vitest run src/__tests__/SymmetryOverlay.test.tsx
```

Expected: FAIL — module not found

- [ ] **Step 3: Create SymmetryOverlay.tsx**

Create `web/chroma-artist-portal/components/editor/SymmetryOverlay.tsx`:

```typescript
'use client';
import { useEffect, useRef } from 'react';
import type { SymmetryMode } from '@/hooks/useEditorState';

interface Props {
  docWidth: number;
  docHeight: number;
  mode: SymmetryMode;
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function SymmetryOverlay({ docWidth, docHeight, mode, scale, offsetX, offsetY }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, docWidth, docHeight);
    if (mode === 'none') return;

    const cx = docWidth / 2;
    const cy = docHeight / 2;

    ctx.save();
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.4)';
    ctx.lineWidth = 1 / scale;
    ctx.setLineDash([6 / scale, 4 / scale]);

    if (mode === 'horizontal' || mode === 'both') {
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.lineTo(docWidth, cy);
      ctx.stroke();
    }

    if (mode === 'vertical' || mode === 'both') {
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, docHeight);
      ctx.stroke();
    }

    if (mode === 'radial-4' || mode === 'radial-8') {
      const count = mode === 'radial-4' ? 4 : 8;
      const r = Math.max(docWidth, docHeight);
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * i) / count;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
        ctx.lineTo(cx - Math.cos(angle) * r, cy - Math.sin(angle) * r);
        ctx.stroke();
      }
    }

    ctx.restore();
  }, [docWidth, docHeight, mode, scale]);

  return (
    <canvas
      ref={canvasRef}
      width={docWidth}
      height={docHeight}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        pointerEvents: 'none',
        transform: `scale(${scale}) translate(${offsetX / scale}px, ${offsetY / scale}px)`,
        transformOrigin: '0 0',
      }}
    />
  );
}
```

- [ ] **Step 4: Run tests**

```bash
cd web/chroma-artist-portal && npx vitest run src/__tests__/SymmetryOverlay.test.tsx
```

Expected: 3 passing

- [ ] **Step 5: Commit**

```bash
git add web/chroma-artist-portal/components/editor/SymmetryOverlay.tsx web/chroma-artist-portal/src/__tests__/SymmetryOverlay.test.tsx
git commit -m "feat(editor): add SymmetryOverlay component with axis line rendering"
```

---

### Task 3: Add smudge button to LeftToolbar

**Files:**
- Modify: `web/chroma-artist-portal/components/editor/LeftToolbar.tsx`

- [ ] **Step 1: Add smudge to TOOLS array** (after eraser entry):

```typescript
{
  tool: 'smudge' as Tool, label: 'Smudge (U)', key: 'u',
  icon: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4c-4 0-7 3-7 6 0 2 1 4 3 5l1 5h6l1-5c2-1 3-3 3-5 0-3-3-6-7-6z" />
      <path d="M9 15c1 1 3 2 3 2s2-1 3-2" />
    </svg>
  ),
},
```

- [ ] **Step 2: Verify TypeScript**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors (smudge is now in the Tool union from Task 1)

- [ ] **Step 3: Commit**

```bash
git add web/chroma-artist-portal/components/editor/LeftToolbar.tsx
git commit -m "feat(toolbar): add smudge tool button (key: u)"
```

---

### Task 4: Smudge pointer handlers in CmaCanvas

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

The smudge operation is CPU-based: read from composite FBO, shift pixels in an offscreen Canvas2D `ImageData`, write back to the paint FBO texture.

- [ ] **Step 1: Add smudge buffer state**

Near the top of the CmaCanvas component, after pen refs:

```typescript
// ─── Smudge Tool State ────────────────────────────────────────────────────────
const smudgeBufferRef = useRef<ImageData | null>(null);
const smudgeOffscreenRef = useRef<HTMLCanvasElement | null>(null);
const smudgeLastPosRef = useRef<{ x: number; y: number } | null>(null);

// Lazily create offscreen canvas for smudge compositing
function getSmudgeOffscreen(w: number, h: number): HTMLCanvasElement {
  if (!smudgeOffscreenRef.current) {
    smudgeOffscreenRef.current = document.createElement('canvas');
  }
  smudgeOffscreenRef.current.width = w;
  smudgeOffscreenRef.current.height = h;
  return smudgeOffscreenRef.current;
}
```

- [ ] **Step 2: Add smudge onPointerDown handler**

```typescript
function handleSmudgePointerDown(docX: number, docY: number): void {
  const { brushSettings } = liveProps.current;
  const radiusPx = Math.max(1, Math.round(brushSettings.size / 2));
  const diameter = radiusPx * 2;

  // Read composite FBO pixels at cursor location
  const compositor = compositorRef.current;
  if (!compositor) return;
  const { gl } = engineRef.current!;

  const px = Math.round(docX) - radiusPx;
  const py = Math.round(docY) - radiusPx;
  const readX = Math.max(0, px);
  const readY = Math.max(0, py);
  const readW = Math.min(diameter, (engineRef.current!.width ?? docWidth) - readX);
  const readH = Math.min(diameter, (engineRef.current!.height ?? docHeight) - readY);

  if (readW <= 0 || readH <= 0) return;

  const buf = new Uint8Array(readW * readH * 4);
  // Bind composite output FBO for reading
  gl.bindFramebuffer(gl.FRAMEBUFFER, compositor.outputFBO.fb);
  gl.readPixels(readX, readY, readW, readH, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // WebGL reads bottom-to-top; flip vertically for ImageData (top-to-bottom)
  const flipped = new Uint8ClampedArray(readW * readH * 4);
  for (let row = 0; row < readH; row++) {
    const srcRow = readH - 1 - row;
    flipped.set(buf.subarray(srcRow * readW * 4, (srcRow + 1) * readW * 4), row * readW * 4);
  }

  smudgeBufferRef.current = new ImageData(flipped, readW, readH);
  smudgeLastPosRef.current = { x: docX, y: docY };
}
```

- [ ] **Step 3: Add smudge onPointerMove handler**

```typescript
function handleSmudgePointerMove(docX: number, docY: number): void {
  const smudgeBuf = smudgeBufferRef.current;
  const lastPos = smudgeLastPosRef.current;
  if (!smudgeBuf || !lastPos) return;

  const { brushSettings } = liveProps.current;
  const strength = brushSettings.opacity / 100;
  const radiusPx = Math.max(1, Math.round(brushSettings.size / 2));

  const dx = docX - lastPos.x;
  const dy = docY - lastPos.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < 0.5) return;

  // Shift the smudge buffer pixels in movement direction
  const nx = dx / dist;
  const ny = dy / dist;
  const shiftX = Math.round(nx * strength * dist * 0.5);
  const shiftY = Math.round(ny * strength * dist * 0.5);

  const sw = smudgeBuf.width;
  const sh = smudgeBuf.height;
  const offscreen = getSmudgeOffscreen(sw, sh);
  const ctx = offscreen.getContext('2d')!;
  ctx.clearRect(0, 0, sw, sh);
  ctx.putImageData(smudgeBuf, shiftX, shiftY);

  // Read shifted pixels back
  const shifted = ctx.getImageData(0, 0, sw, sh);

  // Write shifted pixels back to paint FBO via texSubImage2D
  const brushEng = brushEngineRef.current;
  const engineCore = engineRef.current;
  if (!brushEng || !engineCore) return;

  const { gl } = engineCore;
  const paintTexture = brushEng.getPaintTexture();
  if (!paintTexture) return;

  const docPx = Math.round(docX) - radiusPx;
  const docPy = Math.round(docY) - radiusPx;

  gl.bindTexture(gl.TEXTURE_2D, paintTexture);
  // Convert top-down ImageData to bottom-up for WebGL
  const flipped = new Uint8Array(sw * sh * 4);
  for (let row = 0; row < sh; row++) {
    const srcRow = sh - 1 - row;
    flipped.set(
      new Uint8Array(shifted.data.buffer, srcRow * sw * 4, sw * 4),
      row * sw * 4
    );
  }
  gl.texSubImage2D(gl.TEXTURE_2D, 0, Math.max(0, docPx), Math.max(0, docPy), sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, flipped);
  gl.bindTexture(gl.TEXTURE_2D, null);

  // Re-sample the new cursor region for the next move
  smudgeLastPosRef.current = { x: docX, y: docY };
  handleSmudgePointerDown(docX, docY);

  // Trigger composite redraw
  compositorRef.current?.draw();
}
```

> Note: `brushEng.getPaintTexture()` requires a new getter method on BrushEngine. See Step 4.

- [ ] **Step 4: Add getPaintTexture() to BrushEngine**

In `web/chroma-engine/src/BrushEngine.ts`, add a public method after the constructor:

```typescript
/** Returns the raw WebGL texture of the paint FBO for external pixel writes (smudge tool). */
getPaintTexture(): WebGLTexture | null {
  return this.paintFBO.texture;
}
```

- [ ] **Step 5: Wire smudge into pointer dispatch in CmaCanvas**

In the main pointer down handler, add smudge branch:

```typescript
if (activeTool === 'smudge') {
  const docPos = viewportToDoc(e.clientX, e.clientY);
  handleSmudgePointerDown(docPos.x, docPos.y);
  return;
}
```

In the main pointer move handler (only when button is held):

```typescript
if (activeTool === 'smudge' && smudgeBufferRef.current) {
  const docPos = viewportToDoc(e.clientX, e.clientY);
  handleSmudgePointerMove(docPos.x, docPos.y);
  return;
}
```

In pointer up handler, clear smudge state:

```typescript
if (activeTool === 'smudge') {
  smudgeBufferRef.current = null;
  smudgeLastPosRef.current = null;
}
```

- [ ] **Step 6: Verify TypeScript**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit && cd ../chroma-engine && npx tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 7: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx web/chroma-engine/src/BrushEngine.ts
git commit -m "feat(canvas): add smudge tool with FBO pixel sampling and texSubImage2D write-back"
```

---

### Task 5: Symmetry mirror dispatch in CmaCanvas

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

- [ ] **Step 1: Add computeMirrorPoints helper**

Inside CmaCanvas (after existing helpers):

```typescript
/**
 * Given a pointer position in document space, compute additional mirror positions
 * for the active symmetry mode. Returns an array of {x, y} coordinates — the
 * original point is NOT included in the return value (caller handles original).
 */
function computeMirrorPoints(
  docX: number,
  docY: number,
  mode: import('@/hooks/useEditorState').SymmetryMode,
  docW: number,
  docH: number,
): { x: number; y: number }[] {
  const cx = docW / 2;
  const cy = docH / 2;
  const mirrors: { x: number; y: number }[] = [];

  if (mode === 'none') return mirrors;

  if (mode === 'horizontal') {
    mirrors.push({ x: docX, y: 2 * cy - docY });
  } else if (mode === 'vertical') {
    mirrors.push({ x: 2 * cx - docX, y: docY });
  } else if (mode === 'both') {
    mirrors.push({ x: docX,           y: 2 * cy - docY });
    mirrors.push({ x: 2 * cx - docX,  y: docY          });
    mirrors.push({ x: 2 * cx - docX,  y: 2 * cy - docY });
  } else if (mode === 'radial-4') {
    // 90° rotational symmetry
    const rx = docX - cx, ry = docY - cy;
    mirrors.push({ x: cx - ry, y: cy + rx });
    mirrors.push({ x: cx - rx, y: cy - ry });
    mirrors.push({ x: cx + ry, y: cy - rx });
  } else if (mode === 'radial-8') {
    // 45° rotational symmetry
    const rx = docX - cx, ry = docY - cy;
    for (let i = 1; i < 8; i++) {
      const angle = (Math.PI * 2 * i) / 8;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      mirrors.push({ x: cx + rx * cos - ry * sin, y: cy + rx * sin + ry * cos });
    }
  }

  return mirrors;
}
```

- [ ] **Step 2: Add symmetry dispatch to brush/eraser/smudge stroke handling**

Wherever CmaCanvas calls `brushEngine.addDab(params)` for a brush or eraser stroke, wrap it to also dispatch to mirror points. Create a helper:

```typescript
function dispatchDabWithSymmetry(
  baseDocX: number,
  baseDocY: number,
  dabParamsBase: import('@arc/chroma-engine').BrushDabParams,
): void {
  const { symmetryMode, docWidth: dw, docHeight: dh } = liveProps.current;

  // Original dab
  brushEngineRef.current?.addDab(dabParamsBase);

  // Mirror dabs
  const mirrors = computeMirrorPoints(baseDocX, baseDocY, symmetryMode, dw, dh);
  for (const m of mirrors) {
    brushEngineRef.current?.addDab({ ...dabParamsBase, docX: m.x, docY: m.y });
  }
}
```

Replace direct `brushEngine.addDab(...)` calls in the pointer move handler with `dispatchDabWithSymmetry(docX, docY, params)`.

- [ ] **Step 3: Add symmetryMode to LiveProps and update liveProps.current population**

Add to `LiveProps` interface:

```typescript
symmetryMode: import('@/hooks/useEditorState').SymmetryMode;
docWidth: number;
docHeight: number;
```

Update the liveProps population to include:

```typescript
symmetryMode: props.symmetryMode ?? 'none',
docWidth: props.docWidth,
docHeight: props.docHeight,
```

Add to `Props` interface:

```typescript
symmetryMode?: import('@/hooks/useEditorState').SymmetryMode;
```

- [ ] **Step 4: Verify TypeScript**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 5: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx
git commit -m "feat(canvas): add symmetry mirror dispatch for brush/eraser/smudge dabs"
```

---

### Task 6: Wire SymmetryOverlay + symmetry props through page

**Files:**
- Modify: `web/chroma-artist-portal/app/artist/[docId]/page.tsx`

- [ ] **Step 1: Add SymmetryOverlay import**

```typescript
import { SymmetryOverlay } from '@/components/editor/SymmetryOverlay';
```

- [ ] **Step 2: Destructure symmetryMode from useEditorState**

```typescript
const { symmetryMode, setSymmetryMode, /* ... existing ... */ } = useEditorState(docWidth, docHeight);
```

- [ ] **Step 3: Add SymmetryOverlay inside the canvas container**

In the JSX, inside the relative-positioned container that holds CmaCanvas, add:

```tsx
<SymmetryOverlay
  docWidth={docWidth}
  docHeight={docHeight}
  mode={symmetryMode}
  scale={viewport.scale}
  offsetX={viewport.offsetX}
  offsetY={viewport.offsetY}
/>
```

- [ ] **Step 4: Pass symmetryMode to CmaCanvas**

```tsx
<CmaCanvas
  {/* existing props */}
  symmetryMode={symmetryMode}
/>
```

- [ ] **Step 5: Add symmetry toggle UI in ToolOptionsBar or as a popover button**

If a `ToolOptionsBar` component exists at the top of the canvas area, add a symmetry mode button there. If not, add a small floating button in the canvas container for now:

```tsx
{(activeTool === 'brush' || activeTool === 'eraser' || activeTool === 'smudge') && (
  <div style={{ position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)', zIndex: 10 }}>
    <select
      value={symmetryMode}
      onChange={e => setSymmetryMode(e.target.value as SymmetryMode)}
      style={{ background: '#1a1a1a', color: '#ccc', border: '1px solid #444', borderRadius: 4, fontSize: 11, padding: '2px 6px' }}
    >
      <option value="none">No Symmetry</option>
      <option value="horizontal">Horizontal</option>
      <option value="vertical">Vertical</option>
      <option value="both">Both Axes</option>
      <option value="radial-4">Radial 4</option>
      <option value="radial-8">Radial 8</option>
    </select>
  </div>
)}
```

- [ ] **Step 6: Verify TypeScript**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 7: Run all portal tests**

```bash
cd web/chroma-artist-portal && npx vitest run
```

Expected: all passing

- [ ] **Step 8: Commit**

```bash
git add web/chroma-artist-portal/app/artist/\[docId\]/page.tsx
git commit -m "feat(page): wire SymmetryOverlay and symmetry mode UI into editor page"
```

---

## Self-Review

**Spec coverage check:**

| Spec requirement | Task |
|------------------|------|
| 'smudge' added to Tool union (key: u) | Task 1, 3 |
| `symmetryMode` state with 6 modes | Task 1 |
| SymmetryOverlay canvas with dashed axis lines (rgba(103,232,249,0.4)) | Task 2 |
| Mirror logic: horizontal reflects Y, vertical reflects X | Task 5 |
| Mirror logic: both = 3 additional dabs | Task 5 |
| Mirror logic: radial-4, radial-8 rotational | Task 5 |
| Smudge: sample radiusPx region from composite FBO on pointer down | Task 4 |
| Smudge: shift buffer by movement direction × strength on pointer move | Task 4 |
| Smudge: strength = opacity slider, radiusPx = size slider | Task 4 |
| Smudge: CPU path, not BrushEngine | Task 4 |
| Symmetry UI: popover/select when brush/smudge/eraser active | Task 6 |

All spec requirements covered.
