import { randomUUID } from 'crypto';

export interface MarketMultiplier {
  multiplier_id: string;
  material_id: string;
  demand_multiplier: number;
  scarcity_multiplier: number;
  effective_multiplier: number;
  status: 'active' | 'disabled';
  created_at: string;
  updated_at: string;
}

export class MarketIntelligenceService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  getMarketMultiplier(materialId: string): number {
    const row = this.db.prepare(
      `SELECT effective_multiplier FROM efos_market_multipliers
       WHERE material_id = ? AND status = 'active'`,
    ).get(materialId) as any;
    return row?.effective_multiplier ?? 1.0;
  }

  updateMultiplier(materialId: string, demand: number, scarcity: number): MarketMultiplier | null {
    const effective = demand * scarcity;
    const now = new Date().toISOString();

    const existing = this.db.prepare(
      `SELECT * FROM efos_market_multipliers WHERE material_id = ? AND status = 'active'`,
    ).get(materialId) as any;

    if (!existing) {
      const id = randomUUID();
      this.db.prepare(`
        INSERT INTO efos_market_multipliers (
          multiplier_id, material_id, demand_multiplier, scarcity_multiplier,
          effective_multiplier, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)
      `).run(id, materialId, demand, scarcity, effective, now, now);
    } else {
      this.db.prepare(`
        UPDATE efos_market_multipliers
        SET demand_multiplier = ?, scarcity_multiplier = ?, effective_multiplier = ?, updated_at = ?
        WHERE multiplier_id = ?
      `).run(demand, scarcity, effective, now, existing.multiplier_id);
    }

    return this.db.prepare(
      `SELECT * FROM efos_market_multipliers WHERE material_id = ? AND status = 'active'`,
    ).get(materialId) as MarketMultiplier;
  }

  getMarketOverview(): MarketMultiplier[] {
    return this.db.prepare(
      `SELECT * FROM efos_market_multipliers WHERE status = 'active'`,
    ).all() as MarketMultiplier[];
  }
}
