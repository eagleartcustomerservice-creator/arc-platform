import { randomUUID } from 'crypto';

export class OHLCAggregationService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  aggregateCandles(listingId: string, periodType: string): number {
    // Determine period duration in milliseconds
    const durations: Record<string, number> = { '1min': 60000, '5min': 300000, '15min': 900000, '1hour': 3600000, '1day': 86400000 };
    const duration = durations[periodType] ?? 60000;

    // Get trades not yet aggregated (since last candle)
    const lastCandle = this.db.prepare(
      'SELECT timestamp FROM share_price_history WHERE listing_id = ? AND period_type = ? ORDER BY timestamp DESC LIMIT 1',
    ).get(listingId, periodType) as any;

    const since = lastCandle?.timestamp ?? '1970-01-01T00:00:00Z';

    const trades = this.db.prepare(`
      SELECT price_per_share_usd, shares_quantity, total_value_usd, matched_at
      FROM trade_executions WHERE listing_id = ? AND matched_at > ? ORDER BY matched_at
    `).all(listingId, since) as any[];

    if (trades.length === 0) return 0;

    // Group trades into period buckets
    const buckets = new Map<string, any[]>();
    for (const trade of trades) {
      const t = new Date(trade.matched_at).getTime();
      const bucketStart = new Date(Math.floor(t / duration) * duration).toISOString();
      if (!buckets.has(bucketStart)) buckets.set(bucketStart, []);
      buckets.get(bucketStart)!.push(trade);
    }

    // Create candle for each bucket
    let count = 0;
    for (const [timestamp, bucketTrades] of buckets) {
      const prices = bucketTrades.map((t: any) => t.price_per_share_usd);
      const open = prices[0];
      const close = prices[prices.length - 1];
      const high = Math.max(...prices);
      const low = Math.min(...prices);
      const volumeShares = bucketTrades.reduce((s: number, t: any) => s + t.shares_quantity, 0);
      const volumeUsd = bucketTrades.reduce((s: number, t: any) => s + (t.total_value_usd ?? t.shares_quantity * t.price_per_share_usd), 0);

      this.db.prepare(`
        INSERT INTO share_price_history (price_id, listing_id, timestamp, price_per_share_usd, volume_shares, volume_usd, period_type, open_price, high_price, low_price, close_price, trade_count)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(randomUUID(), listingId, timestamp, close, volumeShares, volumeUsd, periodType, open, high, low, close, bucketTrades.length);
      count++;
    }

    this.logger.info?.({ listing_id: listingId, period: periodType, candles: count }, 'OHLC candles aggregated');
    return count;
  }

  runAggregation(periodType?: string): number {
    const listings = this.db.prepare("SELECT listing_id FROM fractional_listings WHERE status IN ('active','fully_funded')").all() as any[];
    const periods = periodType ? [periodType] : ['1min', '5min', '15min', '1hour', '1day'];
    let total = 0;

    for (const l of listings) {
      for (const p of periods) {
        total += this.aggregateCandles(l.listing_id, p);
      }
    }
    return total;
  }

  getCandles(listingId: string, periodType: string, limit: number = 100): any[] {
    return this.db.prepare(
      'SELECT * FROM share_price_history WHERE listing_id = ? AND period_type = ? ORDER BY timestamp DESC LIMIT ?',
    ).all(listingId, periodType, limit);
  }

  getLatestPrice(listingId: string): number | null {
    const trade = this.db.prepare(
      'SELECT price_per_share_usd FROM trade_executions WHERE listing_id = ? ORDER BY matched_at DESC LIMIT 1',
    ).get(listingId) as any;
    return trade?.price_per_share_usd ?? null;
  }

  get24hChange(listingId: string): { currentPrice: number | null; previousPrice: number | null; changeUsd: number; changePct: number; volume24h: number } {
    const yesterday = new Date(Date.now() - 86400000).toISOString();

    const current = this.getLatestPrice(listingId);
    const previous = this.db.prepare(
      'SELECT price_per_share_usd FROM trade_executions WHERE listing_id = ? AND matched_at <= ? ORDER BY matched_at DESC LIMIT 1',
    ).get(listingId, yesterday) as any;

    const prevPrice = previous?.price_per_share_usd ?? current;
    const changeUsd = (current ?? 0) - (prevPrice ?? 0);
    const changePct = prevPrice ? (changeUsd / prevPrice) * 100 : 0;

    const vol = this.db.prepare(
      'SELECT SUM(shares_quantity) as v FROM trade_executions WHERE listing_id = ? AND matched_at >= ?',
    ).get(listingId, yesterday) as any;

    return { currentPrice: current, previousPrice: prevPrice, changeUsd, changePct, volume24h: vol?.v ?? 0 };
  }
}
