import { randomUUID } from 'crypto';

export class ListingControlService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  suspendListing(listingId: string, reason: string, suspendedBy: string): any {
    const now = new Date().toISOString();

    // Cancel all open orders for this listing
    this.db.prepare(
      `UPDATE share_orders SET order_status = 'cancelled', cancelled_at = ? WHERE listing_id = ? AND order_status IN ('open','partially_filled')`,
    ).run(now, listingId);

    // Log risk event
    this.db.prepare(`
      INSERT INTO exchange_risk_events (event_id, listing_id, event_type, severity, description, metadata_json, created_at)
      VALUES (?, ?, 'listing_halted', 'critical', ?, ?, ?)
    `).run(randomUUID(), listingId, `Listing suspended: ${reason}`, JSON.stringify({ suspended_by: suspendedBy, reason }), now);

    this.logger.info?.({ listing_id: listingId, reason, suspended_by: suspendedBy }, 'Listing suspended');
    return { listingId, suspended: true, reason };
  }

  resumeListing(listingId: string, resumedBy: string): any {
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO exchange_risk_events (event_id, listing_id, event_type, severity, description, metadata_json, created_at)
      VALUES (?, ?, 'listing_resumed', 'info', 'Listing resumed for trading', ?, ?)
    `).run(randomUUID(), listingId, JSON.stringify({ resumed_by: resumedBy }), now);

    this.logger.info?.({ listing_id: listingId, resumed_by: resumedBy }, 'Listing resumed');
    return { listingId, resumed: true };
  }

  getListingTradingStatus(listingId: string): { tradeable: boolean; status: string; reason: string | null } {
    // Check circuit breaker
    const breaker = this.db.prepare(
      'SELECT status, halt_reason FROM exchange_circuit_breakers WHERE listing_id = ?',
    ).get(listingId) as any;

    if (breaker && breaker.status === 'halted') {
      return { tradeable: false, status: 'halted', reason: breaker.halt_reason };
    }

    // Check listing status
    const listing = this.db.prepare('SELECT status FROM fractional_listings WHERE listing_id = ?').get(listingId) as any;
    if (!listing) return { tradeable: false, status: 'not_found', reason: null };
    if (listing.status !== 'active' && listing.status !== 'fully_funded') {
      return { tradeable: false, status: listing.status, reason: `Listing status: ${listing.status}` };
    }

    // Check recent suspension events
    const suspension = this.db.prepare(`
      SELECT description FROM exchange_risk_events WHERE listing_id = ? AND event_type = 'listing_halted'
      AND NOT EXISTS (SELECT 1 FROM exchange_risk_events e2 WHERE e2.listing_id = ? AND e2.event_type = 'listing_resumed' AND e2.created_at > exchange_risk_events.created_at)
      ORDER BY created_at DESC LIMIT 1
    `).get(listingId, listingId) as any;

    if (suspension) {
      return { tradeable: false, status: 'suspended', reason: suspension.description };
    }

    return { tradeable: true, status: 'active', reason: null };
  }

  getActiveListings(): any[] {
    return this.db.prepare(`
      SELECT fl.listing_id, fl.listing_title, fl.status, fl.total_shares, fl.sold_shares, fl.price_per_share_usd
      FROM fractional_listings fl
      WHERE fl.status IN ('active','fully_funded')
      AND NOT EXISTS (
        SELECT 1 FROM exchange_circuit_breakers cb WHERE cb.listing_id = fl.listing_id AND cb.status = 'halted'
      )
    `).all();
  }

  getRiskEvents(listingId?: string, limit: number = 50): any[] {
    if (listingId) {
      return this.db.prepare('SELECT * FROM exchange_risk_events WHERE listing_id = ? ORDER BY created_at DESC LIMIT ?').all(listingId, limit);
    }
    return this.db.prepare('SELECT * FROM exchange_risk_events ORDER BY created_at DESC LIMIT ?').all(limit);
  }
}
