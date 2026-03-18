-- Migration 039: Developer Portal & API Management
-- Purpose: API keys, usage tracking, rate limiting, webhooks for developer ecosystem
-- Dependencies: 001_initial.sql (users), 038_enterprise_licensing.sql

-- =============================================================================
-- DEVELOPER ACCOUNTS & API KEYS
-- =============================================================================

-- Developer accounts (extends users table)
CREATE TABLE IF NOT EXISTS developer_accounts (
  developer_id TEXT PRIMARY KEY DEFAULT ('dev_' || lower(hex(randomblob(16)))),
  user_id TEXT NOT NULL,
  company_name TEXT,
  website TEXT,
  developer_type TEXT NOT NULL DEFAULT 'individual', -- individual, startup, enterprise
  account_status TEXT NOT NULL DEFAULT 'active', -- active, suspended, terminated
  tier TEXT NOT NULL DEFAULT 'free', -- free, starter, professional, enterprise
  monthly_quota INTEGER NOT NULL DEFAULT 1000, -- API calls per month
  monthly_price_cents INTEGER NOT NULL DEFAULT 0,
  support_level TEXT NOT NULL DEFAULT 'community', -- community, email, priority, dedicated
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (user_id) REFERENCES people(person_id) ON DELETE CASCADE
);

CREATE INDEX idx_developer_accounts_user ON developer_accounts(user_id);
CREATE INDEX idx_developer_accounts_tier ON developer_accounts(tier);
CREATE INDEX idx_developer_accounts_status ON developer_accounts(account_status);

-- API keys for authentication
CREATE TABLE IF NOT EXISTS api_keys (
  key_id TEXT PRIMARY KEY DEFAULT ('key_' || lower(hex(randomblob(16)))),
  developer_id TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE, -- SHA-256 hash of actual key
  key_prefix TEXT NOT NULL, -- First 8 chars for identification (e.g., "arc_live_")
  key_name TEXT NOT NULL, -- User-friendly name
  key_type TEXT NOT NULL DEFAULT 'live', -- live, test
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  scopes TEXT, -- JSON array of permitted scopes
  rate_limit_override INTEGER, -- Optional override of tier default
  last_used_at INTEGER,
  expires_at INTEGER, -- NULL = never expires
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  revoked_at INTEGER,
  FOREIGN KEY (developer_id) REFERENCES developer_accounts(developer_id) ON DELETE CASCADE
);

CREATE INDEX idx_api_keys_developer ON api_keys(developer_id);
CREATE INDEX idx_api_keys_hash ON api_keys(key_hash);
CREATE INDEX idx_api_keys_active ON api_keys(is_active) WHERE is_active = TRUE;

-- =============================================================================
-- API USAGE TRACKING & RATE LIMITING
-- =============================================================================

-- API request logs (time-series data)
CREATE TABLE IF NOT EXISTS api_request_logs (
  log_id TEXT PRIMARY KEY DEFAULT ('log_' || lower(hex(randomblob(16)))),
  developer_id TEXT NOT NULL,
  key_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  http_method TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  response_time_ms INTEGER NOT NULL,
  request_size_bytes INTEGER,
  response_size_bytes INTEGER,
  ip_address TEXT,
  user_agent TEXT,
  error_message TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (developer_id) REFERENCES developer_accounts(developer_id) ON DELETE CASCADE,
  FOREIGN KEY (key_id) REFERENCES api_keys(key_id) ON DELETE CASCADE
);

CREATE INDEX idx_api_logs_developer_created ON api_request_logs(developer_id, created_at);
CREATE INDEX idx_api_logs_key_created ON api_request_logs(key_id, created_at);
CREATE INDEX idx_api_logs_endpoint ON api_request_logs(endpoint);
CREATE INDEX idx_api_logs_status ON api_request_logs(status_code);

-- Monthly usage summaries (aggregated for performance)
CREATE TABLE IF NOT EXISTS api_usage_monthly (
  usage_id TEXT PRIMARY KEY DEFAULT ('usg_' || lower(hex(randomblob(16)))),
  developer_id TEXT NOT NULL,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL, -- 1-12
  total_requests INTEGER NOT NULL DEFAULT 0,
  successful_requests INTEGER NOT NULL DEFAULT 0, -- 2xx status codes
  failed_requests INTEGER NOT NULL DEFAULT 0, -- 4xx/5xx status codes
  total_bandwidth_bytes INTEGER NOT NULL DEFAULT 0,
  avg_response_time_ms INTEGER NOT NULL DEFAULT 0,
  unique_endpoints INTEGER NOT NULL DEFAULT 0,
  quota_remaining INTEGER NOT NULL,
  overage_requests INTEGER NOT NULL DEFAULT 0, -- Requests beyond quota
  overage_cost_cents INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (developer_id) REFERENCES developer_accounts(developer_id) ON DELETE CASCADE,
  UNIQUE(developer_id, year, month)
);

CREATE INDEX idx_usage_monthly_developer ON api_usage_monthly(developer_id, year, month);

-- Rate limiting buckets (token bucket algorithm)
CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_id TEXT PRIMARY KEY DEFAULT ('bkt_' || lower(hex(randomblob(16)))),
  key_id TEXT NOT NULL,
  window_type TEXT NOT NULL, -- minute, hour, day, month
  tokens_remaining INTEGER NOT NULL,
  tokens_max INTEGER NOT NULL,
  refill_rate INTEGER NOT NULL, -- Tokens added per second
  last_refill_at INTEGER NOT NULL DEFAULT (unixepoch()),
  window_reset_at INTEGER NOT NULL,
  FOREIGN KEY (key_id) REFERENCES api_keys(key_id) ON DELETE CASCADE,
  UNIQUE(key_id, window_type)
);

CREATE INDEX idx_rate_buckets_key ON rate_limit_buckets(key_id);
CREATE INDEX idx_rate_buckets_reset ON rate_limit_buckets(window_reset_at);

-- =============================================================================
-- WEBHOOKS & EVENT SUBSCRIPTIONS
-- =============================================================================

-- Webhook endpoints registered by developers
CREATE TABLE IF NOT EXISTS webhook_endpoints (
  endpoint_id TEXT PRIMARY KEY DEFAULT ('wh_' || lower(hex(randomblob(16)))),
  developer_id TEXT NOT NULL,
  url TEXT NOT NULL,
  description TEXT,
  secret TEXT NOT NULL, -- For HMAC signature verification
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  events TEXT NOT NULL, -- JSON array of subscribed event types
  api_version TEXT NOT NULL DEFAULT 'v1',
  retry_policy TEXT NOT NULL DEFAULT 'exponential', -- exponential, linear, none
  max_retries INTEGER NOT NULL DEFAULT 3,
  timeout_seconds INTEGER NOT NULL DEFAULT 30,
  last_success_at INTEGER,
  last_failure_at INTEGER,
  failure_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (developer_id) REFERENCES developer_accounts(developer_id) ON DELETE CASCADE
);

CREATE INDEX idx_webhooks_developer ON webhook_endpoints(developer_id);
CREATE INDEX idx_webhooks_active ON webhook_endpoints(is_active) WHERE is_active = TRUE;

-- Webhook delivery attempts (for debugging and replay)
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  delivery_id TEXT PRIMARY KEY DEFAULT ('wdel_' || lower(hex(randomblob(16)))),
  endpoint_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL, -- JSON payload
  status TEXT NOT NULL DEFAULT 'pending', -- pending, success, failed, retrying
  http_status_code INTEGER,
  response_body TEXT,
  error_message TEXT,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  next_retry_at INTEGER,
  delivered_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (endpoint_id) REFERENCES webhook_endpoints(endpoint_id) ON DELETE CASCADE
);

CREATE INDEX idx_deliveries_endpoint ON webhook_deliveries(endpoint_id, created_at);
CREATE INDEX idx_deliveries_event ON webhook_deliveries(event_id);
CREATE INDEX idx_deliveries_status ON webhook_deliveries(status);
CREATE INDEX idx_deliveries_retry ON webhook_deliveries(next_retry_at) WHERE status = 'retrying';

-- Event types available for subscription
CREATE TABLE IF NOT EXISTS webhook_event_types (
  event_type TEXT PRIMARY KEY,
  category TEXT NOT NULL, -- artwork, marketplace, licensing, blockchain, arc_tv
  description TEXT NOT NULL,
  payload_schema TEXT NOT NULL, -- JSON Schema for payload validation
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- Seed event types
INSERT OR IGNORE INTO webhook_event_types (event_type, category, description, payload_schema) VALUES
  ('artwork.created', 'artwork', 'New artwork published to platform', '{"type":"object","properties":{"master_id":{"type":"string"},"title":{"type":"string"}}}'),
  ('artwork.updated', 'artwork', 'Artwork metadata or pricing updated', '{"type":"object","properties":{"master_id":{"type":"string"},"changes":{"type":"array"}}}'),
  ('artwork.deleted', 'artwork', 'Artwork removed from platform', '{"type":"object","properties":{"master_id":{"type":"string"}}}'),
  ('order.created', 'marketplace', 'New order placed', '{"type":"object","properties":{"order_id":{"type":"string"},"total_cents":{"type":"integer"}}}'),
  ('order.completed', 'marketplace', 'Order fulfilled and delivered', '{"type":"object","properties":{"order_id":{"type":"string"},"tracking_number":{"type":"string"}}}'),
  ('order.cancelled', 'marketplace', 'Order cancelled by user or system', '{"type":"object","properties":{"order_id":{"type":"string"},"reason":{"type":"string"}}}'),
  ('license.created', 'licensing', 'New license agreement signed', '{"type":"object","properties":{"agreement_id":{"type":"string"},"license_type":{"type":"string"}}}'),
  ('license.renewed', 'licensing', 'License subscription renewed', '{"type":"object","properties":{"agreement_id":{"type":"string"},"renewal_period":{"type":"integer"}}}'),
  ('license.expired', 'licensing', 'License reached end of term', '{"type":"object","properties":{"agreement_id":{"type":"string"},"expired_at":{"type":"integer"}}}'),
  ('nft.minted', 'blockchain', 'NFT minted on blockchain', '{"type":"object","properties":{"token_id":{"type":"string"},"contract_address":{"type":"string"}}}'),
  ('nft.transferred', 'blockchain', 'NFT ownership transferred', '{"type":"object","properties":{"token_id":{"type":"string"},"from_address":{"type":"string"},"to_address":{"type":"string"}}}'),
  ('device.registered', 'arc_tv', 'New ARC TV device registered', '{"type":"object","properties":{"device_id":{"type":"string"},"device_type":{"type":"string"}}}'),
  ('playlist.played', 'arc_tv', 'Artwork played on device', '{"type":"object","properties":{"device_id":{"type":"string"},"master_id":{"type":"string"},"duration_seconds":{"type":"integer"}}}');

-- =============================================================================
-- DEVELOPER PORTAL FEATURES
-- =============================================================================

-- SDK downloads tracking
CREATE TABLE IF NOT EXISTS sdk_downloads (
  download_id TEXT PRIMARY KEY DEFAULT ('dl_' || lower(hex(randomblob(16)))),
  developer_id TEXT,
  sdk_name TEXT NOT NULL, -- javascript, python, swift, web3
  sdk_version TEXT NOT NULL,
  platform TEXT, -- npm, pypi, github, cocoapods
  ip_address TEXT,
  user_agent TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (developer_id) REFERENCES developer_accounts(developer_id) ON DELETE SET NULL
);

CREATE INDEX idx_sdk_downloads_developer ON sdk_downloads(developer_id);
CREATE INDEX idx_sdk_downloads_name ON sdk_downloads(sdk_name, created_at);

-- API playground saved examples
CREATE TABLE IF NOT EXISTS playground_examples (
  example_id TEXT PRIMARY KEY DEFAULT ('ex_' || lower(hex(randomblob(16)))),
  developer_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  endpoint TEXT NOT NULL,
  http_method TEXT NOT NULL,
  request_body TEXT, -- JSON
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  views INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (developer_id) REFERENCES developer_accounts(developer_id) ON DELETE CASCADE
);

CREATE INDEX idx_playground_developer ON playground_examples(developer_id);
CREATE INDEX idx_playground_public ON playground_examples(is_public) WHERE is_public = TRUE;

-- Developer support tickets
CREATE TABLE IF NOT EXISTS support_tickets (
  ticket_id TEXT PRIMARY KEY DEFAULT ('tkt_' || lower(hex(randomblob(16)))),
  developer_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal', -- low, normal, high, urgent
  status TEXT NOT NULL DEFAULT 'open', -- open, in_progress, waiting_response, resolved, closed
  category TEXT NOT NULL, -- api, billing, technical, feature_request, bug_report
  assigned_to TEXT, -- Staff member ID
  resolution_notes TEXT,
  first_response_at INTEGER,
  resolved_at INTEGER,
  closed_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (developer_id) REFERENCES developer_accounts(developer_id) ON DELETE CASCADE
);

CREATE INDEX idx_tickets_developer ON support_tickets(developer_id);
CREATE INDEX idx_tickets_status ON support_tickets(status);
CREATE INDEX idx_tickets_priority ON support_tickets(priority);

-- Ticket messages (conversation thread)
CREATE TABLE IF NOT EXISTS support_ticket_messages (
  message_id TEXT PRIMARY KEY DEFAULT ('msg_' || lower(hex(randomblob(16)))),
  ticket_id TEXT NOT NULL,
  author_id TEXT NOT NULL, -- User or staff member ID
  author_type TEXT NOT NULL, -- developer, staff
  message TEXT NOT NULL,
  is_internal BOOLEAN NOT NULL DEFAULT FALSE, -- Internal staff notes
  attachments TEXT, -- JSON array of file URLs
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (ticket_id) REFERENCES support_tickets(ticket_id) ON DELETE CASCADE
);

CREATE INDEX idx_ticket_messages_ticket ON support_ticket_messages(ticket_id, created_at);

-- =============================================================================
-- BILLING & SUBSCRIPTIONS
-- =============================================================================

-- Developer subscription plans
CREATE TABLE IF NOT EXISTS developer_subscription_plans (
  plan_id TEXT PRIMARY KEY DEFAULT ('plan_' || lower(hex(randomblob(16)))),
  plan_code TEXT NOT NULL UNIQUE, -- free, starter, professional, enterprise
  plan_name TEXT NOT NULL,
  monthly_price_cents INTEGER NOT NULL,
  annual_price_cents INTEGER NOT NULL, -- Discounted annual price
  monthly_quota INTEGER NOT NULL,
  rate_limit_per_second INTEGER NOT NULL,
  features TEXT NOT NULL, -- JSON array of features
  support_level TEXT NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- Seed subscription plans
INSERT OR IGNORE INTO developer_subscription_plans (plan_code, plan_name, monthly_price_cents, annual_price_cents, monthly_quota, rate_limit_per_second, features, support_level) VALUES
  ('free', 'Free Tier', 0, 0, 1000, 1, '["Read-only API access","Community support","1 API key"]', 'community'),
  ('starter', 'Starter', 9900, 99000, 10000, 5, '["Full API access","Email support","5 API keys","Webhooks","Test mode"]', 'email'),
  ('professional', 'Professional', 49900, 499000, 100000, 20, '["Full API access","Priority support","Unlimited API keys","Webhooks","Advanced analytics","AI endpoints"]', 'priority'),
  ('enterprise', 'Enterprise', 500000, 5000000, -1, 100, '["Full API access","Dedicated support","Unlimited API keys","Webhooks","Advanced analytics","AI endpoints","Custom integrations","SLA guarantee"]', 'dedicated');

-- Developer subscriptions (tracks current billing cycle)
CREATE TABLE IF NOT EXISTS developer_subscriptions (
  subscription_id TEXT PRIMARY KEY DEFAULT ('sub_' || lower(hex(randomblob(16)))),
  developer_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  billing_interval TEXT NOT NULL DEFAULT 'monthly', -- monthly, annual
  status TEXT NOT NULL DEFAULT 'active', -- active, past_due, cancelled, suspended
  current_period_start INTEGER NOT NULL,
  current_period_end INTEGER NOT NULL,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  cancelled_at INTEGER,
  trial_end INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (developer_id) REFERENCES developer_accounts(developer_id) ON DELETE CASCADE,
  FOREIGN KEY (plan_id) REFERENCES developer_subscription_plans(plan_id)
);

CREATE INDEX idx_subscriptions_developer ON developer_subscriptions(developer_id);
CREATE INDEX idx_subscriptions_status ON developer_subscriptions(status);
CREATE INDEX idx_subscriptions_period_end ON developer_subscriptions(current_period_end);

-- Subscription invoices
CREATE TABLE IF NOT EXISTS developer_invoices (
  invoice_id TEXT PRIMARY KEY DEFAULT ('inv_' || lower(hex(randomblob(16)))),
  developer_id TEXT NOT NULL,
  subscription_id TEXT,
  invoice_number TEXT NOT NULL UNIQUE,
  amount_due_cents INTEGER NOT NULL,
  amount_paid_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'draft', -- draft, open, paid, void, uncollectible
  description TEXT,
  line_items TEXT NOT NULL, -- JSON array of line items
  due_date INTEGER NOT NULL,
  paid_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (developer_id) REFERENCES developer_accounts(developer_id) ON DELETE CASCADE,
  FOREIGN KEY (subscription_id) REFERENCES developer_subscriptions(subscription_id) ON DELETE SET NULL
);

CREATE INDEX idx_invoices_developer ON developer_invoices(developer_id);
CREATE INDEX idx_invoices_subscription ON developer_invoices(subscription_id);
CREATE INDEX idx_invoices_status ON developer_invoices(status);
CREATE INDEX idx_invoices_due ON developer_invoices(due_date);

-- =============================================================================
-- ANALYTICS & INSIGHTS
-- =============================================================================

-- Popular endpoints tracking
CREATE TABLE IF NOT EXISTS api_endpoint_stats (
  stat_id TEXT PRIMARY KEY DEFAULT ('stat_' || lower(hex(randomblob(16)))),
  endpoint TEXT NOT NULL,
  date DATE NOT NULL, -- YYYY-MM-DD
  total_requests INTEGER NOT NULL DEFAULT 0,
  unique_developers INTEGER NOT NULL DEFAULT 0,
  avg_response_time_ms INTEGER NOT NULL DEFAULT 0,
  p95_response_time_ms INTEGER NOT NULL DEFAULT 0,
  error_rate REAL NOT NULL DEFAULT 0.0, -- Percentage
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(endpoint, date)
);

CREATE INDEX idx_endpoint_stats_endpoint ON api_endpoint_stats(endpoint, date);
CREATE INDEX idx_endpoint_stats_date ON api_endpoint_stats(date);

-- Developer onboarding checklist
CREATE TABLE IF NOT EXISTS developer_onboarding (
  onboarding_id TEXT PRIMARY KEY DEFAULT ('onb_' || lower(hex(randomblob(16)))),
  developer_id TEXT NOT NULL UNIQUE,
  created_api_key BOOLEAN NOT NULL DEFAULT FALSE,
  made_first_request BOOLEAN NOT NULL DEFAULT FALSE,
  integrated_webhook BOOLEAN NOT NULL DEFAULT FALSE,
  downloaded_sdk BOOLEAN NOT NULL DEFAULT FALSE,
  upgraded_plan BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (developer_id) REFERENCES developer_accounts(developer_id) ON DELETE CASCADE
);

CREATE INDEX idx_onboarding_completed ON developer_onboarding(completed_at);

-- =============================================================================
-- VIEWS FOR ANALYTICS
-- =============================================================================

-- Active developers summary
CREATE VIEW IF NOT EXISTS v_active_developers AS
SELECT
  da.developer_id,
  da.company_name,
  da.tier,
  da.account_status,
  COUNT(DISTINCT ak.key_id) as api_keys_count,
  COUNT(DISTINCT wh.endpoint_id) as webhooks_count,
  um.total_requests as monthly_requests,
  um.quota_remaining,
  ds.status as subscription_status,
  ds.current_period_end as subscription_expires
FROM developer_accounts da
LEFT JOIN api_keys ak ON da.developer_id = ak.developer_id AND ak.is_active = TRUE
LEFT JOIN webhook_endpoints wh ON da.developer_id = wh.developer_id AND wh.is_active = TRUE
LEFT JOIN api_usage_monthly um ON da.developer_id = um.developer_id
  AND um.year = strftime('%Y', 'now')
  AND um.month = strftime('%m', 'now')
LEFT JOIN developer_subscriptions ds ON da.developer_id = ds.developer_id AND ds.status = 'active'
WHERE da.account_status = 'active';

-- API health dashboard
CREATE VIEW IF NOT EXISTS v_api_health AS
SELECT
  date,
  SUM(total_requests) as total_requests,
  AVG(avg_response_time_ms) as avg_response_time_ms,
  AVG(p95_response_time_ms) as p95_response_time_ms,
  AVG(error_rate) as avg_error_rate,
  COUNT(DISTINCT endpoint) as unique_endpoints
FROM api_endpoint_stats
WHERE date >= date('now', '-30 days')
GROUP BY date
ORDER BY date DESC;

-- =============================================================================
-- TRIGGERS
-- =============================================================================

-- Update developer_accounts.updated_at on changes
CREATE TRIGGER IF NOT EXISTS update_developer_accounts_timestamp
AFTER UPDATE ON developer_accounts
BEGIN
  UPDATE developer_accounts SET updated_at = unixepoch() WHERE developer_id = NEW.developer_id;
END;

-- Update webhook_endpoints.updated_at on changes
CREATE TRIGGER IF NOT EXISTS update_webhook_endpoints_timestamp
AFTER UPDATE ON webhook_endpoints
BEGIN
  UPDATE webhook_endpoints SET updated_at = unixepoch() WHERE endpoint_id = NEW.endpoint_id;
END;

-- Increment failure count on webhook delivery failure
CREATE TRIGGER IF NOT EXISTS increment_webhook_failure_count
AFTER UPDATE OF status ON webhook_deliveries
WHEN NEW.status = 'failed'
BEGIN
  UPDATE webhook_endpoints
  SET failure_count = failure_count + 1,
      last_failure_at = unixepoch()
  WHERE endpoint_id = NEW.endpoint_id;
END;

-- Reset failure count on webhook delivery success
CREATE TRIGGER IF NOT EXISTS reset_webhook_failure_count
AFTER UPDATE OF status ON webhook_deliveries
WHEN NEW.status = 'success'
BEGIN
  UPDATE webhook_endpoints
  SET failure_count = 0,
      last_success_at = unixepoch()
  WHERE endpoint_id = NEW.endpoint_id;
END;

-- Update support_tickets.updated_at on changes
CREATE TRIGGER IF NOT EXISTS update_support_tickets_timestamp
AFTER UPDATE ON support_tickets
BEGIN
  UPDATE support_tickets SET updated_at = unixepoch() WHERE ticket_id = NEW.ticket_id;
END;

-- Update developer_subscriptions.updated_at on changes
CREATE TRIGGER IF NOT EXISTS update_developer_subscriptions_timestamp
AFTER UPDATE ON developer_subscriptions
BEGIN
  UPDATE developer_subscriptions SET updated_at = unixepoch() WHERE subscription_id = NEW.subscription_id;
END;
