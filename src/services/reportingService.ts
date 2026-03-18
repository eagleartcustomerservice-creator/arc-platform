import { randomUUID } from 'crypto';

export interface ProductionMetrics {
  totalJobs: number;
  completedJobs: number;
  failedJobs: number;
  avgDeltaE: number | null;
  avgDurationMs: number | null;
  passRate: number;
}

export interface FinancialMetrics {
  totalCostCents: number;
  totalRevenueCents: number;
  totalProfitCents: number;
  avgMargin: number;
}

export interface QualityMetrics {
  totalInspected: number;
  passCount: number;
  failCount: number;
  reprintCount: number;
  avgDefectRate: number;
}

export interface InventoryMetrics {
  totalMaterials: number;
  lowStockCount: number;
  pendingOrders: number;
}

export interface MarketMetrics {
  activeMultipliers: number;
  avgDemandMultiplier: number;
}

export interface EFOSReport {
  reportId: string;
  period: string;
  startDate: string | null;
  endDate: string | null;
  production: ProductionMetrics;
  financial: FinancialMetrics;
  quality: QualityMetrics;
  inventory: InventoryMetrics;
  market: MarketMetrics;
  generatedAt: string;
}

export class ReportingService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  generateReport(period: string = 'daily', startDate?: string, endDate?: string): EFOSReport {
    const since = startDate || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const report: EFOSReport = {
      reportId: randomUUID(),
      period,
      startDate: since,
      endDate: endDate || new Date().toISOString(),
      production: this.getProductionMetrics(since),
      financial: this.getFinancialMetrics(since),
      quality: this.getQualityMetrics(since),
      inventory: this.getInventoryMetrics(),
      market: this.getMarketMetrics(),
      generatedAt: new Date().toISOString(),
    };

    this.saveReport(report);
    return report;
  }

  getProductionMetrics(since: string): ProductionMetrics {
    const row = this.db.prepare(`
      SELECT
        COUNT(*) as total,
        COUNT(CASE WHEN production_state = 'completed' THEN 1 END) as completed,
        COUNT(CASE WHEN production_state = 'failed' THEN 1 END) as failed,
        AVG(delta_e_measured) as avg_de
      FROM efos_sublimation_jobs
      WHERE created_at >= ?
    `).get(since) as any;

    const durationRow = this.db.prepare(`
      SELECT AVG(duration_ms) as avg_dur
      FROM efos_manufacturing_events
      WHERE stage = 'completed' AND duration_ms IS NOT NULL AND created_at >= ?
    `).get(since) as any;

    const total = row?.total ?? 0;
    const completed = row?.completed ?? 0;

    return {
      totalJobs: total,
      completedJobs: completed,
      failedJobs: row?.failed ?? 0,
      avgDeltaE: row?.avg_de ?? null,
      avgDurationMs: durationRow?.avg_dur ?? null,
      passRate: total > 0 ? completed / total : 0,
    };
  }

  getFinancialMetrics(since: string): FinancialMetrics {
    const jobs = this.db.prepare(`
      SELECT j.material_id FROM efos_sublimation_jobs j WHERE j.created_at >= ?
    `).all(since) as any[];

    let totalCost = 0;
    let totalRevenue = 0;

    for (const job of jobs) {
      const costs = this.db.prepare(
        `SELECT cost_per_unit_cents, sale_price_per_unit_cents FROM efos_material_costs WHERE material_id = ? AND status = 'active'`,
      ).get(job.material_id) as any;
      totalCost += costs?.cost_per_unit_cents ?? 0;
      totalRevenue += costs?.sale_price_per_unit_cents ?? 0;
    }

    const profit = totalRevenue - totalCost;
    const margin = totalRevenue > 0 ? profit / totalRevenue : 0;

    return { totalCostCents: totalCost, totalRevenueCents: totalRevenue, totalProfitCents: profit, avgMargin: margin };
  }

  getQualityMetrics(since: string): QualityMetrics {
    const row = this.db.prepare(`
      SELECT
        COUNT(*) as total,
        COUNT(CASE WHEN production_state = 'completed' THEN 1 END) as passed,
        COUNT(CASE WHEN production_state = 'failed' THEN 1 END) as failed
      FROM efos_sublimation_jobs
      WHERE created_at >= ?
    `).get(since) as any;

    const reprints = this.db.prepare(`
      SELECT COUNT(*) as c FROM efos_sublimation_jobs WHERE retry_count > 0 AND created_at >= ?
    `).get(since) as any;

    return {
      totalInspected: row?.total ?? 0,
      passCount: row?.passed ?? 0,
      failCount: row?.failed ?? 0,
      reprintCount: reprints?.c ?? 0,
      avgDefectRate: 0, // would need per-pixel QC data
    };
  }

  getInventoryMetrics(): InventoryMetrics {
    const materials = this.db.prepare('SELECT COUNT(*) as c FROM efos_hub_inventory').get() as any;
    const lowStock = this.db.prepare(
      `SELECT COUNT(*) as c FROM efos_hub_inventory WHERE quantity_on_hand - quantity_reserved <= reorder_threshold`,
    ).get() as any;
    const pendingOrders = this.db.prepare(
      `SELECT COUNT(*) as c FROM efos_purchase_orders WHERE status IN ('pending','ordered')`,
    ).get() as any;

    return {
      totalMaterials: materials?.c ?? 0,
      lowStockCount: lowStock?.c ?? 0,
      pendingOrders: pendingOrders?.c ?? 0,
    };
  }

  getMarketMetrics(): MarketMetrics {
    const row = this.db.prepare(`
      SELECT COUNT(*) as c, AVG(demand_multiplier) as avg_demand
      FROM efos_market_multipliers WHERE status = 'active'
    `).get() as any;

    return {
      activeMultipliers: row?.c ?? 0,
      avgDemandMultiplier: row?.avg_demand ?? 1.0,
    };
  }

  saveReport(report: EFOSReport): void {
    this.db.prepare(`
      INSERT INTO efos_reports (report_id, period, start_date, end_date, report_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(report.reportId, report.period, report.startDate, report.endDate, JSON.stringify(report), report.generatedAt);
  }

  getReportHistory(limit: number = 10): any[] {
    return this.db.prepare(
      'SELECT * FROM efos_reports ORDER BY created_at DESC LIMIT ?',
    ).all(limit);
  }
}
