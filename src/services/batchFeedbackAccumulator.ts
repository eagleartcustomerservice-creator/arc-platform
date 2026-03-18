import type { DriftVector } from '../types/stccEngine.js';

interface TileFeedbackEntry {
  tileIndex: number;
  deltaE: number;
  driftVector: DriftVector;
}

export class BatchFeedbackAccumulator {
  private db: any;
  private logger: any;
  private feedbackStore: Map<string, TileFeedbackEntry[]>;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.feedbackStore = new Map();
  }

  accumulateTileFeedback(batchId: string, tileIndex: number, deltaE: number, driftVector: DriftVector): void {
    if (!this.feedbackStore.has(batchId)) {
      this.feedbackStore.set(batchId, []);
    }
    this.feedbackStore.get(batchId)!.push({ tileIndex, deltaE, driftVector });
  }

  finalizeBatch(batchId: string, materialId: string): { updated: boolean; avgDeltaE: number } {
    const entries = this.feedbackStore.get(batchId);
    if (!entries || entries.length === 0) {
      return { updated: false, avgDeltaE: 0 };
    }

    const count = entries.length;
    const avgDeltaE = entries.reduce((s, e) => s + e.deltaE, 0) / count;
    const avgDriftA = entries.reduce((s, e) => s + e.driftVector.driftA, 0) / count;
    const avgDriftB = entries.reduce((s, e) => s + e.driftVector.driftB, 0) / count;
    const avgDriftL = entries.reduce((s, e) => s + e.driftVector.driftL, 0) / count;

    // Get current AIPO params for this material
    const params = this.db.prepare(
      `SELECT * FROM efos_aipo_parameters WHERE material_id = ? AND status = 'active'`,
    ).get(materialId) as any;

    if (!params) {
      this.feedbackStore.delete(batchId);
      return { updated: false, avgDeltaE };
    }

    // Apply 80/20 moving average: 80% existing + 20% feedback-driven adjustment
    const blendOld = 0.8;
    const blendNew = 0.2;

    const newGamma = params.gamma_correction * blendOld + (params.gamma_correction * (1 + avgDriftL * 0.01)) * blendNew;
    const newHalftone = params.halftone_contrast * blendOld + (params.halftone_contrast * (1 + avgDriftA * 0.01)) * blendNew;
    const newDiffusion = params.diffusion_strength * blendOld + (params.diffusion_strength * (1 + avgDriftB * 0.01)) * blendNew;

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_aipo_parameters
      SET gamma_correction = ?, halftone_contrast = ?, diffusion_strength = ?,
          version = version + 1, avg_delta_e = ?, job_count = job_count + ?, updated_at = ?
      WHERE param_id = ?
    `).run(newGamma, newHalftone, newDiffusion, avgDeltaE, count, now, params.param_id);

    this.logger.info?.({
      batch_id: batchId,
      material_id: materialId,
      avg_delta_e: avgDeltaE,
      tiles: count,
    }, 'Batch feedback finalized — AIPO params updated (80/20 blend)');

    this.feedbackStore.delete(batchId);
    return { updated: true, avgDeltaE };
  }

  getBatchFeedbackSummary(batchId: string): {
    tileCount: number;
    avgDeltaE: number;
    maxDeltaE: number;
    avgDrift: DriftVector;
  } | null {
    const entries = this.feedbackStore.get(batchId);
    if (!entries || entries.length === 0) return null;

    const count = entries.length;
    return {
      tileCount: count,
      avgDeltaE: entries.reduce((s, e) => s + e.deltaE, 0) / count,
      maxDeltaE: Math.max(...entries.map(e => e.deltaE)),
      avgDrift: {
        driftL: entries.reduce((s, e) => s + e.driftVector.driftL, 0) / count,
        driftA: entries.reduce((s, e) => s + e.driftVector.driftA, 0) / count,
        driftB: entries.reduce((s, e) => s + e.driftVector.driftB, 0) / count,
      },
    };
  }
}
