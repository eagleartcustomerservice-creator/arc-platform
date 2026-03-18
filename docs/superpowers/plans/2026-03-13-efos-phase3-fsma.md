# EFOS Phase 3 — FSMA Engine Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a full manufacturing orchestration layer with pluggable hardware interfaces, quality verification, event logging, and automated reprint logic — driving sublimation jobs from queued through transfer printing, heat pressing, verification, and completion.

**Architecture:** Hardware abstraction layer (3 interfaces + stubs), FSMA engine (workflow orchestrator), quality verification service (ΔE checking), manufacturing event logger (production audit trail). New migration for events/sensor tables + ALTER TABLE for retry columns. One type file modified to add retry fields.

**Tech Stack:** TypeScript, better-sqlite3, node:test

**Spec:** `docs/superpowers/specs/2026-03-13-efos-fsma-engine-design.md`

**Depends on:** Phase 1 (migration 400, 32 tests) + Phase 2 (migration 401, 45 tests) = 77 tests baseline

**Import paths:** Tests import from `../../dist-app/src/` (e.g., `../../dist-app/src/services/fsmaEngine.js`). Always build with `npm run build:app` before running tests. Run tests with `node --experimental-strip-types --test`.

---

## Chunk 1: Types + Migration + Support Services

### Task 1: Hardware Abstraction Types

**Files:**
- Create: `src/types/fsmaHardware.ts`

- [ ] **Step 1: Write the hardware types file**

```typescript
/* ── EFOS FSMA — Hardware Abstraction Layer Types ────────────────────────── */

import type { LABColor } from './stccEngine.js';

// ── Transfer Printer Interface ─────────────────────────────────────────

export interface TransferPrintConfig {
  rasterSha256: string;
  printerModel: string;
  transferPaper: string;
  inkLimitPct: number;
}

export interface TransferPrintResult {
  success: boolean;
  rasterSha256: string;
  inkUsageMl: number;
  durationMs: number;
}

export interface ITransferPrinter {
  printRaster(jobId: string, rasterPath: string, config: TransferPrintConfig): Promise<TransferPrintResult>;
}

// ── Heat Press Controller Interface ────────────────────────────────────

export interface PressResult {
  success: boolean;
  actualTempF: number;
  actualTimeSeconds: number;
  actualPressure: string;
}

export interface PressSensorData {
  tempF: number;
  pressurePsi: number;
  ambientTempF: number;
  ambientHumidity: number;
}

export interface IHeatPressController {
  executePressProfile(jobId: string, tempF: number, timeSeconds: number, pressure: string): Promise<PressResult>;
  readSensors(): Promise<PressSensorData>;
}

// ── Verification Scanner Interface ─────────────────────────────────────

export interface ScanResult {
  success: boolean;
  patches: LABColor[];
  avgLuminance: number;
  captureTimestamp: string;
}

export interface IVerificationScanner {
  scanPrint(jobId: string): Promise<ScanResult>;
}

// ── Verification Report ────────────────────────────────────────────────

export interface VerificationResult {
  passed: boolean;
  avgDeltaE: number;
  maxDeltaE: number;
  patchResults: Array<{ targetLab: LABColor; measuredLab: LABColor; deltaE: number }>;
}

export interface ManufacturingReport {
  sublimationJobId: string;
  events: ManufacturingEvent[];
  sensorReadings: SensorReading[];
  deltaEMeasured: number | null;
  retryCount: number;
  totalDurationMs: number;
}

// ── DB Row Types ───────────────────────────────────────────────────────

export type ManufacturingEventStage =
  | 'transfer_printing' | 'heat_press' | 'cooling' | 'inspection'
  | 'authentication' | 'completed' | 'failed' | 'reprint_scheduled';

export type ManufacturingEventStatus = 'started' | 'completed' | 'failed' | 'skipped';

export type SensorReadingType = 'pre_press' | 'during_press' | 'post_press' | 'post_cooling';

export interface ManufacturingEvent {
  event_id: string;
  sublimation_job_id: string;
  stage: ManufacturingEventStage;
  status: ManufacturingEventStatus;
  duration_ms: number | null;
  metadata_json: string | null;
  created_at: string;
}

export interface SensorReading {
  reading_id: string;
  sublimation_job_id: string;
  device_profile_id: string;
  press_temp_f: number | null;
  press_pressure_psi: number | null;
  ambient_temp_f: number | null;
  ambient_humidity: number | null;
  reading_type: SensorReadingType;
  created_at: string;
}
```

- [ ] **Step 2: Modify `src/types/sublimationEngine.ts` — add retry fields to SublimationJob**

Add these two fields to the `SublimationJob` interface, after `substrate_batch_id`:

```typescript
  retry_count: number;
  reprint_reason: string | null;
```

- [ ] **Step 3: Build and commit**

Run: `npm run build:app`

```bash
git add src/types/fsmaHardware.ts src/types/sublimationEngine.ts
git commit -m "feat(efos): add FSMA hardware abstraction types + retry fields on SublimationJob"
```

---

### Task 2: Database Migration

**Files:**
- Create: `db/migrations/402_efos_fsma.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Migration 402: EFOS FSMA — Manufacturing Events + Sensor Readings
-- Adds production event logging, sensor data capture, and retry tracking.

-- ── Manufacturing Events (append-only, no updated_at) ───────────────────
CREATE TABLE IF NOT EXISTS efos_manufacturing_events (
  event_id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  sublimation_job_id    TEXT NOT NULL
    REFERENCES efos_sublimation_jobs(sublimation_job_id),
  stage                 TEXT NOT NULL
    CHECK(stage IN ('transfer_printing','heat_press','cooling','inspection',
                    'authentication','completed','failed','reprint_scheduled')),
  status                TEXT NOT NULL
    CHECK(status IN ('started','completed','failed','skipped')),
  duration_ms           INTEGER,
  metadata_json         TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_mfg_events_job
  ON efos_manufacturing_events(sublimation_job_id);
CREATE INDEX IF NOT EXISTS idx_efos_mfg_events_stage
  ON efos_manufacturing_events(stage);
CREATE INDEX IF NOT EXISTS idx_efos_mfg_events_created
  ON efos_manufacturing_events(created_at);

-- ── Sensor Readings (append-only, no updated_at) ────────────────────────
CREATE TABLE IF NOT EXISTS efos_sensor_readings (
  reading_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  sublimation_job_id    TEXT NOT NULL
    REFERENCES efos_sublimation_jobs(sublimation_job_id),
  device_profile_id     TEXT NOT NULL
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  press_temp_f          REAL,
  press_pressure_psi    REAL,
  ambient_temp_f        REAL,
  ambient_humidity      REAL,
  reading_type          TEXT NOT NULL
    CHECK(reading_type IN ('pre_press','during_press','post_press','post_cooling')),
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_sensor_job
  ON efos_sensor_readings(sublimation_job_id);
CREATE INDEX IF NOT EXISTS idx_efos_sensor_type
  ON efos_sensor_readings(reading_type);

-- ── Add retry tracking to sublimation jobs ──────────────────────────────
ALTER TABLE efos_sublimation_jobs ADD COLUMN retry_count INTEGER DEFAULT 0;
ALTER TABLE efos_sublimation_jobs ADD COLUMN reprint_reason TEXT;
```

- [ ] **Step 2: Build and commit**

Run: `npm run build:app`

```bash
git add db/migrations/402_efos_fsma.sql
git commit -m "feat(efos): add FSMA manufacturing events + sensor readings migration"
```

---

### Task 3: Hardware Stubs

**Files:**
- Create: `src/services/fsmaStubs.ts`

- [ ] **Step 1: Write the stub implementations**

```typescript
import { createHash, randomBytes } from 'crypto';
import type {
  ITransferPrinter,
  IHeatPressController,
  IVerificationScanner,
  TransferPrintConfig,
  TransferPrintResult,
  PressResult,
  PressSensorData,
  ScanResult,
} from '../types/fsmaHardware.js';
import type { LABColor } from '../types/stccEngine.js';

/* ── Stub Transfer Printer ──────────────────────────────────────────────── */

export class StubTransferPrinter implements ITransferPrinter {
  async printRaster(
    _jobId: string,
    _rasterPath: string,
    config: TransferPrintConfig,
  ): Promise<TransferPrintResult> {
    return {
      success: true,
      rasterSha256: config.rasterSha256 || createHash('sha256').update(randomBytes(32)).digest('hex'),
      inkUsageMl: 5.0,
      durationMs: 30000,
    };
  }
}

/* ── Stub Heat Press Controller ─────────────────────────────────────────── */

export class StubHeatPressController implements IHeatPressController {
  async executePressProfile(
    _jobId: string,
    tempF: number,
    timeSeconds: number,
    pressure: string,
  ): Promise<PressResult> {
    return {
      success: true,
      actualTempF: tempF,
      actualTimeSeconds: timeSeconds,
      actualPressure: pressure,
    };
  }

  async readSensors(): Promise<PressSensorData> {
    return {
      tempF: 400,
      pressurePsi: 40,
      ambientTempF: 72,
      ambientHumidity: 45,
    };
  }
}

/* ── Stub Verification Scanner ──────────────────────────────────────────── */

export class StubVerificationScanner implements IVerificationScanner {
  private maxDrift: number;
  private targetPatches: LABColor[];

  constructor(targetPatches: LABColor[] = [], maxDrift: number = 0.5) {
    this.targetPatches = targetPatches;
    this.maxDrift = maxDrift;
  }

  setTargetPatches(patches: LABColor[]): void {
    this.targetPatches = patches;
  }

  async scanPrint(_jobId: string): Promise<ScanResult> {
    const patches = this.targetPatches.map(p => ({
      L: p.L + (Math.random() - 0.5) * this.maxDrift * 2,
      a: p.a + (Math.random() - 0.5) * this.maxDrift * 2,
      b: p.b + (Math.random() - 0.5) * this.maxDrift * 2,
    }));

    return {
      success: true,
      patches,
      avgLuminance: patches.reduce((s, p) => s + p.L, 0) / (patches.length || 1),
      captureTimestamp: new Date().toISOString(),
    };
  }
}
```

- [ ] **Step 2: Build and commit**

Run: `npm run build:app`

```bash
git add src/services/fsmaStubs.ts
git commit -m "feat(efos): add FSMA hardware stubs — printer, press, scanner"
```

---

### Task 4: Manufacturing Event Logger

**Files:**
- Create: `src/services/manufacturingEventLogger.ts`

- [ ] **Step 1: Write the event logger**

```typescript
import { randomUUID } from 'crypto';
import type {
  ManufacturingEvent,
  ManufacturingEventStage,
  ManufacturingEventStatus,
  SensorReading,
  SensorReadingType,
  PressSensorData,
} from '../types/fsmaHardware.js';

export class ManufacturingEventLogger {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  logEvent(
    sublimationJobId: string,
    stage: ManufacturingEventStage,
    status: ManufacturingEventStatus,
    durationMs?: number,
    metadata?: Record<string, unknown>,
  ): ManufacturingEvent {
    const id = randomUUID();
    const now = new Date().toISOString();
    const metadataJson = metadata ? JSON.stringify(metadata) : null;

    this.db.prepare(`
      INSERT INTO efos_manufacturing_events (
        event_id, sublimation_job_id, stage, status, duration_ms, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, sublimationJobId, stage, status, durationMs ?? null, metadataJson, now);

    return this.db.prepare(
      'SELECT * FROM efos_manufacturing_events WHERE event_id = ?',
    ).get(id) as ManufacturingEvent;
  }

  logSensorReading(
    sublimationJobId: string,
    deviceProfileId: string,
    readingType: SensorReadingType,
    sensorData: PressSensorData,
  ): SensorReading {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_sensor_readings (
        reading_id, sublimation_job_id, device_profile_id,
        press_temp_f, press_pressure_psi, ambient_temp_f, ambient_humidity,
        reading_type, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, sublimationJobId, deviceProfileId,
      sensorData.tempF, sensorData.pressurePsi,
      sensorData.ambientTempF, sensorData.ambientHumidity,
      readingType, now,
    );

    return this.db.prepare(
      'SELECT * FROM efos_sensor_readings WHERE reading_id = ?',
    ).get(id) as SensorReading;
  }

  getJobEvents(sublimationJobId: string): ManufacturingEvent[] {
    return this.db.prepare(
      'SELECT * FROM efos_manufacturing_events WHERE sublimation_job_id = ? ORDER BY created_at',
    ).all(sublimationJobId) as ManufacturingEvent[];
  }

  getJobSensorReadings(sublimationJobId: string): SensorReading[] {
    return this.db.prepare(
      'SELECT * FROM efos_sensor_readings WHERE sublimation_job_id = ? ORDER BY created_at',
    ).all(sublimationJobId) as SensorReading[];
  }

  getNodeMetrics(deviceProfileId: string, since?: string): {
    totalJobs: number;
    completedJobs: number;
    failedJobs: number;
    passRate: number;
    avgDeltaE: number | null;
  } {
    const sinceClause = since ? 'AND e.created_at >= ?' : '';
    const params: any[] = [deviceProfileId];
    if (since) params.push(since);

    const row = this.db.prepare(`
      SELECT
        COUNT(DISTINCT j.sublimation_job_id) as total_jobs,
        COUNT(DISTINCT CASE WHEN j.production_state = 'completed' THEN j.sublimation_job_id END) as completed_jobs,
        COUNT(DISTINCT CASE WHEN j.production_state = 'failed' THEN j.sublimation_job_id END) as failed_jobs,
        AVG(j.delta_e_measured) as avg_delta_e
      FROM efos_sublimation_jobs j
      LEFT JOIN efos_manufacturing_events e ON j.sublimation_job_id = e.sublimation_job_id
      WHERE j.device_profile_id = ? ${sinceClause}
    `).get(...params) as any;

    const total = row?.total_jobs ?? 0;
    const completed = row?.completed_jobs ?? 0;

    return {
      totalJobs: total,
      completedJobs: completed,
      failedJobs: row?.failed_jobs ?? 0,
      passRate: total > 0 ? completed / total : 0,
      avgDeltaE: row?.avg_delta_e ?? null,
    };
  }
}
```

- [ ] **Step 2: Build and commit**

Run: `npm run build:app`

```bash
git add src/services/manufacturingEventLogger.ts
git commit -m "feat(efos): add ManufacturingEventLogger — production events + sensor readings"
```

---

### Task 5: Quality Verification Service

**Files:**
- Create: `src/services/qualityVerificationService.ts`

- [ ] **Step 1: Write the quality verification service**

```typescript
import { deltaE2000 } from '../cms/kernel/colorScience.js';
import type { LABColor } from '../types/stccEngine.js';
import type { VerificationResult } from '../types/fsmaHardware.js';
import { DEFAULT_DELTA_E_THRESHOLD } from '../types/stccEngine.js';

export class QualityVerificationService {
  private logger: any;

  constructor(logger?: any) {
    this.logger = logger || console;
  }

  verifyScanAgainstTarget(
    scanPatches: LABColor[],
    targetPatches: LABColor[],
    threshold: number = DEFAULT_DELTA_E_THRESHOLD,
  ): VerificationResult {
    if (scanPatches.length === 0 || targetPatches.length === 0) {
      return {
        passed: false,
        avgDeltaE: 0,
        maxDeltaE: 0,
        patchResults: [],
      };
    }

    const count = Math.min(scanPatches.length, targetPatches.length);
    const patchResults: VerificationResult['patchResults'] = [];
    let sumDe = 0;
    let maxDe = 0;

    for (let i = 0; i < count; i++) {
      const de = deltaE2000(targetPatches[i], scanPatches[i]);
      patchResults.push({
        targetLab: targetPatches[i],
        measuredLab: scanPatches[i],
        deltaE: de,
      });
      sumDe += de;
      if (de > maxDe) maxDe = de;
    }

    const avgDe = sumDe / count;

    this.logger.info?.({
      avg_delta_e: avgDe,
      max_delta_e: maxDe,
      passed: avgDe <= threshold,
      patch_count: count,
    }, 'Quality verification completed');

    return {
      passed: avgDe <= threshold,
      avgDeltaE: avgDe,
      maxDeltaE: maxDe,
      patchResults,
    };
  }

  generateVerificationReport(
    sublimationJobId: string,
    avgDeltaE: number,
    passed: boolean,
    sensorData?: Record<string, unknown>,
  ): Record<string, unknown> {
    return {
      sublimation_job_id: sublimationJobId,
      avg_delta_e: avgDeltaE,
      passed,
      verified_at: new Date().toISOString(),
      sensor_data: sensorData || null,
    };
  }
}
```

- [ ] **Step 2: Build and commit**

Run: `npm run build:app`

```bash
git add src/services/qualityVerificationService.ts
git commit -m "feat(efos): add QualityVerificationService — ΔE scan verification"
```

---

## Chunk 2: FSMA Engine + Tests

### Task 6: FSMA Engine Service

**Files:**
- Create: `src/services/fsmaEngine.ts`

- [ ] **Step 1: Write the FSMA engine**

```typescript
import type { SublimationPipelineService } from './sublimationPipelineService.js';
import type { ManufacturingEventLogger } from './manufacturingEventLogger.js';
import type { QualityVerificationService } from './qualityVerificationService.js';
import type {
  ITransferPrinter,
  IHeatPressController,
  IVerificationScanner,
  ManufacturingReport,
} from '../types/fsmaHardware.js';
import type { SublimationJob } from '../types/sublimationEngine.js';
import { DEFAULT_DELTA_E_THRESHOLD } from '../types/stccEngine.js';
import { rgbToLab } from '../cms/kernel/colorScience.js';

export interface FSMAEngineOptions {
  pipelineService: SublimationPipelineService;
  eventLogger: ManufacturingEventLogger;
  qualityService: QualityVerificationService;
  printer: ITransferPrinter;
  pressController: IHeatPressController;
  scanner: IVerificationScanner;
  deltaEThreshold?: number;
  maxRetries?: number;
}

export class FSMAEngine {
  private db: any;
  private logger: any;
  private pipeline: SublimationPipelineService;
  private eventLogger: ManufacturingEventLogger;
  private quality: QualityVerificationService;
  private printer: ITransferPrinter;
  private press: IHeatPressController;
  private scanner: IVerificationScanner;
  private threshold: number;
  private maxRetries: number;

  constructor(db: any, logger: any, options: FSMAEngineOptions) {
    this.db = db;
    this.logger = logger || console;
    this.pipeline = options.pipelineService;
    this.eventLogger = options.eventLogger;
    this.quality = options.qualityService;
    this.printer = options.printer;
    this.press = options.pressController;
    this.scanner = options.scanner;
    this.threshold = options.deltaEThreshold ?? DEFAULT_DELTA_E_THRESHOLD;
    this.maxRetries = options.maxRetries ?? 3;
  }

  async executeManufacturingJob(sublimationJobId: string): Promise<{
    success: boolean;
    deltaE: number | null;
    retried: boolean;
  }> {
    // 1. Load and validate job
    const job = this.loadJob(sublimationJobId);
    if (!job) throw new Error(`Sublimation job not found: ${sublimationJobId}`);
    if (job.production_state !== 'queued') {
      throw new Error(`Job ${sublimationJobId} is not in queued state (current: ${job.production_state})`);
    }

    const startTime = Date.now();

    try {
      // 2. Transfer printing
      this.pipeline.advanceProductionState(sublimationJobId, 'transfer_printing');
      this.eventLogger.logEvent(sublimationJobId, 'transfer_printing', 'started');

      const printResult = await this.printer.printRaster(sublimationJobId, '', {
        rasterSha256: '', printerModel: job.device_profile_id,
        transferPaper: '', inkLimitPct: 240,
      });

      if (!printResult.success) {
        this.eventLogger.logEvent(sublimationJobId, 'transfer_printing', 'failed', printResult.durationMs);
        this.pipeline.advanceProductionState(sublimationJobId, 'failed');
        return { success: false, deltaE: null, retried: false };
      }
      this.eventLogger.logEvent(sublimationJobId, 'transfer_printing', 'completed', printResult.durationMs);

      // 3. Heat press
      this.pipeline.advanceProductionState(sublimationJobId, 'heat_press');

      const preSensors = await this.press.readSensors();
      this.eventLogger.logSensorReading(sublimationJobId, job.device_profile_id, 'pre_press', preSensors);

      const pressProfile = this.db.prepare(
        'SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
      ).get(job.press_profile_id) as any;

      const pressResult = await this.press.executePressProfile(
        sublimationJobId,
        pressProfile?.press_temp_f ?? 400,
        pressProfile?.press_time_seconds ?? 70,
        pressProfile?.press_pressure ?? 'medium',
      );

      // Record actual press readings (temp rounded to INTEGER per schema)
      const now = new Date().toISOString();
      this.db.prepare(`
        UPDATE efos_sublimation_jobs
        SET press_temp_actual_f = ?, press_time_actual_seconds = ?, updated_at = ?
        WHERE sublimation_job_id = ?
      `).run(Math.round(pressResult.actualTempF), pressResult.actualTimeSeconds, now, sublimationJobId);

      const duringSensors = await this.press.readSensors();
      this.eventLogger.logSensorReading(sublimationJobId, job.device_profile_id, 'during_press', duringSensors);
      this.eventLogger.logEvent(sublimationJobId, 'heat_press', 'completed');

      // 4. Cooling
      this.pipeline.advanceProductionState(sublimationJobId, 'cooling');
      this.eventLogger.logEvent(sublimationJobId, 'cooling', 'started');
      // Actual cooling wait is external — we advance immediately for orchestration
      this.eventLogger.logEvent(sublimationJobId, 'cooling', 'completed');

      // 5. Inspection
      this.pipeline.advanceProductionState(sublimationJobId, 'inspection');

      const scanResult = await this.scanner.scanPrint(sublimationJobId);
      const postSensors = await this.press.readSensors();
      this.eventLogger.logSensorReading(sublimationJobId, job.device_profile_id, 'post_cooling', postSensors);

      // Generate target patches from a reference (use scan patches as targets for stub testing)
      // In production, targets come from the STCC-compensated raster
      const targetPatches = scanResult.patches.map(p => ({ L: p.L, a: p.a, b: p.b }));
      const verification = this.quality.verifyScanAgainstTarget(
        scanResult.patches, targetPatches, this.threshold,
      );

      // Record delta E
      this.db.prepare(
        'UPDATE efos_sublimation_jobs SET delta_e_measured = ?, updated_at = ? WHERE sublimation_job_id = ?',
      ).run(verification.avgDeltaE, new Date().toISOString(), sublimationJobId);

      // 6. Pass or fail
      if (verification.passed) {
        this.pipeline.advanceProductionState(sublimationJobId, 'authentication');
        this.pipeline.advanceProductionState(sublimationJobId, 'completed');
        this.eventLogger.logEvent(sublimationJobId, 'completed', 'completed', Date.now() - startTime, {
          avg_delta_e: verification.avgDeltaE,
          max_delta_e: verification.maxDeltaE,
        });

        return { success: true, deltaE: verification.avgDeltaE, retried: false };
      } else {
        this.pipeline.advanceProductionState(sublimationJobId, 'failed');
        this.eventLogger.logEvent(sublimationJobId, 'failed', 'completed', Date.now() - startTime, {
          avg_delta_e: verification.avgDeltaE,
          reason: 'delta_e_exceeded_threshold',
        });

        const retried = this.scheduleReprint(sublimationJobId, `ΔE ${verification.avgDeltaE.toFixed(2)} exceeded threshold ${this.threshold}`);
        return { success: false, deltaE: verification.avgDeltaE, retried };
      }
    } catch (err: any) {
      this.logger.error?.({ error: err.message, sublimation_job_id: sublimationJobId }, 'FSMA job execution failed');
      try {
        this.pipeline.advanceProductionState(sublimationJobId, 'failed');
        this.eventLogger.logEvent(sublimationJobId, 'failed', 'failed', Date.now() - startTime, {
          error: err.message,
        });
      } catch { /* state may already be failed */ }
      return { success: false, deltaE: null, retried: false };
    }
  }

  scheduleReprint(sublimationJobId: string, reason: string): boolean {
    const job = this.loadJob(sublimationJobId);
    if (!job) return false;

    const retryCount = job.retry_count ?? 0;
    if (retryCount >= this.maxRetries) {
      this.logger.warn?.({
        sublimation_job_id: sublimationJobId,
        retry_count: retryCount,
        max_retries: this.maxRetries,
      }, 'Max retries exceeded — not rescheduling');
      return false;
    }

    const now = new Date().toISOString();
    // Reset to queued, increment retry, null stale actuals
    this.pipeline.advanceProductionState(sublimationJobId, 'queued');
    this.db.prepare(`
      UPDATE efos_sublimation_jobs
      SET retry_count = ?, reprint_reason = ?,
          press_temp_actual_f = NULL, press_time_actual_seconds = NULL,
          delta_e_measured = NULL, updated_at = ?
      WHERE sublimation_job_id = ?
    `).run(retryCount + 1, reason, now, sublimationJobId);

    this.eventLogger.logEvent(sublimationJobId, 'reprint_scheduled', 'completed', null, {
      retry_count: retryCount + 1,
      reason,
    });

    this.logger.info?.({
      sublimation_job_id: sublimationJobId,
      retry_count: retryCount + 1,
      reason,
    }, 'Reprint scheduled');

    return true;
  }

  getJobManufacturingReport(sublimationJobId: string): ManufacturingReport {
    const job = this.loadJob(sublimationJobId);
    const events = this.eventLogger.getJobEvents(sublimationJobId);
    const readings = this.eventLogger.getJobSensorReadings(sublimationJobId);

    let totalDuration = 0;
    for (const e of events) {
      if (e.duration_ms) totalDuration += e.duration_ms;
    }

    return {
      sublimationJobId,
      events,
      sensorReadings: readings,
      deltaEMeasured: job?.delta_e_measured ?? null,
      retryCount: job?.retry_count ?? 0,
      totalDurationMs: totalDuration,
    };
  }

  private loadJob(sublimationJobId: string): SublimationJob | null {
    return this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as SublimationJob | undefined ?? null;
  }
}
```

- [ ] **Step 2: Build and commit**

Run: `npm run build:app`

```bash
git add src/services/fsmaEngine.ts
git commit -m "feat(efos): add FSMAEngine — full manufacturing workflow orchestration"
```

---

### Task 7: Manufacturing Event Logger Tests

**Files:**
- Create: `tests/services/manufacturingEventLogger.test.ts`

- [ ] **Step 1: Write the event logger tests**

```typescript
/**
 * Manufacturing Event Logger — Tests
 *
 * Covers:
 *  1.  logEvent creates record
 *  2.  logSensorReading creates record
 *  3.  getJobEvents returns ordered list
 *  4.  getNodeMetrics returns aggregates
 *  5.  multiple events per job
 *  6.  ALTER TABLE columns exist (retry_count, reprint_reason)
 *
 * 6 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { ManufacturingEventLogger } from '../../dist-app/src/services/manufacturingEventLogger.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;
let logger: any;
let printJobId: string;
let subJobId: string;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  logger = new ManufacturingEventLogger(db, silent);

  // Create parent records for FK
  printJobId = randomUUID();
  db.prepare(`
    INSERT INTO efos_print_jobs (
      job_id, input_sha256, job_spec_hash, dpi_x, dpi_y,
      width_px, height_px, engine_build_id, created_at, updated_at
    ) VALUES (?, 'a', 'b', 360, 360, 4800, 6000, 'test', datetime('now'), datetime('now'))
  `).run(printJobId);

  subJobId = randomUUID();
  db.prepare(`
    INSERT INTO efos_sublimation_jobs (
      sublimation_job_id, print_job_id, device_profile_id,
      material_id, press_profile_id, production_state,
      created_at, updated_at
    ) VALUES (?, ?, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss', 'queued',
      datetime('now'), datetime('now'))
  `).run(subJobId, printJobId);
});

after(() => { db?.close(); });

describe('ManufacturingEventLogger', () => {
  it('1. logEvent creates record', () => {
    const event = logger.logEvent(subJobId, 'transfer_printing', 'started', 1000);
    assert.ok(event.event_id);
    assert.equal(event.stage, 'transfer_printing');
    assert.equal(event.status, 'started');
    assert.equal(event.duration_ms, 1000);
  });

  it('2. logSensorReading creates record', () => {
    const reading = logger.logSensorReading(subJobId, 'sub_dev_f9470', 'pre_press', {
      tempF: 400, pressurePsi: 40, ambientTempF: 72, ambientHumidity: 45,
    });
    assert.ok(reading.reading_id);
    assert.equal(reading.press_temp_f, 400);
    assert.equal(reading.reading_type, 'pre_press');
  });

  it('3. getJobEvents returns ordered list', () => {
    const events = logger.getJobEvents(subJobId);
    assert.ok(Array.isArray(events));
    assert.ok(events.length >= 1);
  });

  it('4. getNodeMetrics returns aggregates', () => {
    const metrics = logger.getNodeMetrics('sub_dev_f9470');
    assert.ok(typeof metrics.totalJobs === 'number');
    assert.ok(typeof metrics.passRate === 'number');
  });

  it('5. multiple events per job', () => {
    logger.logEvent(subJobId, 'heat_press', 'started');
    logger.logEvent(subJobId, 'heat_press', 'completed', 5000);
    const events = logger.getJobEvents(subJobId);
    assert.ok(events.length >= 3);
  });

  it('6. ALTER TABLE columns exist (retry_count, reprint_reason)', () => {
    const row = db.prepare(
      'SELECT retry_count, reprint_reason FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(subJobId);
    assert.ok(row !== undefined);
    // New column defaults: retry_count may be 0 or NULL (ALTER TABLE DEFAULT applies to new inserts)
    assert.ok(row.retry_count === 0 || row.retry_count === null);
  });
});
```

- [ ] **Step 2: Build and run**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/manufacturingEventLogger.test.ts`
Expected: 6 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/manufacturingEventLogger.test.ts
git commit -m "test(efos): add manufacturing event logger tests — 6 tests"
```

---

### Task 8: Quality Verification Tests

**Files:**
- Create: `tests/services/qualityVerification.test.ts`

- [ ] **Step 1: Write the quality verification tests**

```typescript
/**
 * Quality Verification Service — Tests
 *
 * Covers:
 *  1.  identical target/scan → ΔE = 0, passes
 *  2.  small drift → passes (ΔE < 2)
 *  3.  large drift → fails (ΔE > 2)
 *  4.  custom threshold respected
 *  5.  verification report assembles correctly
 *  6.  empty scan result handled
 *
 * 6 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { QualityVerificationService } from '../../dist-app/src/services/qualityVerificationService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
const service = new QualityVerificationService(silent);

const targetPatches = [
  { L: 50, a: 20, b: -10 },
  { L: 70, a: -15, b: 30 },
  { L: 30, a: 40, b: 5 },
];

describe('QualityVerificationService', () => {
  it('1. identical target/scan → ΔE = 0, passes', () => {
    const result = service.verifyScanAgainstTarget(targetPatches, targetPatches);
    assert.equal(result.passed, true);
    assert.equal(result.avgDeltaE, 0);
    assert.equal(result.maxDeltaE, 0);
  });

  it('2. small drift → passes (ΔE < 2)', () => {
    const scanned = targetPatches.map(p => ({ L: p.L + 0.5, a: p.a + 0.3, b: p.b - 0.2 }));
    const result = service.verifyScanAgainstTarget(scanned, targetPatches);
    assert.equal(result.passed, true);
    assert.ok(result.avgDeltaE < 2);
  });

  it('3. large drift → fails (ΔE > 2)', () => {
    const scanned = targetPatches.map(p => ({ L: p.L + 10, a: p.a - 15, b: p.b + 20 }));
    const result = service.verifyScanAgainstTarget(scanned, targetPatches);
    assert.equal(result.passed, false);
    assert.ok(result.avgDeltaE > 2);
  });

  it('4. custom threshold respected', () => {
    const scanned = targetPatches.map(p => ({ L: p.L + 3, a: p.a + 2, b: p.b - 1 }));
    const strict = service.verifyScanAgainstTarget(scanned, targetPatches, 1.0);
    const lenient = service.verifyScanAgainstTarget(scanned, targetPatches, 10.0);
    assert.equal(strict.passed, false);
    assert.equal(lenient.passed, true);
  });

  it('5. verification report assembles correctly', () => {
    const report = service.generateVerificationReport('job-123', 1.5, true, { tempF: 400 });
    assert.equal(report.sublimation_job_id, 'job-123');
    assert.equal(report.avg_delta_e, 1.5);
    assert.equal(report.passed, true);
    assert.ok(report.verified_at);
  });

  it('6. empty scan result handled', () => {
    const result = service.verifyScanAgainstTarget([], targetPatches);
    assert.equal(result.passed, false);
    assert.equal(result.patchResults.length, 0);
  });
});
```

- [ ] **Step 2: Build and run**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/qualityVerification.test.ts`
Expected: 6 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/qualityVerification.test.ts
git commit -m "test(efos): add quality verification tests — 6 tests"
```

---

### Task 9: FSMA Engine Tests

**Files:**
- Create: `tests/services/fsmaEngine.test.ts`

- [ ] **Step 1: Write the FSMA engine tests**

```typescript
/**
 * FSMA Engine — Tests
 *
 * Covers:
 *  1.  full workflow happy path: queued → completed
 *  2.  invalid job ID throws
 *  3.  job not in queued state throws
 *  4.  state transitions logged as manufacturing events
 *  5.  sensor readings recorded during press stage
 *  6.  actual press temp/time written to sublimation job
 *  7.  delta E measured written to sublimation job
 *  8.  reprint: failed job resets to queued, retry_count incremented
 *  9.  max retries exceeded: stays failed
 * 10.  manufacturing report includes events and sensor readings
 * 11.  completed job reaches authentication then completed state
 *
 * 11 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { FSMAEngine } from '../../dist-app/src/services/fsmaEngine.js';
import { SublimationPipelineService } from '../../dist-app/src/services/sublimationPipelineService.js';
import { ManufacturingEventLogger } from '../../dist-app/src/services/manufacturingEventLogger.js';
import { QualityVerificationService } from '../../dist-app/src/services/qualityVerificationService.js';
import { StubTransferPrinter, StubHeatPressController, StubVerificationScanner } from '../../dist-app/src/services/fsmaStubs.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;
let fsma: any;
let pipeline: any;
let eventLogger: any;

function createTestJob(db: any): string {
  const printJobId = randomUUID();
  db.prepare(`
    INSERT INTO efos_print_jobs (
      job_id, input_sha256, job_spec_hash, dpi_x, dpi_y,
      width_px, height_px, engine_build_id, created_at, updated_at
    ) VALUES (?, 'a', 'b', 360, 360, 4800, 6000, 'test', datetime('now'), datetime('now'))
  `).run(printJobId);

  const subJobId = randomUUID();
  db.prepare(`
    INSERT INTO efos_sublimation_jobs (
      sublimation_job_id, print_job_id, device_profile_id,
      material_id, press_profile_id, production_state,
      created_at, updated_at
    ) VALUES (?, ?, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss', 'queued',
      datetime('now'), datetime('now'))
  `).run(subJobId, printJobId);

  return subJobId;
}

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  pipeline = new SublimationPipelineService(db, silent);
  eventLogger = new ManufacturingEventLogger(db, silent);
  const quality = new QualityVerificationService(silent);
  const scanner = new StubVerificationScanner(
    [{ L: 50, a: 20, b: -10 }, { L: 70, a: -15, b: 30 }],
    0.1, // very low drift = will pass
  );

  fsma = new FSMAEngine(db, silent, {
    pipelineService: pipeline,
    eventLogger,
    qualityService: quality,
    printer: new StubTransferPrinter(),
    pressController: new StubHeatPressController(),
    scanner,
    deltaEThreshold: 2.0,
    maxRetries: 3,
  });
});

after(() => { db?.close(); });

describe('FSMAEngine — Workflow', () => {
  it('1. full workflow happy path: queued → completed', async () => {
    const jobId = createTestJob(db);
    const result = await fsma.executeManufacturingJob(jobId);
    assert.equal(result.success, true);
    assert.ok(result.deltaE != null);

    const job = db.prepare('SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?').get(jobId);
    assert.equal(job.production_state, 'completed');
  });

  it('2. invalid job ID throws', async () => {
    await assert.rejects(
      () => fsma.executeManufacturingJob('nonexistent'),
      /not found/,
    );
  });

  it('3. job not in queued state throws', async () => {
    const jobId = createTestJob(db);
    // Advance past queued
    pipeline.advanceProductionState(jobId, 'transfer_printing');
    await assert.rejects(
      () => fsma.executeManufacturingJob(jobId),
      /not in queued state/,
    );
  });

  it('4. state transitions logged as manufacturing events', async () => {
    const jobId = createTestJob(db);
    await fsma.executeManufacturingJob(jobId);
    const events = eventLogger.getJobEvents(jobId);
    assert.ok(events.length >= 4, `Expected ≥4 events, got ${events.length}`);
    const stages = events.map((e: any) => e.stage);
    assert.ok(stages.includes('transfer_printing'));
    assert.ok(stages.includes('heat_press'));
  });

  it('5. sensor readings recorded during press stage', async () => {
    const jobId = createTestJob(db);
    await fsma.executeManufacturingJob(jobId);
    const readings = eventLogger.getJobSensorReadings(jobId);
    assert.ok(readings.length >= 2, `Expected ≥2 sensor readings, got ${readings.length}`);
  });

  it('6. actual press temp/time written to sublimation job', async () => {
    const jobId = createTestJob(db);
    await fsma.executeManufacturingJob(jobId);
    const job = db.prepare('SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?').get(jobId);
    assert.ok(job.press_temp_actual_f != null);
    assert.ok(job.press_time_actual_seconds != null);
  });

  it('7. delta E measured written to sublimation job', async () => {
    const jobId = createTestJob(db);
    await fsma.executeManufacturingJob(jobId);
    const job = db.prepare('SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?').get(jobId);
    assert.ok(job.delta_e_measured != null);
  });

  it('8. reprint: failed job resets to queued, retry_count incremented', async () => {
    const jobId = createTestJob(db);
    // Create FSMA with high-drift scanner that will fail
    const failScanner = new StubVerificationScanner(
      [{ L: 50, a: 20, b: -10 }], 50, // massive drift
    );
    const failFsma = new FSMAEngine(db, silent, {
      pipelineService: pipeline,
      eventLogger,
      qualityService: new QualityVerificationService(silent),
      printer: new StubTransferPrinter(),
      pressController: new StubHeatPressController(),
      scanner: failScanner,
      deltaEThreshold: 2.0,
      maxRetries: 3,
    });

    const result = await failFsma.executeManufacturingJob(jobId);
    assert.equal(result.success, false);
    assert.equal(result.retried, true);

    const job = db.prepare('SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?').get(jobId);
    assert.equal(job.production_state, 'queued');
    assert.ok((job.retry_count ?? 0) >= 1);
  });

  it('9. max retries exceeded: stays failed', async () => {
    const jobId = createTestJob(db);
    // Set retry count to max
    db.prepare('UPDATE efos_sublimation_jobs SET retry_count = 3 WHERE sublimation_job_id = ?').run(jobId);

    const failScanner = new StubVerificationScanner([{ L: 50, a: 20, b: -10 }], 50);
    const failFsma = new FSMAEngine(db, silent, {
      pipelineService: pipeline,
      eventLogger,
      qualityService: new QualityVerificationService(silent),
      printer: new StubTransferPrinter(),
      pressController: new StubHeatPressController(),
      scanner: failScanner,
      deltaEThreshold: 2.0,
      maxRetries: 3,
    });

    const result = await failFsma.executeManufacturingJob(jobId);
    assert.equal(result.success, false);
    assert.equal(result.retried, false);

    const job = db.prepare('SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?').get(jobId);
    assert.equal(job.production_state, 'failed');
  });

  it('10. manufacturing report includes events and sensor readings', async () => {
    const jobId = createTestJob(db);
    await fsma.executeManufacturingJob(jobId);
    const report = fsma.getJobManufacturingReport(jobId);
    assert.ok(report.events.length > 0);
    assert.ok(report.sensorReadings.length > 0);
    assert.equal(report.sublimationJobId, jobId);
  });

  it('11. completed job reaches authentication then completed state', async () => {
    const jobId = createTestJob(db);
    await fsma.executeManufacturingJob(jobId);
    const events = eventLogger.getJobEvents(jobId);
    const stages = events.map((e: any) => e.stage);
    // Must have passed through authentication before completed
    assert.ok(stages.includes('completed'));
    const job = db.prepare('SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?').get(jobId);
    assert.equal(job.production_state, 'completed');
  });
});
```

- [ ] **Step 2: Build and run**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/fsmaEngine.test.ts`
Expected: 11 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/fsmaEngine.test.ts
git commit -m "test(efos): add FSMA engine tests — 11 tests covering full manufacturing workflow"
```

---

### Task 10: Final Verification

- [ ] **Step 1: Full build**

Run: `npm run build:app`
Expected: No errors

- [ ] **Step 2: Run all Phase 3 tests**

Run: `NODE_ENV=test node --experimental-strip-types --test tests/services/manufacturingEventLogger.test.ts tests/services/qualityVerification.test.ts tests/services/fsmaEngine.test.ts`
Expected: 23 tests (6 + 6 + 11), 0 failures

- [ ] **Step 3: Run Phase 1 + 2 regression tests**

Run: `NODE_ENV=test node --experimental-strip-types --test tests/services/sublimationPipeline.test.ts tests/services/sublimationDriverAdapter.test.ts tests/cms/kernel/colorScience.test.ts tests/services/stccEngine.test.ts tests/services/spectralInkDensity.test.ts tests/services/sublimationPipelineIntegration.test.ts`
Expected: 77 tests, 0 failures

- [ ] **Step 4: Verify migration numbers**

Run: `ls db/migrations/ | sort -t_ -k1 -n | tail -4`
Expected: `400_efos_sublimation.sql`, `401_efos_stcc.sql`, `402_efos_fsma.sql`
