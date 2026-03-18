export interface JobCostEstimate {
  sublimationJobId: string;
  materialCostCents: number;
  processingCostCents: number;
  totalCostCents: number;
}

export interface BatchCostEstimate {
  batchId: string;
  totalCostCents: number;
  totalRevenueCents: number;
  totalProfitCents: number;
  materialCostCents: number;
  processingCostCents: number;
  jobCount: number;
  jobs: JobCostEstimate[];
}

export class ProductionCostEstimator {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  estimateJobCost(sublimationJobId: string): JobCostEstimate {
    const job = this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as any;

    if (!job) return { sublimationJobId, materialCostCents: 0, processingCostCents: 0, totalCostCents: 0 };

    const costs = this.db.prepare(
      `SELECT * FROM efos_material_costs WHERE material_id = ? AND status = 'active'`,
    ).get(job.material_id) as any;

    const materialCost = costs?.cost_per_unit_cents ?? 0;

    // Estimate processing cost from historical duration
    const events = this.db.prepare(
      `SELECT SUM(duration_ms) as total_ms FROM efos_manufacturing_events
       WHERE sublimation_job_id = ? AND duration_ms IS NOT NULL`,
    ).get(sublimationJobId) as any;

    const durationSeconds = (events?.total_ms ?? 30000) / 1000;
    const processingCost = Math.round(durationSeconds * (costs?.gpu_cost_per_second_cents ?? 1));

    return {
      sublimationJobId,
      materialCostCents: materialCost,
      processingCostCents: processingCost,
      totalCostCents: materialCost + processingCost,
    };
  }

  estimateBatchCost(batchId: string): BatchCostEstimate {
    const items = this.db.prepare(
      `SELECT bi.sublimation_job_id, j.material_id
       FROM efos_batch_job_items bi
       JOIN efos_sublimation_jobs j ON bi.sublimation_job_id = j.sublimation_job_id
       WHERE bi.batch_id = ?`,
    ).all(batchId) as any[];

    let totalCost = 0;
    let totalRevenue = 0;
    let totalMaterial = 0;
    let totalProcessing = 0;
    const jobs: JobCostEstimate[] = [];

    for (const item of items) {
      const estimate = this.estimateJobCost(item.sublimation_job_id);
      jobs.push(estimate);
      totalCost += estimate.totalCostCents;
      totalMaterial += estimate.materialCostCents;
      totalProcessing += estimate.processingCostCents;

      const costs = this.db.prepare(
        `SELECT sale_price_per_unit_cents FROM efos_material_costs WHERE material_id = ? AND status = 'active'`,
      ).get(item.material_id) as any;
      totalRevenue += costs?.sale_price_per_unit_cents ?? 0;
    }

    return {
      batchId,
      totalCostCents: totalCost,
      totalRevenueCents: totalRevenue,
      totalProfitCents: totalRevenue - totalCost,
      materialCostCents: totalMaterial,
      processingCostCents: totalProcessing,
      jobCount: items.length,
      jobs,
    };
  }

  getCostBreakdown(batchId: string): { materialPercent: number; processingPercent: number } {
    const estimate = this.estimateBatchCost(batchId);
    const total = estimate.totalCostCents || 1;
    return {
      materialPercent: Math.round((estimate.materialCostCents / total) * 100),
      processingPercent: Math.round((estimate.processingCostCents / total) * 100),
    };
  }

  estimateOptimalPrice(
    sublimationJobId: string,
    targetMargin: number = 0.25,
    marketMultiplier: number = 1.0,
  ): { costCents: number; optimalPriceCents: number; margin: number } {
    const cost = this.estimateJobCost(sublimationJobId);
    const baseCost = cost.totalCostCents;
    if (baseCost === 0) return { costCents: 0, optimalPriceCents: 0, margin: 0 };

    const rawPrice = Math.round(baseCost / (1 - targetMargin) * marketMultiplier);
    const floorPrice = Math.round(baseCost * 1.05); // minimum 5% above cost
    const optimalPriceCents = Math.max(rawPrice, floorPrice);
    const margin = (optimalPriceCents - baseCost) / optimalPriceCents;

    return { costCents: baseCost, optimalPriceCents, margin };
  }

  estimateBatchOptimalPricing(
    batchId: string,
    targetMargin: number = 0.25,
  ): Array<{ sublimationJobId: string; costCents: number; optimalPriceCents: number; margin: number }> {
    const items = this.db.prepare(
      'SELECT sublimation_job_id FROM efos_batch_job_items WHERE batch_id = ?',
    ).all(batchId) as any[];

    return items.map((item: any) => ({
      sublimationJobId: item.sublimation_job_id,
      ...this.estimateOptimalPrice(item.sublimation_job_id, targetMargin),
    }));
  }
}
