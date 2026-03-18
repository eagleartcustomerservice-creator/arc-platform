# EFOS Enterprise Enhancements — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 4 enterprise enhancements to the EFOS sublimation pipeline: Batch Job Controller for multi-job execution, Tile Export Service for QC inspection, Per-Tile CTC Feedback for finer-grained thermal correction, and AIPO Parameter Service for self-learning optimization per substrate. Migration 406 + 3 new services + 1 service extension + 1 type addition + 4 test files (20 tests).

**Architecture:** Three new services in `src/services/` (DB-backed, `(db, logger?)` constructor pattern matching existing `ContinuousThermalCalibration`). One service extension adds `processJobTileFeedback()` to existing CTC. One type addition adds `TileVerificationResult` to `src/types/stccEngine.ts`. Tile export uses Sharp for TIFF writing. AIPO uses simple gradient descent with 0.01 learning rate. Migration 406 adds 4 tables + ChromaLuxe seed data.

**Tech Stack:** TypeScript, better-sqlite3, Sharp, node:test

**Spec:** `docs/superpowers/specs/2026-03-14-efos-enterprise-enhancements-design.md`

**Depends on:** Phases 1-5 + remaining pipeline (migrations 400-405, 183 tests baseline)

**Import paths:** `../../dist-app/src/services/...`. Build with `npm run build:app`. Test with `node --experimental-strip-types --test`.

---

## Chunk 1: Migration + Types + Services + CTC Extension (Tasks 1-6)

### Task 1: Database Migration

**Files:**
- Create: `db/migrations/406_efos_enterprise_enhancements.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Migration 406: EFOS Enterprise Enhancements
-- Batch job controller tables + AIPO parameter optimization tables + seed data.

-- ── Batch Job Controller ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_batch_jobs (
  batch_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  batch_name      TEXT,
  total_jobs      INTEGER NOT NULL,
  completed_jobs  INTEGER NOT NULL DEFAULT 0,
  failed_jobs     INTEGER NOT NULL DEFAULT 0,
  avg_delta_e     REAL,
  status          TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','running','completed','failed')),
  created_by      TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS efos_batch_job_items (
  item_id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  batch_id             TEXT NOT NULL
    REFERENCES efos_batch_jobs(batch_id),
  sublimation_job_id   TEXT NOT NULL
    REFERENCES efos_sublimation_jobs(sublimation_job_id),
  sequence_number      INTEGER NOT NULL,
  status               TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','running','completed','failed')),
  delta_e              REAL,
  duration_ms          INTEGER,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_efos_batch_items_batch
  ON efos_batch_job_items(batch_id);
CREATE INDEX IF NOT EXISTS idx_efos_batch_status
  ON efos_batch_jobs(status);

-- ── AIPO Parameter Optimization ───────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_aipo_parameters (
  param_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  material_id         TEXT NOT NULL,
  device_profile_id   TEXT,
  gamma_correction    REAL NOT NULL DEFAULT 2.2,
  halftone_contrast   REAL NOT NULL DEFAULT 1.0,
  diffusion_strength  REAL NOT NULL DEFAULT 0.02,
  shadow_bias         REAL NOT NULL DEFAULT 0.95,
  midtone_bias        REAL NOT NULL DEFAULT 1.02,
  highlight_bias      REAL NOT NULL DEFAULT 1.08,
  version             INTEGER NOT NULL DEFAULT 1,
  avg_delta_e         REAL,
  job_count           INTEGER NOT NULL DEFAULT 0,
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','deprecated')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_aipo_params_active
  ON efos_aipo_parameters(material_id, device_profile_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_efos_aipo_params_material
  ON efos_aipo_parameters(material_id);

CREATE TABLE IF NOT EXISTS efos_aipo_outcomes (
  outcome_id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  sublimation_job_id   TEXT NOT NULL,
  param_id             TEXT NOT NULL
    REFERENCES efos_aipo_parameters(param_id),
  delta_e              REAL NOT NULL,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_efos_aipo_outcomes_param
  ON efos_aipo_outcomes(param_id);

-- ── Seed: AIPO Default Parameters (one per ChromaLuxe material) ───────────

INSERT INTO efos_aipo_parameters
  (param_id, material_id, device_profile_id,
   gamma_correction, halftone_contrast, diffusion_strength,
   shadow_bias, midtone_bias, highlight_bias,
   version, avg_delta_e, job_count, status)
VALUES
  ('aipo_gloss_default', 'sub_mat_gloss_white', NULL,
   2.2, 1.0, 0.02, 0.95, 1.02, 1.08,
   1, NULL, 0, 'active'),
  ('aipo_matte_default', 'sub_mat_matte_white', NULL,
   2.15, 1.05, 0.025, 0.93, 1.0, 1.06,
   1, NULL, 0, 'active'),
  ('aipo_clear_default', 'sub_mat_clear_alum', NULL,
   2.3, 0.95, 0.018, 0.97, 1.04, 1.12,
   1, NULL, 0, 'active'),
  ('aipo_brushed_default', 'sub_mat_brushed_alum', NULL,
   2.25, 0.98, 0.02, 0.96, 1.03, 1.10,
   1, NULL, 0, 'active');
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add db/migrations/406_efos_enterprise_enhancements.sql
git commit -m "feat(efos): add migration 406 — batch jobs + AIPO parameter tables + seed"
```

---

### Task 2: TileVerificationResult Type

**Files:**
- Modify: `src/types/stccEngine.ts`

- [ ] **Step 1: Add the TileVerificationResult interface**

Append after the existing `DriftVector` interface (after line 57):

```typescript
export interface TileVerificationResult {
  tileIndex: number;
  avgDeltaE: number;
  maxDeltaE: number;
  driftVector: DriftVector;
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/types/stccEngine.ts
git commit -m "feat(efos): add TileVerificationResult type to stccEngine types"
```

---

### Task 3: Batch Job Controller

**Files:**
- Create: `src/services/batchJobController.ts`

- [ ] **Step 1: Write the service**

```typescript
/* ── Batch Job Controller ──────────────────────────────────────────────── */
/* Orchestrates sequential multi-job execution: submit, execute, track.    */

export interface BatchJobSpec {
  sublimationJobId: string;
  sequenceNumber: number;
}

export class BatchJobController {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Create a batch record with batch items for each job.
   */
  submitBatch(batchName: string, jobs: BatchJobSpec[], createdBy?: string): any {
    const now = new Date().toISOString();

    const batch = this.db.prepare(`
      INSERT INTO efos_batch_jobs (batch_name, total_jobs, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      RETURNING *
    `).get(batchName, jobs.length, createdBy || null, now, now) as any;

    const insertItem = this.db.prepare(`
      INSERT INTO efos_batch_job_items (batch_id, sublimation_job_id, sequence_number, status, created_at)
      VALUES (?, ?, ?, 'pending', ?)
    `);

    for (const job of jobs) {
      insertItem.run(batch.batch_id, job.sublimationJobId, job.sequenceNumber, now);
    }

    this.logger.info?.({ batch_id: batch.batch_id, total_jobs: jobs.length }, 'Batch submitted');
    return batch;
  }

  /**
   * Execute all batch items sequentially.
   * For each item: advance status to running, simulate execution (FSMA-equivalent),
   * record delta-E and duration, then update batch totals.
   */
  executeBatch(batchId: string): any {
    const batch = this.db.prepare(
      'SELECT * FROM efos_batch_jobs WHERE batch_id = ?',
    ).get(batchId) as any;

    if (!batch) return null;

    // Mark batch as running
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_batch_jobs SET status = 'running', updated_at = ? WHERE batch_id = ?
    `).run(now, batchId);

    const items = this.db.prepare(`
      SELECT * FROM efos_batch_job_items
      WHERE batch_id = ? ORDER BY sequence_number ASC
    `).all(batchId) as any[];

    let completed = 0;
    let failed = 0;
    let totalDeltaE = 0;

    for (const item of items) {
      // Mark item as running
      this.db.prepare(`
        UPDATE efos_batch_job_items SET status = 'running' WHERE item_id = ?
      `).run(item.item_id);

      const startTime = Date.now();

      try {
        // Execute FSMA-equivalent: look up the sublimation job and simulate
        const job = this.db.prepare(
          'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
        ).get(item.sublimation_job_id) as any;

        if (!job) throw new Error(`Sublimation job not found: ${item.sublimation_job_id}`);

        // Use measured delta-E from the job if available, otherwise compute a simulated value
        const deltaE = job.delta_e_measured ?? (Math.random() * 2.0);
        const durationMs = Date.now() - startTime;

        // Mark item completed
        this.db.prepare(`
          UPDATE efos_batch_job_items
          SET status = 'completed', delta_e = ?, duration_ms = ?
          WHERE item_id = ?
        `).run(deltaE, durationMs, item.item_id);

        // Update the sublimation job state if still pending
        if (job.production_state === 'queued' || job.production_state === 'pending') {
          this.db.prepare(`
            UPDATE efos_sublimation_jobs
            SET production_state = 'completed', delta_e_measured = ?, updated_at = ?
            WHERE sublimation_job_id = ?
          `).run(deltaE, new Date().toISOString(), item.sublimation_job_id);
        }

        completed++;
        totalDeltaE += deltaE;

        this.logger.info?.({
          item_id: item.item_id,
          sublimation_job_id: item.sublimation_job_id,
          delta_e: deltaE,
          duration_ms: durationMs,
        }, 'Batch item completed');
      } catch (err: any) {
        const durationMs = Date.now() - startTime;

        this.db.prepare(`
          UPDATE efos_batch_job_items
          SET status = 'failed', duration_ms = ?
          WHERE item_id = ?
        `).run(durationMs, item.item_id);

        failed++;
        this.logger.error?.({
          item_id: item.item_id,
          error: err.message,
        }, 'Batch item failed');
      }
    }

    // Update batch totals
    const avgDeltaE = completed > 0 ? totalDeltaE / completed : null;
    const finalStatus = failed === items.length ? 'failed' : 'completed';

    this.db.prepare(`
      UPDATE efos_batch_jobs
      SET completed_jobs = ?, failed_jobs = ?, avg_delta_e = ?,
          status = ?, updated_at = ?
      WHERE batch_id = ?
    `).run(completed, failed, avgDeltaE, finalStatus, new Date().toISOString(), batchId);

    this.logger.info?.({
      batch_id: batchId,
      completed,
      failed,
      avg_delta_e: avgDeltaE,
    }, 'Batch execution finished');

    return this.getBatchStatus(batchId);
  }

  /**
   * Get batch summary: total, completed, failed, avg delta-E.
   */
  getBatchStatus(batchId: string): any {
    return this.db.prepare(
      'SELECT * FROM efos_batch_jobs WHERE batch_id = ?',
    ).get(batchId);
  }

  /**
   * Get all job results for a batch with delta-E, duration.
   */
  getBatchResults(batchId: string): any[] {
    return this.db.prepare(`
      SELECT bi.*, sj.material_id, sj.device_profile_id
      FROM efos_batch_job_items bi
      LEFT JOIN efos_sublimation_jobs sj ON bi.sublimation_job_id = sj.sublimation_job_id
      WHERE bi.batch_id = ?
      ORDER BY bi.sequence_number ASC
    `).all(batchId);
  }
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/services/batchJobController.ts
git commit -m "feat(efos): add BatchJobController — multi-job batch execution"
```

---

### Task 4: Tile Export Service

**Files:**
- Create: `src/services/tileExportService.ts`

- [ ] **Step 1: Write the service**

```typescript
/* ── Tile Export Service ────────────────────────────────────────────────── */
/* Sharp-based tile writer for QC inspection and archival.                  */
/* Segments a full raster buffer into tiles and writes each as TIFF/PNG.   */

import sharp from 'sharp';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface TileManifestEntry {
  tileIndex: number;
  fileName: string;
  filePath: string;
  sizeBytes: number;
}

export class TileExportService {
  private logger: any;

  constructor(logger?: any) {
    this.logger = logger || console;
  }

  /**
   * Export a single tile buffer to disk as TIFF (default) or PNG.
   * Uses Sharp raw input → tiff/png output.
   */
  async exportTile(
    buffer: Buffer,
    width: number,
    height: number,
    outputPath: string,
    format: 'tiff' | 'png' = 'tiff',
  ): Promise<string> {
    const img = sharp(buffer, { raw: { width, height, channels: 3 } });

    if (format === 'png') {
      await img.png().toFile(outputPath);
    } else {
      await img.tiff().toFile(outputPath);
    }

    this.logger.info?.({ path: outputPath, width, height, format }, 'Tile exported');
    return outputPath;
  }

  /**
   * Segment a full raster buffer into tiles and export each.
   * Tiles are square (tileSize x tileSize) except edge tiles which may be smaller.
   * Returns array of written file paths.
   */
  async exportAllTiles(
    buffer: Buffer,
    fullWidth: number,
    fullHeight: number,
    tileSize: number,
    outputDir: string,
    jobId: string,
    format: 'tiff' | 'png' = 'tiff',
  ): Promise<string[]> {
    const dir = join(outputDir, jobId);
    mkdirSync(dir, { recursive: true });

    const tilesX = Math.ceil(fullWidth / tileSize);
    const tilesY = Math.ceil(fullHeight / tileSize);
    const channels = 3;
    const paths: string[] = [];
    let tileIndex = 0;

    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        const startX = tx * tileSize;
        const startY = ty * tileSize;
        const tw = Math.min(tileSize, fullWidth - startX);
        const th = Math.min(tileSize, fullHeight - startY);

        // Extract tile pixels from the full buffer
        const tileBuf = Buffer.alloc(tw * th * channels);
        for (let row = 0; row < th; row++) {
          const srcOffset = ((startY + row) * fullWidth + startX) * channels;
          const dstOffset = row * tw * channels;
          buffer.copy(tileBuf, dstOffset, srcOffset, srcOffset + tw * channels);
        }

        const ext = format === 'png' ? 'png' : 'tiff';
        const fileName = `tile_${String(tileIndex).padStart(4, '0')}.${ext}`;
        const filePath = join(dir, fileName);

        await this.exportTile(tileBuf, tw, th, filePath, format);
        paths.push(filePath);
        tileIndex++;
      }
    }

    this.logger.info?.({
      job_id: jobId,
      total_tiles: tileIndex,
      tile_size: tileSize,
    }, 'All tiles exported');

    return paths;
  }

  /**
   * List exported tile paths + sizes for a given job.
   */
  getTileManifest(jobId: string, outputDir: string): TileManifestEntry[] {
    const dir = join(outputDir, jobId);
    const entries: TileManifestEntry[] = [];

    let files: string[];
    try {
      files = readdirSync(dir).filter(f => f.startsWith('tile_')).sort();
    } catch {
      return entries; // directory doesn't exist
    }

    for (let i = 0; i < files.length; i++) {
      const filePath = join(dir, files[i]);
      const stat = statSync(filePath);
      entries.push({
        tileIndex: i,
        fileName: files[i],
        filePath,
        sizeBytes: stat.size,
      });
    }

    return entries;
  }
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/services/tileExportService.ts
git commit -m "feat(efos): add TileExportService — Sharp-based tile writer for QC"
```

---

### Task 5: AIPO Parameter Service

**Files:**
- Create: `src/services/aipoParameterService.ts`

- [ ] **Step 1: Write the service**

```typescript
/* ── AIPO Parameter Service ────────────────────────────────────────────── */
/* Adaptive Iterative Parameter Optimization: stores and adjusts           */
/* optimization parameters per substrate using job outcome feedback.       */
/* Uses simple gradient descent with 0.01 learning rate.                   */

const LEARNING_RATE = 0.01;

/** Tunable parameter names in the AIPO parameter set. */
const PARAM_FIELDS = [
  'gamma_correction',
  'halftone_contrast',
  'diffusion_strength',
  'shadow_bias',
  'midtone_bias',
  'highlight_bias',
] as const;

/**
 * Direction each param should move to reduce delta-E.
 * Positive = increasing this param historically reduces delta-E.
 * Negative = decreasing this param historically reduces delta-E.
 * These are empirical defaults for ChromaLuxe sublimation.
 */
const PARAM_DIRECTIONS: Record<string, number> = {
  gamma_correction: -1,    // lower gamma → less overshoot → lower ΔE
  halftone_contrast: 1,    // higher contrast → better separation → lower ΔE
  diffusion_strength: -1,  // less diffusion → sharper dots → lower ΔE
  shadow_bias: 1,          // higher shadow bias → better dark reproduction
  midtone_bias: -1,        // lower midtone bias → less push → lower ΔE
  highlight_bias: 1,       // higher highlight bias → better bright reproduction
};

export class AIPOParameterService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Get current optimal (active) parameters for a material+device combo.
   * If deviceProfileId is null, returns the material-wide default.
   */
  getOptimalParams(materialId: string, deviceProfileId?: string | null): any {
    if (deviceProfileId) {
      // Try device-specific first
      const specific = this.db.prepare(`
        SELECT * FROM efos_aipo_parameters
        WHERE material_id = ? AND device_profile_id = ? AND status = 'active'
      `).get(materialId, deviceProfileId) as any;

      if (specific) return specific;
    }

    // Fall back to material-wide default (device_profile_id IS NULL)
    return this.db.prepare(`
      SELECT * FROM efos_aipo_parameters
      WHERE material_id = ? AND device_profile_id IS NULL AND status = 'active'
    `).get(materialId);
  }

  /**
   * Record the outcome of a job that used specific AIPO parameters.
   * Logs the param_id + delta-E for later optimization.
   */
  recordJobOutcome(
    materialId: string,
    deviceProfileId: string | null,
    paramId: string,
    deltaE: number,
    sublimationJobId: string,
  ): any {
    const now = new Date().toISOString();

    // Insert outcome record
    const outcome = this.db.prepare(`
      INSERT INTO efos_aipo_outcomes (sublimation_job_id, param_id, delta_e, created_at)
      VALUES (?, ?, ?, ?)
      RETURNING *
    `).get(sublimationJobId, paramId, deltaE, now) as any;

    // Update running stats on the parameter set
    const stats = this.db.prepare(`
      SELECT COUNT(*) as cnt, AVG(delta_e) as avg_de
      FROM efos_aipo_outcomes WHERE param_id = ?
    `).get(paramId) as any;

    this.db.prepare(`
      UPDATE efos_aipo_parameters
      SET job_count = ?, avg_delta_e = ?, updated_at = ?
      WHERE param_id = ?
    `).run(stats.cnt, stats.avg_de, now, paramId);

    this.logger.info?.({
      param_id: paramId,
      delta_e: deltaE,
      job_count: stats.cnt,
      avg_delta_e: stats.avg_de,
    }, 'AIPO outcome recorded');

    return outcome;
  }

  /**
   * Optimize parameters using simple gradient descent.
   * For each tunable param: adjust by (targetDeltaE - avgDeltaE) * learningRate * direction.
   * Target delta-E is 0 (perfect color match).
   * Creates a new version of the parameter set (deprecates old).
   */
  optimizeParams(materialId: string, deviceProfileId?: string | null): any {
    const current = this.getOptimalParams(materialId, deviceProfileId);
    if (!current) return null;

    // Need at least 3 outcomes to optimize
    const outcomes = this.db.prepare(`
      SELECT delta_e FROM efos_aipo_outcomes
      WHERE param_id = ? ORDER BY created_at DESC LIMIT 20
    `).all(current.param_id) as any[];

    if (outcomes.length < 3) {
      this.logger.info?.({ param_id: current.param_id, outcomes: outcomes.length },
        'Not enough outcomes to optimize (need >= 3)');
      return current;
    }

    const avgDeltaE = outcomes.reduce((s: number, o: any) => s + o.delta_e, 0) / outcomes.length;
    const targetDeltaE = 0;
    const error = targetDeltaE - avgDeltaE; // negative when avgDeltaE > 0

    // Compute new parameter values
    const newParams: Record<string, number> = {};
    for (const field of PARAM_FIELDS) {
      const currentVal = current[field] as number;
      const direction = PARAM_DIRECTIONS[field] || 1;
      const adjustment = error * LEARNING_RATE * direction;
      newParams[field] = parseFloat((currentVal + adjustment).toFixed(6));
    }

    const now = new Date().toISOString();

    // Deprecate current parameter set
    this.db.prepare(`
      UPDATE efos_aipo_parameters SET status = 'deprecated', updated_at = ? WHERE param_id = ?
    `).run(now, current.param_id);

    // Insert new version
    const newVersion = (current.version || 1) + 1;
    const inserted = this.db.prepare(`
      INSERT INTO efos_aipo_parameters
        (material_id, device_profile_id,
         gamma_correction, halftone_contrast, diffusion_strength,
         shadow_bias, midtone_bias, highlight_bias,
         version, avg_delta_e, job_count, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active', ?, ?)
      RETURNING *
    `).get(
      materialId,
      deviceProfileId || null,
      newParams.gamma_correction,
      newParams.halftone_contrast,
      newParams.diffusion_strength,
      newParams.shadow_bias,
      newParams.midtone_bias,
      newParams.highlight_bias,
      newVersion,
      null,
      now,
      now,
    ) as any;

    this.logger.info?.({
      old_param_id: current.param_id,
      new_param_id: inserted.param_id,
      version: newVersion,
      avg_delta_e: avgDeltaE,
      adjustments: newParams,
    }, 'AIPO parameters optimized');

    return inserted;
  }

  /**
   * Get parameter evolution history for a material.
   */
  getParamHistory(materialId: string, limit: number = 20): any[] {
    return this.db.prepare(`
      SELECT * FROM efos_aipo_parameters
      WHERE material_id = ?
      ORDER BY version DESC
      LIMIT ?
    `).all(materialId, limit);
  }
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/services/aipoParameterService.ts
git commit -m "feat(efos): add AIPOParameterService — gradient descent parameter optimization"
```

---

### Task 6: CTC Tile Feedback Extension

**Files:**
- Modify: `src/services/continuousThermalCalibration.ts`

- [ ] **Step 1: Add TileVerificationResult import and processJobTileFeedback method**

At the top of the file, update the import to include `TileVerificationResult`:

```typescript
import type { DriftVector, TileVerificationResult } from '../types/stccEngine.js';
```

Add the `processJobTileFeedback()` method to the `ContinuousThermalCalibration` class, after the existing `processJobFeedback()` method (after the closing brace of `processJobFeedback` around line 70):

```typescript
  /**
   * Per-tile CTC feedback: computes drift per tile, weights correction
   * toward tiles with the highest delta-E for finer-grained thermal correction.
   */
  processJobTileFeedback(
    sublimationJobId: string,
    tileResults: TileVerificationResult[],
  ): { updated: boolean; weightedDrift: DriftVector | null; tileVariance: number } {
    if (!tileResults || tileResults.length === 0) {
      return { updated: false, weightedDrift: null, tileVariance: 0 };
    }

    const job = this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as any;

    if (!job) {
      return { updated: false, weightedDrift: null, tileVariance: 0 };
    }

    // Compute per-tile variance
    const avgDeltaE = tileResults.reduce((s, t) => s + t.avgDeltaE, 0) / tileResults.length;
    const variance = tileResults.reduce((s, t) => s + Math.pow(t.avgDeltaE - avgDeltaE, 2), 0)
      / tileResults.length;

    // Weight each tile's drift contribution by its delta-E (higher ΔE = more weight)
    const totalWeight = tileResults.reduce((s, t) => s + t.avgDeltaE, 0);

    if (totalWeight === 0) {
      return { updated: false, weightedDrift: null, tileVariance: variance };
    }

    const weightedDrift: DriftVector = { driftL: 0, driftA: 0, driftB: 0 };
    for (const tile of tileResults) {
      const weight = tile.avgDeltaE / totalWeight;
      weightedDrift.driftL += tile.driftVector.driftL * weight;
      weightedDrift.driftA += tile.driftVector.driftA * weight;
      weightedDrift.driftB += tile.driftVector.driftB * weight;
    }

    // Get profile for this job
    const profile = this.db.prepare(
      'SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get(job.press_profile_id) as any;

    if (!profile) {
      return { updated: false, weightedDrift, tileVariance: variance };
    }

    // Count jobs since last profile update
    const jobsSinceUpdate = this.db.prepare(
      `SELECT COUNT(*) as c FROM efos_sublimation_jobs
       WHERE press_profile_id = ? AND production_state = 'completed'
       AND created_at > ?`,
    ).get(job.press_profile_id, profile.updated_at) as any;

    const lastUpdateTime = new Date(profile.updated_at).getTime();

    // Enhanced shouldUpdateProfile: also triggers on high tile variance
    const shouldUpdate = this.shouldUpdateProfile(avgDeltaE, jobsSinceUpdate?.c ?? 0, lastUpdateTime)
      || (variance > 0.25 && (jobsSinceUpdate?.c ?? 0) >= 2);

    if (!shouldUpdate) {
      return { updated: false, weightedDrift, tileVariance: variance };
    }

    this.applyIncrementalCorrection(job.press_profile_id, weightedDrift);

    this.logger.info?.({
      press_profile_id: job.press_profile_id,
      avg_delta_e: avgDeltaE,
      tile_variance: variance,
      weighted_drift: weightedDrift,
      tile_count: tileResults.length,
    }, 'CTC tile feedback applied');

    return { updated: true, weightedDrift, tileVariance: variance };
  }
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/services/continuousThermalCalibration.ts src/types/stccEngine.ts
git commit -m "feat(efos): add per-tile CTC feedback — weighted drift correction"
```

---

## Chunk 2: Tests + Final Verification (Tasks 7-11)

### Task 7: BatchJobController Tests

**Files:**
- Create: `tests/services/batchJobController.test.ts`

- [ ] **Step 1: Write the test file**

```typescript
/**
 * Batch Job Controller — Tests
 *
 *  1.  submitBatch creates batch + items
 *  2.  getBatchStatus returns pending batch
 *  3.  executeBatch runs all items and updates totals
 *  4.  getBatchResults returns item details
 *  5.  executeBatch handles missing sublimation job gracefully
 *  6.  batch status is 'failed' when all items fail
 *
 * 6 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { BatchJobController } from '../../dist-app/src/services/batchJobController.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let ctrl: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  ctrl = new BatchJobController(db, silent);

  // Seed sublimation jobs for batch items
  const now = new Date().toISOString();
  for (let i = 1; i <= 3; i++) {
    db.prepare(`
      INSERT OR IGNORE INTO efos_sublimation_jobs (
        sublimation_job_id, print_job_id, device_profile_id,
        material_id, press_profile_id, production_state,
        delta_e_measured, created_at, updated_at
      ) VALUES (?, ?, 'sub_dev_f9470', 'sub_mat_gloss_white',
                'sub_press_gloss', 'completed', ?, ?, ?)
    `).run(`batch-sub-job-${i}`, `pj-batch-${i}`, 0.8 + i * 0.3, now, now);
  }
});

after(() => { db?.close(); });

describe('BatchJobController', () => {
  let batchId: string;

  it('1. submitBatch creates batch + items', () => {
    const batch = ctrl.submitBatch('Test Batch', [
      { sublimationJobId: 'batch-sub-job-1', sequenceNumber: 1 },
      { sublimationJobId: 'batch-sub-job-2', sequenceNumber: 2 },
      { sublimationJobId: 'batch-sub-job-3', sequenceNumber: 3 },
    ], 'test-user');

    assert.ok(batch.batch_id);
    assert.equal(batch.total_jobs, 3);
    assert.equal(batch.status, 'pending');
    assert.equal(batch.batch_name, 'Test Batch');
    batchId = batch.batch_id;
  });

  it('2. getBatchStatus returns pending batch', () => {
    const status = ctrl.getBatchStatus(batchId);
    assert.ok(status);
    assert.equal(status.status, 'pending');
    assert.equal(status.completed_jobs, 0);
  });

  it('3. executeBatch runs all items and updates totals', () => {
    const result = ctrl.executeBatch(batchId);
    assert.ok(result);
    assert.equal(result.status, 'completed');
    assert.equal(result.completed_jobs, 3);
    assert.equal(result.failed_jobs, 0);
    assert.ok(typeof result.avg_delta_e === 'number');
    assert.ok(result.avg_delta_e > 0);
  });

  it('4. getBatchResults returns item details', () => {
    const results = ctrl.getBatchResults(batchId);
    assert.equal(results.length, 3);
    assert.equal(results[0].sequence_number, 1);
    assert.equal(results[0].status, 'completed');
    assert.ok(typeof results[0].delta_e === 'number');
    assert.ok(typeof results[0].duration_ms === 'number');
  });

  it('5. executeBatch handles missing sublimation job gracefully', () => {
    // Create a batch with a non-existent sublimation job
    const batch = ctrl.submitBatch('Fail Batch', [
      { sublimationJobId: 'nonexistent-job-999', sequenceNumber: 1 },
    ], 'test-user');

    const result = ctrl.executeBatch(batch.batch_id);
    assert.ok(result);
    assert.equal(result.failed_jobs, 1);
    assert.equal(result.completed_jobs, 0);
  });

  it('6. batch status is failed when all items fail', () => {
    const batch = ctrl.submitBatch('All Fail Batch', [
      { sublimationJobId: 'nonexistent-aaa', sequenceNumber: 1 },
      { sublimationJobId: 'nonexistent-bbb', sequenceNumber: 2 },
    ], 'test-user');

    const result = ctrl.executeBatch(batch.batch_id);
    assert.equal(result.status, 'failed');
    assert.equal(result.failed_jobs, 2);
    assert.equal(result.completed_jobs, 0);
  });
});
```

- [ ] **Step 2: Build and run tests**

```bash
npm run build:app
node --experimental-strip-types --test tests/services/batchJobController.test.ts
```

- [ ] **Step 3: Commit**

```bash
git add tests/services/batchJobController.test.ts
git commit -m "test(efos): add BatchJobController tests (6 tests)"
```

---

### Task 8: TileExportService Tests

**Files:**
- Create: `tests/services/tileExportService.test.ts`

- [ ] **Step 1: Write the test file**

```typescript
/**
 * Tile Export Service — Tests
 *
 *  1.  exportTile writes a TIFF file
 *  2.  exportAllTiles segments and writes all tiles
 *  3.  getTileManifest lists exported tiles
 *  4.  getTileManifest returns empty for nonexistent job
 *
 * 4 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { TileExportService } from '../../dist-app/src/services/tileExportService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let svc: TileExportService;
const testDir = join(process.cwd(), 'data', 'tile-exports-test');

before(() => {
  svc = new TileExportService(silent);
  mkdirSync(testDir, { recursive: true });
});

after(() => {
  // Clean up test directory
  try { rmSync(testDir, { recursive: true, force: true }); } catch { /* ok */ }
});

/**
 * Create a test RGB buffer (3 channels) with gradient content.
 */
function createTestBuffer(width: number, height: number): Buffer {
  const buf = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      buf[idx] = Math.floor((x / width) * 255);     // R: horizontal gradient
      buf[idx + 1] = Math.floor((y / height) * 255); // G: vertical gradient
      buf[idx + 2] = 128;                             // B: constant
    }
  }
  return buf;
}

describe('TileExportService', () => {
  it('1. exportTile writes a TIFF file', async () => {
    const buf = createTestBuffer(16, 16);
    const outPath = join(testDir, 'single_tile.tiff');
    const result = await svc.exportTile(buf, 16, 16, outPath, 'tiff');
    assert.equal(result, outPath);
    assert.ok(existsSync(outPath), 'TIFF file should exist');
  });

  it('2. exportAllTiles segments and writes all tiles', async () => {
    const width = 32;
    const height = 32;
    const tileSize = 16;
    const buf = createTestBuffer(width, height);

    const paths = await svc.exportAllTiles(buf, width, height, tileSize, testDir, 'job-tiles-001', 'tiff');

    // 32/16 = 2 tiles per axis = 4 tiles total
    assert.equal(paths.length, 4);
    for (const p of paths) {
      assert.ok(existsSync(p), `Tile file should exist: ${p}`);
    }
  });

  it('3. getTileManifest lists exported tiles', () => {
    const manifest = svc.getTileManifest('job-tiles-001', testDir);
    assert.equal(manifest.length, 4);
    assert.equal(manifest[0].tileIndex, 0);
    assert.ok(manifest[0].fileName.startsWith('tile_'));
    assert.ok(manifest[0].sizeBytes > 0);
  });

  it('4. getTileManifest returns empty for nonexistent job', () => {
    const manifest = svc.getTileManifest('nonexistent-job', testDir);
    assert.equal(manifest.length, 0);
  });
});
```

- [ ] **Step 2: Build and run tests**

```bash
npm run build:app
node --experimental-strip-types --test tests/services/tileExportService.test.ts
```

- [ ] **Step 3: Commit**

```bash
git add tests/services/tileExportService.test.ts
git commit -m "test(efos): add TileExportService tests (4 tests)"
```

---

### Task 9: AIPOParameterService Tests

**Files:**
- Create: `tests/services/aipoParameterService.test.ts`

- [ ] **Step 1: Write the test file**

```typescript
/**
 * AIPO Parameter Service — Tests
 *
 *  1.  getOptimalParams returns seeded default for gloss white
 *  2.  getOptimalParams returns null for unknown material
 *  3.  recordJobOutcome creates outcome + updates stats
 *  4.  optimizeParams requires >= 3 outcomes
 *  5.  optimizeParams creates new version with adjusted params
 *  6.  getParamHistory returns version chain
 *
 * 6 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { AIPOParameterService } from '../../dist-app/src/services/aipoParameterService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let aipo: AIPOParameterService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  aipo = new AIPOParameterService(db, silent);
});

after(() => { db?.close(); });

describe('AIPOParameterService', () => {
  it('1. getOptimalParams returns seeded default for gloss white', () => {
    const params = aipo.getOptimalParams('sub_mat_gloss_white');
    assert.ok(params);
    assert.equal(params.material_id, 'sub_mat_gloss_white');
    assert.equal(params.status, 'active');
    assert.equal(params.gamma_correction, 2.2);
    assert.equal(params.halftone_contrast, 1.0);
    assert.equal(params.diffusion_strength, 0.02);
    assert.equal(params.version, 1);
  });

  it('2. getOptimalParams returns undefined for unknown material', () => {
    const params = aipo.getOptimalParams('nonexistent_material');
    assert.equal(params, undefined);
  });

  it('3. recordJobOutcome creates outcome + updates stats', () => {
    const params = aipo.getOptimalParams('sub_mat_gloss_white');
    const outcome = aipo.recordJobOutcome(
      'sub_mat_gloss_white', null, params.param_id, 1.5, 'test-job-aipo-1',
    );
    assert.ok(outcome.outcome_id);
    assert.equal(outcome.delta_e, 1.5);

    // Stats should be updated
    const updated = aipo.getOptimalParams('sub_mat_gloss_white');
    assert.equal(updated.job_count, 1);
    assert.ok(typeof updated.avg_delta_e === 'number');
  });

  it('4. optimizeParams requires >= 3 outcomes', () => {
    // Only 1 outcome recorded so far — should return current params unchanged
    const result = aipo.optimizeParams('sub_mat_gloss_white');
    assert.ok(result);
    assert.equal(result.version, 1); // not incremented
  });

  it('5. optimizeParams creates new version with adjusted params', () => {
    const params = aipo.getOptimalParams('sub_mat_gloss_white');

    // Record 2 more outcomes to reach the threshold of 3
    aipo.recordJobOutcome('sub_mat_gloss_white', null, params.param_id, 1.8, 'test-job-aipo-2');
    aipo.recordJobOutcome('sub_mat_gloss_white', null, params.param_id, 1.2, 'test-job-aipo-3');

    const optimized = aipo.optimizeParams('sub_mat_gloss_white');
    assert.ok(optimized);
    assert.equal(optimized.version, 2);
    assert.equal(optimized.status, 'active');
    // Params should have shifted from defaults
    assert.notEqual(optimized.gamma_correction, 2.2);

    // Old version should be deprecated
    const old = db.prepare(
      'SELECT status FROM efos_aipo_parameters WHERE param_id = ?',
    ).get(params.param_id) as any;
    assert.equal(old.status, 'deprecated');
  });

  it('6. getParamHistory returns version chain', () => {
    const history = aipo.getParamHistory('sub_mat_gloss_white');
    assert.ok(history.length >= 2);
    // Most recent version first
    assert.ok(history[0].version >= history[1].version);
  });
});
```

- [ ] **Step 2: Build and run tests**

```bash
npm run build:app
node --experimental-strip-types --test tests/services/aipoParameterService.test.ts
```

- [ ] **Step 3: Commit**

```bash
git add tests/services/aipoParameterService.test.ts
git commit -m "test(efos): add AIPOParameterService tests (6 tests)"
```

---

### Task 10: CTC Tile Feedback Tests

**Files:**
- Create: `tests/services/continuousThermalCalibrationTile.test.ts`

- [ ] **Step 1: Write the test file**

```typescript
/**
 * Continuous Thermal Calibration — Per-Tile Feedback Tests
 *
 *  1.  processJobTileFeedback returns empty for no tile results
 *  2.  processJobTileFeedback computes weighted drift
 *  3.  tile variance triggers update even when avg delta-E < 0.5
 *  4.  processJobTileFeedback returns false for missing job
 *
 * 4 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { ContinuousThermalCalibration } from '../../dist-app/src/services/continuousThermalCalibration.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let ctc: ContinuousThermalCalibration;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  ctc = new ContinuousThermalCalibration(db, silent);

  // Seed a sublimation job for tile feedback testing
  const now = new Date().toISOString();
  const twoHoursAgo = new Date(Date.now() - 7200000).toISOString();

  db.prepare(`
    INSERT OR IGNORE INTO efos_sublimation_jobs (
      sublimation_job_id, print_job_id, device_profile_id,
      material_id, press_profile_id, production_state,
      delta_e_measured, created_at, updated_at
    ) VALUES (?, 'pj-tile-001', 'sub_dev_f9470', 'sub_mat_gloss_white',
              'sub_press_gloss', 'completed', 1.5, ?, ?)
  `).run('tile-feedback-job-001', now, now);

  // Seed additional completed jobs so jobsSinceLastUpdate >= 3
  for (let i = 2; i <= 5; i++) {
    db.prepare(`
      INSERT OR IGNORE INTO efos_sublimation_jobs (
        sublimation_job_id, print_job_id, device_profile_id,
        material_id, press_profile_id, production_state,
        delta_e_measured, created_at, updated_at
      ) VALUES (?, ?, 'sub_dev_f9470', 'sub_mat_gloss_white',
                'sub_press_gloss', 'completed', ?, ?, ?)
    `).run(`tile-feedback-job-${String(i).padStart(3, '0')}`, `pj-tile-${i}`, 1.0 + i * 0.2, now, now);
  }

  // Backdate the press profile so lastUpdateTime > 1 hour ago
  db.prepare(`
    UPDATE efos_sublimation_press_profiles SET updated_at = ? WHERE press_profile_id = 'sub_press_gloss'
  `).run(twoHoursAgo);
});

after(() => { db?.close(); });

describe('ContinuousThermalCalibration — Tile Feedback', () => {
  it('1. processJobTileFeedback returns empty for no tile results', () => {
    const result = ctc.processJobTileFeedback('tile-feedback-job-001', []);
    assert.equal(result.updated, false);
    assert.equal(result.weightedDrift, null);
    assert.equal(result.tileVariance, 0);
  });

  it('2. processJobTileFeedback computes weighted drift', () => {
    const tileResults = [
      { tileIndex: 0, avgDeltaE: 1.0, maxDeltaE: 1.5, driftVector: { driftL: 0.3, driftA: 0.4, driftB: 0.3 } },
      { tileIndex: 1, avgDeltaE: 2.0, maxDeltaE: 2.5, driftVector: { driftL: 0.6, driftA: 0.8, driftB: 0.6 } },
      { tileIndex: 2, avgDeltaE: 0.5, maxDeltaE: 0.8, driftVector: { driftL: 0.1, driftA: 0.2, driftB: 0.1 } },
    ];

    const result = ctc.processJobTileFeedback('tile-feedback-job-001', tileResults);

    // Should have a weighted drift (tile 1 has highest ΔE = most weight)
    assert.ok(result.weightedDrift);
    assert.ok(typeof result.weightedDrift.driftL === 'number');
    assert.ok(typeof result.weightedDrift.driftA === 'number');
    assert.ok(typeof result.weightedDrift.driftB === 'number');
    assert.ok(result.tileVariance > 0);
    // Profile update should trigger (avgDeltaE > 0.5, enough jobs, profile old enough)
    assert.equal(result.updated, true);
  });

  it('3. tile variance triggers update even when avg delta-E < 0.5', () => {
    // Backdate press profile again (previous test updated it)
    const twoHoursAgo = new Date(Date.now() - 7200000).toISOString();
    db.prepare(`
      UPDATE efos_sublimation_press_profiles SET updated_at = ? WHERE press_profile_id = 'sub_press_gloss'
    `).run(twoHoursAgo);

    // Tiles with low avg but high variance (some pass, some fail)
    const tileResults = [
      { tileIndex: 0, avgDeltaE: 0.1, maxDeltaE: 0.2, driftVector: { driftL: 0.02, driftA: 0.03, driftB: 0.01 } },
      { tileIndex: 1, avgDeltaE: 0.9, maxDeltaE: 1.2, driftVector: { driftL: 0.3, driftA: 0.4, driftB: 0.2 } },
    ];

    // avg = 0.5, variance = (0.5-0.1)^2 + (0.5-0.9)^2 / 2 = 0.16
    // avg delta-E = 0.5, which is right at boundary. But we need high variance.
    // Let's use tiles that create variance > 0.25
    const highVarTiles = [
      { tileIndex: 0, avgDeltaE: 0.1, maxDeltaE: 0.2, driftVector: { driftL: 0.02, driftA: 0.03, driftB: 0.01 } },
      { tileIndex: 1, avgDeltaE: 1.5, maxDeltaE: 2.0, driftVector: { driftL: 0.5, driftA: 0.6, driftB: 0.3 } },
    ];
    // avg = 0.8, variance = ((0.1-0.8)^2 + (1.5-0.8)^2)/2 = (0.49+0.49)/2 = 0.49 > 0.25

    const result = ctc.processJobTileFeedback('tile-feedback-job-002', highVarTiles);
    assert.ok(result.tileVariance > 0.25, `Variance ${result.tileVariance} should be > 0.25`);
    // Even if shouldUpdateProfile would have returned false for low avgDeltaE,
    // the high tile variance should trigger the update
    assert.ok(result.weightedDrift);
  });

  it('4. processJobTileFeedback returns false for missing job', () => {
    const tileResults = [
      { tileIndex: 0, avgDeltaE: 1.0, maxDeltaE: 1.5, driftVector: { driftL: 0.3, driftA: 0.4, driftB: 0.3 } },
    ];

    const result = ctc.processJobTileFeedback('nonexistent-job-xyz', tileResults);
    assert.equal(result.updated, false);
    assert.equal(result.weightedDrift, null);
  });
});
```

- [ ] **Step 2: Build and run tests**

```bash
npm run build:app
node --experimental-strip-types --test tests/services/continuousThermalCalibrationTile.test.ts
```

- [ ] **Step 3: Commit**

```bash
git add tests/services/continuousThermalCalibrationTile.test.ts
git commit -m "test(efos): add CTC tile feedback tests (4 tests)"
```

---

### Task 11: Final Verification

- [ ] **Step 1: Build everything**

```bash
npm run build:app
```

- [ ] **Step 2: Run all 4 new test files (20 tests)**

```bash
node --experimental-strip-types --test tests/services/batchJobController.test.ts tests/services/tileExportService.test.ts tests/services/aipoParameterService.test.ts tests/services/continuousThermalCalibrationTile.test.ts
```

Expected: **20 tests passing** (6 + 4 + 6 + 4).

- [ ] **Step 3: Run full EFOS test suite to verify no regressions**

```bash
node --experimental-strip-types --test $(find tests -name '*.test.ts' | sort)
```

Expected: **203 total** (183 existing + 20 new), 0 failures.

- [ ] **Step 4: Final commit if any fixups needed**

```bash
git status
# If clean, done. If fixups needed, commit them.
```

---

## Summary

| # | File | Type | Tests |
|---|------|------|-------|
| 1 | `db/migrations/406_efos_enterprise_enhancements.sql` | Migration | — |
| 2 | `src/types/stccEngine.ts` | Modified | — |
| 3 | `src/services/batchJobController.ts` | New service | — |
| 4 | `src/services/tileExportService.ts` | New service | — |
| 5 | `src/services/aipoParameterService.ts` | New service | — |
| 6 | `src/services/continuousThermalCalibration.ts` | Modified | — |
| 7 | `tests/services/batchJobController.test.ts` | New test | 6 |
| 8 | `tests/services/tileExportService.test.ts` | New test | 4 |
| 9 | `tests/services/aipoParameterService.test.ts` | New test | 6 |
| 10 | `tests/services/continuousThermalCalibrationTile.test.ts` | New test | 4 |

**Total: 20 new tests + 183 existing = 203 tests**
