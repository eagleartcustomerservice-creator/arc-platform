import { randomUUID } from 'crypto';

export class TradeSurveillanceService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  detectSpoofing(listingId: string, windowMinutes: number = 5): any[] {
    const since = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();

    // Find persons who placed AND cancelled multiple orders quickly
    const suspicious = this.db.prepare(`
      SELECT person_id, COUNT(*) as cancelled_count
      FROM share_orders
      WHERE listing_id = ? AND order_status = 'cancelled' AND cancelled_at >= ?
      GROUP BY person_id
      HAVING cancelled_count >= 3
    `).all(listingId, since) as any[];

    for (const s of suspicious) {
      this.flagActivity(s.person_id, listingId, 'spoofing', 'high',
        `${s.cancelled_count} orders cancelled within ${windowMinutes}min — potential spoofing`,
        { cancelled_count: s.cancelled_count, window_minutes: windowMinutes },
      );
    }

    return suspicious;
  }

  detectPumpAndDump(listingId: string, windowHours: number = 24): { detected: boolean; priceChange: number; volumeSpike: boolean } {
    const since = new Date(Date.now() - windowHours * 60 * 60 * 1000).toISOString();

    const trades = this.db.prepare(`
      SELECT price_per_share_usd, shares_quantity, matched_at FROM trade_executions
      WHERE listing_id = ? AND matched_at >= ? ORDER BY matched_at
    `).all(listingId, since) as any[];

    if (trades.length < 4) return { detected: false, priceChange: 0, volumeSpike: false };

    const firstPrice = trades[0].price_per_share_usd;
    const maxPrice = Math.max(...trades.map((t: any) => t.price_per_share_usd));
    const lastPrice = trades[trades.length - 1].price_per_share_usd;

    const runUp = firstPrice > 0 ? ((maxPrice - firstPrice) / firstPrice) * 100 : 0;
    const dropFromPeak = maxPrice > 0 ? ((maxPrice - lastPrice) / maxPrice) * 100 : 0;

    // Pump and dump: >50% run-up followed by >30% drop
    const detected = runUp > 50 && dropFromPeak > 30;

    // Volume spike: current window volume > 3x average
    const avgVolume = this.db.prepare(`
      SELECT AVG(shares_quantity) as avg FROM trade_executions WHERE listing_id = ?
    `).get(listingId) as any;
    const windowVolume = trades.reduce((s: number, t: any) => s + t.shares_quantity, 0);
    const volumeSpike = avgVolume?.avg ? windowVolume > avgVolume.avg * 3 * trades.length : false;

    if (detected) {
      this.flagActivity(null, listingId, 'pump_dump', 'critical',
        `Potential pump-and-dump: ${runUp.toFixed(1)}% run-up, ${dropFromPeak.toFixed(1)}% drop`,
        { run_up_pct: runUp, drop_pct: dropFromPeak, volume_spike: volumeSpike, trades: trades.length },
      );
    }

    return { detected, priceChange: runUp, volumeSpike };
  }

  detectLayering(listingId: string): any[] {
    // Layering: same person, multiple orders at incrementally different prices
    const suspicious = this.db.prepare(`
      SELECT person_id, order_type, COUNT(*) as order_count, GROUP_CONCAT(price_per_share_usd) as prices
      FROM share_orders
      WHERE listing_id = ? AND order_status IN ('open','partially_filled')
      GROUP BY person_id, order_type
      HAVING order_count >= 4
    `).all(listingId) as any[];

    for (const s of suspicious) {
      this.flagActivity(s.person_id, listingId, 'layering', 'high',
        `${s.order_count} ${s.order_type} orders at different prices — potential layering`,
        { order_count: s.order_count, prices: s.prices },
      );
    }

    return suspicious;
  }

  runSurveillanceScan(listingId?: string): { spoofing: number; pumpDump: number; layering: number } {
    let listings: any[];
    if (listingId) {
      listings = [{ listing_id: listingId }];
    } else {
      listings = this.db.prepare("SELECT listing_id FROM fractional_listings WHERE status IN ('active','fully_funded')").all() as any[];
    }

    let spoofing = 0, pumpDump = 0, layering = 0;

    for (const l of listings) {
      spoofing += this.detectSpoofing(l.listing_id).length;
      const pd = this.detectPumpAndDump(l.listing_id);
      if (pd.detected) pumpDump++;
      layering += this.detectLayering(l.listing_id).length;
    }

    this.logger.info?.({ spoofing, pumpDump, layering }, 'Surveillance scan completed');
    return { spoofing, pumpDump, layering };
  }

  getSurveillanceReport(since?: string): any[] {
    if (since) {
      return this.db.prepare('SELECT * FROM exchange_suspicious_activities WHERE created_at >= ? ORDER BY created_at DESC').all(since);
    }
    return this.db.prepare('SELECT * FROM exchange_suspicious_activities ORDER BY created_at DESC LIMIT 100').all();
  }

  private flagActivity(personId: string | null, listingId: string | null, type: string, severity: string, description: string, evidence?: Record<string, unknown>): void {
    this.db.prepare(`
      INSERT INTO exchange_suspicious_activities (activity_id, person_id, listing_id, activity_type, severity, description, evidence_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), personId ?? 'unknown', listingId, type, severity, description, evidence ? JSON.stringify(evidence) : null, new Date().toISOString());
  }
}
