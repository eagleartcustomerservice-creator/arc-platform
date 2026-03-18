import { randomUUID } from 'crypto';

export class AdvancedOrderService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  placeStopOrder(params: {
    listingId: string; personId: string; orderType: 'buy' | 'sell';
    shares: number; stopPrice: number; limitPrice?: number;
  }): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    const subtype = params.limitPrice ? 'stop_limit' : 'stop';
    const price = params.limitPrice ?? params.stopPrice;
    const totalValue = price * params.shares;

    this.db.prepare(`
      INSERT INTO share_orders (order_id, listing_id, person_id, order_type, shares_quantity, shares_filled, shares_remaining,
        price_per_share_usd, total_value_usd, is_limit_order, order_status, order_subtype, stop_price, time_in_force, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'open', ?, ?, 'GTC', ?, ?)
    `).run(id, params.listingId, params.personId, params.orderType, params.shares, params.shares,
      price, totalValue, params.limitPrice ? 1 : 0, subtype, params.stopPrice, now, now);

    this.logger.info?.({ order_id: id, subtype, stop_price: params.stopPrice }, 'Stop order placed');
    return this.db.prepare('SELECT * FROM share_orders WHERE order_id = ?').get(id);
  }

  checkStopTriggers(listingId: string): number {
    // Get latest trade price
    const lastTrade = this.db.prepare(
      'SELECT price_per_share_usd FROM trade_executions WHERE listing_id = ? ORDER BY matched_at DESC LIMIT 1',
    ).get(listingId) as any;

    if (!lastTrade) return 0;
    const currentPrice = lastTrade.price_per_share_usd;

    // Find triggered stop orders:
    // Buy stops: trigger when price >= stop_price
    // Sell stops: trigger when price <= stop_price
    const triggeredBuys = this.db.prepare(`
      SELECT order_id FROM share_orders
      WHERE listing_id = ? AND order_subtype IN ('stop','stop_limit') AND order_type = 'buy'
      AND order_status = 'open' AND stop_price IS NOT NULL AND ? >= stop_price
    `).all(listingId, currentPrice) as any[];

    const triggeredSells = this.db.prepare(`
      SELECT order_id FROM share_orders
      WHERE listing_id = ? AND order_subtype IN ('stop','stop_limit') AND order_type = 'sell'
      AND order_status = 'open' AND stop_price IS NOT NULL AND ? <= stop_price
    `).all(listingId, currentPrice) as any[];

    const triggered = [...triggeredBuys, ...triggeredSells];
    const now = new Date().toISOString();

    // Convert stop orders to regular orders (remove stop_price, set subtype to standard)
    for (const order of triggered) {
      this.db.prepare(
        "UPDATE share_orders SET order_subtype = 'standard', stop_price = NULL, updated_at = ? WHERE order_id = ?",
      ).run(now, order.order_id);
    }

    if (triggered.length > 0) {
      this.logger.info?.({ listing_id: listingId, triggered: triggered.length, price: currentPrice }, 'Stop orders triggered');
    }

    return triggered.length;
  }

  placeIOCOrder(params: {
    listingId: string; personId: string; orderType: 'buy' | 'sell';
    shares: number; pricePerShare: number;
  }): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    const totalValue = params.pricePerShare * params.shares;

    this.db.prepare(`
      INSERT INTO share_orders (order_id, listing_id, person_id, order_type, shares_quantity, shares_filled, shares_remaining,
        price_per_share_usd, total_value_usd, is_limit_order, order_status, order_subtype, time_in_force, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, 1, 'open', 'standard', 'IOC', ?, ?)
    `).run(id, params.listingId, params.personId, params.orderType, params.shares, params.shares,
      params.pricePerShare, totalValue, now, now);

    // IOC: attempt match, then cancel unfilled remainder
    // (Matching would be done by OrderMatchingEngine — here we just set the TIF flag)
    // After matching, any shares_remaining > 0 should be cancelled

    this.logger.info?.({ order_id: id, tif: 'IOC' }, 'IOC order placed');
    return this.db.prepare('SELECT * FROM share_orders WHERE order_id = ?').get(id);
  }

  placeFOKOrder(params: {
    listingId: string; personId: string; orderType: 'buy' | 'sell';
    shares: number; pricePerShare: number;
  }): any {
    // FOK: check if full fill is possible before placing
    const side = params.orderType === 'buy' ? 'sell' : 'buy';
    const priceOp = params.orderType === 'buy' ? '<=' : '>=';

    const available = this.db.prepare(`
      SELECT SUM(shares_remaining) as total FROM share_orders
      WHERE listing_id = ? AND order_type = ? AND order_status IN ('open','partially_filled')
      AND price_per_share_usd ${priceOp} ?
    `).get(params.listingId, side, params.pricePerShare) as any;

    if ((available?.total ?? 0) < params.shares) {
      this.logger.info?.({ listing_id: params.listingId, requested: params.shares, available: available?.total ?? 0 }, 'FOK order rejected — insufficient liquidity');
      return null; // Can't fill entirely — reject
    }

    const id = randomUUID();
    const now = new Date().toISOString();
    const totalValue = params.pricePerShare * params.shares;

    this.db.prepare(`
      INSERT INTO share_orders (order_id, listing_id, person_id, order_type, shares_quantity, shares_filled, shares_remaining,
        price_per_share_usd, total_value_usd, is_limit_order, order_status, order_subtype, time_in_force, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, 1, 'open', 'standard', 'FOK', ?, ?)
    `).run(id, params.listingId, params.personId, params.orderType, params.shares, params.shares,
      params.pricePerShare, totalValue, now, now);

    this.logger.info?.({ order_id: id, tif: 'FOK' }, 'FOK order placed');
    return this.db.prepare('SELECT * FROM share_orders WHERE order_id = ?').get(id);
  }

  cancelIOCRemainders(): number {
    const now = new Date().toISOString();
    const result = this.db.prepare(`
      UPDATE share_orders SET order_status = 'cancelled', cancelled_at = ?
      WHERE time_in_force = 'IOC' AND order_status IN ('open','partially_filled') AND shares_remaining > 0
    `).run(now);
    return result.changes;
  }

  getOrdersByType(listingId: string, subtype?: string): any[] {
    if (subtype) {
      return this.db.prepare('SELECT * FROM share_orders WHERE listing_id = ? AND order_subtype = ? ORDER BY created_at DESC').all(listingId, subtype);
    }
    return this.db.prepare('SELECT * FROM share_orders WHERE listing_id = ? ORDER BY created_at DESC').all(listingId);
  }
}
