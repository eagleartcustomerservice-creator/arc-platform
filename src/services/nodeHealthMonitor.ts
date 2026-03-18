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
