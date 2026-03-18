export interface MomentumScore {
  artistId: string;
  momentum: number;
  salesVelocity: number;
  priceGrowth: number;
  collectorInterest: number;
  communityActivity: number;
}

export interface ExhibitionCriteria {
  minMomentum?: number;
  medium?: string;
  maxAgeDays?: number;
}

export interface Exhibition {
  title: string;
  criteria: ExhibitionCriteria;
  artworks: any[];
}

export class CuratorEngine {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  computeArtistMomentum(artistId: string): MomentumScore {
    // Sales velocity
    const sales = this.db.prepare(
      `SELECT COUNT(*) as c FROM gar_artwork_registry WHERE artist_id = ?`,
    ).get(artistId) as any;
    const salesVelocity = Math.min((sales?.c ?? 0) / 20, 1);

    // Price growth (placeholder)
    const priceGrowth = 0.05;

    // Collector interest: unique provenance events
    const interest = this.db.prepare(
      `SELECT COUNT(DISTINCT to_entity) as c FROM ave_provenance_ledger
       WHERE artwork_id IN (SELECT artwork_id FROM gar_artwork_registry WHERE artist_id = ?)
       AND event_type = 'transfer'`,
    ).get(artistId) as any;
    const collectorInterest = Math.min((interest?.c ?? 0) / 10, 1);

    // Community activity (placeholder)
    const communityActivity = 0.5;

    // Momentum: sales 35% + price 25% + collector 20% + community 20%
    const momentum =
      salesVelocity * 0.35 +
      priceGrowth * 0.25 +
      collectorInterest * 0.20 +
      communityActivity * 0.20;

    return {
      artistId,
      momentum: Math.min(1, Math.max(0, momentum)),
      salesVelocity,
      priceGrowth,
      collectorInterest,
      communityActivity,
    };
  }

  generateExhibition(title: string, criteria: ExhibitionCriteria): Exhibition {
    const minMomentum = criteria.minMomentum ?? 0.5;

    // Get all artists from registry
    const artists = this.db.prepare(
      'SELECT DISTINCT artist_id FROM gar_artwork_registry',
    ).all() as any[];

    const qualifiedArtworks: any[] = [];

    for (const a of artists) {
      const momentum = this.computeArtistMomentum(a.artist_id);
      if (momentum.momentum >= minMomentum) {
        let query = 'SELECT * FROM gar_artwork_registry WHERE artist_id = ?';
        const params: any[] = [a.artist_id];

        if (criteria.medium) {
          query += ' AND medium = ?';
          params.push(criteria.medium);
        }

        const works = this.db.prepare(query).all(...params) as any[];
        qualifiedArtworks.push(...works.map(w => ({ ...w, momentum: momentum.momentum })));
      }
    }

    // Sort by momentum descending
    qualifiedArtworks.sort((a, b) => b.momentum - a.momentum);

    return { title, criteria, artworks: qualifiedArtworks.slice(0, 20) };
  }

  getTopRecommendations(limit: number = 10): any[] {
    return this.db.prepare(
      'SELECT * FROM ace_discovery_scores ORDER BY discovery_score DESC LIMIT ?',
    ).all(limit);
  }
}
