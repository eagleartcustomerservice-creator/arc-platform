/**
 * Developer Portal Service
 * Handles API keys, usage tracking, webhooks, subscriptions for developer ecosystem
 */

import type { Database } from 'better-sqlite3';
import { randomUUID, createHash, randomBytes } from 'crypto';

// =============================================================================
// TYPES
// =============================================================================

export type DeveloperType = 'individual' | 'startup' | 'enterprise';
export type AccountStatus = 'active' | 'suspended' | 'terminated';
export type TierCode = 'free' | 'starter' | 'professional' | 'enterprise';
export type KeyType = 'live' | 'test';
export type WebhookStatus = 'pending' | 'success' | 'failed' | 'retrying';
export type SupportPriority = 'low' | 'normal' | 'high' | 'urgent';
export type TicketStatus = 'open' | 'in_progress' | 'waiting_response' | 'resolved' | 'closed';

export interface DeveloperAccount {
  developer_id: string;
  user_id: string;
  company_name?: string;
  website?: string;
  developer_type: DeveloperType;
  account_status: AccountStatus;
  tier: TierCode;
  monthly_quota: number;
  monthly_price_cents: number;
  support_level: string;
  created_at: number;
  updated_at: number;
}

export interface ApiKey {
  key_id: string;
  developer_id: string;
  key_hash: string;
  key_prefix: string;
  key_name: string;
  key_type: KeyType;
  is_active: boolean;
  scopes?: string;
  rate_limit_override?: number;
  last_used_at?: number;
  expires_at?: number;
  created_at: number;
  revoked_at?: number;
}

export interface ApiKeyWithSecret {
  key_id: string;
  api_key: string; // Full key (only returned on creation)
  key_prefix: string;
  key_name: string;
  key_type: KeyType;
  scopes?: string[];
  created_at: number;
}

export interface ApiRequestLog {
  log_id: string;
  developer_id: string;
  key_id: string;
  endpoint: string;
  http_method: string;
  status_code: number;
  response_time_ms: number;
  request_size_bytes?: number;
  response_size_bytes?: number;
  ip_address?: string;
  user_agent?: string;
  error_message?: string;
  created_at: number;
}

export interface ApiUsageMonthly {
  usage_id: string;
  developer_id: string;
  year: number;
  month: number;
  total_requests: number;
  successful_requests: number;
  failed_requests: number;
  total_bandwidth_bytes: number;
  avg_response_time_ms: number;
  unique_endpoints: number;
  quota_remaining: number;
  overage_requests: number;
  overage_cost_cents: number;
  created_at: number;
  updated_at: number;
}

export interface WebhookEndpoint {
  endpoint_id: string;
  developer_id: string;
  url: string;
  description?: string;
  secret: string;
  is_active: boolean;
  events: string[];
  api_version: string;
  retry_policy: string;
  max_retries: number;
  timeout_seconds: number;
  last_success_at?: number;
  last_failure_at?: number;
  failure_count: number;
  created_at: number;
  updated_at: number;
}

export interface WebhookDelivery {
  delivery_id: string;
  endpoint_id: string;
  event_id: string;
  event_type: string;
  payload: string;
  status: WebhookStatus;
  http_status_code?: number;
  response_body?: string;
  error_message?: string;
  attempt_number: number;
  next_retry_at?: number;
  delivered_at?: number;
  created_at: number;
}

export interface SubscriptionPlan {
  plan_id: string;
  plan_code: TierCode;
  plan_name: string;
  monthly_price_cents: number;
  annual_price_cents: number;
  monthly_quota: number;
  rate_limit_per_second: number;
  features: string[];
  support_level: string;
  is_available: boolean;
}

export interface DeveloperSubscription {
  subscription_id: string;
  developer_id: string;
  plan_id: string;
  billing_interval: 'monthly' | 'annual';
  status: 'active' | 'past_due' | 'cancelled' | 'suspended';
  current_period_start: number;
  current_period_end: number;
  cancel_at_period_end: boolean;
  cancelled_at?: number;
  trial_end?: number;
  created_at: number;
  updated_at: number;
}

export interface SupportTicket {
  ticket_id: string;
  developer_id: string;
  subject: string;
  description: string;
  priority: SupportPriority;
  status: TicketStatus;
  category: string;
  assigned_to?: string;
  resolution_notes?: string;
  first_response_at?: number;
  resolved_at?: number;
  closed_at?: number;
  created_at: number;
  updated_at: number;
}

// Request types
export interface CreateDeveloperRequest {
  user_id: string;
  company_name?: string;
  website?: string;
  developer_type: DeveloperType;
  tier?: TierCode;
}

export interface CreateApiKeyRequest {
  developer_id: string;
  key_name: string;
  key_type: KeyType;
  scopes?: string[];
  expires_at?: number;
}

export interface LogApiRequestParams {
  developer_id: string;
  key_id: string;
  endpoint: string;
  http_method: string;
  status_code: number;
  response_time_ms: number;
  request_size_bytes?: number;
  response_size_bytes?: number;
  ip_address?: string;
  user_agent?: string;
  error_message?: string;
}

export interface CreateWebhookRequest {
  developer_id: string;
  url: string;
  description?: string;
  events: string[];
  retry_policy?: string;
  max_retries?: number;
}

export interface CreateTicketRequest {
  developer_id: string;
  subject: string;
  description: string;
  priority?: SupportPriority;
  category: string;
}

// =============================================================================
// SERVICE
// =============================================================================

export class DeveloperPortalService {
  constructor(private db: Database) {}

  // ===========================================================================
  // DEVELOPER ACCOUNTS
  // ===========================================================================

  createDeveloper(request: CreateDeveloperRequest): string {
    const developerId = `dev_${randomUUID()}`;
    const tier = request.tier || 'free';

    // Get plan details
    const plan = this.db
      .prepare('SELECT * FROM developer_subscription_plans WHERE plan_code = ?')
      .get(tier) as SubscriptionPlan;

    if (!plan) {
      throw new Error(`Invalid tier: ${tier}`);
    }

    this.db
      .prepare(
        `INSERT INTO developer_accounts (
          developer_id, user_id, company_name, website, developer_type,
          account_status, tier, monthly_quota, monthly_price_cents, support_level
        ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`,
      )
      .run(
        developerId,
        request.user_id,
        request.company_name || null,
        request.website || null,
        request.developer_type,
        tier,
        plan.monthly_quota,
        plan.monthly_price_cents,
        plan.support_level,
      );

    // Initialize onboarding checklist
    this.db
      .prepare(
        `INSERT INTO developer_onboarding (onboarding_id, developer_id)
         VALUES (?, ?)`,
      )
      .run(`onb_${randomUUID()}`, developerId);

    return developerId;
  }

  getDeveloper(developerId: string): DeveloperAccount | null {
    return (
      (this.db
        .prepare('SELECT * FROM developer_accounts WHERE developer_id = ?')
        .get(developerId) as DeveloperAccount) || null
    );
  }

  updateDeveloperTier(developerId: string, newTier: TierCode): void {
    const plan = this.db
      .prepare('SELECT * FROM developer_subscription_plans WHERE plan_code = ?')
      .get(newTier) as SubscriptionPlan;

    if (!plan) {
      throw new Error(`Invalid tier: ${newTier}`);
    }

    this.db
      .prepare(
        `UPDATE developer_accounts
         SET tier = ?, monthly_quota = ?, monthly_price_cents = ?, support_level = ?
         WHERE developer_id = ?`,
      )
      .run(newTier, plan.monthly_quota, plan.monthly_price_cents, plan.support_level, developerId);
  }

  suspendDeveloper(developerId: string): void {
    this.db
      .prepare("UPDATE developer_accounts SET account_status = 'suspended' WHERE developer_id = ?")
      .run(developerId);

    // Deactivate all API keys
    this.db.prepare('UPDATE api_keys SET is_active = FALSE WHERE developer_id = ?').run(developerId);
  }

  // ===========================================================================
  // API KEYS
  // ===========================================================================

  createApiKey(request: CreateApiKeyRequest): ApiKeyWithSecret {
    const keyId = `key_${randomUUID()}`;
    const keySecret = this.generateApiKeySecret();
    const keyHash = this.hashApiKey(keySecret);
    const keyType = request.key_type || 'live';
    const keyPrefix = `arc_${keyType}_${keySecret.substring(0, 8)}`;
    const fullKey = `arc_${keyType}_${keySecret}`;

    this.db
      .prepare(
        `INSERT INTO api_keys (
          key_id, developer_id, key_hash, key_prefix, key_name,
          key_type, scopes, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        keyId,
        request.developer_id,
        keyHash,
        keyPrefix,
        request.key_name,
        keyType,
        request.scopes ? JSON.stringify(request.scopes) : null,
        request.expires_at || null,
      );

    // Update onboarding checklist
    this.db
      .prepare(
        `UPDATE developer_onboarding
         SET created_api_key = TRUE
         WHERE developer_id = ?`,
      )
      .run(request.developer_id);

    return {
      key_id: keyId,
      api_key: fullKey,
      key_prefix: keyPrefix,
      key_name: request.key_name,
      key_type: keyType,
      scopes: request.scopes,
      created_at: Math.floor(Date.now() / 1000),
    };
  }

  verifyApiKey(apiKey: string): ApiKey | null {
    const keyHash = this.hashApiKey(apiKey);

    const key = this.db
      .prepare(
        `SELECT * FROM api_keys
         WHERE key_hash = ? AND is_active = TRUE
         AND (expires_at IS NULL OR expires_at > unixepoch())`,
      )
      .get(keyHash) as ApiKey | undefined;

    if (key) {
      // Update last_used_at
      this.db.prepare('UPDATE api_keys SET last_used_at = unixepoch() WHERE key_id = ?').run(key.key_id);
    }

    return key || null;
  }

  revokeApiKey(keyId: string): void {
    this.db
      .prepare(
        `UPDATE api_keys
         SET is_active = FALSE, revoked_at = unixepoch()
         WHERE key_id = ?`,
      )
      .run(keyId);
  }

  listApiKeys(developerId: string): ApiKey[] {
    return this.db
      .prepare(
        `SELECT * FROM api_keys
         WHERE developer_id = ?
         ORDER BY created_at DESC`,
      )
      .all(developerId) as ApiKey[];
  }

  private generateApiKeySecret(): string {
    return randomBytes(32).toString('hex');
  }

  private hashApiKey(apiKey: string): string {
    return createHash('sha256').update(apiKey).digest('hex');
  }

  // ===========================================================================
  // USAGE TRACKING
  // ===========================================================================

  logApiRequest(params: LogApiRequestParams): void {
    const logId = `log_${randomUUID()}`;

    this.db
      .prepare(
        `INSERT INTO api_request_logs (
          log_id, developer_id, key_id, endpoint, http_method,
          status_code, response_time_ms, request_size_bytes,
          response_size_bytes, ip_address, user_agent, error_message
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        logId,
        params.developer_id,
        params.key_id,
        params.endpoint,
        params.http_method,
        params.status_code,
        params.response_time_ms,
        params.request_size_bytes || null,
        params.response_size_bytes || null,
        params.ip_address || null,
        params.user_agent || null,
        params.error_message || null,
      );

    // Update monthly usage summary
    this.updateMonthlyUsage(
      params.developer_id,
      params.status_code,
      params.response_time_ms,
      (params.request_size_bytes || 0) + (params.response_size_bytes || 0),
      params.endpoint,
    );

    // Update onboarding checklist
    this.db
      .prepare(
        `UPDATE developer_onboarding
         SET made_first_request = TRUE
         WHERE developer_id = ?`,
      )
      .run(params.developer_id);
  }

  private updateMonthlyUsage(
    developerId: string,
    statusCode: number,
    responseTimeMs: number,
    bandwidthBytes: number,
    _endpoint: string,
  ): void {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;

    const existing = this.db
      .prepare(
        `SELECT * FROM api_usage_monthly
         WHERE developer_id = ? AND year = ? AND month = ?`,
      )
      .get(developerId, year, month) as ApiUsageMonthly | undefined;

    const isSuccess = statusCode >= 200 && statusCode < 300;
    const isFailed = statusCode >= 400;

    if (existing) {
      // Update existing summary
      const newTotal = existing.total_requests + 1;
      const newAvg = Math.floor((existing.avg_response_time_ms * existing.total_requests + responseTimeMs) / newTotal);

      this.db
        .prepare(
          `UPDATE api_usage_monthly
           SET total_requests = total_requests + 1,
               successful_requests = successful_requests + ?,
               failed_requests = failed_requests + ?,
               total_bandwidth_bytes = total_bandwidth_bytes + ?,
               avg_response_time_ms = ?,
               quota_remaining = quota_remaining - 1
           WHERE usage_id = ?`,
        )
        .run(isSuccess ? 1 : 0, isFailed ? 1 : 0, bandwidthBytes, newAvg, existing.usage_id);
    } else {
      // Create new summary
      const developer = this.getDeveloper(developerId);
      if (!developer) return;

      this.db
        .prepare(
          `INSERT INTO api_usage_monthly (
            usage_id, developer_id, year, month, total_requests,
            successful_requests, failed_requests, total_bandwidth_bytes,
            avg_response_time_ms, unique_endpoints, quota_remaining
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          `usg_${randomUUID()}`,
          developerId,
          year,
          month,
          1,
          isSuccess ? 1 : 0,
          isFailed ? 1 : 0,
          bandwidthBytes,
          responseTimeMs,
          1,
          developer.monthly_quota - 1,
        );
    }
  }

  getMonthlyUsage(developerId: string, year: number, month: number): ApiUsageMonthly | null {
    return (
      (this.db
        .prepare(
          `SELECT * FROM api_usage_monthly
           WHERE developer_id = ? AND year = ? AND month = ?`,
        )
        .get(developerId, year, month) as ApiUsageMonthly) || null
    );
  }

  getCurrentMonthUsage(developerId: string): ApiUsageMonthly | null {
    const now = new Date();
    return this.getMonthlyUsage(developerId, now.getFullYear(), now.getMonth() + 1);
  }

  checkRateLimit(developerId: string): { allowed: boolean; quotaRemaining: number } {
    const usage = this.getCurrentMonthUsage(developerId);
    const developer = this.getDeveloper(developerId);

    if (!developer) {
      return { allowed: false, quotaRemaining: 0 };
    }

    if (developer.monthly_quota === -1) {
      // Unlimited for enterprise
      return { allowed: true, quotaRemaining: -1 };
    }

    const quotaRemaining = usage ? usage.quota_remaining : developer.monthly_quota;
    return {
      allowed: quotaRemaining > 0,
      quotaRemaining,
    };
  }

  // ===========================================================================
  // WEBHOOKS
  // ===========================================================================

  createWebhook(request: CreateWebhookRequest): string {
    const endpointId = `wh_${randomUUID()}`;
    const secret = this.generateWebhookSecret();

    this.db
      .prepare(
        `INSERT INTO webhook_endpoints (
          endpoint_id, developer_id, url, description, secret,
          events, retry_policy, max_retries
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        endpointId,
        request.developer_id,
        request.url,
        request.description || null,
        secret,
        JSON.stringify(request.events),
        request.retry_policy || 'exponential',
        request.max_retries || 3,
      );

    // Update onboarding checklist
    this.db
      .prepare(
        `UPDATE developer_onboarding
         SET integrated_webhook = TRUE
         WHERE developer_id = ?`,
      )
      .run(request.developer_id);

    return endpointId;
  }

  getWebhook(endpointId: string): WebhookEndpoint | null {
    const row = this.db.prepare('SELECT * FROM webhook_endpoints WHERE endpoint_id = ?').get(endpointId) as any;

    if (!row) return null;

    return {
      ...row,
      events: JSON.parse(row.events),
    };
  }

  listWebhooks(developerId: string): WebhookEndpoint[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM webhook_endpoints
         WHERE developer_id = ?
         ORDER BY created_at DESC`,
      )
      .all(developerId) as any[];

    return rows.map((row) => ({
      ...row,
      events: JSON.parse(row.events),
    }));
  }

  deleteWebhook(endpointId: string): void {
    this.db.prepare('DELETE FROM webhook_endpoints WHERE endpoint_id = ?').run(endpointId);
  }

  private generateWebhookSecret(): string {
    return `whsec_${randomBytes(32).toString('hex')}`;
  }

  // ===========================================================================
  // SUBSCRIPTIONS
  // ===========================================================================

  getAllPlans(): SubscriptionPlan[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM developer_subscription_plans
         WHERE is_available = TRUE
         ORDER BY monthly_price_cents ASC`,
      )
      .all() as any[];

    return rows.map((row) => ({
      ...row,
      features: JSON.parse(row.features),
    }));
  }

  getPlan(planCode: TierCode): SubscriptionPlan | null {
    const row = this.db
      .prepare(
        `SELECT * FROM developer_subscription_plans
         WHERE plan_code = ?`,
      )
      .get(planCode) as any;

    if (!row) return null;

    return {
      ...row,
      features: JSON.parse(row.features),
    };
  }

  createSubscription(developerId: string, planCode: TierCode, billingInterval: 'monthly' | 'annual'): string {
    const plan = this.getPlan(planCode);
    if (!plan) {
      throw new Error(`Invalid plan: ${planCode}`);
    }

    const subscriptionId = `sub_${randomUUID()}`;
    const now = Math.floor(Date.now() / 1000);
    const periodEnd = billingInterval === 'annual' ? now + 365 * 24 * 60 * 60 : now + 30 * 24 * 60 * 60;

    this.db
      .prepare(
        `INSERT INTO developer_subscriptions (
          subscription_id, developer_id, plan_id, billing_interval,
          current_period_start, current_period_end
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(subscriptionId, developerId, plan.plan_id, billingInterval, now, periodEnd);

    // Update developer tier
    this.updateDeveloperTier(developerId, planCode);

    // Update onboarding checklist
    this.db
      .prepare(
        `UPDATE developer_onboarding
         SET upgraded_plan = TRUE
         WHERE developer_id = ?`,
      )
      .run(developerId);

    return subscriptionId;
  }

  getSubscription(developerId: string): DeveloperSubscription | null {
    return (
      (this.db
        .prepare(
          `SELECT * FROM developer_subscriptions
           WHERE developer_id = ? AND status = 'active'
           ORDER BY created_at DESC
           LIMIT 1`,
        )
        .get(developerId) as DeveloperSubscription) || null
    );
  }

  // ===========================================================================
  // SUPPORT TICKETS
  // ===========================================================================

  createTicket(request: CreateTicketRequest): string {
    const ticketId = `tkt_${randomUUID()}`;

    this.db
      .prepare(
        `INSERT INTO support_tickets (
          ticket_id, developer_id, subject, description,
          priority, category
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        ticketId,
        request.developer_id,
        request.subject,
        request.description,
        request.priority || 'normal',
        request.category,
      );

    return ticketId;
  }

  getTicket(ticketId: string): SupportTicket | null {
    return (
      (this.db.prepare('SELECT * FROM support_tickets WHERE ticket_id = ?').get(ticketId) as SupportTicket) || null
    );
  }

  listTickets(developerId: string, status?: TicketStatus): SupportTicket[] {
    if (status) {
      return this.db
        .prepare(
          `SELECT * FROM support_tickets
           WHERE developer_id = ? AND status = ?
           ORDER BY created_at DESC`,
        )
        .all(developerId, status) as SupportTicket[];
    } else {
      return this.db
        .prepare(
          `SELECT * FROM support_tickets
           WHERE developer_id = ?
           ORDER BY created_at DESC`,
        )
        .all(developerId) as SupportTicket[];
    }
  }

  updateTicketStatus(ticketId: string, status: TicketStatus): void {
    const updates: any = { status };

    if (status === 'resolved') {
      updates.resolved_at = Math.floor(Date.now() / 1000);
    } else if (status === 'closed') {
      updates.closed_at = Math.floor(Date.now() / 1000);
    }

    const setClauses = Object.keys(updates)
      .map((key) => `${key} = ?`)
      .join(', ');
    const values = [...Object.values(updates), ticketId];

    this.db.prepare(`UPDATE support_tickets SET ${setClauses} WHERE ticket_id = ?`).run(...values);
  }

  // ===========================================================================
  // ANALYTICS
  // ===========================================================================

  getDeveloperStats(developerId: string): {
    total_requests: number;
    successful_requests: number;
    failed_requests: number;
    avg_response_time_ms: number;
    quota_usage_percent: number;
    active_api_keys: number;
    active_webhooks: number;
  } {
    const usage = this.getCurrentMonthUsage(developerId);
    const developer = this.getDeveloper(developerId);

    const activeKeys = this.db
      .prepare(
        `SELECT COUNT(*) as count FROM api_keys
         WHERE developer_id = ? AND is_active = TRUE`,
      )
      .get(developerId) as { count: number };

    const activeWebhooks = this.db
      .prepare(
        `SELECT COUNT(*) as count FROM webhook_endpoints
         WHERE developer_id = ? AND is_active = TRUE`,
      )
      .get(developerId) as { count: number };

    const quotaUsagePercent =
      developer && developer.monthly_quota > 0 && usage
        ? ((developer.monthly_quota - usage.quota_remaining) / developer.monthly_quota) * 100
        : 0;

    return {
      total_requests: usage?.total_requests || 0,
      successful_requests: usage?.successful_requests || 0,
      failed_requests: usage?.failed_requests || 0,
      avg_response_time_ms: usage?.avg_response_time_ms || 0,
      quota_usage_percent: Math.round(quotaUsagePercent),
      active_api_keys: activeKeys.count,
      active_webhooks: activeWebhooks.count,
    };
  }

  getOnboardingProgress(developerId: string): {
    created_api_key: boolean;
    made_first_request: boolean;
    integrated_webhook: boolean;
    downloaded_sdk: boolean;
    upgraded_plan: boolean;
    completion_percent: number;
  } {
    const progress = this.db
      .prepare(`SELECT * FROM developer_onboarding WHERE developer_id = ?`)
      .get(developerId) as any;

    if (!progress) {
      return {
        created_api_key: false,
        made_first_request: false,
        integrated_webhook: false,
        downloaded_sdk: false,
        upgraded_plan: false,
        completion_percent: 0,
      };
    }

    const steps = [
      progress.created_api_key,
      progress.made_first_request,
      progress.integrated_webhook,
      progress.downloaded_sdk,
      progress.upgraded_plan,
    ];

    const completed = steps.filter(Boolean).length;
    const completion_percent = Math.round((completed / steps.length) * 100);

    return {
      created_api_key: progress.created_api_key,
      made_first_request: progress.made_first_request,
      integrated_webhook: progress.integrated_webhook,
      downloaded_sdk: progress.downloaded_sdk,
      upgraded_plan: progress.upgraded_plan,
      completion_percent,
    };
  }
}
