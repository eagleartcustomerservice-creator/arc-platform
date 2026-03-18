-- Event Spine Migration
-- Append-only event log for analytics and audit trail

CREATE TABLE IF NOT EXISTS domain_event (
  -- Identity
  event_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  event_type TEXT NOT NULL,  -- e.g., 'order.created'
  event_version TEXT NOT NULL DEFAULT '1.0',

  -- Timing
  occurred_at TEXT NOT NULL DEFAULT (datetime('now')),
  ingested_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- Source
  aggregate_type TEXT NOT NULL,  -- e.g., 'order', 'asset'
  aggregate_id TEXT NOT NULL,

  -- Actor
  actor_id TEXT,  -- Person who triggered event
  actor_type TEXT,  -- 'person', 'system', 'integration'

  -- Payload (JSON for flexibility)
  event_data TEXT NOT NULL,  -- JSON string

  -- Metadata
  correlation_id TEXT,  -- For tracing across services
  causation_id TEXT,    -- Previous event that caused this
  metadata TEXT,        -- Context: IP, user agent, etc. (JSON)

  -- Partitioning (for performance in Postgres)
  partition_key TEXT NOT NULL,  -- YYYY-MM-DD

  -- Constraints
  CHECK (occurred_at <= ingested_at),
  CHECK (json_valid(event_data)),
  CHECK (metadata IS NULL OR json_valid(metadata))
);

-- Indexes for query performance
CREATE INDEX IF NOT EXISTS idx_domain_event_type ON domain_event(event_type);
CREATE INDEX IF NOT EXISTS idx_domain_event_aggregate ON domain_event(aggregate_type, aggregate_id);
CREATE INDEX IF NOT EXISTS idx_domain_event_occurred_at ON domain_event(occurred_at);
CREATE INDEX IF NOT EXISTS idx_domain_event_partition ON domain_event(partition_key);
CREATE INDEX IF NOT EXISTS idx_domain_event_correlation ON domain_event(correlation_id) WHERE correlation_id IS NOT NULL;

-- Event processing tracking (for CDC)
CREATE TABLE IF NOT EXISTS event_cursor (
  cursor_id INTEGER PRIMARY KEY CHECK (cursor_id = 1),  -- Singleton
  last_processed_event_id TEXT,
  last_processed_at TEXT NOT NULL DEFAULT (datetime('now')),
  processor_name TEXT NOT NULL DEFAULT 'cdc_worker',
  FOREIGN KEY (last_processed_event_id) REFERENCES domain_event(event_id)
);

-- Initialize cursor
INSERT OR IGNORE INTO event_cursor (cursor_id, last_processed_event_id, processor_name)
VALUES (1, NULL, 'cdc_worker');

-- Event snapshots (materialized views for analytics)
CREATE TABLE IF NOT EXISTS event_snapshot (
  snapshot_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  snapshot_type TEXT NOT NULL,  -- 'daily', 'hourly', 'weekly'
  snapshot_date TEXT NOT NULL,  -- Date this snapshot represents
  aggregate_type TEXT NOT NULL,
  metrics TEXT NOT NULL,  -- JSON with aggregated metrics
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (snapshot_type, snapshot_date, aggregate_type)
);

CREATE INDEX IF NOT EXISTS idx_event_snapshot_date ON event_snapshot(snapshot_date);
CREATE INDEX IF NOT EXISTS idx_event_snapshot_type ON event_snapshot(snapshot_type, aggregate_type);

-- Analytics views

-- Daily event counts by type
CREATE VIEW IF NOT EXISTS v_daily_event_counts AS
SELECT
  DATE(occurred_at) as event_date,
  event_type,
  COUNT(*) as event_count
FROM domain_event
GROUP BY DATE(occurred_at), event_type;

-- Order funnel metrics
CREATE VIEW IF NOT EXISTS v_order_funnel AS
SELECT
  DATE(occurred_at) as date,
  SUM(CASE WHEN event_type = 'order.created' THEN 1 ELSE 0 END) as orders_created,
  SUM(CASE WHEN event_type = 'order.paid' THEN 1 ELSE 0 END) as orders_paid,
  SUM(CASE WHEN event_type = 'order.fulfilled' THEN 1 ELSE 0 END) as orders_fulfilled,
  SUM(CASE WHEN event_type = 'order.cancelled' THEN 1 ELSE 0 END) as orders_cancelled
FROM domain_event
WHERE event_type LIKE 'order.%'
GROUP BY DATE(occurred_at);

-- Lab QC metrics
CREATE VIEW IF NOT EXISTS v_lab_qc_metrics AS
SELECT
  DATE(occurred_at) as date,
  SUM(CASE WHEN event_type = 'lab.qc_passed' THEN 1 ELSE 0 END) as qc_passed,
  SUM(CASE WHEN event_type = 'lab.qc_failed' THEN 1 ELSE 0 END) as qc_failed,
  ROUND(100.0 * SUM(CASE WHEN event_type = 'lab.qc_failed' THEN 1 ELSE 0 END) /
        NULLIF(SUM(CASE WHEN event_type IN ('lab.qc_passed', 'lab.qc_failed') THEN 1 ELSE 0 END), 0), 2) as defect_rate_pct
FROM domain_event
WHERE event_type IN ('lab.qc_passed', 'lab.qc_failed')
GROUP BY DATE(occurred_at);

-- Asset lifecycle timeline
CREATE VIEW IF NOT EXISTS v_asset_lifecycle AS
SELECT
  aggregate_id as master_id,
  MIN(CASE WHEN event_type = 'asset.created' THEN occurred_at END) as created_at,
  MIN(CASE WHEN event_type = 'asset.certified' THEN occurred_at END) as certified_at,
  MIN(CASE WHEN event_type = 'asset.metadata_generated' THEN occurred_at END) as metadata_generated_at,
  MIN(CASE WHEN event_type = 'asset.archived' THEN occurred_at END) as archived_at,
  MIN(CASE WHEN event_type = 'token.listed' THEN occurred_at END) as first_listed_at,
  MIN(CASE WHEN event_type = 'token.sold' THEN occurred_at END) as first_sold_at
FROM domain_event
WHERE aggregate_type = 'asset' OR event_type LIKE 'token.%'
GROUP BY aggregate_id;

-- Revenue by day
CREATE VIEW IF NOT EXISTS v_daily_revenue AS
SELECT
  DATE(occurred_at) as date,
  COUNT(*) as sales_count,
  SUM(CAST(json_extract(event_data, '$.price_usd') AS REAL)) as total_revenue_usd,
  AVG(CAST(json_extract(event_data, '$.price_usd') AS REAL)) as avg_sale_price_usd
FROM domain_event
WHERE event_type = 'token.sold'
  AND json_extract(event_data, '$.price_usd') IS NOT NULL
GROUP BY DATE(occurred_at);

-- Audit trail (all events for an aggregate)
CREATE VIEW IF NOT EXISTS v_audit_trail AS
SELECT
  event_id,
  event_type,
  occurred_at,
  aggregate_type,
  aggregate_id,
  actor_id,
  actor_type,
  event_data,
  correlation_id
FROM domain_event
ORDER BY occurred_at DESC;
