/**
 * Developer Portal Type Definitions
 *
 * Mirrors the backend `DeveloperPortalService` types from
 * `src/services/developerPortal.ts`. The developer portal uses a
 * `{ success, data }` envelope (not the standard `{ ok, data }` used
 * by the rest of the ARC platform).
 */

// ---------------------------------------------------------------------------
// Union / Enum Types
// ---------------------------------------------------------------------------

export type DeveloperType = 'individual' | 'startup' | 'enterprise';
export type AccountStatus = 'active' | 'suspended' | 'terminated';
export type TierCode = 'free' | 'starter' | 'professional' | 'enterprise';
export type KeyType = 'live' | 'test';
export type WebhookStatus = 'pending' | 'success' | 'failed' | 'retrying';
export type TicketStatus = 'open' | 'in_progress' | 'waiting_response' | 'resolved' | 'closed';
export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';
export type SubscriptionStatus = 'active' | 'past_due' | 'cancelled' | 'suspended';
export type BillingInterval = 'monthly' | 'annual';

// ---------------------------------------------------------------------------
// Developer Accounts
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// API Keys
// ---------------------------------------------------------------------------

export interface ApiKey {
  key_id: string;
  key_prefix: string;
  key_name: string;
  key_type: KeyType;
  is_active: boolean;
  last_used_at?: number;
  created_at: number;
}

/** Returned only on key creation -- includes the full secret. */
export interface ApiKeyWithSecret {
  key_id: string;
  api_key: string;
  key_prefix: string;
  key_name: string;
  key_type: KeyType;
  scopes?: string[];
  created_at: number;
}

// ---------------------------------------------------------------------------
// Usage Tracking
// ---------------------------------------------------------------------------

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

export interface RateLimitInfo {
  allowed: boolean;
  quotaRemaining: number;
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

export interface WebhookEndpoint {
  endpoint_id: string;
  developer_id: string;
  url: string;
  description?: string;
  /** Never returned from list/get endpoints (stripped server-side). */
  secret?: string;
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

export interface WebhookEventType {
  event_type: string;
  category: string;
  description: string;
}

// ---------------------------------------------------------------------------
// Subscriptions & Plans
// ---------------------------------------------------------------------------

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
  billing_interval: BillingInterval;
  status: SubscriptionStatus;
  current_period_start: number;
  current_period_end: number;
  cancel_at_period_end: boolean;
  cancelled_at?: number;
  trial_end?: number;
  created_at: number;
  updated_at: number;
}

// ---------------------------------------------------------------------------
// Support Tickets
// ---------------------------------------------------------------------------

export interface SupportTicket {
  ticket_id: string;
  developer_id: string;
  subject: string;
  description: string;
  priority: TicketPriority;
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

// ---------------------------------------------------------------------------
// Analytics & Dashboard
// ---------------------------------------------------------------------------

export interface DeveloperStats {
  total_requests: number;
  successful_requests: number;
  failed_requests: number;
  avg_response_time_ms: number;
  quota_usage_percent: number;
  active_api_keys: number;
  active_webhooks: number;
}

export interface OnboardingProgress {
  created_api_key: boolean;
  made_first_request: boolean;
  integrated_webhook: boolean;
  downloaded_sdk: boolean;
  upgraded_plan: boolean;
  completion_percent: number;
}

export interface DeveloperDashboard {
  developer: DeveloperAccount;
  stats: DeveloperStats;
  usage: ApiUsageMonthly | null;
  subscription: DeveloperSubscription | null;
  onboarding: OnboardingProgress;
  rate_limit: RateLimitInfo;
}

// ---------------------------------------------------------------------------
// Request Payloads (used by devApi methods)
// ---------------------------------------------------------------------------

export interface CreateDeveloperRequest {
  user_id: string;
  company_name?: string;
  website?: string;
  developer_type: DeveloperType;
  tier?: TierCode;
}

export interface CreateApiKeyRequest {
  key_name: string;
  key_type: KeyType;
  scopes?: string[];
  expires_at?: number;
}

export interface CreateWebhookRequest {
  url: string;
  description?: string;
  events: string[];
  retry_policy?: string;
  max_retries?: number;
}

export interface CreateTicketRequest {
  subject: string;
  description: string;
  priority?: TicketPriority;
  category: string;
}

export interface CreateSubscriptionRequest {
  plan_code: TierCode;
  billing_interval?: BillingInterval;
}

// ---------------------------------------------------------------------------
// Response Envelope
// ---------------------------------------------------------------------------

/** The developer portal backend wraps all responses in this shape. */
export interface DevResponse<T> {
  success: boolean;
  data: T;
  error?: string;
  message?: string;
}
