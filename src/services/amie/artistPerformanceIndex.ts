import { randomUUID } from 'crypto';

export interface ArtistPerformance {
  artistId: string;
  performanceScore: number;
  salesVolume: number;
  priceGrowth: number;
  collectorDemand: number;
  listingActivity: number;
  liquidityScore: number;
  marketCapCents: number;
}

export class ArtistPerformanceIndex {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  computePerformance(artistId: string): ArtistPerformance {
    // Sales volume: count of completed jobs for this artist's materials
    const sales = this.db.prepare(
      `SELECT COUNT(*) as c FROM efos_sublimation_jobs WHERE device_profile_id IS NOT NULL AND production_state = 'completed'`,
    ).get() as any;
    const salesVolume = sales?.c ?? 0;

    // Price growth: estimate from material cost trends (simplified)
    const priceGrowth = 0.05; // placeholder — would compute from historical price data

    // Collector demand: number of unique batch jobs
    const demand = this.db.prepare(
      'SELECT COUNT(DISTINCT batch_id) as c FROM efos_batch_job_items',
    ).get() as any;
    const collectorDemand = Math.min((demand?.c ?? 0) / 10, 1);

    // Listing activity
    const listings = this.db.prepare(
      'SELECT COUNT(*) as c FROM gar_artwork_registry WHERE artist_id = ?',
    ).get(artistId) as any;
    const listingActivity = listings?.c ?? 0;

    // Liquidity: transactions per registered artwork
    const registered = Math.max(listingActivity, 1);
    const liquidityScore = Math.min(salesVolume / registered / 10, 1);

    // Market cap: total estimated value
    const marketCap = salesVolume * 15000; // rough estimate in cents

    // Composite score: sales 30% + price growth 25% + collector demand 20% + listing 15% + engagement 10%
    const normalizedSales = Math.min(salesVolume / 100, 1);
    const normalizedListings = Math.min(listingActivity / 50, 1);
    const engagement = Math.min((salesVolume + listingActivity) / 100, 1);

    const performanceScore =
      normalizedSales * 0.30 +
      priceGrowth * 0.25 +
      collectorDemand * 0.20 +
      normalizedListings * 0.15 +
      engagement * 0.10;

    return {
      artistId,
      performanceScore: Math.min(1, Math.max(0, performanceScore)),
      salesVolume,
      priceGrowth,
      collectorDemand,
      listingActivity,
      liquidityScore,
      marketCapCents: marketCap,
    };
  }

  cachePerformance(perf: ArtistPerformance): void {
    const id = randomUUID();
    this.db.prepare(`
      INSERT INTO amie_artist_indexes (
        index_id, artist_id, performance_score, sales_volume, price_growth,
        collector_demand, listing_activity, liquidity_score, market_cap_cents
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, perf.artistId, perf.performanceScore, perf.salesVolume,
           perf.priceGrowth, perf.collectorDemand, perf.listingActivity,
           perf.liquidityScore, perf.marketCapCents);
  }

  getLatestIndex(artistId: string): any {
    return this.db.prepare(
      'SELECT * FROM amie_artist_indexes WHERE artist_id = ? ORDER BY created_at DESC LIMIT 1',
    ).get(artistId) ?? null;
  }

  getTopArtists(limit: number = 10): any[] {
    return this.db.prepare(
      'SELECT * FROM amie_artist_indexes ORDER BY performance_score DESC LIMIT ?',
    ).all(limit);
  }
}
