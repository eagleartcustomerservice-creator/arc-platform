import { randomUUID } from 'crypto';

export interface ArtworkValuation {
  artworkId: string;
  estimatedValueCents: number;
  lastSalePriceCents: number;
  demandFactor: number;
  artistGrowthFactor: number;
  liquidityScore: number;
}

export class ArtworkValuationEngine {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  estimateValue(artworkId: string, lastSalePriceCents: number = 0, demandFactor: number = 0, artistGrowthFactor: number = 0): ArtworkValuation {
    const baseCents = lastSalePriceCents || 10000; // default $100
    const estimatedValueCents = Math.round(baseCents * (1 + demandFactor + artistGrowthFactor));

    // Liquidity: check how many ownership events exist
    const events = this.db.prepare(
      `SELECT COUNT(*) as c FROM ave_provenance_ledger WHERE artwork_id = ? AND event_type = 'transfer'`,
    ).get(artworkId) as any;
    const liquidityScore = Math.min((events?.c ?? 0) / 5, 1);

    return {
      artworkId,
      estimatedValueCents: Math.max(estimatedValueCents, 0),
      lastSalePriceCents: lastSalePriceCents,
      demandFactor,
      artistGrowthFactor,
      liquidityScore,
    };
  }

  cacheValuation(val: ArtworkValuation): void {
    const id = randomUUID();
    this.db.prepare(`
      INSERT INTO amie_artwork_valuations (
        valuation_id, artwork_id, estimated_value_cents, last_sale_price_cents,
        demand_factor, artist_growth_factor, liquidity_score
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, val.artworkId, val.estimatedValueCents, val.lastSalePriceCents,
           val.demandFactor, val.artistGrowthFactor, val.liquidityScore);
  }

  getLatestValuation(artworkId: string): any {
    return this.db.prepare(
      'SELECT * FROM amie_artwork_valuations WHERE artwork_id = ? ORDER BY created_at DESC LIMIT 1',
    ).get(artworkId) ?? null;
  }

  computeLiquidityScore(artworkId: string): number {
    const events = this.db.prepare(
      `SELECT COUNT(*) as c FROM ave_provenance_ledger WHERE artwork_id = ? AND event_type = 'transfer'`,
    ).get(artworkId) as any;
    return Math.min((events?.c ?? 0) / 5, 1);
  }
}
