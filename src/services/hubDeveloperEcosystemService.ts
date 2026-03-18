import type Database from 'better-sqlite3';

export class HubDeveloperEcosystemService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  // ── Developer Overview ──

  getDeveloperStats() {
    const accounts = this.db.prepare('SELECT COUNT(*) AS count FROM developer_accounts').get() as Record<string, number>;
    const active = this.db.prepare("SELECT COUNT(*) AS count FROM developer_accounts WHERE status = 'active'").get() as Record<string, number>;
    const keys = this.db.prepare('SELECT COUNT(*) AS count FROM api_keys').get() as Record<string, number>;
    const liveKeys = this.db.prepare("SELECT COUNT(*) AS count FROM api_keys WHERE key_type = 'live' AND revoked_at IS NULL").get() as Record<string, number>;
    const webhooks = this.db.prepare('SELECT COUNT(*) AS count FROM webhook_endpoints').get() as Record<string, number>;
    const activeWebhooks = this.db.prepare("SELECT COUNT(*) AS count FROM webhook_endpoints WHERE status = 'active'").get() as Record<string, number>;

    return {
      total_accounts: accounts.count,
      active_accounts: active.count,
      total_api_keys: keys.count,
      live_api_keys: liveKeys.count,
      total_webhooks: webhooks.count,
      active_webhooks: activeWebhooks.count,
    };
  }

  // ── Recent API Activity ──

  getRecentActivity(limit = 50) {
    return this.db.prepare(`
      SELECT l.endpoint, l.method, l.status_code, l.response_time_ms, l.created_at,
             da.company_name
      FROM api_request_logs l
      LEFT JOIN api_keys k ON l.api_key_id = k.key_id
      LEFT JOIN developer_accounts da ON k.developer_id = da.developer_id
      ORDER BY l.created_at DESC LIMIT ?
    `).all(limit);
  }

  // ── Usage Summary ──

  getUsageSummary() {
    const monthly = this.db.prepare(`
      SELECT SUM(total_requests) AS total_requests,
             SUM(successful_requests) AS successful,
             SUM(failed_requests) AS failed,
             AVG(avg_response_time_ms) AS avg_response_time
      FROM api_usage_monthly
      WHERE billing_month >= date('now', '-1 month')
    `).get() as Record<string, number>;

    return {
      total_requests: monthly.total_requests ?? 0,
      successful_requests: monthly.successful ?? 0,
      failed_requests: monthly.failed ?? 0,
      avg_response_time_ms: Math.round(monthly.avg_response_time ?? 0),
    };
  }

  // ── Top Developers ──

  getTopDevelopers(limit = 10) {
    return this.db.prepare(`
      SELECT da.developer_id, da.company_name, da.account_tier,
             SUM(u.total_requests) AS total_requests
      FROM developer_accounts da
      LEFT JOIN api_keys k ON da.developer_id = k.developer_id
      LEFT JOIN api_usage_monthly u ON k.key_id = u.api_key_id
      WHERE da.status = 'active'
      GROUP BY da.developer_id
      ORDER BY total_requests DESC
      LIMIT ?
    `).all(limit);
  }

  // ── Webhook Health ──

  getWebhookHealth() {
    const endpoints = this.db.prepare(`
      SELECT we.endpoint_id, we.url, we.status,
             we.failure_count, we.last_triggered_at,
             da.company_name
      FROM webhook_endpoints we
      LEFT JOIN developer_accounts da ON we.developer_id = da.developer_id
      WHERE we.status = 'active'
      ORDER BY we.failure_count DESC
      LIMIT 20
    `).all();

    const deliveries = this.db.prepare(`
      SELECT status, COUNT(*) AS count
      FROM webhook_deliveries
      WHERE created_at >= datetime('now', '-24 hours')
      GROUP BY status
    `).all() as Record<string, unknown>[];

    const deliveryStats: Record<string, number> = {};
    for (const d of deliveries) {
      deliveryStats[d.status as string] = d.count as number;
    }

    return { endpoints, delivery_stats: deliveryStats };
  }

  // ── Event Types Catalog ──

  getEventTypes() {
    return this.db.prepare(
      'SELECT event_type, category, description FROM webhook_event_types ORDER BY category, event_type'
    ).all();
  }

  // ── SDK Downloads ──

  getSdkDownloads(limit = 20) {
    return this.db.prepare(`
      SELECT sdk_name, version, platform, COUNT(*) AS download_count
      FROM sdk_downloads
      GROUP BY sdk_name, version, platform
      ORDER BY download_count DESC
      LIMIT ?
    `).all(limit);
  }
}
