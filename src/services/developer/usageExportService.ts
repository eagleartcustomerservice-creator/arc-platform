export class UsageExportService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  exportUsage(developerId: string, startDate: string, endDate: string): {
    developerId: string; period: { start: string; end: string };
    summary: { totalRequests: number; successfulRequests: number; failedRequests: number; avgLatencyMs: number };
    dailyBreakdown: any[];
  } {
    const summary = this.db.prepare(`
      SELECT COUNT(*) as total,
        COUNT(CASE WHEN status_code < 400 THEN 1 END) as successful,
        COUNT(CASE WHEN status_code >= 400 THEN 1 END) as failed,
        AVG(response_time_ms) as avg_latency
      FROM api_request_logs WHERE developer_id = ? AND created_at BETWEEN ? AND ?
    `).get(developerId, startDate, endDate) as any;

    const daily = this.db.prepare(`
      SELECT DATE(created_at) as date, COUNT(*) as requests,
        AVG(response_time_ms) as avg_latency_ms,
        COUNT(CASE WHEN status_code >= 400 THEN 1 END) as errors
      FROM api_request_logs WHERE developer_id = ? AND created_at BETWEEN ? AND ?
      GROUP BY DATE(created_at) ORDER BY date
    `).all(developerId, startDate, endDate);

    return {
      developerId,
      period: { start: startDate, end: endDate },
      summary: {
        totalRequests: summary?.total ?? 0,
        successfulRequests: summary?.successful ?? 0,
        failedRequests: summary?.failed ?? 0,
        avgLatencyMs: Math.round(summary?.avg_latency ?? 0),
      },
      dailyBreakdown: daily,
    };
  }

  exportByEndpoint(developerId: string, startDate: string, endDate: string): any[] {
    return this.db.prepare(`
      SELECT endpoint, http_method, COUNT(*) as total_requests,
        AVG(response_time_ms) as avg_latency_ms,
        COUNT(CASE WHEN status_code >= 400 THEN 1 END) as errors,
        SUM(request_size_bytes + response_size_bytes) as total_bytes
      FROM api_request_logs WHERE developer_id = ? AND created_at BETWEEN ? AND ?
      GROUP BY endpoint, http_method ORDER BY total_requests DESC
    `).all(developerId, startDate, endDate);
  }

  exportCostBreakdown(developerId: string, year: number, month: number): {
    year: number; month: number; totalRequests: number; quotaLimit: number;
    withinQuota: number; overage: number; overageCostCents: number;
  } {
    const usage = this.db.prepare(
      'SELECT * FROM api_usage_monthly WHERE developer_id = ? AND year = ? AND month = ?',
    ).get(developerId, year, month) as any;

    const dev = this.db.prepare('SELECT monthly_quota FROM developer_accounts WHERE developer_id = ?').get(developerId) as any;
    const quota = dev?.monthly_quota ?? 1000;
    const total = usage?.total_requests ?? 0;
    const overage = Math.max(0, total - quota);

    // Overage cost: $0.01 per request over quota
    const overageCost = overage;

    return {
      year, month,
      totalRequests: total,
      quotaLimit: quota,
      withinQuota: Math.min(total, quota),
      overage,
      overageCostCents: overageCost,
    };
  }

  exportToCsv(data: any[]): string {
    if (data.length === 0) return '';
    const headers = Object.keys(data[0]).join(',');
    const rows = data.map(row => Object.values(row).join(','));
    return [headers, ...rows].join('\n');
  }
}
