# EFOS Phase 4 — PM-CTC Engine Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a self-optimizing node management layer with health monitoring (configurable thresholds), maintenance scheduling, and continuous thermal calibration that auto-corrects STCC profiles based on manufacturing ΔE feedback.

**Architecture:** Four new services — `nodeHealthMonitor.ts` (health scoring + threshold alerts), `maintenanceScheduler.ts` (maintenance state machine + production readiness), `continuousThermalCalibration.ts` (CTC feedback loop), `pmCtcEngine.ts` (orchestrator). New migration for thresholds, maintenance schedules, and health snapshots. FSMA engine gains optional PM-CTC integration.

**Tech Stack:** TypeScript, better-sqlite3, node:test

**Spec:** `docs/superpowers/specs/2026-03-14-efos-pm-ctc-engine-design.md`

**Depends on:** Phases 1-3 (migrations 400-402, 100 tests baseline)

**Import paths:** `../../dist-app/src/services/...`. Build with `npm run build:app`. Test with `node --experimental-strip-types --test`.

---

## Chunk 1: Migration + Services

### Task 1: Database Migration

**Files:**
- Create: `db/migrations/403_efos_pm_ctc.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Migration 403: EFOS PM-CTC — Health Thresholds, Maintenance, Snapshots
-- Predictive maintenance + continuous thermal calibration infrastructure.

-- ── Node Health Thresholds ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_node_health_thresholds (
  threshold_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  device_profile_id   TEXT NOT NULL
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  metric              TEXT NOT NULL
    CHECK(metric IN ('press_temp_drift','ambient_temp_range','ambient_humidity_range','delta_e_avg')),
  warn_value          REAL NOT NULL,
  critical_value      REAL NOT NULL,
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','disabled')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_health_thresh_device
  ON efos_node_health_thresholds(device_profile_id);
CREATE INDEX IF NOT EXISTS idx_efos_health_thresh_status
  ON efos_node_health_thresholds(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_health_thresh_device_metric_active
  ON efos_node_health_thresholds(device_profile_id, metric) WHERE status = 'active';

-- ── Maintenance Schedules ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_maintenance_schedules (
  schedule_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  device_profile_id   TEXT NOT NULL
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  task                TEXT NOT NULL
    CHECK(task IN ('nozzle_clean','press_recalibration','ink_flow_check','full_calibration','general_maintenance')),
  priority            TEXT NOT NULL
    CHECK(priority IN ('low','medium','high','critical')),
  triggered_by        TEXT,
  triggered_value     REAL,
  threshold_value     REAL,
  status              TEXT NOT NULL DEFAULT 'scheduled'
    CHECK(status IN ('scheduled','in_progress','completed','cancelled')),
  scheduled_at        TEXT NOT NULL,
  completed_at        TEXT,
  notes               TEXT,
  created_by          TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_maint_device_status
  ON efos_maintenance_schedules(device_profile_id, status);
CREATE INDEX IF NOT EXISTS idx_efos_maint_scheduled
  ON efos_maintenance_schedules(scheduled_at);

-- ── Node Health Snapshots (append-only, no updated_at) ──────────────────
CREATE TABLE IF NOT EXISTS efos_node_health_snapshots (
  snapshot_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  device_profile_id   TEXT NOT NULL
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  health_score        REAL NOT NULL,
  pass_rate           REAL,
  avg_delta_e         REAL,
  press_stability     REAL,
  env_stability       REAL,
  alerts_json         TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_health_snap_device
  ON efos_node_health_snapshots(device_profile_id);
CREATE INDEX IF NOT EXISTS idx_efos_health_snap_created
  ON efos_node_health_snapshots(created_at);

-- ── Seed: Default Health Thresholds (4 metrics × 2 printers = 8 rows) ──
INSERT OR IGNORE INTO efos_node_health_thresholds (
  threshold_id, device_profile_id, metric, warn_value, critical_value, status
) VALUES
  ('thresh_f570_temp',     'sub_dev_f570',  'press_temp_drift',       3.0,  5.0,  'active'),
  ('thresh_f570_ambient',  'sub_dev_f570',  'ambient_temp_range',    10.0, 20.0,  'active'),
  ('thresh_f570_humidity', 'sub_dev_f570',  'ambient_humidity_range', 15.0, 30.0,  'active'),
  ('thresh_f570_deltae',   'sub_dev_f570',  'delta_e_avg',            1.5,  3.0,  'active'),
  ('thresh_f9470_temp',    'sub_dev_f9470', 'press_temp_drift',       3.0,  5.0,  'active'),
  ('thresh_f9470_ambient', 'sub_dev_f9470', 'ambient_temp_range',    10.0, 20.0,  'active'),
  ('thresh_f9470_humidity','sub_dev_f9470', 'ambient_humidity_range', 15.0, 30.0,  'active'),
  ('thresh_f9470_deltae',  'sub_dev_f9470', 'delta_e_avg',            1.5,  3.0,  'active');
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add db/migrations/403_efos_pm_ctc.sql
git commit -m "feat(efos): add PM-CTC migration — thresholds, maintenance, health snapshots + seed"
```

---

### Task 2: Node Health Monitor

**Files:**
- Create: `src/services/nodeHealthMonitor.ts`

- [ ] **Step 1: Write the service**

```typescript
import { randomUUID } from 'crypto';

export interface HealthAlert {
  metric: string;
  value: number;
  warnValue: number;
  criticalValue: number;
  level: 'ok' | 'warning' | 'critical';
}

export interface NodeHealthReport {
  deviceProfileId: string;
  healthScore: number;
  passRate: number;
  avgDeltaE: number | null;
  pressStability: number;
  envStability: number;
  alerts: HealthAlert[];
  snapshotId: string;
}

export class NodeHealthMonitor {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  evaluateNodeHealth(deviceProfileId: string, recentJobLimit: number = 20): NodeHealthReport {
    // 1. Compute metrics
    const metrics = this.computeMetrics(deviceProfileId, recentJobLimit);

    // 2. Compute health score
    const healthScore = this.computeHealthScore(metrics);

    // 3. Check thresholds
    const alerts = this.checkAllThresholds(deviceProfileId, metrics);

    // 4. Save snapshot
    const snapshotId = this.saveSnapshot(deviceProfileId, healthScore, metrics, alerts);

    return {
      deviceProfileId,
      healthScore,
      passRate: metrics.passRate,
      avgDeltaE: metrics.avgDeltaE,
      pressStability: metrics.pressStability,
      envStability: metrics.envStability,
      alerts,
      snapshotId,
    };
  }

  computeHealthScore(metrics: {
    passRate: number;
    avgDeltaE: number | null;
    pressStability: number;
    envStability: number;
  }): number {
    // Pass rate component (40%): 1.0 = 100, 0.0 = 0
    const passScore = metrics.passRate * 100;

    // ΔE accuracy component (30%): ΔE=0 → 100, ΔE≥4 → 0
    const deltaE = metrics.avgDeltaE ?? 0;
    const deltaEScore = Math.max(0, Math.min(100, (1 - deltaE / 4) * 100));

    // Press stability component (20%): low drift = high score
    const pressScore = Math.max(0, Math.min(100, metrics.pressStability));

    // Environmental stability component (10%)
    const envScore = Math.max(0, Math.min(100, metrics.envStability));

    return Math.round(
      passScore * 0.4 +
      deltaEScore * 0.3 +
      pressScore * 0.2 +
      envScore * 0.1,
    );
  }

  checkThresholds(deviceProfileId: string, metric: string, value: number): HealthAlert | null {
    const threshold = this.db.prepare(
      `SELECT * FROM efos_node_health_thresholds
       WHERE device_profile_id = ? AND metric = ? AND status = 'active'`,
    ).get(deviceProfileId, metric) as any;

    if (!threshold) return null;

    let level: 'ok' | 'warning' | 'critical' = 'ok';
    if (value >= threshold.critical_value) level = 'critical';
    else if (value >= threshold.warn_value) level = 'warning';

    return {
      metric,
      value,
      warnValue: threshold.warn_value,
      criticalValue: threshold.critical_value,
      level,
    };
  }

  getHealthHistory(deviceProfileId: string, limit: number = 10): any[] {
    return this.db.prepare(
      `SELECT * FROM efos_node_health_snapshots
       WHERE device_profile_id = ? ORDER BY created_at DESC LIMIT ?`,
    ).all(deviceProfileId, limit);
  }

  private computeMetrics(deviceProfileId: string, limit: number) {
    const jobs = this.db.prepare(
      `SELECT * FROM efos_sublimation_jobs
       WHERE device_profile_id = ? ORDER BY created_at DESC LIMIT ?`,
    ).all(deviceProfileId, limit) as any[];

    const total = jobs.length;
    const completed = jobs.filter((j: any) => j.production_state === 'completed').length;
    const passRate = total > 0 ? completed / total : 1.0;

    const deltaEs = jobs.filter((j: any) => j.delta_e_measured != null).map((j: any) => j.delta_e_measured);
    const avgDeltaE = deltaEs.length > 0 ? deltaEs.reduce((s: number, v: number) => s + v, 0) / deltaEs.length : null;

    // Press stability: compute from actual temp vs profile temp
    const tempDrifts = jobs
      .filter((j: any) => j.press_temp_actual_f != null)
      .map((j: any) => {
        const profile = this.db.prepare(
          'SELECT press_temp_f FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
        ).get(j.press_profile_id) as any;
        return Math.abs((j.press_temp_actual_f ?? 0) - (profile?.press_temp_f ?? 400));
      });
    const avgTempDrift = tempDrifts.length > 0 ? tempDrifts.reduce((s: number, v: number) => s + v, 0) / tempDrifts.length : 0;
    // Convert drift to score: 0 drift = 100, 10°F drift = 0
    const pressStability = Math.max(0, Math.min(100, (1 - avgTempDrift / 10) * 100));

    // Environmental stability from sensor readings
    const sensors = this.db.prepare(
      `SELECT * FROM efos_sensor_readings
       WHERE device_profile_id = ? ORDER BY created_at DESC LIMIT ?`,
    ).all(deviceProfileId, limit) as any[];

    const tempDeviations = sensors.filter((s: any) => s.ambient_temp_f != null).map((s: any) => Math.abs(s.ambient_temp_f - 72));
    const humDeviations = sensors.filter((s: any) => s.ambient_humidity != null).map((s: any) => Math.abs(s.ambient_humidity - 45));
    const avgTempDev = tempDeviations.length > 0 ? tempDeviations.reduce((s: number, v: number) => s + v, 0) / tempDeviations.length : 0;
    const avgHumDev = humDeviations.length > 0 ? humDeviations.reduce((s: number, v: number) => s + v, 0) / humDeviations.length : 0;
    // Combined env score: 0 deviation = 100, 20°F temp or 30% humidity = 0
    const envStability = Math.max(0, Math.min(100, (1 - avgTempDev / 20) * 50 + (1 - avgHumDev / 30) * 50));

    return { passRate, avgDeltaE, pressStability, envStability, avgTempDrift };
  }

  private checkAllThresholds(deviceProfileId: string, metrics: any): HealthAlert[] {
    const alerts: HealthAlert[] = [];

    const tempAlert = this.checkThresholds(deviceProfileId, 'press_temp_drift', metrics.avgTempDrift ?? 0);
    if (tempAlert && tempAlert.level !== 'ok') alerts.push(tempAlert);

    if (metrics.avgDeltaE != null) {
      const deltaAlert = this.checkThresholds(deviceProfileId, 'delta_e_avg', metrics.avgDeltaE);
      if (deltaAlert && deltaAlert.level !== 'ok') alerts.push(deltaAlert);
    }

    return alerts;
  }

  private saveSnapshot(deviceProfileId: string, score: number, metrics: any, alerts: HealthAlert[]): string {
    const id = randomUUID();
    this.db.prepare(`
      INSERT INTO efos_node_health_snapshots (
        snapshot_id, device_profile_id, health_score,
        pass_rate, avg_delta_e, press_stability, env_stability,
        alerts_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, deviceProfileId, score,
      metrics.passRate, metrics.avgDeltaE, metrics.pressStability, metrics.envStability,
      alerts.length > 0 ? JSON.stringify(alerts) : null,
      new Date().toISOString(),
    );
    return id;
  }
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/services/nodeHealthMonitor.ts
git commit -m "feat(efos): add NodeHealthMonitor — health scoring + threshold alerts"
```

---

### Task 3: Maintenance Scheduler

**Files:**
- Create: `src/services/maintenanceScheduler.ts`

- [ ] **Step 1: Write the service**

```typescript
import { randomUUID } from 'crypto';

const MAINTENANCE_STATE_TRANSITIONS: Record<string, string[]> = {
  scheduled:   ['in_progress', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed:   [],
  cancelled:   [],
};

export class MaintenanceScheduler {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  scheduleMaintenance(
    deviceProfileId: string,
    task: string,
    priority: string,
    triggeredBy?: string,
    triggeredValue?: number,
    thresholdValue?: number,
  ): any {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_maintenance_schedules (
        schedule_id, device_profile_id, task, priority,
        triggered_by, triggered_value, threshold_value,
        status, scheduled_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, ?)
    `).run(id, deviceProfileId, task, priority,
           triggeredBy ?? null, triggeredValue ?? null, thresholdValue ?? null,
           now, now, now);

    this.logger.info?.({ schedule_id: id, task, priority }, 'Maintenance scheduled');

    return this.db.prepare('SELECT * FROM efos_maintenance_schedules WHERE schedule_id = ?').get(id);
  }

  advanceMaintenanceState(scheduleId: string, nextState: string): any {
    const schedule = this.db.prepare(
      'SELECT * FROM efos_maintenance_schedules WHERE schedule_id = ?',
    ).get(scheduleId) as any;

    if (!schedule) throw new Error(`Maintenance schedule not found: ${scheduleId}`);

    const allowed = MAINTENANCE_STATE_TRANSITIONS[schedule.status];
    if (!allowed || !allowed.includes(nextState)) {
      throw new Error(`Invalid maintenance state transition: ${schedule.status} → ${nextState}`);
    }

    const now = new Date().toISOString();
    const isTerminal = nextState === 'completed' || nextState === 'cancelled';

    this.db.prepare(`
      UPDATE efos_maintenance_schedules
      SET status = ?, completed_at = ?, updated_at = ?
      WHERE schedule_id = ?
    `).run(nextState, isTerminal ? now : null, now, scheduleId);

    return this.db.prepare('SELECT * FROM efos_maintenance_schedules WHERE schedule_id = ?').get(scheduleId);
  }

  getPendingMaintenance(deviceProfileId?: string): any[] {
    if (deviceProfileId) {
      return this.db.prepare(
        `SELECT * FROM efos_maintenance_schedules
         WHERE device_profile_id = ? AND status IN ('scheduled','in_progress')
         ORDER BY scheduled_at`,
      ).all(deviceProfileId);
    }
    return this.db.prepare(
      `SELECT * FROM efos_maintenance_schedules
       WHERE status IN ('scheduled','in_progress') ORDER BY scheduled_at`,
    ).all();
  }

  getMaintenanceHistory(deviceProfileId: string, limit: number = 10): any[] {
    return this.db.prepare(
      `SELECT * FROM efos_maintenance_schedules
       WHERE device_profile_id = ? ORDER BY created_at DESC LIMIT ?`,
    ).all(deviceProfileId, limit);
  }

  isNodeProductionReady(deviceProfileId: string): boolean {
    const criticalPending = this.db.prepare(
      `SELECT COUNT(*) as c FROM efos_maintenance_schedules
       WHERE device_profile_id = ? AND priority = 'critical'
       AND status IN ('scheduled','in_progress')`,
    ).get(deviceProfileId) as any;

    return (criticalPending?.c ?? 0) === 0;
  }
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/services/maintenanceScheduler.ts
git commit -m "feat(efos): add MaintenanceScheduler — scheduling + production readiness"
```

---

### Task 4: Continuous Thermal Calibration

**Files:**
- Create: `src/services/continuousThermalCalibration.ts`

- [ ] **Step 1: Write the service**

```typescript
import type { DriftVector } from '../types/stccEngine.js';

export class ContinuousThermalCalibration {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  processJobFeedback(sublimationJobId: string): { updated: boolean; driftVector: DriftVector | null } {
    const job = this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as any;

    if (!job || job.delta_e_measured == null) {
      return { updated: false, driftVector: null };
    }

    // Get recent jobs for same material+device combo
    const recentJobs = this.db.prepare(
      `SELECT delta_e_measured, press_profile_id FROM efos_sublimation_jobs
       WHERE material_id = ? AND device_profile_id = ?
       AND production_state = 'completed' AND delta_e_measured IS NOT NULL
       ORDER BY created_at DESC LIMIT 10`,
    ).all(job.material_id, job.device_profile_id) as any[];

    if (recentJobs.length === 0) return { updated: false, driftVector: null };

    const avgDeltaE = recentJobs.reduce((s: number, j: any) => s + j.delta_e_measured, 0) / recentJobs.length;

    // Get profile update info
    const profile = this.db.prepare(
      'SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get(job.press_profile_id) as any;

    if (!profile) return { updated: false, driftVector: null };

    // Count jobs since last profile update
    const jobsSinceUpdate = this.db.prepare(
      `SELECT COUNT(*) as c FROM efos_sublimation_jobs
       WHERE press_profile_id = ? AND production_state = 'completed'
       AND created_at > ?`,
    ).get(job.press_profile_id, profile.updated_at) as any;

    const lastUpdateTime = new Date(profile.updated_at).getTime();

    if (!this.shouldUpdateProfile(avgDeltaE, jobsSinceUpdate?.c ?? 0, lastUpdateTime)) {
      return { updated: false, driftVector: null };
    }

    // Compute drift vector from recent ΔE measurements
    // Use a simplified drift: scale current thermal shifts by ΔE proportion
    const driftVector: DriftVector = {
      driftL: avgDeltaE * 0.3, // approximate drift distribution
      driftA: avgDeltaE * 0.4,
      driftB: avgDeltaE * 0.3,
    };

    this.applyIncrementalCorrection(job.press_profile_id, driftVector);

    this.logger.info?.({
      press_profile_id: job.press_profile_id,
      avg_delta_e: avgDeltaE,
      drift: driftVector,
    }, 'CTC profile updated');

    return { updated: true, driftVector };
  }

  shouldUpdateProfile(avgDeltaE: number, jobsSinceLastUpdate: number, lastUpdateTime: number): boolean {
    if (avgDeltaE <= 0.5) return false;
    if (jobsSinceLastUpdate < 3) return false;
    const oneHourAgo = Date.now() - 3600000;
    if (lastUpdateTime > oneHourAgo) return false;
    return true;
  }

  applyIncrementalCorrection(pressProfileId: string, drift: DriftVector): void {
    const gain = 0.5;
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE efos_sublimation_press_profiles
      SET thermal_shift_r = thermal_shift_r - ? * ?,
          thermal_shift_g = thermal_shift_g - ? * ?,
          thermal_shift_b = thermal_shift_b - ? * ?,
          thermal_profile_version = thermal_profile_version + 1,
          updated_at = ?
      WHERE press_profile_id = ?
    `).run(drift.driftA, gain, drift.driftB, gain, drift.driftL, gain, now, pressProfileId);
  }

  getProfileDriftTrend(pressProfileId: string, limit: number = 20): any[] {
    return this.db.prepare(
      `SELECT delta_e_measured, created_at FROM efos_sublimation_jobs
       WHERE press_profile_id = ? AND delta_e_measured IS NOT NULL
       ORDER BY created_at DESC LIMIT ?`,
    ).all(pressProfileId, limit);
  }

  getEnvironmentalImpact(deviceProfileId: string, since?: string): any[] {
    const sinceClause = since ? 'AND s.created_at >= ?' : '';
    const params: any[] = [deviceProfileId];
    if (since) params.push(since);

    return this.db.prepare(`
      SELECT s.ambient_temp_f, s.ambient_humidity, j.delta_e_measured, s.created_at
      FROM efos_sensor_readings s
      JOIN efos_sublimation_jobs j ON s.sublimation_job_id = j.sublimation_job_id
      WHERE s.device_profile_id = ? AND j.delta_e_measured IS NOT NULL
      ${sinceClause}
      ORDER BY s.created_at DESC LIMIT 50
    `).all(...params);
  }
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/services/continuousThermalCalibration.ts
git commit -m "feat(efos): add ContinuousThermalCalibration — CTC feedback loop"
```

---

### Task 5: PM-CTC Orchestrator

**Files:**
- Create: `src/services/pmCtcEngine.ts`

- [ ] **Step 1: Write the orchestrator**

```typescript
import type { NodeHealthMonitor, NodeHealthReport } from './nodeHealthMonitor.js';
import type { MaintenanceScheduler } from './maintenanceScheduler.js';
import type { ContinuousThermalCalibration } from './continuousThermalCalibration.js';

export interface NodeStatus {
  deviceProfileId: string;
  healthReport: NodeHealthReport;
  pendingMaintenance: any[];
  driftTrend: any[];
  productionReady: boolean;
}

export class PMCTCEngine {
  private db: any;
  private logger: any;
  private healthMonitor: NodeHealthMonitor;
  private scheduler: MaintenanceScheduler;
  private ctc: ContinuousThermalCalibration;

  constructor(
    db: any,
    logger: any,
    healthMonitor: NodeHealthMonitor,
    scheduler: MaintenanceScheduler,
    ctc: ContinuousThermalCalibration,
  ) {
    this.db = db;
    this.logger = logger || console;
    this.healthMonitor = healthMonitor;
    this.scheduler = scheduler;
    this.ctc = ctc;
  }

  runNodeHealthCheck(deviceProfileId: string): NodeHealthReport {
    const report = this.healthMonitor.evaluateNodeHealth(deviceProfileId);

    // Auto-schedule maintenance for critical alerts
    for (const alert of report.alerts) {
      if (alert.level === 'critical') {
        const task = this.metricToMaintenanceTask(alert.metric);
        this.scheduler.scheduleMaintenance(
          deviceProfileId, task, 'critical',
          alert.metric, alert.value, alert.criticalValue,
        );
        this.logger.warn?.({
          device_profile_id: deviceProfileId,
          metric: alert.metric,
          value: alert.value,
        }, 'Critical alert — maintenance auto-scheduled');
      }
    }

    return report;
  }

  processPostJobFeedback(sublimationJobId: string): void {
    const job = this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as any;

    if (!job) return;

    // 1. CTC profile update
    this.ctc.processJobFeedback(sublimationJobId);

    // 2. Health check
    this.runNodeHealthCheck(job.device_profile_id);
  }

  getNodeStatus(deviceProfileId: string): NodeStatus {
    const healthReport = this.healthMonitor.evaluateNodeHealth(deviceProfileId);
    const pendingMaintenance = this.scheduler.getPendingMaintenance(deviceProfileId);

    // Get drift trend from the first press profile for this device
    const pressProfile = this.db.prepare(
      `SELECT pp.press_profile_id FROM efos_sublimation_press_profiles pp
       JOIN efos_sublimation_materials m ON pp.material_id = m.material_id
       WHERE m.status = 'active' LIMIT 1`,
    ).get() as any;

    const driftTrend = pressProfile
      ? this.ctc.getProfileDriftTrend(pressProfile.press_profile_id)
      : [];

    const productionReady = this.scheduler.isNodeProductionReady(deviceProfileId)
      && healthReport.healthScore > 50;

    return {
      deviceProfileId,
      healthReport,
      pendingMaintenance,
      driftTrend,
      productionReady,
    };
  }

  runPeriodicCheck(deviceProfileId: string): NodeHealthReport {
    return this.runNodeHealthCheck(deviceProfileId);
  }

  private metricToMaintenanceTask(metric: string): string {
    switch (metric) {
      case 'press_temp_drift': return 'press_recalibration';
      case 'delta_e_avg': return 'full_calibration';
      case 'ambient_temp_range': return 'general_maintenance';
      case 'ambient_humidity_range': return 'general_maintenance';
      default: return 'general_maintenance';
    }
  }
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/services/pmCtcEngine.ts
git commit -m "feat(efos): add PMCTCEngine — orchestrates health, maintenance, CTC"
```

---

### Task 6: FSMA Integration

**Files:**
- Modify: `src/services/fsmaEngine.ts`

- [ ] **Step 1: Add optional PM-CTC to FSMA engine**

Read the current file. Add to the `FSMAEngineOptions` interface:
```typescript
pmCtcEngine?: any; // PMCTCEngine — optional Phase 4 integration
```

Add to the constructor:
```typescript
private pmCtcEngine: any;
// In constructor body:
this.pmCtcEngine = options.pmCtcEngine || null;
```

In `executeManufacturingJob()`, after the final `return` statements (both success and failure paths), add before each return:
```typescript
if (this.pmCtcEngine) {
  try { this.pmCtcEngine.processPostJobFeedback(sublimationJobId); } catch {}
}
```

- [ ] **Step 2: Build and verify Phase 3 tests still pass**

```bash
npm run build:app
NODE_ENV=test node --experimental-strip-types --test tests/services/fsmaEngine.test.ts
```
Expected: 11 tests still passing (pmCtcEngine is null by default)

- [ ] **Step 3: Commit**

```bash
git add src/services/fsmaEngine.ts
git commit -m "feat(efos): add optional PM-CTC integration to FSMA engine"
```

---

## Chunk 2: Tests

### Task 7: Node Health Monitor Tests

**Files:**
- Create: `tests/services/nodeHealthMonitor.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
/**
 * Node Health Monitor — Tests
 *
 *  1.  health score near 100 for perfect metrics
 *  2.  health score degrades with poor pass rate
 *  3.  threshold: below warn → ok
 *  4.  threshold: between warn and critical → warning
 *  5.  threshold: above critical → critical
 *  6.  seed data: 8 default thresholds exist
 *  7.  health history stores and retrieves snapshots
 *  8.  health score 0 for worst-case metrics
 *
 * 8 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { NodeHealthMonitor } from '../../dist-app/src/services/nodeHealthMonitor.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let monitor: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  monitor = new NodeHealthMonitor(db, silent);
});

after(() => { db?.close(); });

describe('NodeHealthMonitor', () => {
  it('1. health score near 100 for perfect metrics', () => {
    const score = monitor.computeHealthScore({
      passRate: 1.0, avgDeltaE: 0, pressStability: 100, envStability: 100,
    });
    assert.ok(score >= 95, `Expected ≥95, got ${score}`);
  });

  it('2. health score degrades with poor pass rate', () => {
    const good = monitor.computeHealthScore({
      passRate: 1.0, avgDeltaE: 0, pressStability: 100, envStability: 100,
    });
    const bad = monitor.computeHealthScore({
      passRate: 0.3, avgDeltaE: 0, pressStability: 100, envStability: 100,
    });
    assert.ok(bad < good, `Bad score ${bad} should be < good score ${good}`);
  });

  it('3. threshold: below warn → ok', () => {
    const alert = monitor.checkThresholds('sub_dev_f9470', 'press_temp_drift', 1.0);
    assert.ok(alert);
    assert.equal(alert.level, 'ok');
  });

  it('4. threshold: between warn and critical → warning', () => {
    const alert = monitor.checkThresholds('sub_dev_f9470', 'press_temp_drift', 4.0);
    assert.ok(alert);
    assert.equal(alert.level, 'warning');
  });

  it('5. threshold: above critical → critical', () => {
    const alert = monitor.checkThresholds('sub_dev_f9470', 'press_temp_drift', 6.0);
    assert.ok(alert);
    assert.equal(alert.level, 'critical');
  });

  it('6. seed data: 8 default thresholds exist', () => {
    const count = db.prepare('SELECT COUNT(*) as c FROM efos_node_health_thresholds').get().c;
    assert.equal(count, 8);
  });

  it('7. health history stores and retrieves snapshots', () => {
    monitor.evaluateNodeHealth('sub_dev_f9470');
    const history = monitor.getHealthHistory('sub_dev_f9470');
    assert.ok(history.length >= 1);
    assert.ok(history[0].health_score >= 0);
  });

  it('8. health score 0 for worst-case metrics', () => {
    const score = monitor.computeHealthScore({
      passRate: 0, avgDeltaE: 10, pressStability: 0, envStability: 0,
    });
    assert.equal(score, 0);
  });
});
```

- [ ] **Step 2: Build and run**

```bash
npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/nodeHealthMonitor.test.ts
```
Expected: 8 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/nodeHealthMonitor.test.ts
git commit -m "test(efos): add node health monitor tests — 8 tests"
```

---

### Task 8: Maintenance Scheduler Tests

**Files:**
- Create: `tests/services/maintenanceScheduler.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
/**
 * Maintenance Scheduler — Tests
 *
 *  1.  schedule creates record
 *  2.  state: scheduled → in_progress → completed
 *  3.  state: scheduled → cancelled (sets completed_at)
 *  4.  invalid transition throws
 *  5.  getPendingMaintenance filters by device
 *  6.  isNodeProductionReady: true when no critical pending
 *  7.  isNodeProductionReady: false when critical pending
 *
 * 7 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { MaintenanceScheduler } from '../../dist-app/src/services/maintenanceScheduler.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let scheduler: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  scheduler = new MaintenanceScheduler(db, silent);
});

after(() => { db?.close(); });

describe('MaintenanceScheduler', () => {
  it('1. schedule creates record', () => {
    const s = scheduler.scheduleMaintenance('sub_dev_f9470', 'press_recalibration', 'high', 'press_temp_drift', 4.5, 3.0);
    assert.ok(s.schedule_id);
    assert.equal(s.task, 'press_recalibration');
    assert.equal(s.status, 'scheduled');
  });

  it('2. state: scheduled → in_progress → completed', () => {
    const s = scheduler.scheduleMaintenance('sub_dev_f9470', 'nozzle_clean', 'medium');
    const s2 = scheduler.advanceMaintenanceState(s.schedule_id, 'in_progress');
    assert.equal(s2.status, 'in_progress');
    assert.equal(s2.completed_at, null);
    const s3 = scheduler.advanceMaintenanceState(s.schedule_id, 'completed');
    assert.equal(s3.status, 'completed');
    assert.ok(s3.completed_at);
  });

  it('3. state: scheduled → cancelled (sets completed_at)', () => {
    const s = scheduler.scheduleMaintenance('sub_dev_f570', 'general_maintenance', 'low');
    const s2 = scheduler.advanceMaintenanceState(s.schedule_id, 'cancelled');
    assert.equal(s2.status, 'cancelled');
    assert.ok(s2.completed_at, 'cancelled should set completed_at');
  });

  it('4. invalid transition throws', () => {
    const s = scheduler.scheduleMaintenance('sub_dev_f570', 'ink_flow_check', 'medium');
    scheduler.advanceMaintenanceState(s.schedule_id, 'completed');
    assert.throws(
      () => scheduler.advanceMaintenanceState(s.schedule_id, 'in_progress'),
      /Invalid maintenance state transition/,
    );
  });

  it('5. getPendingMaintenance filters by device', () => {
    scheduler.scheduleMaintenance('sub_dev_f9470', 'full_calibration', 'high');
    const pending = scheduler.getPendingMaintenance('sub_dev_f9470');
    assert.ok(pending.length >= 1);
    assert.ok(pending.every((p: any) => p.device_profile_id === 'sub_dev_f9470'));
  });

  it('6. isNodeProductionReady: true when no critical pending', () => {
    assert.equal(scheduler.isNodeProductionReady('sub_dev_f570'), true);
  });

  it('7. isNodeProductionReady: false when critical pending', () => {
    scheduler.scheduleMaintenance('sub_dev_f570', 'press_recalibration', 'critical');
    assert.equal(scheduler.isNodeProductionReady('sub_dev_f570'), false);
  });
});
```

- [ ] **Step 2: Build and run**

```bash
npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/maintenanceScheduler.test.ts
```
Expected: 7 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/maintenanceScheduler.test.ts
git commit -m "test(efos): add maintenance scheduler tests — 7 tests"
```

---

### Task 9: CTC + PM-CTC Orchestrator Tests

**Files:**
- Create: `tests/services/continuousThermalCalibration.test.ts`
- Create: `tests/services/pmCtcEngine.test.ts`

- [ ] **Step 1: Write CTC tests**

```typescript
/**
 * Continuous Thermal Calibration — Tests
 *
 *  1.  shouldUpdateProfile: false when ΔE < 0.5
 *  2.  shouldUpdateProfile: false when < 3 jobs
 *  3.  shouldUpdateProfile: true when criteria met
 *  4.  applyIncrementalCorrection increments version
 *  5.  getProfileDriftTrend returns data
 *  6.  getEnvironmentalImpact returns data
 *
 * 6 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { ContinuousThermalCalibration } from '../../dist-app/src/services/continuousThermalCalibration.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let ctc: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  ctc = new ContinuousThermalCalibration(db, silent);
});

after(() => { db?.close(); });

describe('ContinuousThermalCalibration', () => {
  it('1. shouldUpdateProfile: false when ΔE < 0.5', () => {
    assert.equal(ctc.shouldUpdateProfile(0.3, 5, 0), false);
  });

  it('2. shouldUpdateProfile: false when < 3 jobs', () => {
    assert.equal(ctc.shouldUpdateProfile(1.5, 2, 0), false);
  });

  it('3. shouldUpdateProfile: true when criteria met', () => {
    const twoHoursAgo = Date.now() - 7200000;
    assert.equal(ctc.shouldUpdateProfile(1.5, 5, twoHoursAgo), true);
  });

  it('4. applyIncrementalCorrection increments version', () => {
    const before = db.prepare(
      'SELECT thermal_profile_version FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get('sub_press_gloss') as any;

    ctc.applyIncrementalCorrection('sub_press_gloss', { driftL: 1.0, driftA: 0.5, driftB: -0.5 });

    const after = db.prepare(
      'SELECT thermal_profile_version FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get('sub_press_gloss') as any;

    assert.ok(after.thermal_profile_version > before.thermal_profile_version);
  });

  it('5. getProfileDriftTrend returns array', () => {
    const trend = ctc.getProfileDriftTrend('sub_press_gloss');
    assert.ok(Array.isArray(trend));
  });

  it('6. getEnvironmentalImpact returns array', () => {
    const impact = ctc.getEnvironmentalImpact('sub_dev_f9470');
    assert.ok(Array.isArray(impact));
  });
});
```

- [ ] **Step 2: Write PM-CTC orchestrator tests**

```typescript
/**
 * PM-CTC Engine — Tests
 *
 *  1.  runNodeHealthCheck returns report
 *  2.  getNodeStatus returns combined view
 *  3.  processPostJobFeedback runs without error
 *  4.  FSMA without pmCtcEngine still works
 *  5.  production readiness reflects health + maintenance
 *
 * 5 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { PMCTCEngine } from '../../dist-app/src/services/pmCtcEngine.js';
import { NodeHealthMonitor } from '../../dist-app/src/services/nodeHealthMonitor.js';
import { MaintenanceScheduler } from '../../dist-app/src/services/maintenanceScheduler.js';
import { ContinuousThermalCalibration } from '../../dist-app/src/services/continuousThermalCalibration.js';
import { FSMAEngine } from '../../dist-app/src/services/fsmaEngine.js';
import { SublimationPipelineService } from '../../dist-app/src/services/sublimationPipelineService.js';
import { ManufacturingEventLogger } from '../../dist-app/src/services/manufacturingEventLogger.js';
import { QualityVerificationService } from '../../dist-app/src/services/qualityVerificationService.js';
import { StubTransferPrinter, StubHeatPressController, StubVerificationScanner } from '../../dist-app/src/services/fsmaStubs.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let pmctc: any;
let scheduler: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  const monitor = new NodeHealthMonitor(db, silent);
  scheduler = new MaintenanceScheduler(db, silent);
  const ctc = new ContinuousThermalCalibration(db, silent);
  pmctc = new PMCTCEngine(db, silent, monitor, scheduler, ctc);
});

after(() => { db?.close(); });

describe('PMCTCEngine', () => {
  it('1. runNodeHealthCheck returns report', () => {
    const report = pmctc.runNodeHealthCheck('sub_dev_f9470');
    assert.ok(report.healthScore >= 0);
    assert.ok(report.deviceProfileId === 'sub_dev_f9470');
    assert.ok(Array.isArray(report.alerts));
  });

  it('2. getNodeStatus returns combined view', () => {
    const status = pmctc.getNodeStatus('sub_dev_f9470');
    assert.ok(status.healthReport);
    assert.ok(Array.isArray(status.pendingMaintenance));
    assert.ok(Array.isArray(status.driftTrend));
    assert.ok(typeof status.productionReady === 'boolean');
  });

  it('3. processPostJobFeedback runs without error', () => {
    // No job exists — should handle gracefully
    assert.doesNotThrow(() => pmctc.processPostJobFeedback('nonexistent'));
  });

  it('4. FSMA without pmCtcEngine still works', async () => {
    const pipeline = new SublimationPipelineService(db, silent);
    const eventLogger = new ManufacturingEventLogger(db, silent);
    const quality = new QualityVerificationService(silent);
    const scanner = new StubVerificationScanner([{ L: 50, a: 20, b: -10 }], 0.1);

    // No pmCtcEngine passed — should still work
    const fsma = new FSMAEngine(db, silent, {
      pipelineService: pipeline,
      eventLogger,
      qualityService: quality,
      printer: new StubTransferPrinter(),
      pressController: new StubHeatPressController(),
      scanner,
    });
    assert.ok(fsma);
  });

  it('5. production readiness reflects maintenance state', () => {
    // Schedule critical maintenance
    scheduler.scheduleMaintenance('sub_dev_f570', 'press_recalibration', 'critical');
    const status = pmctc.getNodeStatus('sub_dev_f570');
    assert.equal(status.productionReady, false);
  });
});
```

- [ ] **Step 3: Build and run both**

```bash
npm run build:app
NODE_ENV=test node --experimental-strip-types --test tests/services/continuousThermalCalibration.test.ts tests/services/pmCtcEngine.test.ts
```
Expected: 11 tests (6 + 5) passing

- [ ] **Step 4: Commit**

```bash
git add tests/services/continuousThermalCalibration.test.ts tests/services/pmCtcEngine.test.ts
git commit -m "test(efos): add CTC + PM-CTC orchestrator tests — 11 tests"
```

---

### Task 10: Final Verification

- [ ] **Step 1: Full build**

Run: `npm run build:app`

- [ ] **Step 2: All Phase 4 tests**

Run: `NODE_ENV=test node --experimental-strip-types --test tests/services/nodeHealthMonitor.test.ts tests/services/maintenanceScheduler.test.ts tests/services/continuousThermalCalibration.test.ts tests/services/pmCtcEngine.test.ts`
Expected: 26 tests (8+7+6+5), 0 failures

- [ ] **Step 3: Phase 1-3 regression**

Run: `NODE_ENV=test node --experimental-strip-types --test tests/services/sublimationPipeline.test.ts tests/services/sublimationDriverAdapter.test.ts tests/cms/kernel/colorScience.test.ts tests/services/stccEngine.test.ts tests/services/spectralInkDensity.test.ts tests/services/sublimationPipelineIntegration.test.ts tests/services/manufacturingEventLogger.test.ts tests/services/qualityVerification.test.ts tests/services/fsmaEngine.test.ts`
Expected: 100 tests, 0 failures

- [ ] **Step 4: Verify migrations**

Run: `ls db/migrations/ | sort -t_ -k1 -n | tail -5`
Expected: `400_efos_sublimation.sql`, `401_efos_stcc.sql`, `402_efos_fsma.sql`, `403_efos_pm_ctc.sql`
