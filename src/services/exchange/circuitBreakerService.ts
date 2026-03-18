import { randomUUID } from 'crypto';

export class CircuitBreakerService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  getOrCreateBreaker(listingId: string): any {
    let breaker = this.db.prepare('SELECT * FROM exchange_circuit_breakers WHERE listing_id = ?').get(listingId);
    if (!breaker) {
      const id = randomUUID();
      const now = new Date().toISOString();
      this.db.prepare(`
        INSERT INTO exchange_circuit_breakers (breaker_id, listing_id, status, threshold_pct, window_minutes, cooldown_minutes, created_at, updated_at)
        VALUES (?, ?, 'active', 20.0, 10, 15, ?, ?)
      `).run(id, listingId, now, now);
      breaker = this.db.prepare('SELECT * FROM exchange_circuit_breakers WHERE breaker_id = ?').get(id);
    }
    return breaker;
  }

  checkPriceMove(listingId: string): { triggered: boolean; movePct: number; threshold: number } {
    const breaker = this.getOrCreateBreaker(listingId);
    const windowStart = new Date(Date.now() - breaker.window_minutes * 60 * 1000).toISOString();

    // Get first and last trade price in window
    const trades = this.db.prepare(`
      SELECT price_per_share_usd FROM trade_executions
      WHERE listing_id = ? AND matched_at >= ?
      ORDER BY matched_at
    `).all(listingId, windowStart) as any[];

    if (trades.length < 2) return { triggered: false, movePct: 0, threshold: breaker.threshold_pct };

    const firstPrice = trades[0].price_per_share_usd;
    const lastPrice = trades[trades.length - 1].price_per_share_usd;
    if (firstPrice === 0) return { triggered: false, movePct: 0, threshold: breaker.threshold_pct };

    const movePct = Math.abs((lastPrice - firstPrice) / firstPrice) * 100;
    const triggered = movePct >= breaker.threshold_pct;

    if (triggered && breaker.status === 'active') {
      this.haltTrading(listingId, 'price_move', 'system');
    }

    return { triggered, movePct, threshold: breaker.threshold_pct };
  }

  haltTrading(listingId: string, reason: string, haltedBy: string = 'system'): any {
    const now = new Date().toISOString();
    const breaker = this.getOrCreateBreaker(listingId);
    const resumesAt = new Date(Date.now() + breaker.cooldown_minutes * 60 * 1000).toISOString();

    this.db.prepare(`
      UPDATE exchange_circuit_breakers SET status = 'halted', halt_reason = ?, trigger_value = NULL,
        halted_at = ?, resumes_at = ?, halted_by = ?, updated_at = ?
      WHERE listing_id = ?
    `).run(reason, now, resumesAt, haltedBy, now, listingId);

    // Log risk event
    this.logEvent(listingId, 'circuit_breaker_triggered', 'critical', `Trading halted: ${reason}`, { halted_by: haltedBy, resumes_at: resumesAt });

    this.logger.info?.({ listing_id: listingId, reason, resumes_at: resumesAt }, 'Trading halted');
    return this.db.prepare('SELECT * FROM exchange_circuit_breakers WHERE listing_id = ?').get(listingId);
  }

  resumeTrading(listingId: string): any {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE exchange_circuit_breakers SET status = 'active', halt_reason = NULL,
        halted_at = NULL, resumes_at = NULL, halted_by = NULL, updated_at = ?
      WHERE listing_id = ?
    `).run(now, listingId);

    this.logEvent(listingId, 'circuit_breaker_reset', 'info', 'Trading resumed');
    return this.db.prepare('SELECT * FROM exchange_circuit_breakers WHERE listing_id = ?').get(listingId);
  }

  isHalted(listingId: string): boolean {
    const breaker = this.db.prepare('SELECT status FROM exchange_circuit_breakers WHERE listing_id = ?').get(listingId) as any;
    return breaker?.status === 'halted' || breaker?.status === 'cooling_down';
  }

  checkCooldowns(): number {
    const now = new Date().toISOString();
    const expired = this.db.prepare(
      `SELECT listing_id FROM exchange_circuit_breakers WHERE status IN ('halted','cooling_down') AND resumes_at IS NOT NULL AND resumes_at <= ?`,
    ).all(now) as any[];

    for (const row of expired) {
      this.resumeTrading(row.listing_id);
    }
    return expired.length;
  }

  getStatus(listingId: string): any {
    return this.getOrCreateBreaker(listingId);
  }

  private logEvent(listingId: string | null, eventType: string, severity: string, description: string, metadata?: Record<string, unknown>): void {
    this.db.prepare(`
      INSERT INTO exchange_risk_events (event_id, listing_id, event_type, severity, description, metadata_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), listingId, eventType, severity, description, metadata ? JSON.stringify(metadata) : null, new Date().toISOString());
  }
}
