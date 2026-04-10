---
chapter: 13
title: "CMS Studio"
part: "3 — Creative"
cluster: "Chroma Capture"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 13 — CMS Studio

**Part:** 3 — Creative | **Cluster:** Chroma Capture | **Last updated:** 2026-04-05

---

## 1. Overview

CMS Studio (`web/chroma-portal`, port **3500**) is the internal operator portal for **Chroma Capture Labs**. CMS stands for **Chroma Master Studio** — the platform where Chroma technicians manage the full capture-to-master lifecycle: scheduling capture sessions, running the image editing and color science workflow, managing master assets, and running the business side (billing, invoices, estimates).

The portal is authentication-gated. Its defining feature is the **Master Studio** — a professional-grade, browser-based image processing environment with a layer-based edit graph, 30+ tools across seven tool groups, LUT-based baking, soft proofing, and a backend render/export pipeline with fingerprint verification. Sessions and their edit graphs are processed server-side before export to ensure immutable, auditable digital masters.

CMS Studio is not accessed by artists or the public. It is an operator-only tool used by Chroma production staff.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| Chroma operator / technician | Full access to capture, studio, and asset ops sections | Primary user — runs sessions and edits masters |
| Chroma admin | Full access + admin CMS routes | Approves quarantine overrides, reviews approvals queue |
| Business staff | Access to Business section (invoices, estimates, customers) | May not have capture/studio access |
| No public or artist access | — | Login required for all pages |

Required capabilities are enforced server-side. Key capabilities:

| Capability | Description |
|------------|-------------|
| `cap:chroma.session.create` | Create and manage capture sessions |
| `cap:chroma.session.read` | View sessions and renders |
| `cap:chroma.master.manage` | Manage master assets and export |
| `cap:admin.cms.approve` | Approve quarantine overrides and bulk approvals |

---

## 3. Architecture

```
Browser → Next.js 15 (port 3500)
              │
              ├── ChromaShell (auth gate, layout)
              │     ├── NavSidebar (5 sections)
              │     ├── TopBar
              │     ├── LiveCursors (collaborative presence)
              │     ├── PersistentStudio (background studio instance)
              │     └── CortexRail (scope="chroma")
              │
              └── ARC API (port 3000)
                       ├── /v1/cms/sessions          — session CRUD
                       ├── /v1/cms/sessions/:id/graphs   — edit graph ops
                       ├── /v1/cms/sessions/:id/render/preview — preview render
                       ├── /v1/cms/renders/:id        — render status
                       ├── /v1/cms/renders/:id/verify — fingerprint check
                       ├── /v1/cms/sessions/:id/export — export to master
                       ├── /v1/cms/sessions/:id/manifests — export manifests
                       ├── /v1/admin/cms/sessions/:id/parity — graph parity check
                       ├── /v1/admin/cms/approvals    — approval queue
                       ├── /v1/admin/cms/sessions/:id/quarantine
                       └── /v1/admin/cms/color-specs  — color spec management
```

**Key dependencies:**

- `WebGLEngine` (`web/chroma-portal/lib/webgl/WebGLEngine.ts`) — GPU-accelerated canvas rendering
- `LayerStack` (`lib/layers/LayerStack.ts`) — layer compositing model
- `LutBakeManager` (`lib/lut/LutBakeManager.ts`) — LUT pre-computation (draft 17-node, final 33-node grids)
- `HistoryManager` (`lib/history/HistoryManager.ts`) — undo/redo stack
- `SoftProofEngine` (`lib/color/SoftProofEngine.ts`) — ICC profile-based soft proofing
- `ShortcutManager` (`lib/shortcuts/ShortcutManager.ts`) — keyboard binding dispatch
- `studioIndexedDb` (`lib/persistence/studioIndexedDb.ts`) — local image cache for offline canvas
- `GuideManager` (`lib/guides/GuideManager.ts`) — rulers and guide lines

**Database tables:** `cms_sessions`, `cms_graphs`, `cms_renders`, `cms_manifests`, `cms_actions`, `cms_approvals`, `cms_notifications`, `cms_color_specs`, `cms_metrics_packs`

---

## 4. Interface Walkthrough

### ChromaShell

The outermost wrapper (`components/ChromaShell.tsx`). All authenticated pages share:
- **NavSidebar** — 256px fixed left sidebar (hidden on mobile)
- **TopBar** — fixed height top bar with GlobalSearch, notifications, user menu
- **LiveCursors** — real-time collaborative cursor overlays when multiple operators are viewing the same session
- **PersistentStudio** — background-mounted Master Studio instance that persists across navigation (no unmount/reload when switching pages)
- **StudioReturnButton** — floating "Return to Studio" button when navigating away from an active studio session
- **CortexRail** — Cortex AI assistant rail (scope `"chroma"`)

### NavSidebar

Five sections with capability-free navigation (access controlled server-side):

| Section | Items |
|---------|-------|
| **Capture** | Dashboard `/`, Sessions `/capture`, Create Asset `/capture/new`, Master Studio `/studio/demo`, Quality Queue `/quality` |
| **Booking** | Book Session `/book`, Bookings `/bookings`, Availability `/availability` |
| **Asset Ops** | Masters `/masters`, Certifications `/certifications`, Content Review `/content` |
| **Operations** | Orders `/orders`, Partners `/partners`, Tokens `/tokens`, Blockchain `/blockchain` |
| **Business** | Dashboard `/dashboard`, Invoices `/billing`, Estimates `/estimates`, Recurring, Credit Notes, Customers, Tax Rates, Expenses, Expense Categories, Vendors, Products & Services, Purchase Orders, Reports |

### Home Dashboard (`/`)

Four KPI cards computed client-side from live session/master data:
- **Sessions Today** — sessions created with today's date
- **Sessions Pending QC** — sessions with status `pending_qc` or `qc`
- **Masters Created Today** — `master_assets` created today
- **Sessions In Progress** — sessions with status `in_progress` or `capturing`

### Sessions Page (`/capture`)

Dual-view toggle: **Capture** and **Studio** mode.

**Capture view** — status filter tabs: All, Scheduled, Pending QC, In Progress, Complete, Failed. Each row shows session ID, subject, status badge, creation date, and actions.

**Studio view** — status filter tabs: All, Draft, Rendering, Ready, Exported, Failed. Lists CMS sessions with their edit graph state.

Status badge colors: Scheduled (info/blue), In Progress (warning/amber), Pending QC (info/blue), Complete (success/green), Failed (danger/red), Draft (muted grey).

### Master Studio (`/studio/demo` or any session)

The primary operator tool. Opens via `StudioLauncher` with a session ID. Full screen overlay with:

**StudioTabs** — tab bar above canvas for multi-session editing. Each tab has a kind indicator dot (green = source, violet = derivative). Tab close button appears on hover.

**StudioToolbar** — top toolbar with:
- Mode toggle: **Capture** ↔ **Edit**
- Working space badge (e.g. `AdobeRGB1998`)
- Undo / Redo (Ctrl+Z / Ctrl+Shift+Z)
- NL command bar toggle
- Open File (load local image)
- Generate Proof / proof panel toggle
- Photomerge panel toggle
- Export options (PNG / JPEG / TIFF / WebP)
- Commit Proof / Create Derivative / Transfer Assets
- Render status spinner

**ToolPalette** — left sidebar, 7 groups, 34 tools total:

**NAV — Navigation and Inspection**

| Tool | Shortcut | Description |
|------|----------|-------------|
| Pan/Move | V | Drag to pan the canvas view. Hold Space from any tool for temporary pan mode without switching tools. |
| Zoom | Z | Click to zoom in; Alt+click to zoom out. Scroll wheel zooms regardless of active tool. |
| Rotate View | R | Drag to rotate the canvas viewport for ergonomic painting angles. Does not rotate image data. Press Escape to reset rotation to 0°. |
| Pixel Inspector | I | Hover to inspect individual pixel values at cursor position. Reports RGB, LAB, and HSL readings in real time. Values also appear in the ScopesDock. |

**MASK — Selection and Masking**

| Tool | Shortcut | Description |
|------|----------|-------------|
| Brush Mask | B | Paint soft mask coverage onto the active layer. Brush size, hardness, and flow controls appear in the ToolOptionsBar. Pressure-sensitive when a tablet is connected. |
| Eraser Mask | E | Erase mask data from the active layer. Size and hardness controls in ToolOptionsBar. Does not erase pixel data — only mask coverage. |
| Gradient Mask | G | Click-drag to define a linear or radial gradient mask transition. Toggle linear/radial mode in ToolOptionsBar. |
| Luminance Range | — | Define a mask by brightness range. Click a pixel to sample its luminance. Drag range handles in ToolOptionsBar to include or exclude shadows and highlights. |
| Chroma Range | — | Define a mask by color saturation range. Sample a pixel to anchor the chroma range; drag range handles to expand or contract the selection. |
| Color Picker Mask | K | Click a pixel to create a mask selecting all similar hue/saturation values within a tolerance. Tolerance slider in ToolOptionsBar. |
| Marquee | M | Rectangular selection drag. Shift-drag to add to selection; Alt-drag to subtract. Hold Shift before drag to constrain to square. |
| Lasso | J | Freehand polygonal selection. Click to add vertices; double-click or click the first point to close the selection path. |
| Magic Wand | — | Click a region to select all contiguous pixels within a color tolerance. Tolerance slider in ToolOptionsBar. Shift-click to add regions. |
| Quick Select | — | Drag to build a selection based on edge detection and color similarity. More intelligent than Magic Wand for complex subjects. |

**RETOUCH — Pixel-Level Retouching**

| Tool | Shortcut | Description |
|------|----------|-------------|
| Clone Stamp | S | Alt+click to define the source sample point; drag to paint pixels from that source. Used for texture duplication and seamless defect removal. |
| Healing Brush | — | Alt+click to set source sample; drag to heal. Unlike Clone Stamp, blends sampled texture with the destination's local lighting and color. |
| Spot Healing | — | Drag over small blemishes or dust. The engine automatically samples surrounding texture — no source point required. Fastest tool for sensor dust and small defects. |
| Dodge/Burn | O | Drag to lighten (dodge) or darken (burn) targeted tonal ranges. Mode picker in ToolOptionsBar: Shadows, Midtones, or Highlights. Exposure slider sets effect strength. |

**COLOR — Color Science Adjustments**

| Tool | Shortcut | Description |
|------|----------|-------------|
| WB Picker | W | Click a neutral grey or white point to automatically set white balance. Computes temperature (K) and tint (green–magenta) correction and applies to the active adjustment layer. |
| Exposure/Contrast | X | Applies an exposure offset (stops) and contrast percentage to the active layer. Simple global correction; use Curves for fine control. |
| Levels | L | Three-point black point / white point / gamma control per channel (RGB composite or individual R/G/B). Clips shadows and highlights. |
| Curves | C | Per-channel tone curve. Click to add control points; drag to reshape. S-curves for contrast; RGB composite or individual channels. |
| HSL/Color Mix | — | Selective hue, saturation, and luminance adjustment per color range: Reds, Yellows, Greens, Cyans, Blues, Magentas. Shift colors in target range without affecting others. |
| Color Grading | — | Lift/gamma/gain color wheels for shadow, midtone, and highlight tint. ⚠ **Parity note:** `colorGrading` is in `BACKEND_UNSAFE_TOOLS` — preview-only; blocks export. Replace with Curves before committing. |

**GEO — Geometric Transformation**

| Tool | Shortcut | Description |
|------|----------|-------------|
| Crop | P | Drag a crop rectangle overlay. Confirm with Enter; cancel with Escape. Cropping is destructive — it permanently changes the canvas dimensions. |
| Straighten | — | Draw a line along a horizontal or vertical reference edge. The canvas rotates to align that edge to level. Useful for correcting horizon tilt. |
| Perspective | T | Drag the four corner handles to apply a perspective correction or distortion. ⚠ **Parity note:** `perspective` is in `BACKEND_UNSAFE_TOOLS` — preview-only; blocks export. |
| Free Transform | — | Drag corner and edge handles for free scale, rotation, and skew. ⚠ **Parity note:** `freeTransform` is in `BACKEND_UNSAFE_TOOLS` — preview-only; blocks export. |

**QA — Quality Assurance and Measurement**

| Tool | Shortcut | Description |
|------|----------|-------------|
| Soft Proof | F | Simulates how the image will render on the selected output ICC profile. The canvas preview switches to the soft-proofed gamut. Profile and rendering intent selected in ProofEnginePanel. |
| Gamut Warning | Q | Overlays out-of-gamut pixels with a warning color (default: red). Shows pixels that cannot be reproduced on the target output device. Use with Soft Proof active. |
| Patch Sampler | U | Place up to 8 sample point markers on the canvas. Each marker shows live LAB values and ΔE76 deviation as edits are applied — useful for tracking critical tones through the edit pipeline. |
| Measure | — | Click-drag to measure pixel distances and angles between two points. Results displayed in the ToolOptionsBar: distance in pixels and inches (at document DPI), and angle in degrees. |

**OPS — Session Operations**

| Tool | Shortcut | Description |
|------|----------|-------------|
| Commit Recipe | — | Commits the current edit graph ops to the session as a named, immutable recipe. The recipe is referenced in the export manifest and provides an auditable record of all processing steps applied to the master. |
| Raise Incident | — | Opens the Incident panel to log a QC issue against the current session. Attaches the current graph state, render fingerprint, and a freeform incident description as evidence. Escalates the session for review. |

**CanvasArea** — center panel. WebGL-rendered image canvas with zoom, pan, guide overlay, grid overlay, rulers. Pointer events dispatch to the active tool.

**LayerPanel** — right panel. Layer list with drag-to-reorder, visibility toggle, lock toggle, solo/mute, opacity slider, blend mode picker, mask thumbnail, LUT status badges. Add layer button opens adjustment preset picker: Exposure, Levels, Curves, HSL.

**ToolOptionsBar** — context-sensitive options for the active tool (brush size, hardness, opacity, feather, etc.)

**ScopesDock** — detachable panel with Histogram, Waveform Monitor, Vectorscope.

**ProofEnginePanel** — ICC profile soft proof configuration with output intent selection.

**HistoryPanel** — undo history stack with named entries.

**ExportStatusPanel** — render queue progress, export manifest details, fingerprint verification status.

**Parity System** — `ParityStatus` tracks which ops are backend-safe (`proofable`) vs preview-only. The toolbar shows a parity badge. Exporting is blocked when ops are parity-unsafe. `isCommitBlocked()` prevents commits until all LUTs are baked.

### Quality Queue (`/quality`)

Three panels:
- **Stats** (30-day window): Average quality score, total scored sessions, tier breakdown
- **Tier Distribution**: Bar chart of tier distribution by count and percentage
- **Thresholds table**: Each quality tier with `min_quality_score` and description

### Masters (`/masters`)

Tabbed list: All / Active / Draft / Archived. Search by title, paginated (20 per page). Each row: title, status badge, creation date, link to detail.

### Business Dashboard (`/dashboard`)

Invoice and estimate management. Mirrors Eagle Portal's business dashboard with the same invoice statuses (draft/open/overdue/paid/void) and estimate statuses (draft/sent/accepted/declined/expired/invoiced).

---

## 5. Key Workflows

### Workflow 1 — Creating and Processing a Capture Session

1. Navigate to `/capture` → click **Create Asset** (or `/capture/new`).
2. Fill in artwork metadata (subject, artist, dimensions, medium).
3. Submit to create a CMS session via `POST /v1/cms/sessions`. Status begins as `scheduled`.
4. When the artwork arrives at the studio, update status to `in_progress` via the Sessions page.
5. Open **Master Studio** from the session detail or `/studio/demo`.
6. With mode set to **Capture**: load the raw image file (Open File in toolbar or XHR upload to session).
7. StudioShell creates an edit graph via `POST /v1/cms/sessions/:id/graphs` with the raw image input.

### Workflow 2 — Editing a Session in Master Studio

1. Open the session in Master Studio (Edit mode).
2. Add adjustment layers using the LayerPanel preset picker (Exposure, Levels, Curves, HSL).
3. Use **COLOR** tools (WB Picker, Curves, HSL) for color grading — each interaction appends an op to the edit graph.
4. Use **MASK** tools to create region-selective adjustments.
5. Monitor quality using **ScopesDock** (histogram, waveform, vectorscope).
6. Enable **Soft Proof** (`F`) to preview output in the target ICC profile.
7. Use **Gamut Warning** to identify out-of-gamut regions.
8. Queue a preview render: **Render** in the StudioToolbar → `POST /v1/cms/sessions/:id/render/preview`.
9. Poll render status via `GET /v1/cms/renders/:id`. Rendered result appears in canvas.
10. Verify fingerprint via `GET /v1/cms/renders/:id/verify`.

### Workflow 3 — LUT Baking and Export

1. In the LayerPanel, LUT status badges (draft/final/missing) indicate bake state.
2. If any layers show "missing" LUT badges, click **Bake All Missing** in the LayerPanel footer. LUT bake runs: draft (17-node HSL grid) → final (33-node HSL grid).
3. Once all layers show "fresh" LUT badges and parity is `ok`, the **Commit Proof** button activates in the StudioToolbar.
4. Click **Commit Proof** → `POST /v1/cms/sessions/:id/export`. Export queues the full-resolution render with the finalized edit graph.
5. Monitor the ExportStatusPanel for render progress.
6. On export completion, retrieve the manifest via `GET /v1/cms/sessions/:id/manifests`. The manifest records output hash, dimensions, DPI, and ICC profile.
7. Session status advances to `exported`. The digital master is linked to a `master_assets` record.

### Workflow 4 — Reviewing the Approval Queue

1. Navigate to `/admin` → approvals (or access via API).
2. Review pending CMS approvals: unquarantine requests, override requests.
3. For each approval, review attached evidence (fingerprint data, session metadata).
4. Approve (`POST /v1/admin/cms/approvals/:id/decide` with `{ decision: 'approve' }`) or deny.
5. Bulk approve/deny via `POST /v1/admin/cms/approvals/decide-bulk`.
6. Unquarantined sessions return to normal workflow.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `.env.local` | `http://localhost:3000` | ARC API base URL |
| `PORT` | `package.json` dev script | `3500` | Next.js dev server port |
| `HSL_DRAFT_SIZE` | `lib/lut/LutBakeManager.ts` | `17` | Draft HSL LUT grid dimension |
| `HSL_FINAL_SIZE` | `lib/lut/LutBakeManager.ts` | `33` | Final HSL LUT grid dimension |
| Working space default | `StudioShell` | `AdobeRGB1998` | Default color working space shown in toolbar badge |
| Studio IndexedDB | `lib/persistence/studioIndexedDb.ts` | Browser DB | Local image cache for canvas; cleared on IndexedDB purge |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| `SESSION_NOT_FOUND` | CMS session ID invalid or deleted | Return to `/capture`, verify session exists |
| `GRAPH_NOT_FOUND` | Edit graph ID not found | Session may not have a graph yet; create one first |
| `RENDER_FAILED` | Backend render job failed | Check render logs; common cause is corrupt input image or unsupported color profile |
| `FINGERPRINT_MISMATCH` | Render output hash doesn't match expected | Possible data corruption; re-render required |
| `PARITY_UNSAFE` | One or more ops flagged as preview-only in parity check | Remove or replace non-backend-safe ops (perspective, freeTransform, colorGrading) |
| `LUT_NOT_BAKED` / commit blocked | Layers have missing LUT data | Run **Bake All Missing** in LayerPanel before committing |
| `SESSION_QUARANTINED` | Session quarantined by admin action | Requires admin unquarantine approval (`/v1/admin/cms/sessions/:id/unquarantine`) |
| `EXPORT_CONFLICT` | Export already in progress for this session | Wait for current export to complete |
| `MISSING_FIELDS` | Required session/graph fields absent | Verify request body includes all required fields |
| "Failed to fetch quality data" | Quality API unreachable | Check `NEXT_PUBLIC_API_URL` and backend uptime |
| Live cursors not appearing | WebSocket or SSE connection issue | Check CortexRail connection; collaborative presence requires live transport |

---

## 8. Troubleshooting

**Problem:** Master Studio canvas is blank or shows a loading spinner indefinitely.
**Check:** Browser DevTools → Console for WebGL errors. Confirm the session has an associated graph with a valid input image.
**Fix:** Check that the image was uploaded to the session and the graph was created. If WebGL fails to initialize, verify the browser supports WebGL 2.0. IndexedDB corruption can also cause blank canvas — clear site data and reload.

---

**Problem:** LUT bake completes but commit is still blocked.
**Check:** Parity status badge in StudioToolbar. Open the ExportStatusPanel to see which ops are flagged as non-proofable.
**Fix:** Remove perspective, freeTransform, or colorGrading ops (these are in `BACKEND_UNSAFE_TOOLS`). Replace with backend-safe equivalents (Curves, Levels, HSL).

---

**Problem:** Preview render queued but never returns a result.
**Check:** `GET /v1/cms/renders/:id` directly. Check backend logs for render job status.
**Fix:** Render jobs may fail silently if the input image is too large or the color profile is unrecognized. Re-submit the render or check `cms_renders` table for error_message.

---

**Problem:** LiveCursors appear frozen or show stale positions.
**Check:** Network tab for SSE or WebSocket connection to the CortexRail transport.
**Fix:** Reload the page to re-establish the live transport. If cursors are consistently stale, check CortexRail service health.

---

**Problem:** Sessions page shows "All" tab but no sessions load.
**Check:** `GET /v1/cms/sessions` response. Confirm authentication JWT is valid.
**Fix:** Session list requires `cap:chroma.session.read`. Verify the operator's JWT contains this capability.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **CMS (Chroma Master Studio)** | The internal Chroma operator portal at port 3500; not to be confused with Content Management System |
| **CMS session** | A single capture/edit job in the CMS; tracks the artwork from intake through export |
| **Edit graph** | Ordered list of ops (adjustments, masks) applied to the source image; stored in `cms_graphs` |
| **Op** | A single edit operation in the graph (exposure, curves, crop, etc.) |
| **LUT (Look-Up Table)** | Pre-computed 3D color transformation table; baked from HSL and Curves ops for fast rendering |
| **LUT bake** | Process of computing the final LUT from pending ops; must complete before export |
| **Parity** | Whether ops in the graph are reproducible by the backend render engine; `ok` = all proofable, `preview_only` = some ops are client-side only |
| **Soft proof** | On-screen simulation of how the image will look when printed to a specific ICC output profile |
| **Gamut warning** | Visual overlay highlighting pixels that fall outside the output color gamut |
| **Fingerprint** | SHA-256 hash of the render output used for tamper detection and immutable provenance |
| **Quarantine** | Session lock applied by admin when a fingerprint mismatch or integrity issue is detected |
| **PersistentStudio** | Background-mounted studio instance that remains loaded while the operator navigates to other portal sections |
| **StudioTabs** | Tab bar allowing multiple CMS sessions to be open simultaneously in the studio |
| **`cms_actions`** | Audit log table recording all signed actions on CMS sessions (evidence attachment, unquarantine, export) |
| **`cms_manifests`** | Export output records: output object key, hash, dimensions, DPI, ICC profile |
