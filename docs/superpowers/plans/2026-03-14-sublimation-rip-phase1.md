# Sublimation RIP Phase 1: Job Submission — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an enterprise-grade sublimation job submission page in the Eagle Production portal with ChromaLux substrate picker, 6-channel ink density display, dual preview (substrate + transfer paper), and full manual print controls.

**Architecture:** Migration adds 6-channel ink columns. New backend route file serves materials + creates sublimation jobs. Frontend page at `/sublimation/submit` mirrors the print page pattern with sublimation-specific controls. API client extended with `eagleSublimation` namespace.

**Tech Stack:** Next.js 15, React 19, TypeScript, Fastify, SQLite, Vitest

**Spec:** `docs/superpowers/specs/2026-03-14-sublimation-rip-phase1-design.md`

---

## Chunk 1: Backend — Migration, Routes, API Client

### Task 1: Migration — 6-channel ink density

**Files:**
- Create: `db/migrations/402_efos_ink_6channel.sql`

- [ ] **Step 1: Create the migration**

Create `db/migrations/402_efos_ink_6channel.sql`:

```sql
-- 6-channel ink density for Epson sublimation printers (CMYK + Light Cyan + Light Magenta)
ALTER TABLE efos_ink_density_profiles ADD COLUMN light_cyan_limit REAL NOT NULL DEFAULT 0.85;
ALTER TABLE efos_ink_density_profiles ADD COLUMN light_magenta_limit REAL NOT NULL DEFAULT 0.86;

-- Update existing ChromaLux profiles with tuned Lc/Lm values
UPDATE efos_ink_density_profiles SET light_cyan_limit = 0.85, light_magenta_limit = 0.86
WHERE material_id IN (SELECT material_id FROM efos_sublimation_materials WHERE material_name LIKE 'ChromaLux%');
```

- [ ] **Step 2: Commit**

```bash
git add db/migrations/402_efos_ink_6channel.sql
git commit -m "feat(efos): migration 402 — 6-channel ink density (Lc/Lm)"
```

---

### Task 2: Update InkDensityProfile type

**Files:**
- Modify: `src/types/stccEngine.ts`

- [ ] **Step 1: Add Lc/Lm fields to InkDensityProfile**

Read `src/types/stccEngine.ts` and find the `InkDensityProfile` interface. Add two fields after `black_limit`:

```typescript
  light_cyan_limit: number;
  light_magenta_limit: number;
```

- [ ] **Step 2: Commit**

```bash
git add src/types/stccEngine.ts
git commit -m "feat(efos): add light_cyan_limit and light_magenta_limit to InkDensityProfile"
```

---

### Task 3: Create sublimation API routes

**Files:**
- Create: `src/routes/eagleSublimation.ts`

- [ ] **Step 1: Create the route file**

Create `src/routes/eagleSublimation.ts` with two endpoints:

**`GET /eagle/sublimation/materials`** — returns all active materials with matched press profiles and ink density profiles in a single join query.

**`POST /eagle/sublimation/jobs`** — creates a sublimation job:
1. Creates `efos_print_jobs` record (base print job)
2. Calls `SublimationPipelineService.createSublimationJob()` to create the linked sublimation job
3. Returns `{ ok: true, job_id, sublimation_job_id }`

```typescript
import { FastifyPluginAsync } from 'fastify';

const eagleSublimationRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;

  // GET /eagle/sublimation/materials
  fastify.get('/eagle/sublimation/materials', async (_request, reply) => {
    const rows = db.prepare(`
      SELECT
        m.material_id, m.material_name, m.material_mode, m.transfer_paper,
        m.final_substrate, m.substrate_surface, m.dot_gain_factor,
        m.thermal_absorption, m.release_rate, m.status as material_status,
        pp.press_profile_id, pp.press_temp_f, pp.press_time_seconds, pp.press_pressure,
        pp.cooling_time_seconds, pp.thermal_shift_r, pp.thermal_shift_g, pp.thermal_shift_b,
        pp.gamma_correction, pp.saturation_boost, pp.thermal_profile_version,
        ip.ink_profile_id, ip.cyan_limit, ip.magenta_limit, ip.yellow_limit, ip.black_limit,
        ip.light_cyan_limit, ip.light_magenta_limit,
        ip.total_ink_limit, ip.shadow_threshold, ip.shadow_compression
      FROM efos_sublimation_materials m
      LEFT JOIN efos_sublimation_press_profiles pp ON pp.material_id = m.material_id AND pp.status = 'active'
      LEFT JOIN efos_ink_density_profiles ip ON ip.material_id = m.material_id
      WHERE m.status = 'active'
      ORDER BY m.material_name
    `).all();

    const materials = rows.map((r: any) => ({
      material_id: r.material_id,
      material_name: r.material_name,
      material_mode: r.material_mode,
      transfer_paper: r.transfer_paper,
      final_substrate: r.final_substrate,
      substrate_surface: r.substrate_surface,
      dot_gain_factor: r.dot_gain_factor,
      thermal_absorption: r.thermal_absorption,
      release_rate: r.release_rate,
      press_profile: r.press_profile_id ? {
        press_profile_id: r.press_profile_id,
        press_temp_f: r.press_temp_f,
        press_time_seconds: r.press_time_seconds,
        press_pressure: r.press_pressure,
        cooling_time_seconds: r.cooling_time_seconds,
        thermal_shift_r: r.thermal_shift_r,
        thermal_shift_g: r.thermal_shift_g,
        thermal_shift_b: r.thermal_shift_b,
        gamma_correction: r.gamma_correction,
        saturation_boost: r.saturation_boost,
      } : null,
      ink_density: r.ink_profile_id ? {
        cyan_limit: r.cyan_limit,
        magenta_limit: r.magenta_limit,
        yellow_limit: r.yellow_limit,
        black_limit: r.black_limit,
        light_cyan_limit: r.light_cyan_limit,
        light_magenta_limit: r.light_magenta_limit,
        total_ink_limit: r.total_ink_limit,
        shadow_threshold: r.shadow_threshold,
        shadow_compression: r.shadow_compression,
      } : null,
    }));

    return reply.send({ ok: true, materials });
  });

  // POST /eagle/sublimation/jobs
  fastify.post('/eagle/sublimation/jobs', async (request, reply) => {
    const body = request.body as any;
    const { randomUUID } = await import('crypto');

    const jobId = randomUUID();
    const sublimationJobId = randomUUID();
    const now = new Date().toISOString();

    // Create base print job
    db.prepare(`
      INSERT INTO efos_print_jobs (
        job_id, title, source_file_path, dpi_x, dpi_y,
        width_in, height_in, fit_mode, normalization_intent, output_intent,
        engine_build_id, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)
    `).run(
      jobId,
      body.title ?? 'Sublimation Job',
      body.sourceFilePath,
      body.dpiX ?? 360,
      body.dpiY ?? 360,
      body.panelWidthIn,
      body.panelHeightIn,
      body.fitMode ?? 'fit',
      'relative_colorimetric',
      'relative_colorimetric',
      body.engineBuildId ?? 'eagle-sublimation-v1.0',
      now,
      now,
    );

    // Create sublimation job
    db.prepare(`
      INSERT INTO efos_sublimation_jobs (
        sublimation_job_id, print_job_id, device_profile_id, material_id, press_profile_id,
        mirror_applied, thermal_compensation_applied, production_state,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)
    `).run(
      sublimationJobId,
      jobId,
      body.printerId,
      body.materialId,
      body.pressProfileId,
      body.mirrorEnabled ? 1 : 0,
      body.thermalCompensation ? 1 : 0,
      now,
      now,
    );

    return reply.send({
      ok: true,
      job_id: jobId,
      sublimation_job_id: sublimationJobId,
    });
  });
};

export default eagleSublimationRoutes;
```

- [ ] **Step 2: Register in server.ts**

In `src/server.ts`, find where other eagle routes are registered and add:

```typescript
import eagleSublimationRoutes from './routes/eagleSublimation.js';
// ...
app.register(eagleSublimationRoutes, { prefix: '/v1' });
```

- [ ] **Step 3: Commit**

```bash
git add src/routes/eagleSublimation.ts src/server.ts
git commit -m "feat(efos): sublimation API routes — GET materials + POST jobs"
```

---

### Task 4: Add eagleSublimation to API client

**Files:**
- Modify: `web/shared/lib/api-client.ts`

- [ ] **Step 1: Add eagleSublimation namespace**

At the end of the `api` object (after the `efosRip` namespace), add:

```typescript
  eagleSublimation: {
    listMaterials: async (): Promise<any> => {
      return request('/eagle/sublimation/materials', { unwrapData: false });
    },
    createJob: async (payload: {
      sourceFilePath: string;
      title: string;
      materialId: string;
      pressProfileId: string;
      panelWidthIn: number;
      panelHeightIn: number;
      rollWidthIn: number;
      borderSizeIn: number;
      dpiX: number;
      dpiY: number;
      printerId: string;
      quantity: number;
      mirrorEnabled: boolean;
      thermalCompensation: boolean;
      fitMode?: string;
      engineBuildId?: string;
    }): Promise<any> => {
      return request('/eagle/sublimation/jobs', { method: 'POST', body: payload, unwrapData: false });
    },
  },
```

- [ ] **Step 2: Commit**

```bash
git add web/shared/lib/api-client.ts
git commit -m "feat(shared): add eagleSublimation API client namespace"
```

---

### Task 5: Add Sublimation nav item to Eagle portal

**Files:**
- Modify: `web/eagle-portal/components/EagleNav.tsx`

- [ ] **Step 1: Add nav item**

In the `Production` section of `NAV_SECTIONS`, add after "New Print Job":

```typescript
      { href: '/sublimation/submit', label: 'Sublimation',       requiredCap: CAP_JOBS_MANAGE   },
```

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/components/EagleNav.tsx
git commit -m "feat(eagle): add Sublimation nav item"
```

---

## Chunk 2: Frontend — Sublimation Submit Page

### Task 6: Create loading skeleton

**Files:**
- Create: `web/eagle-portal/app/sublimation/submit/loading.tsx`

- [ ] **Step 1: Create loading page**

```typescript
import { LoadingSpinner } from '@arc/shared/components/LoadingSpinner';
export default function Loading() { return <LoadingSpinner />; }
```

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/app/sublimation/submit/loading.tsx
git commit -m "feat(eagle): sublimation submit loading skeleton"
```

---

### Task 7: Create the sublimation submit page

**Files:**
- Create: `web/eagle-portal/app/sublimation/submit/page.tsx`

This is the largest task. The page follows the print submit page pattern but with sublimation-specific controls. Key sections:

- [ ] **Step 1: Create the page file**

Create `web/eagle-portal/app/sublimation/submit/page.tsx` with:

**Structure overview (the implementer should create the full file):**

```typescript
'use client';

import { useRef, useState, useCallback, useEffect } from 'react';
import api, { configureApi } from '@arc/shared/lib/api-client';
import { WorkflowStepIndicator } from '../../../components/WorkflowStepIndicator';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });
```

**Types needed:**
```typescript
interface SublimationMaterial {
  material_id: string;
  material_name: string;
  substrate_surface: string;
  dot_gain_factor: number;
  thermal_absorption: string;
  release_rate: number;
  transfer_paper: string;
  press_profile: {
    press_profile_id: string;
    press_temp_f: number;
    press_time_seconds: number;
    press_pressure: string;
    cooling_time_seconds: number;
    thermal_shift_r: number;
    thermal_shift_g: number;
    thermal_shift_b: number;
    gamma_correction: number;
    saturation_boost: number;
  } | null;
  ink_density: {
    cyan_limit: number;
    magenta_limit: number;
    yellow_limit: number;
    black_limit: number;
    light_cyan_limit: number;
    light_magenta_limit: number;
    total_ink_limit: number;
    shadow_threshold: number;
    shadow_compression: number;
  } | null;
}
```

**Static data:**
```typescript
const PANEL_SIZES = [
  { code: '5x7', w: 5, h: 7 },
  { code: '8x8', w: 8, h: 8 },
  { code: '8x10', w: 8, h: 10 },
  { code: '8x12', w: 8, h: 12 },
  { code: '11x14', w: 11, h: 14 },
  { code: '12x12', w: 12, h: 12 },
  { code: '12x16', w: 12, h: 16 },
  { code: '16x16', w: 16, h: 16 },
  { code: '16x20', w: 16, h: 20 },
  { code: '16x24', w: 16, h: 24 },
  { code: '18x24', w: 18, h: 24 },
  { code: '20x20', w: 20, h: 20 },
  { code: '20x24', w: 20, h: 24 },
  { code: '20x30', w: 20, h: 30 },
  { code: '24x24', w: 24, h: 24 },
  { code: '24x30', w: 24, h: 30 },
  { code: '24x36', w: 24, h: 36 },
];

const ROLL_WIDTHS = [17, 24, 36, 44, 64];
const DPI_OPTIONS = [360, 720];

const SUBSTRATE_SWATCHES: Record<string, string> = {
  gloss_white: 'linear-gradient(135deg, #e8e8e8, #f8f8f8, #e0e0e0)',
  matte_white: 'linear-gradient(135deg, #d8d8d8, #e8e8e8, #d0d0d0)',
  clear_aluminum: 'linear-gradient(135deg, #a0a8b0, #c0c8d0, #a8b0b8)',
  brushed_aluminum: 'linear-gradient(135deg, #b0b0b0 0%, #c8c8c8 50%, #a8a8a8 100%)',
};

const INK_CHANNELS = [
  { key: 'cyan_limit', label: 'C', color: '#06b6d4' },
  { key: 'magenta_limit', label: 'M', color: '#ec4899' },
  { key: 'yellow_limit', label: 'Y', color: '#eab308' },
  { key: 'black_limit', label: 'K', color: '#888888' },
  { key: 'light_cyan_limit', label: 'Lc', color: '#67e8f9' },
  { key: 'light_magenta_limit', label: 'Lm', color: '#f9a8d4' },
];
```

**State:**
```typescript
// Materials from API
const [materials, setMaterials] = useState<SublimationMaterial[]>([]);
const [selectedMaterialId, setSelectedMaterialId] = useState('');
const [substrateTab, setSubstrateTab] = useState<'chromalux' | 'fabric' | 'novelties'>('chromalux');

// Image
const [uploadResult, setUploadResult] = useState<{ filePath: string; fileName: string } | null>(null);
const [imageW, setImageW] = useState(0);
const [imageH, setImageH] = useState(0);
const [imageDpi, setImageDpi] = useState(360);
const [imageIcc, setImageIcc] = useState('');
const [uploading, setUploading] = useState(false);

// Print setup
const [selectedSize, setSelectedSize] = useState('');
const [rollWidth, setRollWidth] = useState(24);
const [borderSize, setBorderSize] = useState(0.5);
const [dpi, setDpi] = useState(360);
const [quantity, setQuantity] = useState(1);

// Sublimation controls
const [mirrorEnabled, setMirrorEnabled] = useState(true);
const [previewMode, setPreviewMode] = useState<'substrate' | 'transfer'>('substrate');

// Submission
const [submitting, setSubmitting] = useState(false);
const [submitResult, setSubmitResult] = useState<{ job_id: string; sublimation_job_id: string } | null>(null);
const [error, setError] = useState<string | null>(null);

// Printers
const [printers, setPrinters] = useState<Array<{ device_profile_id: string; printer_model: string }>>([]);
const [selectedPrinter, setSelectedPrinter] = useState('');
```

**Key behaviors:**
1. On mount: fetch materials via `api.eagleSublimation.listMaterials()` and sublimation printers from `efos_sublimation_device_profiles`
2. TIFF upload: reuse the same TIFF metadata parser from the print page (parseTiffMeta function — extract width, height, DPI, ICC profile name)
3. Upload file via `api.efosRip.uploadForRip(file)` (reuse existing upload endpoint)
4. On material select: auto-enable mirror if `mirror_required`, load press profile + ink density
5. Auto-match panel size to image aspect ratio
6. Auto-select smallest roll width that fits panel + bleed
7. Submit via `api.eagleSublimation.createJob(payload)`

**Layout (two-column grid):**

LEFT COLUMN:
- Upload zone (drag-and-drop TIFF, same pattern as print page)
- Dual preview with Substrate / Transfer Paper toggle tabs
- File metadata row

RIGHT COLUMN:
- Substrate picker (tabbed: ChromaLux / Fabric / Novelties)
  - Material cards in 2-column grid with swatch, name, specs, press profile summary
- Print Setup (2-column grid: panel size, roll width, border, DPI, printer, quantity)
- Sublimation Controls:
  - Mirror toggle (checkbox)
  - STCC indicator (read-only: Active/Inactive + ΔR, ΔG, ΔB)
  - Ink density bars (6 horizontal bars with channel labels, percentages, colors)
  - Press profile summary (temp, dwell, pressure, cooling — read-only card)
- Submit button

**Preview behavior:**
- Substrate view: image on CSS gradient simulating the selected substrate surface. Overlay badge showing dimensions + DPI + STCC status.
- Transfer paper view: image with CSS `transform: scaleX(-1)` if mirror enabled. White background. Dashed bleed margins. "MIRRORED" overlay text.

**Post-submit:** green success banner with job ID + sublimation job ID, "Submit Another" button to reset form.

The full page should be approximately 400-500 lines, following the exact same coding patterns as `web/eagle-portal/app/print/submit/page.tsx` (imports, state management, useCallback for handlers, configureApi at top, WorkflowStepIndicator, etc.).

- [ ] **Step 2: Verify build**

Run: `cd web/eagle-portal && npx next build 2>&1 | tail -10`
Expected: Build succeeds

- [ ] **Step 3: Commit**

```bash
git add web/eagle-portal/app/sublimation/submit/page.tsx
git commit -m "feat(eagle): sublimation RIP submit page — substrate picker, dual preview, 6-channel ink, press profiles"
```

---

### Task 8: Final verification

- [ ] **Step 1: Verify backend route loads**

Start backend and test:
```bash
curl -s http://localhost:3000/v1/eagle/sublimation/materials | head -c 200
```
Expected: JSON with `{ ok: true, materials: [...] }`

- [ ] **Step 2: Verify frontend builds**

```bash
cd web/eagle-portal && npx next build 2>&1 | tail -10
```
Expected: Build succeeds

- [ ] **Step 3: Visual smoke test**

Open Eagle Production portal, click "Sublimation" in nav:
1. Verify substrate picker shows 4 ChromaLux material cards with swatches
2. Verify Fabric and Novelties tabs show "Coming soon"
3. Upload a TIFF — verify auto-detection of dimensions + ICC
4. Select a material — verify press profile, ink density bars, STCC status update
5. Toggle preview between Substrate and Transfer Paper views
6. Verify mirror toggle flips the transfer paper preview
7. Configure panel size, roll width, border, DPI, printer, quantity
8. Submit — verify success banner with job IDs
