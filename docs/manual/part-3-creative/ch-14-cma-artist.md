---
chapter: 14
title: "CMA Artist"
part: "3 — Creative"
cluster: "Chroma Capture"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 14 — CMA Artist

**Part:** 3 — Creative | **Cluster:** Chroma Capture | **Last updated:** 2026-04-05

---

## 1. Overview

CMA Artist (`web/chroma-artist-portal`, port **3510**) is the artist-facing digital painting and composition environment within the Chroma platform. CMA stands for **Chroma Master Artist**. It provides authenticated artists with a professional browser-based canvas editor for creating original digital artwork, with layer-based compositing, a full brush engine, color management, and auto-save — all backed by the ARC platform's document versioning and export pipeline.

Unlike the operator-focused CMS Studio (Chapter 13), CMA Artist is designed for the creating artist. The interface is minimal: a full-screen editor with a narrow left toolbar, a context-sensitive options bar, and a right panel containing color and layer controls. There is no session scheduling, no render pipeline, and no approval queue — just an artist and their canvas.

Artists log in, create an artwork document (choosing a canvas size from presets or custom dimensions), and are immediately placed into the full-screen editor. Documents autosave via IndexedDB-backed persistence and sync versions to the backend.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| Artist / Creator | Full access — own documents only | Creates, edits, exports their own artwork |
| Collector / Gallerist | Read-only access if granted | Can view documents they've been given access to |
| Chroma operator | Can list all documents with `?all=true` query flag | For admin review; does not access the editor UI |
| Anonymous visitor | No access | Login required for all pages |

Authentication is required for all pages. The `/login` page is the only public route. After login, the artist is redirected to `/artist` (their document list).

---

## 3. Architecture

```
Browser → Next.js 15 (port 3510)
              │
              ├── ArtistShell (auth gate, layout)
              │     ├── Header: "CHROMA Master Artist" + Sign out (list pages)
              │     └── Full-screen viewport, no chrome (editor pages)
              │
              ├── /artist                 — document list
              └── /artist/[docId]         — full-screen editor
                        │
                        └── ARC API (port 3000)
                                 ├── POST /v1/chroma-artist/documents        — create doc
                                 ├── GET  /v1/chroma-artist/documents        — list docs
                                 ├── GET  /v1/chroma-artist/documents/:docId — get doc
                                 ├── PATCH /v1/chroma-artist/documents/:docId — update doc
                                 ├── POST /v1/chroma-artist/documents/:docId/versions — save version
                                 ├── GET  /v1/chroma-artist/documents/:docId/versions — list versions
                                 ├── POST /v1/chroma-artist/exports          — create export
                                 └── GET  /v1/chroma-artist/exports/:exportId — export status
```

**Key dependencies from `@arc/chroma-engine`:**

- `EngineCore` — core canvas rendering engine (WebGL-backed)
- `BrushEngine` — brush stroke rendering with pressure simulation, hardness, flow, opacity
- `LayerManager` — layer add/delete/reorder operations
- `LayerCompositor` — real-time layer compositing with blend modes
- `AutoSave` — periodic auto-save with `SaveStatus` state (`saving` / `saved` / `error`)

**Database tables:** `cma_documents`, `cma_document_versions`, `cma_exports`

---

## 4. Interface Walkthrough

### ArtistShell Layout

The shell (`components/ArtistShell.tsx`) provides two distinct layouts:

**List / dashboard pages:**
- Sticky header: "CHROMA" wordmark + "Master Artist" label + Sign out button
- Scrollable `<main>` content area with padding

**Editor pages** (`/artist/[docId]`):
- Full-screen, no overflow — canvas fills the viewport
- No header or navigation chrome

### Document List Page (`/artist`)

A document gallery showing the artist's saved artwork documents.

- **Page header** — "My Artworks" title + subtitle "Your Chroma Master Artist documents"
- **New Artwork button** (cyan, top-right) — opens the `NewArtworkDialog`
- **Document grid** — 2-column (mobile) to 4-column (desktop) grid of document cards

Each **DocumentCard** shows:
- Thumbnail area (square aspect ratio, grey placeholder with image icon; hover adds a subtle cyan overlay)
- Document title (truncated)
- Canvas dimensions in pixels + DPI (e.g. `4800 × 3600px · 300 DPI`)
- Last updated date (short format)

Click any card to open the editor at `/artist/[docId]`.

Loading state: 8 pulsing skeleton squares. Empty state: centered message "No artworks yet" with a Create Artwork button.

### New Artwork Dialog

Modal dialog (`components/NewArtworkDialog.tsx`) for creating a new canvas:

**Fields:**
- **Title** — text input (default: "Untitled Artwork")
- **Canvas Size** — 2-column preset grid plus custom option

**Presets:**

| Preset | Pixels | DPI |
|--------|--------|-----|
| Landscape 16×12" | 4800 × 3600 | 300 |
| Landscape 24×18" | 7200 × 5400 | 300 |
| Portrait 12×16" | 3600 × 4800 | 300 |
| Square 12×12" | 3600 × 3600 | 300 |
| Custom | User-defined | User-defined |

**Custom option** reveals three number inputs: Width (px), Height (px), DPI.

**Create button** calls `POST /v1/chroma-artist/documents` → on success, navigates immediately to `/artist/[docId]`.

### Full-Screen Editor (`/artist/[docId]`)

Four-region layout, all rendered within a `flex` column that fills the viewport:

```
┌────────────────────────────────────────────────────────────┐
│ ToolOptionsBar (36px tall, context-sensitive options)       │
├────┬───────────────────────────────────────────────┬────────┤
│    │                                               │        │
│Left│              CmaCanvas                       │ Right  │
│Tool│       (WebGL canvas fills remaining space)   │ Panel  │
│bar │                                               │ (224px)│
│(48)│                                               │        │
└────┴───────────────────────────────────────────────┴────────┘
```

#### LeftToolbar (48px wide)

Vertical icon bar (`components/editor/LeftToolbar.tsx`) with 10 tools:

| Tool | Shortcut | Description |
|------|----------|-------------|
| Brush | B | Paint with pressure-simulated strokes |
| Eraser | E | Erase pixel data from active layer |
| Move | V | Pan the canvas view (also: hold Space to pan temporarily) |
| Eyedropper | I | Pick a color from the canvas to set as foreground color |
| Fill | G | Flood-fill active layer or selection |
| Marquee | M | Rectangular selection |
| Lasso | L | Freehand selection |
| Rectangle | R | Draw a filled/stroked rectangle |
| Ellipse | — | Draw a filled/stroked ellipse |
| Text | T | Place text at click position; Enter commits, Escape cancels |

Additional keyboard shortcuts: `[` / `]` adjust brush size by ±5px.

Active tool is highlighted with a cyan-tinted border and icon color.

#### ToolOptionsBar (36px tall)

Context-sensitive controls that change based on the active tool:

| Active Tool | Controls |
|-------------|----------|
| Brush / Eraser | Size (1–500px), Opacity (0–100%), Hardness (0–100%), Flow (0–100%) |
| Text | Size (8–500px) |
| Marquee / Lasso | Greyed out (no current options) |
| Other tools | Empty bar |

#### CmaCanvas

The main canvas area (`components/CmaCanvas.tsx`). Renders the composited document in real time using `@arc/chroma-engine`. Key behaviors:

- **Auto-save** — `AutoSave` instance periodically flushes the canvas state to `POST /v1/chroma-artist/documents/:docId/versions`. Save status indicator (corner badge: "Saving…" / "Saved" / "Save failed") provided via `onSaveStatusChange` callback.
- **Undo/Redo** — Cmd/Ctrl+Z / Cmd/Ctrl+Shift+Z (or Ctrl+Y). Each brush stroke or operation is pushed to an undo stack; redo restores the pixel snapshot.
- **Text overlay** — when the Text tool is active and the user clicks the canvas, a floating `<input>` appears at the click position sized to match the current font size × zoom. Enter commits; Escape cancels.
- **Panning** — holding Space activates temporary pan mode regardless of active tool.
- **Layer awareness** — all paint operations dispatch to the active layer ID provided by the layer stack.

#### Right Panel (224px wide)

Two-section vertical panel (`components/editor/RightPanel.tsx`):

**Color section** (upper, flexible height):
- **ColorPanel** — HSB color wheel or slider with hex preview swatch. Foreground color indicator in the active tool color.
- **Swatches row** — saved color swatches. Click to select. "+" button adds current foreground color. Click existing swatch while holding a modifier to remove.

**Layers section** (256px fixed lower area):
- Layer list with drag-to-reorder
- Active layer highlighted
- Per-layer: visibility eye icon, lock icon (planned), opacity slider, blend mode picker
- **Add Layer** button ("+") appends a new transparent layer above active
- **Delete Layer** button removes active layer (with protection against deleting the only layer)
- Double-click layer name to rename

---

## 5. Key Workflows

### Workflow 1 — Creating a New Artwork

1. Log in at `/login`. Redirected to `/artist`.
2. Click **New Artwork** (cyan button, top-right).
3. In the dialog, enter a title (or keep "Untitled Artwork").
4. Select a canvas preset (e.g. Landscape 16×12") or choose Custom and enter dimensions/DPI.
5. Click **Create**. API creates the document and the editor opens immediately at `/artist/[docId]`.
6. Begin painting on the default layer.

### Workflow 2 — Painting and Layer Management

1. Select **Brush** (B) in the left toolbar.
2. Set brush size/opacity/hardness/flow in the ToolOptionsBar.
3. Choose foreground color in the ColorPanel (right panel, Color section).
4. Paint on the canvas. Each stroke is rasterized in real time by the BrushEngine.
5. Add a new layer (right panel → "+" button in layers section). Name it by double-clicking the label.
6. Switch layers by clicking in the layers list. All subsequent strokes go to the active layer.
7. Adjust layer opacity with the per-layer opacity slider.
8. Change layer blend mode (Normal, Multiply, Screen, Overlay, etc.) via the blend mode picker.
9. Reorder layers by dragging.
10. Toggle layer visibility (eye icon) to preview compositing without deleting.

### Workflow 3 — Color Picking and Swatch Management

1. Activate **Eyedropper** (I).
2. Click a pixel on the canvas. The foreground color in the ColorPanel updates to the sampled color.
3. In the ColorPanel's swatches row, click "+" to add this color as a swatch.
4. Click any swatch to restore it as the foreground color.

### Workflow 4 — Exporting Artwork

1. From the editor, trigger export via `POST /v1/chroma-artist/exports` with `{ doc_id, format, dpi }`.
2. Poll `GET /v1/chroma-artist/exports/:exportId` until `status = 'complete'`.
3. Download the exported file from the returned URL.

*Note: The export UI is not currently surfaced in the editor Chrome — exports are available via the API directly or through operator tooling.*

### Workflow 5 — Undo/Redo

1. Paint a stroke or make an operation.
2. Press **Cmd+Z** (Mac) or **Ctrl+Z** (Windows/Linux) to undo. The canvas reverts to the previous pixel snapshot.
3. Press **Cmd+Shift+Z** or **Ctrl+Y** to redo.
4. The undo stack is in-memory; it is not persisted across page reloads. Auto-saved versions can serve as manual rollback points.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `.env.local` | `http://localhost:3000` | ARC API base URL |
| `PORT` | `package.json` dev script | `3510` | Next.js dev server port |
| Default brush size | `CmaCanvas.tsx` `DEFAULT_BRUSH` | `30px` | Initial brush size on load |
| Default brush opacity | `CmaCanvas.tsx` `DEFAULT_BRUSH` | `100%` | Initial opacity on load |
| Default brush hardness | `CmaCanvas.tsx` `DEFAULT_BRUSH` | `80%` | Initial hardness on load |
| Default brush flow | `CmaCanvas.tsx` `DEFAULT_BRUSH` | `100%` | Initial flow on load |
| Auto-save interval | `@arc/chroma-engine` `AutoSave` | Periodic (engine default) | Controls how often versions are auto-saved |
| Document list limit | `/artist/page.tsx` | `50` | Max documents fetched per page |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| "Failed to load documents" | `GET /v1/chroma-artist/documents` failed | Verify JWT is valid; check `NEXT_PUBLIC_API_URL` |
| "Document not found" | `GET /v1/chroma-artist/documents/:docId` returned 404 | Document deleted or wrong owner; return to document list |
| "Failed to create artwork" | `POST /v1/chroma-artist/documents` failed | Check for missing required fields (canvas dimensions must be > 0) |
| Save status shows "Save failed" | `AutoSave` could not save version | Check API connectivity; canvas changes are still in-memory |
| Canvas renders blank | WebGL initialization failure or document with zero dimensions | Verify WebGL 2.0 support in browser; check canvas_width_px / canvas_height_px > 0 |
| Brush strokes don't appear | Wrong active layer (layer invisible or locked) | Check layer visibility eye icon; ensure active layer is not transparent/locked |
| Eyedropper picks black | Sampling a transparent region | Canvas area has no painted pixels; use the ColorPanel to select color directly |
| "Document not found" after creation | API returned success but doc not persisted | Check `cma_documents` table; verify `CmaDocumentService.createDocument()` ran |

---

## 8. Troubleshooting

**Problem:** New Artwork dialog creates the document but the editor shows a loading spinner indefinitely.
**Check:** `GET /v1/chroma-artist/documents/:docId` in devtools. Confirm the document was actually created in the database.
**Fix:** If the API returns 404, there was a race condition or database write failure. Delete the broken document (via API), create a new one, and try again.

---

**Problem:** Canvas is blank after opening a document with a saved version.
**Check:** Is the `CmaCanvas` receiving the correct `docId` prop? Check that the `AutoSave` restored the IndexedDB snapshot on mount.
**Fix:** If IndexedDB data is corrupt, clear site data for `chroma-artist.arc.local` in the browser's Application settings. The most recent saved version can be retrieved via `GET /v1/chroma-artist/documents/:docId/versions`.

---

**Problem:** Undo (Cmd+Z) does nothing after page reload.
**Expected behavior:** The undo stack is in-memory only — it does not persist across reloads. This is by design.
**Workaround:** Use saved versions. Fetch version history from `GET /v1/chroma-artist/documents/:docId/versions` and restore from a specific version snapshot.

---

**Problem:** Text tool placed text in the wrong position.
**Check:** Canvas is likely zoomed. Text overlay position is calculated from the current zoom and pan transform.
**Fix:** This is a known cosmetic issue when the canvas is panned before placing text. Reset view to 100% zoom, place the text, then re-zoom.

---

**Problem:** Layer reorder drag does not work.
**Check:** The drag event requires a full press-move-release sequence. Touch/trackpad gestures may need an additional pointer configuration.
**Fix:** Use a mouse for drag-to-reorder. If drag is consistently failing, clear React state by refreshing the page (layers state is backed by `useEditorState`).

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **CMA (Chroma Master Artist)** | The artist-facing creative portal at port 3510; distinct from CMS (operator tool) |
| **CmaDocument** | A persistent artwork document with canvas dimensions, DPI, and layer state, stored in `cma_documents` |
| **CmaCanvas** | The React component that wraps the `@arc/chroma-engine` WebGL rendering surface |
| **EngineCore** | The WebGL rendering engine from `@arc/chroma-engine`; handles compositing and real-time display |
| **BrushEngine** | The stroke rendering subsystem; implements pressure simulation, hardness falloff, and flow accumulation |
| **LayerCompositor** | Real-time compositing of all layers using WebGL blend modes |
| **AutoSave** | Periodic background save; pushes `cma_document_versions` records to the API |
| **SaveStatus** | Enum: `saving` / `saved` / `error` — shown in the canvas corner indicator |
| **HsbColor** | Internal color model: Hue (0–360°), Saturation (0–100), Brightness (0–100), Alpha (0–100) |
| **Blend mode** | Layer compositing mode (Normal, Multiply, Screen, Overlay, etc.) applied by the LayerCompositor |
| **Undo stack** | In-memory array of pixel snapshots for Cmd+Z / Ctrl+Y; cleared on page reload |
| **`cma_document_versions`** | DB table storing snapshots of document state; used for manual rollback and export |
| **`cma_exports`** | DB table tracking export jobs with status (`pending` / `processing` / `complete` / `failed`) |
