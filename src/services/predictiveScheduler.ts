export interface MaterialForecast {
  materialId: string;
  materialName: string;
  tileCount: number;
  jobCount: number;
}

export interface ScheduleForecast {
  batchId: string;
  materialUsage: MaterialForecast[];
  estimatedTimeSeconds: number;
  optimizedOrder: Array<{ itemId: string; materialId: string; sequenceNumber: number }>;
  shortfalls: Array<{ materialId: string; needed: number; available: number }>;
}

export class PredictiveScheduler {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  forecastMaterialUsage(batchId: string): MaterialForecast[] {
    const rows = this.db.prepare(`
      SELECT j.material_id, m.material_name, COUNT(*) as job_count
      FROM efos_batch_job_items bi
      JOIN efos_sublimation_jobs j ON bi.sublimation_job_id = j.sublimation_job_id
      JOIN efos_sublimation_materials m ON j.material_id = m.material_id
      WHERE bi.batch_id = ? AND bi.status IN ('pending', 'running')
      GROUP BY j.material_id
    `).all(batchId) as any[];

    return rows.map((r: any) => ({
      materialId: r.material_id,
      materialName: r.material_name,
      tileCount: r.job_count, // 1 tile per job for now
      jobCount: r.job_count,
    }));
  }

  estimateProcessingTime(batchId: string): number {
    // Get historical average duration from completed manufacturing events
    const avg = this.db.prepare(`
      SELECT AVG(e.duration_ms) as avg_duration
      FROM efos_manufacturing_events e
      WHERE e.stage = 'completed' AND e.status = 'completed' AND e.duration_ms IS NOT NULL
    `).get() as any;

    const avgMs = avg?.avg_duration ?? 30000; // default 30s if no history

    const itemCount = this.db.prepare(
      `SELECT COUNT(*) as c FROM efos_batch_job_items WHERE batch_id = ? AND status IN ('pending', 'running')`,
    ).get(batchId) as any;

    return ((itemCount?.c ?? 0) * avgMs) / 1000; // convert to seconds
  }

  optimizeQueue(batchId: string): Array<{ itemId: string; materialId: string; sequenceNumber: number }> {
    // Sort by material_id to minimize substrate changeovers
    const items = this.db.prepare(`
      SELECT bi.item_id, j.material_id, bi.sequence_number
      FROM efos_batch_job_items bi
      JOIN efos_sublimation_jobs j ON bi.sublimation_job_id = j.sublimation_job_id
      WHERE bi.batch_id = ? AND bi.status IN ('pending', 'running')
      ORDER BY j.material_id, bi.sequence_number
    `).all(batchId) as any[];

    return items.map((item: any, idx: number) => ({
      itemId: item.item_id,
      materialId: item.material_id,
      sequenceNumber: idx + 1,
    }));
  }

  checkMaterialShortfalls(batchId: string, hubId: string): Array<{ materialId: string; needed: number; available: number }> {
    const usage = this.forecastMaterialUsage(batchId);
    const shortfalls: Array<{ materialId: string; needed: number; available: number }> = [];

    for (const mat of usage) {
      const inv = this.db.prepare(
        `SELECT quantity_on_hand - quantity_reserved as available
         FROM efos_hub_inventory WHERE hub_id = ? AND material_id = ?`,
      ).get(hubId, mat.materialId) as any;

      const available = inv?.available ?? 0;
      if (available < mat.jobCount) {
        shortfalls.push({ materialId: mat.materialId, needed: mat.jobCount, available });
      }
    }

    return shortfalls;
  }

  generateForecast(batchId: string, hubId: string): ScheduleForecast {
    return {
      batchId,
      materialUsage: this.forecastMaterialUsage(batchId),
      estimatedTimeSeconds: this.estimateProcessingTime(batchId),
      optimizedOrder: this.optimizeQueue(batchId),
      shortfalls: this.checkMaterialShortfalls(batchId, hubId),
    };
  }
}
