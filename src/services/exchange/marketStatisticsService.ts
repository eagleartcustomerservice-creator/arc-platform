import { randomUUID } from 'crypto';

export class MarketStatisticsService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  computeStatistics(listingId: string, periodType: string = 'daily'): any {
    const durations: Record<string, number> = { hourly: 3600000, daily: 86400000, weekly: 604800000, monthly: 2592000000 };
    const duration = durations[periodType] ?? 86400000;
    const now = new Date();
    const periodStart = new Date(now.getTime() - duration).toISOString();
    const periodEnd = now.toISOString();

    const stats = this.db.prepare(`
      SELECT
        COUNT(*) as trade_count,
        SUM(shares_quantity) as total_volume_shares,
        SUM(total_value_usd) as total_volume_usd,
        AVG(price_per_share_usd) as avg_price,
        MIN(price_per_share_usd) as min_price,
        MAX(price_per_share_usd) as max_price,
        COUNT(DISTINCT buyer_person_id) as unique_buyers,
        COUNT(DISTINCT seller_person_id) as unique_sellers
      FROM trade_executions WHERE listing_id = ? AND matched_at BETWEEN ? AND ?
    `).get(listingId, periodStart, periodEnd) as any;

    // Price change
    const firstTrade = this.db.prepare('SELECT price_per_share_usd FROM trade_executions WHERE listing_id = ? AND matched_at >= ? ORDER BY matched_at LIMIT 1').get(listingId, periodStart) as any;
    const lastTrade = this.db.prepare('SELECT price_per_share_usd FROM trade_executions WHERE listing_id = ? AND matched_at <= ? ORDER BY matched_at DESC LIMIT 1').get(listingId, periodEnd) as any;

    const priceChangeUsd = (lastTrade?.price_per_share_usd ?? 0) - (firstTrade?.price_per_share_usd ?? 0);
    const priceChangePct = firstTrade?.price_per_share_usd ? (priceChangeUsd / firstTrade.price_per_share_usd) * 100 : 0;

    const id = randomUUID();
    this.db.prepare(`
      INSERT INTO market_statistics (stat_id, listing_id, period_start, period_end, period_type,
        total_volume_shares, total_volume_usd, trade_count, avg_price, min_price, max_price,
        price_change_usd, price_change_pct, unique_buyers, unique_sellers)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, listingId, periodStart, periodEnd, periodType,
      stats?.total_volume_shares ?? 0, stats?.total_volume_usd ?? 0, stats?.trade_count ?? 0,
      stats?.avg_price, stats?.min_price, stats?.max_price,
      priceChangeUsd, priceChangePct,
      stats?.unique_buyers ?? 0, stats?.unique_sellers ?? 0);

    return this.db.prepare('SELECT * FROM market_statistics WHERE stat_id = ?').get(id);
  }

  runStatisticsComputation(periodType?: string): number {
    const listings = this.db.prepare("SELECT listing_id FROM fractional_listings WHERE status IN ('active','fully_funded')").all() as any[];
    const periods = periodType ? [periodType] : ['hourly', 'daily'];
    let count = 0;
    for (const l of listings) {
      for (const p of periods) {
        this.computeStatistics(l.listing_id, p);
        count++;
      }
    }
    return count;
  }

  getStatistics(listingId: string, periodType?: string, limit: number = 30): any[] {
    if (periodType) {
      return this.db.prepare('SELECT * FROM market_statistics WHERE listing_id = ? AND period_type = ? ORDER BY period_end DESC LIMIT ?').all(listingId, periodType, limit);
    }
    return this.db.prepare('SELECT * FROM market_statistics WHERE listing_id = ? ORDER BY period_end DESC LIMIT ?').all(listingId, limit);
  }

  getMarketOverview(): { totalListings: number; activeListings: number; totalVolume24h: number; activeTraders24h: number; totalTrades24h: number } {
    const yesterday = new Date(Date.now() - 86400000).toISOString();
    const totalListings = (this.db.prepare('SELECT COUNT(*) as c FROM fractional_listings').get() as any)?.c ?? 0;
    const activeListings = (this.db.prepare("SELECT COUNT(*) as c FROM fractional_listings WHERE status IN ('active','fully_funded')").get() as any)?.c ?? 0;

    const vol = this.db.prepare(`SELECT SUM(shares_quantity) as v, COUNT(*) as trades FROM trade_executions WHERE matched_at >= ?`).get(yesterday) as any;
    const traders = this.db.prepare(`SELECT COUNT(DISTINCT person_id) as c FROM (SELECT buyer_person_id as person_id FROM trade_executions WHERE matched_at >= ? UNION SELECT seller_person_id FROM trade_executions WHERE matched_at >= ?)`).get(yesterday, yesterday) as any;

    return { totalListings, activeListings, totalVolume24h: vol?.v ?? 0, activeTraders24h: traders?.c ?? 0, totalTrades24h: vol?.trades ?? 0 };
  }

  getTopMovers(limit: number = 10): any[] {
    const yesterday = new Date(Date.now() - 86400000).toISOString();
    return this.db.prepare(`
      SELECT listing_id, price_change_pct, total_volume_usd, trade_count
      FROM market_statistics WHERE period_type = 'daily' AND period_end >= ?
      ORDER BY ABS(price_change_pct) DESC LIMIT ?
    `).all(yesterday, limit);
  }
}
