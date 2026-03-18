PRAGMA foreign_keys = ON;

-- =============================================================================
-- ERROR TRACKING: Centralized error logging and alerting
-- =============================================================================

CREATE TABLE IF NOT EXISTS error_events (
  error_id TEXT PRIMARY KEY,

  -- Error identification
  error_type TEXT NOT NULL,
  error_message TEXT NOT NULL,
  error_fingerprint TEXT NOT NULL, -- Hash for deduplication

  -- Severity classification
  severity TEXT NOT NULL DEFAULT 'error' CHECK(severity IN ('critical', 'error', 'warning', 'info')),

  -- Error details
  stack_trace TEXT,
  error_code TEXT,

  -- Occurrence tracking
  occurrence_count INTEGER NOT NULL DEFAULT 1,
  first_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- Resolution tracking
  resolved_at TEXT,
  resolved_by TEXT,
  resolution_notes TEXT,

  -- Metadata
  context_json TEXT,

  -- Timestamps
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Indexes for error events
CREATE INDEX IF NOT EXISTS idx_error_events_fingerprint
  ON error_events(error_fingerprint);

CREATE INDEX IF NOT EXISTS idx_error_events_severity
  ON error_events(severity, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_error_events_type
  ON error_events(error_type, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_error_events_unresolved
  ON error_events(resolved_at)
  WHERE resolved_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_error_events_recent
  ON error_events(last_seen_at DESC);

-- =============================================================================
-- ERROR CONTEXTS: Individual error occurrences with full context
-- =============================================================================

CREATE TABLE IF NOT EXISTS error_contexts (
  context_id TEXT PRIMARY KEY,
  error_id TEXT NOT NULL,

  -- Request context
  request_method TEXT,
  request_url TEXT,
  request_headers_json TEXT,
  request_body TEXT,
  request_query_json TEXT,

  -- User context
  user_id TEXT,
  session_id TEXT,
  ip_address TEXT,
  user_agent TEXT,

  -- System context
  server_hostname TEXT,
  server_version TEXT,
  node_version TEXT,

  -- Performance context
  response_time_ms INTEGER,
  memory_usage_mb INTEGER,
  cpu_usage_percent REAL,

  -- Additional context
  additional_context_json TEXT,

  -- Timestamp
  occurred_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(error_id) REFERENCES error_events(error_id) ON DELETE CASCADE
);

-- Indexes for error contexts
CREATE INDEX IF NOT EXISTS idx_error_contexts_error_id
  ON error_contexts(error_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_error_contexts_user_id
  ON error_contexts(user_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_error_contexts_occurred
  ON error_contexts(occurred_at DESC);

-- =============================================================================
-- ALERT RULES: Define conditions for triggering alerts
-- =============================================================================

CREATE TABLE IF NOT EXISTS alert_rules (
  rule_id TEXT PRIMARY KEY,
  rule_name TEXT NOT NULL,
  rule_type TEXT NOT NULL CHECK(rule_type IN ('error_rate', 'error_count', 'specific_error', 'performance_degradation')),

  -- Condition configuration
  condition_json TEXT NOT NULL,

  -- Alert configuration
  severity TEXT NOT NULL CHECK(severity IN ('critical', 'warning', 'info')),
  enabled INTEGER NOT NULL DEFAULT 1,

  -- Notification settings
  notification_channels_json TEXT, -- ["slack", "email", "pagerduty"]
  cooldown_minutes INTEGER NOT NULL DEFAULT 30,

  -- Tracking
  last_triggered_at TEXT,
  trigger_count INTEGER NOT NULL DEFAULT 0,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_alert_rules_enabled
  ON alert_rules(enabled, rule_type);

-- =============================================================================
-- ALERT HISTORY: Track when alerts were triggered
-- =============================================================================

CREATE TABLE IF NOT EXISTS alert_history (
  alert_id TEXT PRIMARY KEY,
  rule_id TEXT NOT NULL,

  -- Alert details
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,

  -- Context
  triggered_by TEXT, -- error_id or system event
  context_json TEXT,

  -- Notification status
  notification_sent INTEGER NOT NULL DEFAULT 0,
  notification_channels_json TEXT,

  -- Acknowledgment
  acknowledged_at TEXT,
  acknowledged_by TEXT,

  -- Timestamps
  triggered_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(rule_id) REFERENCES alert_rules(rule_id)
);

CREATE INDEX IF NOT EXISTS idx_alert_history_rule_id
  ON alert_history(rule_id, triggered_at DESC);

CREATE INDEX IF NOT EXISTS idx_alert_history_triggered
  ON alert_history(triggered_at DESC);

CREATE INDEX IF NOT EXISTS idx_alert_history_unacknowledged
  ON alert_history(acknowledged_at)
  WHERE acknowledged_at IS NULL;

-- =============================================================================
-- VIEWS: Error analytics and monitoring
-- =============================================================================

-- Recent unresolved errors
CREATE VIEW IF NOT EXISTS v_recent_errors AS
SELECT
  error_id,
  error_type,
  error_message,
  severity,
  occurrence_count,
  last_seen_at,
  first_seen_at,
  ROUND((julianday('now') - julianday(last_seen_at)) * 24 * 60, 2) as minutes_since_last
FROM error_events
WHERE resolved_at IS NULL
ORDER BY last_seen_at DESC;

-- Error rate by severity (last hour)
CREATE VIEW IF NOT EXISTS v_error_rate_hourly AS
SELECT
  severity,
  COUNT(DISTINCT error_id) as unique_errors,
  SUM(occurrence_count) as total_occurrences
FROM error_events
WHERE last_seen_at >= datetime('now', '-1 hour')
GROUP BY severity;

-- Top errors by occurrence
CREATE VIEW IF NOT EXISTS v_top_errors AS
SELECT
  error_id,
  error_type,
  error_message,
  severity,
  occurrence_count,
  last_seen_at
FROM error_events
WHERE resolved_at IS NULL
ORDER BY occurrence_count DESC
LIMIT 20;

-- Active alerts (unacknowledged)
CREATE VIEW IF NOT EXISTS v_active_alerts AS
SELECT
  ah.alert_id,
  ah.title,
  ah.message,
  ah.severity,
  ar.rule_name,
  ah.triggered_at,
  ROUND((julianday('now') - julianday(ah.triggered_at)) * 24 * 60, 2) as minutes_active
FROM alert_history ah
JOIN alert_rules ar ON ah.rule_id = ar.rule_id
WHERE ah.acknowledged_at IS NULL
ORDER BY ah.triggered_at DESC;
