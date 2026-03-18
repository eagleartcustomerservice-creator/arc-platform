import { randomUUID } from 'crypto';

export class PositionLimitService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  checkPositionLimit(listingId: string, personId: string, orderShares: number, kycLevel: string = 'none'): { allowed: boolean; reason: string; currentPosition: number; limit: number } {
    const currentPosition = this.getCurrentPosition(listingId, personId);
    const limit = this.getLimit(listingId, kycLevel);

    if (limit === null) {
      return { allowed: true, reason: 'No position limit configured', currentPosition, limit: 0 };
    }

    const projectedPosition = currentPosition + orderShares;
    if (projectedPosition > limit.max_shares) {
      // Log risk event
      this.db.prepare(`
        INSERT INTO exchange_risk_events (event_id, listing_id, event_type, severity, description, metadata_json, created_at)
        VALUES (?, ?, 'position_limit_exceeded', 'warning', ?, ?, ?)
      `).run(randomUUID(), listingId, `Position limit exceeded: ${projectedPosition}/${limit.max_shares} shares`, JSON.stringify({ person_id: personId, current: currentPosition, order: orderShares, limit: limit.max_shares }), new Date().toISOString());

      return { allowed: false, reason: `Position limit exceeded: would hold ${projectedPosition} shares (max ${limit.max_shares})`, currentPosition, limit: limit.max_shares };
    }

    // Check percentage limit if configured
    if (limit.max_pct_of_total) {
      const listing = this.db.prepare('SELECT total_shares FROM fractional_listings WHERE listing_id = ?').get(listingId) as any;
      if (listing) {
        const maxByPct = Math.floor(listing.total_shares * limit.max_pct_of_total);
        if (projectedPosition > maxByPct) {
          return { allowed: false, reason: `Position percentage limit exceeded: would hold ${((projectedPosition / listing.total_shares) * 100).toFixed(1)}% (max ${(limit.max_pct_of_total * 100).toFixed(0)}%)`, currentPosition, limit: maxByPct };
        }
      }
    }

    return { allowed: true, reason: 'Within position limits', currentPosition, limit: limit.max_shares };
  }

  getCurrentPosition(listingId: string, personId: string): number {
    // Shares held
    const held = this.db.prepare(
      'SELECT shares_owned FROM fractional_shareholders WHERE listing_id = ? AND person_id = ?',
    ).get(listingId, personId) as any;

    // Open buy orders
    const openBuys = this.db.prepare(
      `SELECT SUM(shares_remaining) as s FROM share_orders WHERE listing_id = ? AND person_id = ? AND order_type = 'buy' AND order_status IN ('open','partially_filled')`,
    ).get(listingId, personId) as any;

    return (held?.shares_owned ?? 0) + (openBuys?.s ?? 0);
  }

  getLimit(listingId: string, kycLevel: string): any {
    // Check listing-specific limit first
    let limit = this.db.prepare(
      `SELECT * FROM exchange_position_limits WHERE listing_id = ? AND kyc_level = ? AND status = 'active'`,
    ).get(listingId, kycLevel) as any;

    // Fall back to global default
    if (!limit) {
      limit = this.db.prepare(
        `SELECT * FROM exchange_position_limits WHERE listing_id IS NULL AND kyc_level = ? AND status = 'active'`,
      ).get(kycLevel) as any;
    }

    return limit ?? null;
  }

  setLimit(listingId: string | null, kycLevel: string, maxShares: number, maxPctOfTotal?: number): any {
    const id = randomUUID();
    const now = new Date().toISOString();

    // Deactivate existing limit for this listing+level
    if (listingId) {
      this.db.prepare('UPDATE exchange_position_limits SET status = ? WHERE listing_id = ? AND kyc_level = ?').run('disabled', listingId, kycLevel);
    }

    this.db.prepare(`
      INSERT INTO exchange_position_limits (limit_id, listing_id, kyc_level, max_shares, max_pct_of_total, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'active', ?)
    `).run(id, listingId, kycLevel, maxShares, maxPctOfTotal ?? null, now);

    return this.db.prepare('SELECT * FROM exchange_position_limits WHERE limit_id = ?').get(id);
  }
}
