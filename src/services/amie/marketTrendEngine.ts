export interface TrendResult {
  slope: number;
  direction: 'rising' | 'falling' | 'stable';
  dataPoints: number;
}

export class MarketTrendEngine {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  detectTrend(prices: number[]): TrendResult {
    if (prices.length < 2) {
      return { slope: 0, direction: 'stable', dataPoints: prices.length };
    }

    // Linear regression: slope = (n*Σxy - Σx*Σy) / (n*Σx² - (Σx)²)
    const n = prices.length;
    let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;

    for (let i = 0; i < n; i++) {
      sumX += i;
      sumY += prices[i];
      sumXY += i * prices[i];
      sumX2 += i * i;
    }

    const denom = n * sumX2 - sumX * sumX;
    const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;

    let direction: 'rising' | 'falling' | 'stable' = 'stable';
    if (slope > 0.01) direction = 'rising';
    else if (slope < -0.01) direction = 'falling';

    return { slope, direction, dataPoints: n };
  }

  getMarketTrend(materialId?: string): TrendResult {
    // Query recent valuation data
    const query = 'SELECT estimated_value_cents FROM amie_artwork_valuations ORDER BY created_at DESC LIMIT 50';
    const rows = this.db.prepare(query).all() as any[];

    const prices = rows.map((r: any) => r.estimated_value_cents).reverse();
    return this.detectTrend(prices);
  }

  getArtistTrend(artistId: string): TrendResult {
    const rows = this.db.prepare(
      'SELECT performance_score FROM amie_artist_indexes WHERE artist_id = ? ORDER BY created_at DESC LIMIT 20',
    ).all(artistId) as any[];

    const scores = rows.map((r: any) => r.performance_score).reverse();
    return this.detectTrend(scores);
  }
}
