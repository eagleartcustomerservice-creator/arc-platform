import { randomUUID } from 'crypto';

export class WashTradingDetector {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  detectWashTrade(trade: any): boolean {
    // Wash trade: same person on both sides
    if (trade.buyer_person_id === trade.seller_person_id) {
      this.flagSuspiciousActivity(trade.buyer_person_id, trade.listing_id, 'wash_trade', 'critical',
        `Self-dealing detected: same person (${trade.buyer_person_id}) on both sides of trade ${trade.trade_id}`,
        { trade_id: trade.trade_id, shares: trade.shares_quantity, price: trade.price_per_share_usd },
      );
      return true;
    }
    return false;
  }

  scanRecentTrades(listingId: string, windowMinutes: number = 30): any[] {
    const since = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();
    const trades = this.db.prepare(`
      SELECT * FROM trade_executions WHERE listing_id = ? AND matched_at >= ? ORDER BY matched_at
    `).all(listingId, since) as any[];

    const flagged: any[] = [];
    for (const trade of trades) {
      if (this.detectWashTrade(trade)) {
        flagged.push(trade);
      }
    }

    // Also check for near-wash: same person, opposite sides, very close in time
    const personTrades = new Map<string, any[]>();
    for (const trade of trades) {
      for (const pid of [trade.buyer_person_id, trade.seller_person_id]) {
        if (!personTrades.has(pid)) personTrades.set(pid, []);
        personTrades.get(pid)!.push(trade);
      }
    }

    for (const [personId, pts] of personTrades) {
      if (pts.length >= 3) {
        // Person involved in 3+ trades in window — flag as unusual volume
        const buys = pts.filter((t: any) => t.buyer_person_id === personId).length;
        const sells = pts.filter((t: any) => t.seller_person_id === personId).length;
        if (buys > 0 && sells > 0) {
          this.flagSuspiciousActivity(personId, listingId, 'wash_trade', 'high',
            `Person involved in ${buys} buys and ${sells} sells within ${windowMinutes}min window`,
            { trade_count: pts.length, buys, sells },
          );
          flagged.push(...pts.filter(t => !flagged.includes(t)));
        }
      }
    }

    return flagged;
  }

  flagSuspiciousActivity(personId: string, listingId: string | null, activityType: string, severity: string, description: string, evidence?: Record<string, unknown>): void {
    this.db.prepare(`
      INSERT INTO exchange_suspicious_activities (activity_id, person_id, listing_id, activity_type, severity, description, evidence_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), personId, listingId, activityType, severity, description, evidence ? JSON.stringify(evidence) : null, new Date().toISOString());

    // Also log as risk event — map severity to risk_events allowed values (info/warning/critical)
    const riskSeverity = severity === 'critical' ? 'critical' : severity === 'high' ? 'warning' : 'info';
    this.db.prepare(`
      INSERT INTO exchange_risk_events (event_id, listing_id, event_type, severity, description, metadata_json, created_at)
      VALUES (?, ?, 'suspicious_order', ?, ?, ?, ?)
    `).run(randomUUID(), listingId, riskSeverity, description, evidence ? JSON.stringify(evidence) : null, new Date().toISOString());

    this.logger.warn?.({ person_id: personId, type: activityType, severity }, 'Suspicious activity flagged');
  }

  getAlerts(since?: string, limit: number = 50): any[] {
    if (since) {
      return this.db.prepare('SELECT * FROM exchange_suspicious_activities WHERE created_at >= ? ORDER BY created_at DESC LIMIT ?').all(since, limit);
    }
    return this.db.prepare('SELECT * FROM exchange_suspicious_activities ORDER BY created_at DESC LIMIT ?').all(limit);
  }
}
