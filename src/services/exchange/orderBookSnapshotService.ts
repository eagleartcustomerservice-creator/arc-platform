import { randomUUID } from 'crypto';

export class OrderBookSnapshotService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  takeSnapshot(listingId: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();

    // Best bid (highest buy price)
    const bestBid = this.db.prepare(
      `SELECT MAX(price_per_share_usd) as price FROM share_orders WHERE listing_id = ? AND order_type = 'buy' AND order_status IN ('open','partially_filled')`,
    ).get(listingId) as any;

    // Best ask (lowest sell price)
    const bestAsk = this.db.prepare(
      `SELECT MIN(price_per_share_usd) as price FROM share_orders WHERE listing_id = ? AND order_type = 'sell' AND order_status IN ('open','partially_filled')`,
    ).get(listingId) as any;

    // Bid depth
    const bidDepth = this.db.prepare(`
      SELECT SUM(shares_remaining) as shares, SUM(shares_remaining * price_per_share_usd) as usd, COUNT(*) as orders
      FROM share_orders WHERE listing_id = ? AND order_type = 'buy' AND order_status IN ('open','partially_filled')
    `).get(listingId) as any;

    // Ask depth
    const askDepth = this.db.prepare(`
      SELECT SUM(shares_remaining) as shares, SUM(shares_remaining * price_per_share_usd) as usd, COUNT(*) as orders
      FROM share_orders WHERE listing_id = ? AND order_type = 'sell' AND order_status IN ('open','partially_filled')
    `).get(listingId) as any;

    const bidPrice = bestBid?.price ?? null;
    const askPrice = bestAsk?.price ?? null;
    const spreadUsd = (bidPrice && askPrice) ? askPrice - bidPrice : null;
    const midPrice = (bidPrice && askPrice) ? (bidPrice + askPrice) / 2 : bidPrice ?? askPrice ?? null;
    const spreadPct = midPrice ? (spreadUsd ?? 0) / midPrice * 100 : null;

    this.db.prepare(`
      INSERT INTO order_book_snapshots (snapshot_id, listing_id, snapshot_at,
        best_bid_price, bid_depth_shares, bid_depth_usd, bid_order_count,
        best_ask_price, ask_depth_shares, ask_depth_usd, ask_order_count,
        spread_usd, spread_pct, mid_price)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, listingId, now,
      bidPrice, bidDepth?.shares ?? 0, bidDepth?.usd ?? 0, bidDepth?.orders ?? 0,
      askPrice, askDepth?.shares ?? 0, askDepth?.usd ?? 0, askDepth?.orders ?? 0,
      spreadUsd, spreadPct, midPrice);

    return this.db.prepare('SELECT * FROM order_book_snapshots WHERE snapshot_id = ?').get(id);
  }

  runSnapshotCycle(): number {
    const listings = this.db.prepare("SELECT listing_id FROM fractional_listings WHERE status IN ('active','fully_funded')").all() as any[];
    for (const l of listings) {
      this.takeSnapshot(l.listing_id);
    }
    return listings.length;
  }

  getSnapshots(listingId: string, limit: number = 50): any[] {
    return this.db.prepare('SELECT * FROM order_book_snapshots WHERE listing_id = ? ORDER BY snapshot_at DESC LIMIT ?').all(listingId, limit);
  }

  getCurrentDepth(listingId: string): { bids: any[]; asks: any[]; spread: number | null; midPrice: number | null } {
    const bids = this.db.prepare(`
      SELECT price_per_share_usd as price, SUM(shares_remaining) as shares, COUNT(*) as orders
      FROM share_orders WHERE listing_id = ? AND order_type = 'buy' AND order_status IN ('open','partially_filled')
      GROUP BY price_per_share_usd ORDER BY price_per_share_usd DESC LIMIT 10
    `).all(listingId);

    const asks = this.db.prepare(`
      SELECT price_per_share_usd as price, SUM(shares_remaining) as shares, COUNT(*) as orders
      FROM share_orders WHERE listing_id = ? AND order_type = 'sell' AND order_status IN ('open','partially_filled')
      GROUP BY price_per_share_usd ORDER BY price_per_share_usd ASC LIMIT 10
    `).all(listingId);

    const bestBid = bids.length > 0 ? (bids[0] as any).price : null;
    const bestAsk = asks.length > 0 ? (asks[0] as any).price : null;
    const spread = (bestBid && bestAsk) ? bestAsk - bestBid : null;
    const midPrice = (bestBid && bestAsk) ? (bestBid + bestAsk) / 2 : null;

    return { bids, asks, spread, midPrice };
  }
}
