import { randomUUID } from 'crypto';

export class RegulatoryReportService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  generateDailyTradeReport(date?: string, listingId?: string): any {
    const targetDate = date ?? new Date().toISOString().slice(0, 10);
    const dayStart = `${targetDate}T00:00:00Z`;
    const dayEnd = `${targetDate}T23:59:59Z`;

    let tradeQuery = `SELECT * FROM trade_executions WHERE matched_at BETWEEN ? AND ?`;
    const params: any[] = [dayStart, dayEnd];
    if (listingId) { tradeQuery += ' AND listing_id = ?'; params.push(listingId); }
    tradeQuery += ' ORDER BY matched_at';

    const trades = this.db.prepare(tradeQuery).all(...params) as any[];

    const totalVolume = trades.reduce((s: number, t: any) => s + (t.total_value_usd ?? 0), 0);
    const totalShares = trades.reduce((s: number, t: any) => s + (t.shares_quantity ?? t.shares_traded ?? 0), 0);

    const report = {
      report_date: targetDate,
      listing_id: listingId ?? 'all',
      trade_count: trades.length,
      total_volume_usd: totalVolume,
      total_shares_traded: totalShares,
      unique_buyers: new Set(trades.map((t: any) => t.buyer_person_id)).size,
      unique_sellers: new Set(trades.map((t: any) => t.seller_person_id)).size,
      trades: trades.map((t: any) => ({
        trade_id: t.trade_id ?? t.execution_id,
        listing_id: t.listing_id,
        buyer: t.buyer_person_id,
        seller: t.seller_person_id,
        shares: t.shares_quantity ?? t.shares_traded,
        price: t.price_per_share_usd,
        value: t.total_value_usd,
        matched_at: t.matched_at,
        settlement: t.settlement_status,
      })),
    };

    // Persist report
    const id = randomUUID();
    this.db.prepare(`
      INSERT INTO exchange_regulatory_reports (report_id, report_type, report_date, listing_id, report_json, trade_count, total_volume_usd, created_at)
      VALUES (?, 'daily_trade', ?, ?, ?, ?, ?, ?)
    `).run(id, targetDate, listingId ?? null, JSON.stringify(report), trades.length, totalVolume, new Date().toISOString());

    this.logger.info?.({ date: targetDate, trades: trades.length, volume: totalVolume }, 'Daily trade report generated');
    return report;
  }

  generateMonthlySummary(year: number, month: number): any {
    const monthStr = `${year}-${String(month).padStart(2, '0')}`;
    const monthStart = `${monthStr}-01T00:00:00Z`;
    const nextMonth = month === 12 ? `${year + 1}-01-01T00:00:00Z` : `${year}-${String(month + 1).padStart(2, '0')}-01T00:00:00Z`;

    const stats = this.db.prepare(`
      SELECT COUNT(*) as trades, SUM(total_value_usd) as volume,
        COUNT(DISTINCT buyer_person_id) as buyers, COUNT(DISTINCT seller_person_id) as sellers,
        AVG(price_per_share_usd) as avg_price, MIN(price_per_share_usd) as min_price, MAX(price_per_share_usd) as max_price
      FROM trade_executions WHERE matched_at >= ? AND matched_at < ?
    `).get(monthStart, nextMonth) as any;

    const suspiciousCount = (this.db.prepare(
      'SELECT COUNT(*) as c FROM exchange_suspicious_activities WHERE created_at >= ? AND created_at < ?',
    ).get(monthStart, nextMonth) as any)?.c ?? 0;

    const report = {
      period: monthStr, year, month,
      trade_count: stats?.trades ?? 0,
      total_volume_usd: stats?.volume ?? 0,
      unique_buyers: stats?.buyers ?? 0,
      unique_sellers: stats?.sellers ?? 0,
      avg_price: stats?.avg_price,
      price_range: { min: stats?.min_price, max: stats?.max_price },
      suspicious_activities: suspiciousCount,
    };

    const id = randomUUID();
    this.db.prepare(`
      INSERT INTO exchange_regulatory_reports (report_id, report_type, report_date, report_json, trade_count, total_volume_usd, created_at)
      VALUES (?, 'monthly_summary', ?, ?, ?, ?, ?)
    `).run(id, monthStr, JSON.stringify(report), stats?.trades ?? 0, stats?.volume ?? 0, new Date().toISOString());

    return report;
  }

  getReports(reportType?: string, limit: number = 20): any[] {
    if (reportType) {
      return this.db.prepare('SELECT * FROM exchange_regulatory_reports WHERE report_type = ? ORDER BY created_at DESC LIMIT ?').all(reportType, limit);
    }
    return this.db.prepare('SELECT * FROM exchange_regulatory_reports ORDER BY created_at DESC LIMIT ?').all(limit);
  }
}
