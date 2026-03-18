import { randomUUID } from 'crypto';

export class TaxLotService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  recordPurchase(personId: string, listingId: string, shares: number, costCents: number, tradeId?: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    const costPerShare = Math.round(costCents / shares);

    this.db.prepare(`
      INSERT INTO exchange_tax_lots (lot_id, person_id, listing_id, shares, cost_basis_cents, cost_per_share_cents, acquired_at, status, trade_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)
    `).run(id, personId, listingId, shares, costCents, costPerShare, now, tradeId ?? null, now);

    return this.db.prepare('SELECT * FROM exchange_tax_lots WHERE lot_id = ?').get(id);
  }

  recordSale(personId: string, listingId: string, sharesToSell: number, proceedsCents: number, method: 'FIFO' | 'LIFO' = 'FIFO'): {
    totalGainCents: number; lotsUsed: number; shortTerm: number; longTerm: number;
  } {
    const orderBy = method === 'FIFO' ? 'acquired_at ASC' : 'acquired_at DESC';
    const lots = this.db.prepare(
      `SELECT * FROM exchange_tax_lots WHERE person_id = ? AND listing_id = ? AND status IN ('open','partially_sold') ORDER BY ${orderBy}`,
    ).all(personId, listingId) as any[];

    let remaining = sharesToSell;
    let totalGain = 0;
    let lotsUsed = 0;
    let shortTerm = 0;
    let longTerm = 0;
    const now = new Date();
    const oneYear = 365 * 24 * 60 * 60 * 1000;
    const proceedsPerShare = Math.round(proceedsCents / sharesToSell);

    for (const lot of lots) {
      if (remaining <= 0) break;

      const available = lot.shares - lot.sold_shares;
      const selling = Math.min(available, remaining);
      const costForSold = selling * lot.cost_per_share_cents;
      const proceedsForSold = selling * proceedsPerShare;
      const gain = proceedsForSold - costForSold;

      const holdingMs = now.getTime() - new Date(lot.acquired_at).getTime();
      if (holdingMs > oneYear) { longTerm += gain; } else { shortTerm += gain; }

      const newSoldShares = lot.sold_shares + selling;
      const newStatus = newSoldShares >= lot.shares ? 'closed' : 'partially_sold';

      this.db.prepare(
        'UPDATE exchange_tax_lots SET sold_shares = ?, realized_gain_cents = realized_gain_cents + ?, status = ? WHERE lot_id = ?',
      ).run(newSoldShares, gain, newStatus, lot.lot_id);

      totalGain += gain;
      remaining -= selling;
      lotsUsed++;
    }

    this.logger.info?.({ person_id: personId, listing_id: listingId, shares_sold: sharesToSell - remaining, gain: totalGain, method }, 'Sale recorded against tax lots');
    return { totalGainCents: totalGain, lotsUsed, shortTerm, longTerm };
  }

  getOpenLots(personId: string, listingId?: string): any[] {
    if (listingId) {
      return this.db.prepare(
        "SELECT * FROM exchange_tax_lots WHERE person_id = ? AND listing_id = ? AND status IN ('open','partially_sold') ORDER BY acquired_at",
      ).all(personId, listingId);
    }
    return this.db.prepare(
      "SELECT * FROM exchange_tax_lots WHERE person_id = ? AND status IN ('open','partially_sold') ORDER BY acquired_at",
    ).all(personId);
  }

  getCostBasis(personId: string, listingId: string): { totalCostCents: number; totalShares: number; avgCostPerShareCents: number; unrealizedGainCents: number } {
    const lots = this.getOpenLots(personId, listingId);
    let totalCost = 0;
    let totalShares = 0;

    for (const lot of lots) {
      const remaining = lot.shares - lot.sold_shares;
      totalCost += remaining * lot.cost_per_share_cents;
      totalShares += remaining;
    }

    // Get current price for unrealized gain
    const lastTrade = this.db.prepare(
      'SELECT price_per_share_usd FROM trade_executions WHERE listing_id = ? ORDER BY matched_at DESC LIMIT 1',
    ).get(listingId) as any;

    const currentPriceCents = Math.round((lastTrade?.price_per_share_usd ?? 0) * 100);
    const marketValue = totalShares * currentPriceCents;
    const unrealized = marketValue - totalCost;

    return {
      totalCostCents: totalCost,
      totalShares,
      avgCostPerShareCents: totalShares > 0 ? Math.round(totalCost / totalShares) : 0,
      unrealizedGainCents: unrealized,
    };
  }

  getTaxReport(personId: string, year: number): {
    year: number; totalRealizedGainCents: number; shortTermGainCents: number; longTermGainCents: number;
    lotsClosedCount: number; transactions: any[];
  } {
    const yearStart = `${year}-01-01`;
    const yearEnd = `${year}-12-31`;

    const closed = this.db.prepare(
      "SELECT * FROM exchange_tax_lots WHERE person_id = ? AND status = 'closed' AND acquired_at >= ? AND acquired_at <= ? ORDER BY acquired_at",
    ).all(personId, yearStart, yearEnd) as any[];

    let totalGain = 0;
    let shortTerm = 0;
    let longTerm = 0;

    for (const lot of closed) {
      totalGain += lot.realized_gain_cents;
      // Approximate: if lot was held > 1 year, long-term
      const acquired = new Date(lot.acquired_at).getTime();
      const oneYear = 365 * 24 * 60 * 60 * 1000;
      if (Date.now() - acquired > oneYear) { longTerm += lot.realized_gain_cents; } else { shortTerm += lot.realized_gain_cents; }
    }

    return {
      year,
      totalRealizedGainCents: totalGain,
      shortTermGainCents: shortTerm,
      longTermGainCents: longTerm,
      lotsClosedCount: closed.length,
      transactions: closed,
    };
  }
}
