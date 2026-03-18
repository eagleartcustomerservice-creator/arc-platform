import { randomUUID } from 'crypto';

export class SettlementMonitorService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  monitorTrade(tradeId: string, listingId: string, expectedMinutes: number = 5): any {
    const id = randomUUID();
    const now = new Date();
    const expected = new Date(now.getTime() + expectedMinutes * 60 * 1000).toISOString();

    this.db.prepare(`
      INSERT INTO exchange_settlement_monitor (monitor_id, trade_id, listing_id, expected_settlement, status, created_at)
      VALUES (?, ?, ?, ?, 'pending', ?)
    `).run(id, tradeId, listingId, expected, now.toISOString());

    return this.db.prepare('SELECT * FROM exchange_settlement_monitor WHERE monitor_id = ?').get(id);
  }

  checkStuckSettlements(maxAgeMinutes: number = 30): any[] {
    const cutoff = new Date(Date.now() - maxAgeMinutes * 60 * 1000).toISOString();
    const stuck = this.db.prepare(
      `SELECT * FROM exchange_settlement_monitor WHERE status = 'pending' AND expected_settlement < ? AND alert_sent = 0`,
    ).all(cutoff) as any[];

    const now = new Date().toISOString();
    for (const s of stuck) {
      this.db.prepare('UPDATE exchange_settlement_monitor SET status = ?, alert_sent = 1 WHERE monitor_id = ?').run('stuck', s.monitor_id);

      // Log risk event
      this.db.prepare(`
        INSERT INTO exchange_risk_events (event_id, listing_id, event_type, severity, description, metadata_json, created_at)
        VALUES (?, ?, 'order_rejected', 'critical', ?, ?, ?)
      `).run(randomUUID(), s.listing_id, `Settlement stuck for trade ${s.trade_id}`, JSON.stringify({ trade_id: s.trade_id, expected: s.expected_settlement }), now);
    }

    if (stuck.length > 0) {
      this.logger.warn?.({ stuck_count: stuck.length }, 'Stuck settlements detected');
    }
    return stuck;
  }

  resolveSettlement(tradeId: string, status: 'completed' | 'failed' | 'manually_resolved'): any {
    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE exchange_settlement_monitor SET status = ?, actual_settlement = ? WHERE trade_id = ?',
    ).run(status, now, tradeId);
    return this.db.prepare('SELECT * FROM exchange_settlement_monitor WHERE trade_id = ?').get(tradeId);
  }

  getSettlementHealth(): { pending: number; completed: number; failed: number; stuck: number; avgSettlementMs: number } {
    const counts = this.db.prepare(`
      SELECT status, COUNT(*) as c FROM exchange_settlement_monitor GROUP BY status
    `).all() as any[];

    const result: Record<string, number> = { pending: 0, completed: 0, failed: 0, stuck: 0 };
    for (const row of counts) result[row.status] = row.c;

    const avgRow = this.db.prepare(`
      SELECT AVG((julianday(actual_settlement) - julianday(created_at)) * 86400000) as avg_ms
      FROM exchange_settlement_monitor WHERE status = 'completed' AND actual_settlement IS NOT NULL
    `).get() as any;

    return {
      pending: result.pending,
      completed: result.completed,
      failed: result.failed,
      stuck: result.stuck,
      avgSettlementMs: Math.round(avgRow?.avg_ms ?? 0),
    };
  }
}
