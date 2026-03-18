# Sublimation Calibration UI Phase 5 — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a guided 3-screen STCC calibration wizard in the Eagle Production portal with CSV/CGATS import, ΔE heatmap visualization, drift vector display, and thermal profile correction.

**Architecture:** Backend route file wraps existing STCCEngine methods as 8 HTTP endpoints. Frontend splits into CalibrationWizard (step controller), 3 screen components, 3 visualization components, and a session state hook. CSV/CGATS parsing happens server-side with validation.

**Tech Stack:** Next.js 15, React 19, TypeScript, Fastify, SQLite

**Spec:** `docs/superpowers/specs/2026-03-14-sublimation-calibration-phase5-design.md`

---

### Task 1: Create calibration API routes

**Files:**
- Create: `src/routes/eagleCalibration.ts`
- Modify: `src/server.ts`

- [ ] **Step 1: Create the route file**

Create `src/routes/eagleCalibration.ts` — a Fastify plugin with 8 endpoints:

**`GET /eagle/sublimation/calibration/sessions`** — list all sessions
```sql
SELECT s.*, m.material_name FROM efos_calibration_sessions s
LEFT JOIN efos_sublimation_materials m ON m.material_id = s.material_id
ORDER BY s.created_at DESC LIMIT 20
```
Returns `{ ok: true, sessions: [...] }` with summary fields (avg_delta_e, max_delta_e, status, grid_size).

**`POST /eagle/sublimation/calibration/sessions`** — create session
Body: `{ material_id, grid_size }` (grid_size: 5, 7, or 9)
Generates N³ patches with target LAB values (evenly spaced in LAB space: L 10-90, a -50 to 50, b -50 to 50).
Inserts session + patches. Returns `{ ok: true, session_id, patch_count }`.

**`GET /eagle/sublimation/calibration/sessions/:id`** — full detail
Returns session + all patches (with target + measured LAB + delta_e) + analysis results.

**`POST /eagle/sublimation/calibration/sessions/:id/chart`** — generate chart
Creates a JSON representation of the patch grid (target LAB values in order) for frontend rendering. Returns `{ ok: true, chart: { grid_size, patches: [...] } }`.

**`POST /eagle/sublimation/calibration/sessions/:id/printed`** — mark printed
Updates session status to `pending_scan`. Returns `{ ok: true }`.

**`POST /eagle/sublimation/calibration/sessions/:id/import`** — import measurements
Accepts multipart file upload (CSV or CGATS). Parses LAB values. Validates patch count matches grid_size³. Stores measured values in `efos_calibration_patches`. Updates status to `analyzing`. Returns `{ ok: true, imported: patchCount, samples: [...8-12 sample patches with target + measured + delta_e...] }`.

CSV parser: expects header `L,a,b` (or `L*,a*,b*`) + one row per patch. CGATS parser: find `BEGIN_DATA` / `END_DATA`, extract L/a/b columns.

**`POST /eagle/sublimation/calibration/sessions/:id/analyze`** — run analysis
Computes CIEDE2000 ΔE per patch (using existing `deltaE2000()` from `colorScience.ts`). Computes avg, max, pass count (threshold 2.0). Computes drift vector (average of measured - target per L/a/b). Updates session with results. Returns `{ ok: true, avg_delta_e, max_delta_e, pass_count, total_patches, drift: { dL, dA, dB } }`.

**`POST /eagle/sublimation/calibration/sessions/:id/apply`** — apply correction
Reads drift vector + current press profile thermal shifts. Applies 0.5× weighted correction:
```
new_shift_r = current_shift_r - drift.dA * 0.5
new_shift_g = current_shift_g - drift.dB * 0.5
new_shift_b = current_shift_b - drift.dL * 0.5
```
Updates `efos_sublimation_press_profiles`. Increments `thermal_profile_version`. Returns `{ ok: true, old_shifts, new_shifts }`.

Register in `src/server.ts`.

- [ ] **Step 2: Commit**

```bash
git add src/routes/eagleCalibration.ts src/server.ts
git commit -m "feat(efos): calibration API — 8 endpoints wrapping STCCEngine"
```

---

### Task 2: Add calibration API client + nav item

**Files:**
- Modify: `web/shared/lib/api-client.ts`
- Modify: `web/eagle-portal/components/EagleNav.tsx`

- [ ] **Step 1: Add eagleCalibration namespace**

Add to the `api` object in `web/shared/lib/api-client.ts`:

```typescript
  eagleCalibration: {
    listSessions: async (): Promise<any> => {
      return request('/eagle/sublimation/calibration/sessions', { unwrapData: false });
    },
    createSession: async (materialId: string, gridSize: number): Promise<any> => {
      return request('/eagle/sublimation/calibration/sessions', { method: 'POST', body: { material_id: materialId, grid_size: gridSize }, unwrapData: false });
    },
    getSession: async (sessionId: string): Promise<any> => {
      return request(`/eagle/sublimation/calibration/sessions/${encodeURIComponent(sessionId)}`, { unwrapData: false });
    },
    generateChart: async (sessionId: string): Promise<any> => {
      return request(`/eagle/sublimation/calibration/sessions/${encodeURIComponent(sessionId)}/chart`, { method: 'POST', unwrapData: false });
    },
    markPrinted: async (sessionId: string): Promise<any> => {
      return request(`/eagle/sublimation/calibration/sessions/${encodeURIComponent(sessionId)}/printed`, { method: 'POST', unwrapData: false });
    },
    importMeasurements: async (sessionId: string, file: File): Promise<any> => {
      const formData = new FormData();
      formData.append('file', file);
      return request(`/eagle/sublimation/calibration/sessions/${encodeURIComponent(sessionId)}/import`, { method: 'POST', body: formData, unwrapData: false, rawBody: true });
    },
    analyze: async (sessionId: string): Promise<any> => {
      return request(`/eagle/sublimation/calibration/sessions/${encodeURIComponent(sessionId)}/analyze`, { method: 'POST', unwrapData: false });
    },
    applyCorrection: async (sessionId: string): Promise<any> => {
      return request(`/eagle/sublimation/calibration/sessions/${encodeURIComponent(sessionId)}/apply`, { method: 'POST', unwrapData: false });
    },
  },
```

- [ ] **Step 2: Add nav item**

In `web/eagle-portal/components/EagleNav.tsx`, add after the "Sublimation" item:
```typescript
      { href: '/sublimation/calibration', label: 'Calibration', requiredCap: CAP_PRESETS_ADMIN },
```

- [ ] **Step 3: Commit**

```bash
git add web/shared/lib/api-client.ts web/eagle-portal/components/EagleNav.tsx
git commit -m "feat(eagle): calibration API client namespace + nav item"
```

---

### Task 3: Create useCalibrationSession hook

**Files:**
- Create: `web/eagle-portal/hooks/useCalibrationSession.ts`

- [ ] **Step 1: Create the hook**

Manages the multi-step wizard state:

```typescript
'use client';

import { useState, useCallback } from 'react';
import { api } from '@arc/shared/lib/api-client';

export type CalibrationStep = 'setup' | 'scan' | 'results';

export interface CalibrationState {
  step: CalibrationStep;
  sessionId: string | null;
  materialId: string;
  gridSize: number;
  chart: any | null;
  importSamples: any[] | null;
  analysis: any | null;
  isLoading: boolean;
  error: string | null;
}
```

Exposes actions: `createSession()`, `markPrinted()`, `importFile(file)`, `analyze()`, `applyCorrection()`, `reset()`. Each action calls the API, updates state, and advances the step when appropriate.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/hooks/useCalibrationSession.ts
git commit -m "feat(eagle): useCalibrationSession workflow state hook"
```

---

### Task 4: Create visualization components

**Files:**
- Create: `web/eagle-portal/components/calibration/DeltaEHeatmap.tsx`
- Create: `web/eagle-portal/components/calibration/PatchVerification.tsx`
- Create: `web/eagle-portal/components/calibration/DriftVector.tsx`

- [ ] **Step 1: Create DeltaEHeatmap**

Props: `{ patches: Array<{ index: number; target_l: number; target_a: number; target_b: number; measured_l: number; measured_a: number; measured_b: number; delta_e: number }>; gridSize: number }`

Renders a square grid (gridSize × gridSize per layer, show one layer at a time or flattened) where each cell is colored:
- Green `#4ade80` for ΔE < 1.0
- Yellow-green `#a3e635` for 1.0-2.0
- Yellow `#facc15` for 2.0-3.0
- Orange `#fb923c` for 3.0-4.0
- Red `#ef4444` for > 4.0

Each cell is a `<div>` with `title` attribute showing full patch details on hover. Color legend bar below.

- [ ] **Step 2: Create PatchVerification**

Props: `{ samples: Array<{ target_l, target_a, target_b, measured_l, measured_a, measured_b, delta_e }> }`

Renders 8-12 sample patches in a grid. Each patch shows:
- Target color swatch (small square with `background` computed from LAB→RGB approximation)
- Arrow →
- Measured color swatch
- ΔE value with pass/fail icon (green check < 2.0, yellow warning 2.0-4.0, red X > 4.0)

LAB→RGB approximation for swatch color: simplified conversion using `L` for lightness, `a` for red-green, `b` for yellow-blue. Doesn't need to be ICC-accurate — just visually representative.

- [ ] **Step 3: Create DriftVector**

Props: `{ drift: { dL: number; dA: number; dB: number } }`

Renders a visual arrow diagram showing the drift direction:
- 3 horizontal bars: L (lightness), a (red↔green), b (yellow↔blue)
- Each bar shows a centered zero line with an arrow pointing in the drift direction
- Arrow length proportional to drift magnitude
- Colors: L=gray, a=red/green, b=yellow/blue
- Helper text below: "Colors are shifting [warmer/cooler] and [lighter/darker]"

- [ ] **Step 4: Commit**

```bash
git add web/eagle-portal/components/calibration/DeltaEHeatmap.tsx web/eagle-portal/components/calibration/PatchVerification.tsx web/eagle-portal/components/calibration/DriftVector.tsx
git commit -m "feat(eagle): calibration visualizations — heatmap, patch verification, drift vector"
```

---

### Task 5: Create 3 screen components

**Files:**
- Create: `web/eagle-portal/components/calibration/SetupScreen.tsx`
- Create: `web/eagle-portal/components/calibration/ScanScreen.tsx`
- Create: `web/eagle-portal/components/calibration/ResultsScreen.tsx`

- [ ] **Step 1: Create SetupScreen**

Screen 1: material dropdown, grid size cards (Standard/Detailed/Precision), Create Session button, chart preview after creation, print instructions checklist, Mark as Printed button.

All text should be friendly and guided — no assumed knowledge. Helper text on every control.

- [ ] **Step 2: Create ScanScreen**

Screen 2: scan instructions with visual diagram, file upload drop zone (CSV/CGATS), visual verification grid after upload (using PatchVerification component), Confirm & Analyze button.

- [ ] **Step 3: Create ResultsScreen**

Screen 3: summary stats (avg ΔE, max ΔE, pass/fail ratio, drift summary in plain English), DeltaEHeatmap, collapsible detailed analysis (DriftVector + scatter description + per-patch table), action buttons (Apply Correction, Save Without Applying, Discard).

- [ ] **Step 4: Commit**

```bash
git add web/eagle-portal/components/calibration/SetupScreen.tsx web/eagle-portal/components/calibration/ScanScreen.tsx web/eagle-portal/components/calibration/ResultsScreen.tsx
git commit -m "feat(eagle): 3 calibration wizard screens — setup, scan, results"
```

---

### Task 6: Create CalibrationWizard + page

**Files:**
- Create: `web/eagle-portal/components/calibration/CalibrationWizard.tsx`
- Create: `web/eagle-portal/app/sublimation/calibration/page.tsx`
- Create: `web/eagle-portal/app/sublimation/calibration/loading.tsx`

- [ ] **Step 1: Create CalibrationWizard**

Step indicator component + screen switcher. Props: `{ state: CalibrationState, actions: CalibrationActions }`.

Step indicator: 3 steps with labels ("Set Up & Print", "Scan & Upload", "Results"). Past steps: green check. Current: orange pulsing dot. Future: gray circle.

Renders the active screen component based on `state.step`.

- [ ] **Step 2: Create the page**

```typescript
'use client';
import { useState } from 'react';
import { configureApi } from '@arc/shared/lib/api-client';
import { CalibrationWizard } from '../../../components/calibration/CalibrationWizard';
import { useCalibrationSession } from '../../../hooks/useCalibrationSession';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

export default function CalibrationPage() { ... }
```

Below the wizard, render a **Session History table** showing past 20 sessions from `api.eagleCalibration.listSessions()`.

- [ ] **Step 3: Create loading skeleton**

```typescript
import { LoadingSpinner } from '@arc/shared/components/LoadingSpinner';
export default function Loading() { return <LoadingSpinner />; }
```

- [ ] **Step 4: Verify build**

```bash
cd web/eagle-portal && npx next build 2>&1 | tail -10
```

- [ ] **Step 5: Commit**

```bash
git add web/eagle-portal/components/calibration/CalibrationWizard.tsx web/eagle-portal/app/sublimation/calibration/page.tsx web/eagle-portal/app/sublimation/calibration/loading.tsx
git commit -m "feat(eagle): calibration wizard page with session history"
```

---

### Task 7: Final verification

- [ ] **Step 1: Visual smoke test**

Open Eagle portal → Calibration:
1. Step indicator shows 3 steps with "Set Up & Print" active
2. Select a material from dropdown
3. Select grid size (Standard 5×5×5)
4. Click Create Session → verify chart preview appears
5. Click Mark as Printed → verify step advances to "Scan & Upload"
6. Upload a test CSV → verify visual verification shows sample patches
7. Click Confirm & Analyze → verify step advances to "Results"
8. Verify ΔE summary with color-coded badge
9. Verify heatmap renders with green/yellow/red cells
10. Click "Show Detailed Analysis" → verify drift vector renders
11. Click Apply Correction → verify confirmation dialog with before/after shifts
12. Verify session appears in history table
