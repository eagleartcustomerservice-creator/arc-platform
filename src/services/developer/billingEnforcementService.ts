export class BillingEnforcementService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  checkBillingStatus(developerId: string): { active: boolean; reason: string; subscription: any | null } {
    const sub = this.db.prepare(`
      SELECT s.*, p.plan_name, p.monthly_quota, p.rate_limit_per_second
      FROM developer_subscriptions s
      JOIN developer_subscription_plans p ON s.plan_id = p.plan_id
      WHERE s.developer_id = ? AND s.status = 'active'
      ORDER BY s.created_at DESC LIMIT 1
    `).get(developerId) as any;

    if (!sub) {
      // Check if on free tier (no subscription required)
      const dev = this.db.prepare('SELECT tier FROM developer_accounts WHERE developer_id = ?').get(developerId) as any;
      if (dev?.tier === 'free') {
        return { active: true, reason: 'Free tier — no subscription required', subscription: null };
      }
      return { active: false, reason: 'No active subscription', subscription: null };
    }

    const now = new Date().toISOString();

    if (sub.status !== 'active') {
      return { active: false, reason: `Subscription status: ${sub.status}`, subscription: sub };
    }

    if (sub.current_period_end && sub.current_period_end < now) {
      return { active: false, reason: 'Subscription period expired', subscription: sub };
    }

    return { active: true, reason: 'Subscription active', subscription: sub };
  }

  isAllowed(developerId: string): { allowed: boolean; reason: string } {
    const billing = this.checkBillingStatus(developerId);
    if (!billing.active) {
      return { allowed: false, reason: billing.reason };
    }

    const quota = this.getQuotaStatus(developerId);
    if (!quota.withinQuota) {
      // Allow but flag overage (don't hard-block)
      return { allowed: true, reason: `Overage: ${quota.used}/${quota.limit} requests used` };
    }

    return { allowed: true, reason: 'Within quota' };
  }

  calculateOverage(developerId: string, year: number, month: number): {
    totalRequests: number; quota: number; overage: number; overageCostCents: number;
  } {
    const usage = this.db.prepare(
      'SELECT total_requests FROM api_usage_monthly WHERE developer_id = ? AND year = ? AND month = ?',
    ).get(developerId, year, month) as any;

    const dev = this.db.prepare('SELECT monthly_quota FROM developer_accounts WHERE developer_id = ?').get(developerId) as any;

    const total = usage?.total_requests ?? 0;
    const quota = dev?.monthly_quota ?? 1000;
    const overage = Math.max(0, total - quota);

    return { totalRequests: total, quota, overage, overageCostCents: overage };
  }

  getQuotaStatus(developerId: string): { used: number; limit: number; remaining: number; withinQuota: boolean; percentUsed: number } {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;

    const usage = this.db.prepare(
      'SELECT total_requests FROM api_usage_monthly WHERE developer_id = ? AND year = ? AND month = ?',
    ).get(developerId, year, month) as any;

    const dev = this.db.prepare('SELECT monthly_quota FROM developer_accounts WHERE developer_id = ?').get(developerId) as any;

    const used = usage?.total_requests ?? 0;
    const limit = dev?.monthly_quota ?? 1000;
    const remaining = Math.max(0, limit - used);

    return {
      used,
      limit,
      remaining,
      withinQuota: used <= limit,
      percentUsed: limit > 0 ? Math.round((used / limit) * 100) : 0,
    };
  }
}
