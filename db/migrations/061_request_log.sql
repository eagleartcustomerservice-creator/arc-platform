-- 061: Request log + aggregated metrics tables for P6 observability
-- Tracks individual API requests and hourly performance rollups.

CREATE TABLE IF NOT EXISTS request_log (
  log_id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL DEFAULT (datetime('now')),
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  response_time_ms REAL NOT NULL,
  ip_address TEXT,
  actor_id TEXT,
  user_agent TEXT,
  error_code TEXT,
  correlation_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_request_log_timestamp ON request_log(timestamp);
CREATE INDEX IF NOT EXISTS idx_request_log_path ON request_log(path);
CREATE INDEX IF NOT EXISTS idx_request_log_status ON request_log(status_code) WHERE status_code >= 400;
CREATE INDEX IF NOT EXISTS idx_request_log_actor ON request_log(actor_id) WHERE actor_id IS NOT NULL;

-- Aggregated metrics (hourly rollups)
CREATE TABLE IF NOT EXISTS request_metrics (
  metric_id TEXT PRIMARY KEY,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  path_pattern TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  p50_ms REAL,
  p95_ms REAL,
  p99_ms REAL,
  avg_ms REAL,
  UNIQUE(period_start, path_pattern)
);

CREATE INDEX IF NOT EXISTS idx_request_metrics_period ON request_metrics(period_start);
