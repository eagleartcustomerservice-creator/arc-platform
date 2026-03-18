import { randomUUID } from 'crypto';

export interface DiscoveryInputs {
  artworkId: string;
  artistId: string;
  visualQuality: number;
  artistMomentum: number;
  marketDemand: number;
  collectorInterest: number;
  rarity: number;
}

export interface DiscoveryResult {
  artworkId: string;
  discoveryScore: number;
  breakdown: Record<string, number>;
}

export class DiscoveryEngine {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  computeDiscoveryScore(inputs: DiscoveryInputs): DiscoveryResult {
    const breakdown = {
      visualQuality: inputs.visualQuality * 0.30,
      artistMomentum: inputs.artistMomentum * 0.25,
      marketDemand: inputs.marketDemand * 0.20,
      collectorInterest: inputs.collectorInterest * 0.15,
      rarity: inputs.rarity * 0.10,
    };

    const discoveryScore = Object.values(breakdown).reduce((s, v) => s + v, 0);

    return {
      artworkId: inputs.artworkId,
      discoveryScore: Math.min(1, Math.max(0, discoveryScore)),
      breakdown,
    };
  }

  cacheScore(inputs: DiscoveryInputs, score: number): void {
    const id = randomUUID();
    this.db.prepare(`
      INSERT INTO ace_discovery_scores (
        score_id, artwork_id, artist_id, visual_quality, artist_momentum,
        market_demand, collector_interest, rarity, discovery_score
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, inputs.artworkId, inputs.artistId, inputs.visualQuality,
           inputs.artistMomentum, inputs.marketDemand, inputs.collectorInterest,
           inputs.rarity, score);
  }

  getTopDiscoveries(limit: number = 20): any[] {
    return this.db.prepare(
      'SELECT * FROM ace_discovery_scores ORDER BY discovery_score DESC LIMIT ?',
    ).all(limit);
  }
}
