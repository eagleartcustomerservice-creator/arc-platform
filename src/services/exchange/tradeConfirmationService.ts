import { randomUUID } from 'crypto';

export class TradeConfirmationService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  generateConfirmation(tradeId: string): any {
    const trade = this.db.prepare('SELECT * FROM trade_executions WHERE trade_id = ?').get(tradeId) as any;
    if (!trade) return null;

    const id = randomUUID();
    const now = new Date().toISOString();

    const confirmation = {
      trade_id: tradeId,
      listing_id: trade.listing_id,
      buyer_id: trade.buyer_person_id,
      seller_id: trade.seller_person_id,
      shares: trade.shares_quantity ?? trade.shares_traded,
      price_per_share: trade.price_per_share_usd,
      total_value: trade.total_value_usd ?? (trade.shares_quantity ?? trade.shares_traded) * trade.price_per_share_usd,
      buyer_fee: trade.buyer_platform_fee_usd ?? 0,
      seller_fee: trade.seller_platform_fee_usd ?? 0,
      settlement_status: trade.settlement_status ?? 'completed',
      matched_at: trade.matched_at,
      confirmed_at: now,
    };

    this.db.prepare(`
      INSERT INTO exchange_trade_confirmations (
        confirmation_id, trade_id, listing_id, buyer_id, seller_id,
        shares, price_per_share, total_value, buyer_fee, seller_fee,
        settlement_status, confirmation_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, tradeId, confirmation.listing_id,
      confirmation.buyer_id, confirmation.seller_id,
      confirmation.shares, confirmation.price_per_share, confirmation.total_value,
      confirmation.buyer_fee, confirmation.seller_fee,
      confirmation.settlement_status, JSON.stringify(confirmation), now,
    );

    return this.db.prepare('SELECT * FROM exchange_trade_confirmations WHERE confirmation_id = ?').get(id);
  }

  getConfirmation(tradeId: string): any {
    return this.db.prepare('SELECT * FROM exchange_trade_confirmations WHERE trade_id = ?').get(tradeId) ?? null;
  }

  getTraderConfirmations(personId: string, limit: number = 50): any[] {
    return this.db.prepare(
      'SELECT * FROM exchange_trade_confirmations WHERE buyer_id = ? OR seller_id = ? ORDER BY created_at DESC LIMIT ?',
    ).all(personId, personId, limit);
  }

  generateSettlementReport(listingId: string, date?: string): {
    listingId: string; date: string; totalTrades: number; totalVolume: number;
    totalValueUsd: number; totalFeesUsd: number; confirmationsGenerated: number;
  } {
    const targetDate = date ?? new Date().toISOString().slice(0, 10);
    const dayStart = `${targetDate}T00:00:00Z`;
    const dayEnd = `${targetDate}T23:59:59Z`;

    const stats = this.db.prepare(`
      SELECT COUNT(*) as trades,
        SUM(shares_quantity) as volume,
        SUM(total_value_usd) as value,
        SUM(COALESCE(buyer_platform_fee_usd, 0) + COALESCE(seller_platform_fee_usd, 0)) as fees
      FROM trade_executions WHERE listing_id = ? AND matched_at BETWEEN ? AND ?
    `).get(listingId, dayStart, dayEnd) as any;

    // Auto-generate confirmations for unconfirmed trades
    const unconfirmed = this.db.prepare(`
      SELECT trade_id FROM trade_executions
      WHERE listing_id = ? AND matched_at BETWEEN ? AND ?
      AND trade_id NOT IN (SELECT trade_id FROM exchange_trade_confirmations)
    `).all(listingId, dayStart, dayEnd) as any[];

    let generated = 0;
    for (const t of unconfirmed) {
      if (this.generateConfirmation(t.trade_id)) generated++;
    }

    return {
      listingId,
      date: targetDate,
      totalTrades: stats?.trades ?? 0,
      totalVolume: stats?.volume ?? 0,
      totalValueUsd: stats?.value ?? 0,
      totalFeesUsd: stats?.fees ?? 0,
      confirmationsGenerated: generated,
    };
  }
}
