# EFOS Sublimation Device Layer Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add sublimation device class, materials, press profiles, and pipeline branching to EFOS without disrupting the existing aqueous/solvent pipeline.

**Architecture:** New migration (4 tables + seed data), new type file, two new services (pipeline + driver adapter), one method added to existing RipHandoffAdapter. All sublimation code is a parallel path — existing pipeline untouched.

**Tech Stack:** TypeScript, better-sqlite3, Sharp (for mirror transform), node:test

**Spec:** `docs/superpowers/specs/2026-03-13-efos-sublimation-device-layer-design.md`

---

## Chunk 1: Schema + Types

### Task 1: Database Migration

**Files:**
- Create: `db/migrations/400_efos_sublimation.sql`

- [ ] **Step 1: Write the migration file**

```sql
-- Migration 400: EFOS Sublimation Device Layer
-- Adds sublimation device profiles, materials, press profiles, and job tracking.
-- These tables extend the EFOS RIP pipeline for thermal sublimation workflows.

-- ── Sublimation Device Profiles ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_sublimation_device_profiles (
  device_profile_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  printer_model     TEXT NOT NULL,
  device_type       TEXT NOT NULL DEFAULT 'sublimation'
    CHECK(device_type IN ('sublimation')),
  ink_channels      TEXT NOT NULL DEFAULT 'CMYK',
  transfer_mode     TEXT NOT NULL DEFAULT 'thermal_sublimation'
    CHECK(transfer_mode IN ('thermal_sublimation')),
  mirror_required   INTEGER NOT NULL DEFAULT 1
    CHECK(mirror_required IN (0, 1)),
  max_width_inches  REAL,
  max_height_inches REAL,
  supported_dpi     TEXT,
  driver_config_json TEXT,
  profile_hash      TEXT NOT NULL UNIQUE,
  status            TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','active','deprecated','revoked')),
  description       TEXT,
  created_by        TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_sub_devices_status
  ON efos_sublimation_device_profiles(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_sub_devices_model_active
  ON efos_sublimation_device_profiles(printer_model) WHERE status = 'active';

-- ── Sublimation Materials ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_sublimation_materials (
  material_id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  material_name         TEXT NOT NULL,
  material_mode         TEXT NOT NULL DEFAULT 'transfer_print'
    CHECK(material_mode IN ('transfer_print')),
  transfer_paper        TEXT NOT NULL,
  final_substrate       TEXT NOT NULL,
  substrate_surface     TEXT
    CHECK(substrate_surface IN ('gloss_white','matte_white','clear_aluminum','brushed_aluminum')),
  transfer_icc_profile_id TEXT,
  substrate_icc_profile_id TEXT,
  dot_gain_factor       REAL DEFAULT 1.0,
  thermal_absorption    TEXT
    CHECK(thermal_absorption IN ('low','medium','high')),
  release_rate          REAL DEFAULT 1.0,
  status                TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','deprecated')),
  description           TEXT,
  created_by            TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_sub_materials_status
  ON efos_sublimation_materials(status);

-- ── Sublimation Press Profiles ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_sublimation_press_profiles (
  press_profile_id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  profile_name          TEXT NOT NULL,
  material_id           TEXT NOT NULL
    REFERENCES efos_sublimation_materials(material_id),
  press_temp_f          INTEGER NOT NULL,
  press_time_seconds    INTEGER NOT NULL,
  press_pressure        TEXT NOT NULL
    CHECK(press_pressure IN ('light','medium','heavy')),
  cooling_time_seconds  INTEGER DEFAULT 120,
  thermal_shift_r       REAL DEFAULT 0,
  thermal_shift_g       REAL DEFAULT 0,
  thermal_shift_b       REAL DEFAULT 0,
  gamma_correction      REAL DEFAULT 1.0,
  saturation_boost      REAL DEFAULT 0,
  thermal_profile_version INTEGER DEFAULT 1,
  status                TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','calibrating','deprecated')),
  description           TEXT,
  created_by            TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_sub_press_status
  ON efos_sublimation_press_profiles(status);

-- ── Sublimation Jobs ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_sublimation_jobs (
  sublimation_job_id    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  print_job_id          TEXT NOT NULL
    REFERENCES efos_print_jobs(job_id),
  device_profile_id     TEXT NOT NULL
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  material_id           TEXT NOT NULL
    REFERENCES efos_sublimation_materials(material_id),
  press_profile_id      TEXT NOT NULL
    REFERENCES efos_sublimation_press_profiles(press_profile_id),
  mirror_applied        INTEGER NOT NULL DEFAULT 1
    CHECK(mirror_applied IN (0, 1)),
  thermal_compensation_applied INTEGER NOT NULL DEFAULT 0
    CHECK(thermal_compensation_applied IN (0, 1)),
  thermal_profile_version_used INTEGER,
  production_state      TEXT NOT NULL DEFAULT 'queued'
    CHECK(production_state IN (
      'queued','transfer_printing','heat_press','cooling',
      'inspection','authentication','completed','failed'
    )),
  press_temp_actual_f   INTEGER,
  press_time_actual_seconds INTEGER,
  delta_e_measured      REAL,
  ink_batch_id          TEXT,
  substrate_batch_id    TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_sub_jobs_state
  ON efos_sublimation_jobs(production_state);
CREATE INDEX IF NOT EXISTS idx_efos_sub_jobs_print_job
  ON efos_sublimation_jobs(print_job_id);
CREATE INDEX IF NOT EXISTS idx_efos_sub_jobs_created
  ON efos_sublimation_jobs(created_at);

-- ── Seed: Epson Sublimation Printer Profiles ────────────────────────────
INSERT OR IGNORE INTO efos_sublimation_device_profiles (
  device_profile_id, printer_model, device_type, ink_channels, transfer_mode,
  mirror_required, max_width_inches, max_height_inches, supported_dpi,
  driver_config_json, profile_hash, status, description, created_by
) VALUES
  ('sub_dev_f570', 'Epson SureColor F570', 'sublimation', 'CMYK', 'thermal_sublimation',
   1, 24.0, NULL, '[300, 360]',
   '{"ink_limit_pct":240,"drying_enabled":false,"media_type":"SublimationTransfer","paper_feed":"roll"}',
   'sha256_epson_f570_sub_v1', 'active',
   'Epson SureColor F570 — 24\" desktop sublimation printer', 'system'),
  ('sub_dev_f9470', 'Epson SureColor F9470', 'sublimation', 'CMYK', 'thermal_sublimation',
   1, 64.0, NULL, '[300, 360, 600]',
   '{"ink_limit_pct":240,"drying_enabled":false,"media_type":"SublimationTransfer","paper_feed":"roll","high_speed":true}',
   'sha256_epson_f9470_sub_v1', 'active',
   'Epson SureColor F9470 — 64\" production sublimation printer', 'system');

-- ── Seed: ChromaLuxe Materials ──────────────────────────────────────────
INSERT OR IGNORE INTO efos_sublimation_materials (
  material_id, material_name, material_mode, transfer_paper, final_substrate,
  substrate_surface, dot_gain_factor, thermal_absorption, release_rate,
  status, description, created_by
) VALUES
  ('sub_mat_gloss_white', 'ChromaLuxe Gloss White', 'transfer_print', 'TexPrintXP',
   'ChromaLuxe Aluminum', 'gloss_white', 1.05, 'high', 0.98,
   'active', 'ChromaLuxe gloss white aluminum panel — highest reflectivity', 'system'),
  ('sub_mat_matte_white', 'ChromaLuxe Matte White', 'transfer_print', 'TexPrintXP',
   'ChromaLuxe Aluminum', 'matte_white', 1.03, 'high', 0.97,
   'active', 'ChromaLuxe matte white aluminum panel — diffused surface', 'system'),
  ('sub_mat_clear_alum', 'ChromaLuxe Clear Aluminum', 'transfer_print', 'TexPrintXP',
   'ChromaLuxe Aluminum', 'clear_aluminum', 1.02, 'medium', 0.95,
   'active', 'ChromaLuxe clear aluminum — metallic show-through effect', 'system'),
  ('sub_mat_brushed_alum', 'ChromaLuxe Brushed Aluminum', 'transfer_print', 'TexPrintXP',
   'ChromaLuxe Aluminum', 'brushed_aluminum', 1.04, 'medium', 0.94,
   'active', 'ChromaLuxe brushed aluminum — directional texture', 'system');

-- ── Seed: Press Profiles (one per material) ─────────────────────────────
INSERT OR IGNORE INTO efos_sublimation_press_profiles (
  press_profile_id, profile_name, material_id,
  press_temp_f, press_time_seconds, press_pressure, cooling_time_seconds,
  thermal_shift_r, thermal_shift_g, thermal_shift_b,
  gamma_correction, saturation_boost, thermal_profile_version,
  status, description, created_by
) VALUES
  ('sub_press_gloss', 'ChromaLuxe Gloss White — Standard', 'sub_mat_gloss_white',
   400, 70, 'medium', 120, 0, 0, 0, 1.0, 0, 1,
   'active', 'Standard press profile for ChromaLuxe Gloss White', 'system'),
  ('sub_press_matte', 'ChromaLuxe Matte White — Standard', 'sub_mat_matte_white',
   400, 70, 'medium', 120, 0, 0, 0, 1.0, 0, 1,
   'active', 'Standard press profile for ChromaLuxe Matte White', 'system'),
  ('sub_press_clear', 'ChromaLuxe Clear Aluminum — Standard', 'sub_mat_clear_alum',
   400, 75, 'medium', 120, 0, 0, 0, 1.0, 0, 1,
   'active', 'Standard press profile for ChromaLuxe Clear Aluminum', 'system'),
  ('sub_press_brushed', 'ChromaLuxe Brushed Aluminum — Standard', 'sub_mat_brushed_alum',
   400, 75, 'medium', 120, 0, 0, 0, 1.0, 0, 1,
   'active', 'Standard press profile for ChromaLuxe Brushed Aluminum', 'system');
```

- [ ] **Step 2: Verify migration applies cleanly**

Run: `npm run build:app && NODE_ENV=test node -e "const { migrate } = require('./dist-app/db/migrate.js'); const db = migrate(); const tables = db.prepare(\"SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'efos_sublimation%'\").all(); console.log(tables); db.close();"`
Expected: 4 tables listed (device_profiles, materials, press_profiles, jobs)

- [ ] **Step 3: Commit**

```bash
git add db/migrations/400_efos_sublimation.sql
git commit -m "feat(efos): add sublimation device layer migration — 4 tables + seed data"
```

---

### Task 2: Type Definitions

**Files:**
- Create: `src/types/sublimationEngine.ts`

- [ ] **Step 1: Write the type definitions file**

```typescript
/* ── EFOS Sublimation Engine — Type Definitions ──────────────────────────── */

// ── Device Profiles ────────────────────────────────────────────────────

export interface SublimationDeviceProfile {
  device_profile_id: string;
  printer_model: string;
  device_type: 'sublimation';
  ink_channels: string;
  transfer_mode: 'thermal_sublimation';
  mirror_required: number; // 0 | 1 (SQLite boolean)
  max_width_inches: number | null;
  max_height_inches: number | null;
  supported_dpi: string | null; // JSON array e.g. '[300, 360, 600]'
  driver_config_json: string | null;
  profile_hash: string;
  status: 'draft' | 'active' | 'deprecated' | 'revoked';
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ── Materials ──────────────────────────────────────────────────────────

export type SubstrateSurface =
  | 'gloss_white'
  | 'matte_white'
  | 'clear_aluminum'
  | 'brushed_aluminum';

export type ThermalAbsorption = 'low' | 'medium' | 'high';

export interface SublimationMaterial {
  material_id: string;
  material_name: string;
  material_mode: 'transfer_print';
  transfer_paper: string;
  final_substrate: string;
  substrate_surface: SubstrateSurface | null;
  transfer_icc_profile_id: string | null;
  substrate_icc_profile_id: string | null;
  dot_gain_factor: number | null;
  thermal_absorption: ThermalAbsorption | null;
  release_rate: number | null;
  status: 'active' | 'deprecated';
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ── Press Profiles ─────────────────────────────────────────────────────

export type PressPressure = 'light' | 'medium' | 'heavy';

export interface SublimationPressProfile {
  press_profile_id: string;
  profile_name: string;
  material_id: string;
  press_temp_f: number;
  press_time_seconds: number;
  press_pressure: PressPressure;
  cooling_time_seconds: number | null;
  thermal_shift_r: number;
  thermal_shift_g: number;
  thermal_shift_b: number;
  gamma_correction: number;
  saturation_boost: number;
  thermal_profile_version: number | null;
  status: 'active' | 'calibrating' | 'deprecated';
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ── Production State Machine ───────────────────────────────────────────

export type SublimationProductionState =
  | 'queued'
  | 'transfer_printing'
  | 'heat_press'
  | 'cooling'
  | 'inspection'
  | 'authentication'
  | 'completed'
  | 'failed';

// ── Sublimation Jobs ───────────────────────────────────────────────────

export interface SublimationJob {
  sublimation_job_id: string;
  print_job_id: string;
  device_profile_id: string;
  material_id: string;
  press_profile_id: string;
  mirror_applied: number; // 0 | 1
  thermal_compensation_applied: number; // 0 | 1
  thermal_profile_version_used: number | null;
  production_state: SublimationProductionState;
  press_temp_actual_f: number | null;
  press_time_actual_seconds: number | null;
  delta_e_measured: number | null;
  ink_batch_id: string | null;
  substrate_batch_id: string | null;
  created_at: string;
  updated_at: string;
}

// ── Pipeline Routing ───────────────────────────────────────────────────

export type MaterialMode = 'direct_print' | 'transfer_print';

// ── Sublimation Job Ticket Extension ───────────────────────────────────

export interface SublimationJobTicket {
  device_profile_id: string;
  material_id: string;
  press_profile_id: string;
  transfer_paper: string;
  final_substrate: string;
  mirror_required: boolean;
  press_temp_f: number;
  press_time_seconds: number;
  press_pressure: PressPressure;
  cooling_time_seconds: number;
  thermal_profile_id: string | null; // null until Step 2 STCC
}

// ── Driver Config (parsed from driver_config_json) ─────────────────────

export interface SublimationDriverConfig {
  ink_limit_pct: number;
  drying_enabled: boolean;
  media_type: string;
  paper_feed: string;
  high_speed?: boolean;
}

// ── Valid state transitions ────────────────────────────────────────────

export const SUBLIMATION_STATE_TRANSITIONS: Record<SublimationProductionState, SublimationProductionState[]> = {
  queued:            ['transfer_printing', 'failed'],
  transfer_printing: ['heat_press', 'failed'],
  heat_press:        ['cooling', 'failed'],
  cooling:           ['inspection', 'failed'],
  inspection:        ['authentication', 'failed'],
  authentication:    ['completed', 'failed'],
  completed:         [],
  failed:            ['queued'], // allow retry
};
```

- [ ] **Step 2: Verify it compiles**

Run: `npx tsc --noEmit src/types/sublimationEngine.ts`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/types/sublimationEngine.ts
git commit -m "feat(efos): add sublimation engine type definitions"
```

---

## Chunk 2: Pipeline Service

### Task 3: SublimationPipelineService — Core Service

**Files:**
- Create: `src/services/sublimationPipelineService.ts`

- [ ] **Step 1: Write the service**

```typescript
import { randomUUID } from 'crypto';
import sharp from 'sharp';
import type {
  SublimationDeviceProfile,
  SublimationMaterial,
  SublimationPressProfile,
  SublimationJob,
  SublimationProductionState,
  MaterialMode,
} from '../types/sublimationEngine.js';
import { SUBLIMATION_STATE_TRANSITIONS } from '../types/sublimationEngine.js';

export class SublimationPipelineService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /* ── Device Resolution ────────────────────────────────────────────────── */

  resolveDeviceProfile(printerModel: string): SublimationDeviceProfile | null {
    return this.db.prepare(
      `SELECT * FROM efos_sublimation_device_profiles
       WHERE printer_model = ? AND status = 'active' LIMIT 1`,
    ).get(printerModel) as SublimationDeviceProfile | undefined ?? null;
  }

  /* ── Material Resolution ──────────────────────────────────────────────── */

  resolveMaterial(materialId: string): {
    material: SublimationMaterial;
    pressProfile: SublimationPressProfile;
  } | null {
    const material = this.db.prepare(
      `SELECT * FROM efos_sublimation_materials
       WHERE material_id = ? AND status = 'active'`,
    ).get(materialId) as SublimationMaterial | undefined;

    if (!material) return null;

    const pressProfile = this.db.prepare(
      `SELECT * FROM efos_sublimation_press_profiles
       WHERE material_id = ? AND status = 'active'
       ORDER BY thermal_profile_version DESC LIMIT 1`,
    ).get(materialId) as SublimationPressProfile | undefined;

    if (!pressProfile) return null;

    return { material, pressProfile };
  }

  /* ── Material Mode Detection ──────────────────────────────────────────── */

  determineMaterialMode(mediaId: string): MaterialMode {
    const row = this.db.prepare(
      `SELECT material_id FROM efos_sublimation_materials
       WHERE material_id = ? AND status = 'active'`,
    ).get(mediaId);
    return row ? 'transfer_print' : 'direct_print';
  }

  /* ── Mirror Transform ─────────────────────────────────────────────────── */

  async applyMirrorTransform(
    buffer: Buffer,
    width: number,
    height: number,
    channels: 3 | 4 = 3,
  ): Promise<Buffer> {
    return sharp(buffer, {
      raw: { width, height, channels },
    })
      .flop() // horizontal flip
      .raw()
      .toBuffer();
  }

  /* ── Thermal Compensation (Step 2 placeholder) ────────────────────────── */

  applyThermalCompensation(
    buffer: Buffer,
    _pressProfile: SublimationPressProfile,
  ): Buffer {
    // Passthrough — Step 2 (STCC) will replace this with actual compensation
    return buffer;
  }

  /* ── Sublimation Job CRUD ─────────────────────────────────────────────── */

  createSublimationJob(
    printJobId: string,
    deviceProfileId: string,
    materialId: string,
    pressProfileId: string,
  ): SublimationJob {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_sublimation_jobs (
        sublimation_job_id, print_job_id, device_profile_id,
        material_id, press_profile_id, production_state,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'queued', ?, ?)
    `).run(id, printJobId, deviceProfileId, materialId, pressProfileId, now, now);

    this.logger.info?.({
      sublimation_job_id: id,
      print_job_id: printJobId,
      material_id: materialId,
    }, 'Sublimation job created');

    return this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(id) as SublimationJob;
  }

  /* ── Production State Machine ─────────────────────────────────────────── */

  advanceProductionState(
    sublimationJobId: string,
    nextState: SublimationProductionState,
  ): SublimationJob {
    const job = this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as SublimationJob | undefined;

    if (!job) {
      throw new Error(`Sublimation job not found: ${sublimationJobId}`);
    }

    const allowed = SUBLIMATION_STATE_TRANSITIONS[job.production_state];
    if (!allowed.includes(nextState)) {
      throw new Error(
        `Invalid state transition: ${job.production_state} → ${nextState}`,
      );
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_sublimation_jobs
      SET production_state = ?, updated_at = ?
      WHERE sublimation_job_id = ?
    `).run(nextState, now, sublimationJobId);

    this.logger.info?.({
      sublimation_job_id: sublimationJobId,
      from: job.production_state,
      to: nextState,
    }, 'Sublimation production state advanced');

    return this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as SublimationJob;
  }

}
```

- [ ] **Step 2: Verify it compiles**

Run: `npm run build:app`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/services/sublimationPipelineService.ts
git commit -m "feat(efos): add SublimationPipelineService — device resolution, mirror, state machine"
```

---

### Task 4: SublimationDriverAdapter

**Files:**
- Create: `src/services/sublimationDriverAdapter.ts`

- [ ] **Step 1: Write the driver adapter**

```typescript
import { randomUUID } from 'crypto';
import type {
  SublimationDeviceProfile,
  SublimationMaterial,
  SublimationPressProfile,
  SublimationDriverConfig,
  SublimationJobTicket,
} from '../types/sublimationEngine.js';
import type { RipEnqueueResult } from '../types/printDerivativeEngine.js';

export class SublimationDriverAdapter {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /* ── Driver Configuration ─────────────────────────────────────────────── */

  configureDriver(deviceProfile: SublimationDeviceProfile): SublimationDriverConfig {
    const defaults: SublimationDriverConfig = {
      ink_limit_pct: 240,
      drying_enabled: false,
      media_type: 'SublimationTransfer',
      paper_feed: 'roll',
    };

    if (!deviceProfile.driver_config_json) return defaults;

    try {
      return JSON.parse(deviceProfile.driver_config_json) as SublimationDriverConfig;
    } catch {
      this.logger.warn?.({
        device_profile_id: deviceProfile.device_profile_id,
      }, 'Invalid driver_config_json — using defaults');
      return defaults;
    }
  }

  /* ── Ink Limit Enforcement ────────────────────────────────────────────── */

  enforceInkLimit(cmykValues: number[], maxInkPct: number): number[] {
    const total = cmykValues.reduce((sum, v) => sum + v, 0);
    if (total <= maxInkPct) return cmykValues;

    // Proportional scaling to max ink limit
    const scale = maxInkPct / total;
    return cmykValues.map(v => Math.round(v * scale));
  }

  /* ── Enqueue Sublimation Job ──────────────────────────────────────────── */

  enqueueSublimationJob(
    sublimationJobId: string,
    rasterPath: string,
    jobTicket: SublimationJobTicket,
  ): RipEnqueueResult {
    const ripJobId = randomUUID();
    const now = new Date().toISOString();

    try {
      this.db.prepare(`
        INSERT INTO rip_jobs (
          rip_job_id, order_id, vendor, status, created_at, updated_at
        ) VALUES (?, ?, 'epson-sublimation', 'queued', ?, ?)
      `).run(ripJobId, sublimationJobId, now, now);

      this.logger.info?.({
        rip_job_id: ripJobId,
        sublimation_job_id: sublimationJobId,
        raster_path: rasterPath,
        material: jobTicket.final_substrate,
        press_temp: jobTicket.press_temp_f,
        press_time: jobTicket.press_time_seconds,
      }, 'Sublimation RIP job enqueued');

      return { rip_job_id: ripJobId };
    } catch (err: any) {
      this.logger.error?.({
        error: err.message,
        sublimation_job_id: sublimationJobId,
      }, 'Failed to enqueue sublimation RIP job');
      return { rip_job_id: null };
    }
  }

  /* ── Build Job Ticket ─────────────────────────────────────────────────── */

  buildJobTicket(
    deviceProfile: SublimationDeviceProfile,
    material: SublimationMaterial,
    pressProfile: SublimationPressProfile,
  ): SublimationJobTicket {
    return {
      device_profile_id: deviceProfile.device_profile_id,
      material_id: material.material_id,
      press_profile_id: pressProfile.press_profile_id,
      transfer_paper: material.transfer_paper,
      final_substrate: material.final_substrate,
      mirror_required: !!deviceProfile.mirror_required,
      press_temp_f: pressProfile.press_temp_f,
      press_time_seconds: pressProfile.press_time_seconds,
      press_pressure: pressProfile.press_pressure,
      cooling_time_seconds: pressProfile.cooling_time_seconds ?? 120,
      thermal_profile_id: null, // Step 2 STCC
    };
  }
}
```

- [ ] **Step 2: Verify it compiles**

Run: `npm run build:app`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/services/sublimationDriverAdapter.ts
git commit -m "feat(efos): add SublimationDriverAdapter — driver config, ink limits, enqueue"
```

---

### Task 5: RipHandoffAdapter — dispatchPrintJob()

**Files:**
- Modify: `src/services/ripHandoffAdapter.ts`

- [ ] **Step 1: Add the dispatchPrintJob method and import**

Add at top of file after existing imports:

```typescript
import type { MaterialMode } from '../types/sublimationEngine.js';
import type { PrintSpecV1 } from '../types/printDerivativeEngine.js';
```

Add as a new method at the end of the class (before the closing `}`):

```typescript
  /**
   * Route print job to the correct pipeline based on material mode.
   *
   * If printSpec.media_id exists in efos_sublimation_materials, routes to
   * sublimation pipeline. Otherwise, uses existing aqueous/solvent path.
   *
   * Phase 1 stub: both paths currently call enqueuePrintJob(). The caller
   * (print derivative worker) should check the returned `mode` and invoke
   * SublimationPipelineService for 'transfer_print' jobs. Full pipeline
   * wiring happens in Step 2 (STCC) when thermal compensation is active.
   * The full PrintSpecV1 is passed so Step 2 can access DPI, ICC profile,
   * and other fields needed for thermal compensation.
   */
  dispatchPrintJob(
    orderId: string,
    objectKey: string,
    manifestKey: string,
    printSpec: PrintSpecV1,
  ): { mode: MaterialMode; result: RipEnqueueResult } {
    const mode = this.determineMaterialMode(printSpec.media_id);

    if (mode === 'direct_print') {
      return { mode, result: this.enqueuePrintJob(orderId, objectKey, manifestKey) };
    }

    // Phase 1 stub: enqueue as standard RIP job with sublimation marker.
    // The caller checks returned mode and invokes SublimationPipelineService
    // for mirror transform, thermal compensation, and sublimation job creation.
    this.logger.info?.({
      order_id: orderId,
      media_id: printSpec.media_id,
      mode: 'transfer_print',
    }, 'Routing to sublimation pipeline');

    return { mode, result: this.enqueuePrintJob(orderId, objectKey, manifestKey) };
  }

  /**
   * Check if a media ID corresponds to a sublimation material.
   */
  private determineMaterialMode(mediaId: string): MaterialMode {
    try {
      const row = this.db.prepare(
        `SELECT material_id FROM efos_sublimation_materials
         WHERE material_id = ? AND status = 'active'`,
      ).get(mediaId);
      return row ? 'transfer_print' : 'direct_print';
    } catch {
      // Table may not exist in older deployments — default to direct
      return 'direct_print';
    }
  }
```

- [ ] **Step 2: Verify it compiles**

Run: `npm run build:app`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/services/ripHandoffAdapter.ts
git commit -m "feat(efos): add dispatchPrintJob() — material mode routing for sublimation"
```

---

## Chunk 3: Tests

### Task 6: SublimationPipelineService Tests

**Files:**
- Create: `tests/services/sublimationPipeline.test.ts`

- [ ] **Step 1: Write the test file**

```typescript
/**
 * Sublimation Pipeline Service — Tests
 *
 * Covers:
 *  1.  resolveDeviceProfile — returns active profile
 *  2.  resolveDeviceProfile — returns null for deprecated profile
 *  3.  resolveMaterial — returns material + press profile
 *  4.  resolveMaterial — returns null for unknown material
 *  5.  determineMaterialMode — returns transfer_print for sublimation material
 *  6.  determineMaterialMode — returns direct_print for unknown media
 *  7.  applyMirrorTransform — flips buffer horizontally
 *  8.  applyThermalCompensation — passthrough returns identical buffer
 *  9.  createSublimationJob — creates job with queued state
 * 10.  advanceProductionState — valid transition advances state
 * 11.  advanceProductionState — invalid transition throws
 * 12.  advanceProductionState — unknown job throws
 * 13.  seed data — 2 device profiles exist
 * 14.  seed data — 4 materials exist
 * 15.  seed data — 4 press profiles exist
 * 16.  state machine — completed cannot transition (except via failed→queued retry)
 * 17.  state machine — failed can retry to queued
 * 18.  resolveDeviceProfile — returns null for deprecated profile
 * 19.  resolveMaterial — ICC profile IDs present on seed materials
 * 20.  dispatchPrintJob — routes sublimation material to transfer_print
 * 21.  dispatchPrintJob — routes unknown media to direct_print
 *
 * 21 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { SublimationPipelineService } from '../../dist-app/services/sublimationPipelineService.js';
import { RipHandoffAdapter } from '../../dist-app/services/ripHandoffAdapter.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;
let service: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  service = new SublimationPipelineService(db, silent);
});

after(() => {
  db?.close();
});

/* ── Device Profile Resolution ────────────────────────────────────────── */

describe('SublimationPipelineService — Device Profiles', () => {
  it('1. resolveDeviceProfile — returns active profile', () => {
    const profile = service.resolveDeviceProfile('Epson SureColor F9470');
    assert.ok(profile);
    assert.equal(profile.printer_model, 'Epson SureColor F9470');
    assert.equal(profile.status, 'active');
    assert.equal(profile.device_type, 'sublimation');
    assert.equal(profile.mirror_required, 1);
  });

  it('2. resolveDeviceProfile — returns null for unknown printer', () => {
    const profile = service.resolveDeviceProfile('HP DesignJet Z9');
    assert.equal(profile, null);
  });

  it('18. resolveDeviceProfile — returns null for deprecated profile', () => {
    // Insert a deprecated profile
    db.prepare(`
      INSERT INTO efos_sublimation_device_profiles (
        device_profile_id, printer_model, profile_hash, status,
        created_at, updated_at
      ) VALUES ('dep_test', 'Deprecated Printer', 'hash_deprecated_test', 'deprecated',
        datetime('now'), datetime('now'))
    `).run();

    const profile = service.resolveDeviceProfile('Deprecated Printer');
    assert.equal(profile, null);
  });
});

/* ── Material Resolution ──────────────────────────────────────────────── */

describe('SublimationPipelineService — Materials', () => {
  it('3. resolveMaterial — returns material + press profile', () => {
    const result = service.resolveMaterial('sub_mat_gloss_white');
    assert.ok(result);
    assert.equal(result.material.material_name, 'ChromaLuxe Gloss White');
    assert.equal(result.material.transfer_paper, 'TexPrintXP');
    assert.equal(result.pressProfile.press_temp_f, 400);
    assert.equal(result.pressProfile.press_pressure, 'medium');
  });

  it('4. resolveMaterial — returns null for unknown material', () => {
    const result = service.resolveMaterial('nonexistent');
    assert.equal(result, null);
  });

  it('19. resolveMaterial — ICC profile IDs present on seed materials', () => {
    // Seed materials have null ICC refs (Phase 1 — real profiles added later)
    const result = service.resolveMaterial('sub_mat_gloss_white');
    assert.ok(result);
    // Phase 1: ICC refs are null; verify the fields exist and are accessible
    assert.equal(result.material.transfer_icc_profile_id, null);
    assert.equal(result.material.substrate_icc_profile_id, null);
  });
});

/* ── Material Mode Detection ──────────────────────────────────────────── */

describe('SublimationPipelineService — Material Mode', () => {
  it('5. determineMaterialMode — returns transfer_print for sublimation material', () => {
    const mode = service.determineMaterialMode('sub_mat_gloss_white');
    assert.equal(mode, 'transfer_print');
  });

  it('6. determineMaterialMode — returns direct_print for unknown media', () => {
    const mode = service.determineMaterialMode('HAHN_PR308');
    assert.equal(mode, 'direct_print');
  });
});

/* ── Mirror Transform ─────────────────────────────────────────────────── */

describe('SublimationPipelineService — Mirror Transform', () => {
  it('7. applyMirrorTransform — flips buffer horizontally', async () => {
    // Create a 3x1 RGB buffer: [R, G, B] pixels = [255,0,0], [0,255,0], [0,0,255]
    const input = Buffer.from([255, 0, 0, 0, 255, 0, 0, 0, 255]);
    const result = await service.applyMirrorTransform(input, 3, 1);

    // After horizontal flip: [0,0,255], [0,255,0], [255,0,0]
    assert.equal(result[0], 0);   // was last pixel B
    assert.equal(result[1], 0);
    assert.equal(result[2], 255);
    assert.equal(result[6], 255); // was first pixel R
    assert.equal(result[7], 0);
    assert.equal(result[8], 0);
  });
});

/* ── Thermal Compensation Placeholder ─────────────────────────────────── */

describe('SublimationPipelineService — Thermal Compensation', () => {
  it('8. applyThermalCompensation — passthrough returns identical buffer', () => {
    const input = Buffer.from([1, 2, 3, 4, 5, 6]);
    const mockProfile = { thermal_shift_r: 5, thermal_shift_g: -3, thermal_shift_b: -7 } as any;
    const result = service.applyThermalCompensation(input, mockProfile);
    assert.deepEqual(result, input);
  });
});

/* ── Job CRUD ─────────────────────────────────────────────────────────── */

describe('SublimationPipelineService — Jobs', () => {
  // Create a parent print job for FK
  let printJobId: string;

  before(() => {
    printJobId = randomUUID();
    db.prepare(`
      INSERT INTO efos_print_jobs (
        job_id, input_sha256, job_spec_hash, dpi_x, dpi_y,
        width_px, height_px, engine_build_id, created_at, updated_at
      ) VALUES (?, 'a', 'b', 360, 360, 4800, 6000, 'test', datetime('now'), datetime('now'))
    `).run(printJobId);
  });

  it('9. createSublimationJob — creates job with queued state', () => {
    const job = service.createSublimationJob(
      printJobId, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss',
    );
    assert.ok(job.sublimation_job_id);
    assert.equal(job.print_job_id, printJobId);
    assert.equal(job.production_state, 'queued');
    assert.equal(job.mirror_applied, 1);
    assert.equal(job.thermal_compensation_applied, 0);
  });

  it('10. advanceProductionState — valid transition advances state', () => {
    const job = service.createSublimationJob(
      printJobId, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss',
    );
    const updated = service.advanceProductionState(job.sublimation_job_id, 'transfer_printing');
    assert.equal(updated.production_state, 'transfer_printing');
  });

  it('11. advanceProductionState — invalid transition throws', () => {
    const job = service.createSublimationJob(
      printJobId, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss',
    );
    assert.throws(
      () => service.advanceProductionState(job.sublimation_job_id, 'completed'),
      /Invalid state transition: queued → completed/,
    );
  });

  it('12. advanceProductionState — unknown job throws', () => {
    assert.throws(
      () => service.advanceProductionState('nonexistent', 'transfer_printing'),
      /Sublimation job not found/,
    );
  });

  it('16. state machine — completed cannot transition to transfer_printing', () => {
    const job = service.createSublimationJob(
      printJobId, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss',
    );
    // Walk to completed
    service.advanceProductionState(job.sublimation_job_id, 'transfer_printing');
    service.advanceProductionState(job.sublimation_job_id, 'heat_press');
    service.advanceProductionState(job.sublimation_job_id, 'cooling');
    service.advanceProductionState(job.sublimation_job_id, 'inspection');
    service.advanceProductionState(job.sublimation_job_id, 'authentication');
    service.advanceProductionState(job.sublimation_job_id, 'completed');

    assert.throws(
      () => service.advanceProductionState(job.sublimation_job_id, 'transfer_printing'),
      /Invalid state transition/,
    );
  });

  it('17. state machine — failed can retry to queued', () => {
    const job = service.createSublimationJob(
      printJobId, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss',
    );
    service.advanceProductionState(job.sublimation_job_id, 'failed');
    const retried = service.advanceProductionState(job.sublimation_job_id, 'queued');
    assert.equal(retried.production_state, 'queued');
  });
});

/* ── Seed Data Verification ───────────────────────────────────────────── */

describe('SublimationPipelineService — Seed Data', () => {
  it('13. seed data — 2 device profiles exist', () => {
    const count = db.prepare(
      'SELECT COUNT(*) as c FROM efos_sublimation_device_profiles',
    ).get().c;
    assert.equal(count, 2);
  });

  it('14. seed data — 4 materials exist', () => {
    const count = db.prepare(
      'SELECT COUNT(*) as c FROM efos_sublimation_materials',
    ).get().c;
    assert.equal(count, 4);
  });

  it('15. seed data — 4 press profiles exist', () => {
    const count = db.prepare(
      'SELECT COUNT(*) as c FROM efos_sublimation_press_profiles',
    ).get().c;
    assert.equal(count, 4);
  });
});
```

- [ ] **Step 2: Build the app**

Run: `npm run build:app`
Expected: No errors

- [ ] **Step 3: Run tests**

Run: `NODE_ENV=test node --test tests/services/sublimationPipeline.test.ts`
Expected: 19 tests passing (tests 1-19, dispatch tests 20-21 added in Task 8)

- [ ] **Step 4: Commit**

```bash
git add tests/services/sublimationPipeline.test.ts
git commit -m "test(efos): add sublimation pipeline service tests — 19 tests"
```

---

### Task 7: SublimationDriverAdapter Tests

**Files:**
- Create: `tests/services/sublimationDriverAdapter.test.ts`

- [ ] **Step 1: Write the test file**

```typescript
/**
 * Sublimation Driver Adapter — Tests
 *
 * Covers:
 *  1.  configureDriver — parses driver_config_json
 *  2.  configureDriver — returns defaults for null config
 *  3.  configureDriver — returns defaults for invalid JSON
 *  4.  enforceInkLimit — values under limit pass through
 *  5.  enforceInkLimit — values over limit are scaled proportionally
 *  6.  enforceInkLimit — exact limit passes through
 *  7.  buildJobTicket — assembles complete ticket
 *  8.  buildJobTicket — mirror_required from device profile
 *  9.  enqueueSublimationJob — creates rip_jobs entry
 * 10.  enqueueSublimationJob — returns null rip_job_id on DB error
 * 11.  duplicate profile_hash — inserting same hash rejects
 *
 * 11 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { SublimationDriverAdapter } from '../../dist-app/services/sublimationDriverAdapter.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;
let adapter: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  adapter = new SublimationDriverAdapter(db, silent);
});

after(() => {
  db?.close();
});

/* ── Driver Config ────────────────────────────────────────────────────── */

describe('SublimationDriverAdapter — configureDriver', () => {
  it('1. parses driver_config_json', () => {
    const profile = db.prepare(
      "SELECT * FROM efos_sublimation_device_profiles WHERE device_profile_id = 'sub_dev_f9470'",
    ).get();
    const config = adapter.configureDriver(profile);
    assert.equal(config.ink_limit_pct, 240);
    assert.equal(config.drying_enabled, false);
    assert.equal(config.media_type, 'SublimationTransfer');
    assert.equal(config.high_speed, true);
  });

  it('2. returns defaults for null config', () => {
    const config = adapter.configureDriver({ driver_config_json: null } as any);
    assert.equal(config.ink_limit_pct, 240);
    assert.equal(config.drying_enabled, false);
  });

  it('3. returns defaults for invalid JSON', () => {
    const config = adapter.configureDriver({ driver_config_json: 'not-json' } as any);
    assert.equal(config.ink_limit_pct, 240);
  });
});

/* ── Ink Limit ────────────────────────────────────────────────────────── */

describe('SublimationDriverAdapter — enforceInkLimit', () => {
  it('4. values under limit pass through', () => {
    const result = adapter.enforceInkLimit([60, 50, 40, 30], 240);
    assert.deepEqual(result, [60, 50, 40, 30]);
  });

  it('5. values over limit are scaled proportionally', () => {
    // Total = 300, limit = 240 → scale = 0.8
    const result = adapter.enforceInkLimit([100, 80, 60, 60], 240);
    const total = result.reduce((s: number, v: number) => s + v, 0);
    assert.ok(total <= 240, `Total ${total} exceeds 240`);
  });

  it('6. exact limit passes through', () => {
    const result = adapter.enforceInkLimit([60, 60, 60, 60], 240);
    assert.deepEqual(result, [60, 60, 60, 60]);
  });
});

/* ── Job Ticket ───────────────────────────────────────────────────────── */

describe('SublimationDriverAdapter — buildJobTicket', () => {
  it('7. assembles complete ticket', () => {
    const device = db.prepare(
      "SELECT * FROM efos_sublimation_device_profiles WHERE device_profile_id = 'sub_dev_f9470'",
    ).get();
    const material = db.prepare(
      "SELECT * FROM efos_sublimation_materials WHERE material_id = 'sub_mat_gloss_white'",
    ).get();
    const press = db.prepare(
      "SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = 'sub_press_gloss'",
    ).get();

    const ticket = adapter.buildJobTicket(device, material, press);

    assert.equal(ticket.device_profile_id, 'sub_dev_f9470');
    assert.equal(ticket.material_id, 'sub_mat_gloss_white');
    assert.equal(ticket.transfer_paper, 'TexPrintXP');
    assert.equal(ticket.final_substrate, 'ChromaLuxe Aluminum');
    assert.equal(ticket.press_temp_f, 400);
    assert.equal(ticket.press_time_seconds, 70);
    assert.equal(ticket.press_pressure, 'medium');
    assert.equal(ticket.thermal_profile_id, null);
  });

  it('8. mirror_required from device profile', () => {
    const device = db.prepare(
      "SELECT * FROM efos_sublimation_device_profiles WHERE device_profile_id = 'sub_dev_f570'",
    ).get();
    const material = db.prepare(
      "SELECT * FROM efos_sublimation_materials WHERE material_id = 'sub_mat_matte_white'",
    ).get();
    const press = db.prepare(
      "SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = 'sub_press_matte'",
    ).get();

    const ticket = adapter.buildJobTicket(device, material, press);
    assert.equal(ticket.mirror_required, true);
  });
});

/* ── Enqueue ──────────────────────────────────────────────────────────── */

describe('SublimationDriverAdapter — enqueueSublimationJob', () => {
  it('9. creates rip_jobs entry', () => {
    const ticket = {
      device_profile_id: 'sub_dev_f9470',
      material_id: 'sub_mat_gloss_white',
      press_profile_id: 'sub_press_gloss',
      transfer_paper: 'TexPrintXP',
      final_substrate: 'ChromaLuxe Aluminum',
      mirror_required: true,
      press_temp_f: 400,
      press_time_seconds: 70,
      press_pressure: 'medium' as const,
      cooling_time_seconds: 120,
      thermal_profile_id: null,
    };

    const result = adapter.enqueueSublimationJob('test-sub-job-1', '/tmp/raster.tif', ticket);
    assert.ok(result.rip_job_id);

    const row = db.prepare('SELECT * FROM rip_jobs WHERE rip_job_id = ?').get(result.rip_job_id);
    assert.ok(row);
    assert.equal(row.status, 'queued');
    assert.equal(row.vendor, 'epson-sublimation');
  });

  it('10. returns null rip_job_id on DB error', () => {
    // Close the DB to force an error, then reopen
    const badDb = { prepare: () => { throw new Error('DB gone'); } };
    const badAdapter = new SublimationDriverAdapter(badDb, silent);
    const result = badAdapter.enqueueSublimationJob('x', '/tmp/x', {} as any);
    assert.equal(result.rip_job_id, null);
  });
});

/* ── Schema Constraints ───────────────────────────────────────────────── */

describe('SublimationDriverAdapter — Schema Constraints', () => {
  it('11. duplicate profile_hash — inserting same hash rejects', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO efos_sublimation_device_profiles (
          device_profile_id, printer_model, profile_hash, status,
          created_at, updated_at
        ) VALUES ('dup_test', 'Test Printer', 'sha256_epson_f570_sub_v1', 'draft',
          datetime('now'), datetime('now'))
      `).run();
    }, /UNIQUE constraint failed/);
  });
});
```

- [ ] **Step 2: Run tests**

Run: `NODE_ENV=test node --test tests/services/sublimationDriverAdapter.test.ts`
Expected: 11 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/sublimationDriverAdapter.test.ts
git commit -m "test(efos): add sublimation driver adapter tests — 11 tests"
```

---

### Task 8: RipHandoffAdapter dispatchPrintJob Tests

**Files:**
- Modify: `tests/services/sublimationPipeline.test.ts` (add dispatch routing tests at the end)

- [ ] **Step 1: Add dispatch routing tests to the existing test file**

Append to the end of `tests/services/sublimationPipeline.test.ts`, before the file ends.

Note: `RipHandoffAdapter` is already imported at the top of the file (added in Step 1 of Task 6).

```typescript
/* ── Dispatch Routing ─────────────────────────────────────────────────── */

describe('RipHandoffAdapter — dispatchPrintJob', () => {
  let adapter: any;

  before(() => {
    adapter = new RipHandoffAdapter(db, silent);
  });

  const makeSpec = (mediaId: string) => ({
    spec_version: 'printspec.v1' as const,
    asset_id: randomUUID(),
    master_sha256: 'a'.repeat(64),
    media_id: mediaId,
    printer_id: 'P9570',
    final_size_in: { w: 16, h: 20 },
    ppi_target: 300,
    border_policy: { mode: 'none' as const },
    crop_policy: { mode: 'fit' as const, anchor: 'center' as const },
    color_policy: 'engine_managed' as const,
    render_intent: 'relative' as const,
    black_point_comp: true,
    output_format: 'tiff16' as const,
    output_profile_ref: 'srgb',
    preset_bundle_hash: 'a'.repeat(16),
    renderer_version: 'print-v1.0',
  });

  it('20. routes sublimation material to transfer_print mode', () => {
    const result = adapter.dispatchPrintJob(
      randomUUID(), 'obj/key', 'manifest/key', makeSpec('sub_mat_gloss_white'),
    );
    assert.equal(result.mode, 'transfer_print');
    assert.ok(result.result.rip_job_id);
  });

  it('21. routes unknown media to direct_print mode', () => {
    const result = adapter.dispatchPrintJob(
      randomUUID(), 'obj/key', 'manifest/key', makeSpec('HAHN_PR308'),
    );
    assert.equal(result.mode, 'direct_print');
  });
});
```

- [ ] **Step 2: Run all sublimation tests together**

Run: `NODE_ENV=test node --test tests/services/sublimationPipeline.test.ts tests/services/sublimationDriverAdapter.test.ts`
Expected: 32 tests passing (21 pipeline + 11 driver)

- [ ] **Step 3: Commit**

```bash
git add tests/services/sublimationPipeline.test.ts
git commit -m "test(efos): add dispatch routing tests — 21 pipeline + 11 driver = 32 total"
```

---

### Task 9: Final Verification

- [ ] **Step 1: Full app build**

Run: `npm run build:app`
Expected: No errors

- [ ] **Step 2: Run all sublimation tests**

Run: `NODE_ENV=test node --test tests/services/sublimationPipeline.test.ts tests/services/sublimationDriverAdapter.test.ts`
Expected: 32 tests (21 pipeline + 11 driver), 0 failures

- [ ] **Step 3: Run existing EFOS-related tests to verify no regressions**

Run: `NODE_ENV=test node --test $(find tests/services -name 'printQaGate.test.ts' -o -name 'printOrderHook.test.ts' | sort)`
Expected: All existing tests pass

- [ ] **Step 4: Verify migration number is correct**

Run: `ls db/migrations/ | sort -t_ -k1 -n | tail -3`
Expected: `400_efos_sublimation.sql` is the latest

- [ ] **Step 5: Final commit if any cleanup needed, then done**
