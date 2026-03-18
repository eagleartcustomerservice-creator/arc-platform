import type { DriftVector, TileVerificationResult } from '../types/stccEngine.js';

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
