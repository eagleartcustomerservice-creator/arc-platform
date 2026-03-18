-- 387_cortex_memory_system.sql — Cortex Domain-Specific Memory System
-- Four intelligence classes: operational, asset, governance, market.

-- ── Operational Memory ──
-- Tracks workflow/tool execution metrics for reliability analysis.

CREATE TABLE IF NOT EXISTS cortex_operational_memory (
  record_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  workflow_id       TEXT,
  step_id           TEXT,
  tool_id           TEXT,
  execution_status  TEXT NOT NULL CHECK (execution_status IN (
    'success','error','timeout','skipped','aborted')),
  execution_time_ms INTEGER,
  error_code        TEXT,
  error_message     TEXT,
  context_json      TEXT DEFAULT '{}',
  trace_id          TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_op_memory_workflow ON cortex_operational_memory(workflow_id);
CREATE INDEX IF NOT EXISTS idx_op_memory_tool ON cortex_operational_memory(tool_id);
CREATE INDEX IF NOT EXISTS idx_op_memory_status ON cortex_operational_memory(execution_status);
CREATE INDEX IF NOT EXISTS idx_op_memory_created ON cortex_operational_memory(created_at);

-- ── Asset Memory ──
-- Stores lifecycle intelligence for every asset in the platform.

CREATE TABLE IF NOT EXISTS cortex_asset_memory (
  record_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  asset_id          TEXT NOT NULL,
  event_type        TEXT NOT NULL CHECK (event_type IN (
    'ingest','fingerprint','metadata_validation','certification',
    'derivative_created','derivative_published','license_issued',
    'license_revoked','transfer','archive','restore','mint','export')),
  creator_id        TEXT,
  fingerprint_hash  TEXT,
  detail_json       TEXT DEFAULT '{}',
  evidence_refs     TEXT DEFAULT '[]',
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_asset_memory_asset ON cortex_asset_memory(asset_id);
CREATE INDEX IF NOT EXISTS idx_asset_memory_type ON cortex_asset_memory(event_type);
CREATE INDEX IF NOT EXISTS idx_asset_memory_creator ON cortex_asset_memory(creator_id);
CREATE INDEX IF NOT EXISTS idx_asset_memory_created ON cortex_asset_memory(created_at);

-- ── Governance Memory ──
-- Tracks all policy and compliance decisions for audit defensibility.

CREATE TABLE IF NOT EXISTS cortex_governance_memory (
  record_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  decision_id       TEXT,
  policy_version    TEXT NOT NULL,
  subject_id        TEXT NOT NULL,
  subject_kind      TEXT NOT NULL,
  action            TEXT NOT NULL,
  object_id         TEXT,
  decision_result   TEXT NOT NULL CHECK (decision_result IN (
    'allow','deny','allow_with_obligations')),
  reason_codes      TEXT DEFAULT '[]',
  obligations_json  TEXT DEFAULT '[]',
  evidence_hash     TEXT,
  trace_id          TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_gov_memory_subject ON cortex_governance_memory(subject_id);
CREATE INDEX IF NOT EXISTS idx_gov_memory_action ON cortex_governance_memory(action);
CREATE INDEX IF NOT EXISTS idx_gov_memory_result ON cortex_governance_memory(decision_result);
CREATE INDEX IF NOT EXISTS idx_gov_memory_created ON cortex_governance_memory(created_at);

-- ── Market Intelligence Memory ──
-- Records trends, demand signals, and pricing data across the ARC ecosystem.

CREATE TABLE IF NOT EXISTS cortex_market_intelligence (
  record_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  signal_type       TEXT NOT NULL CHECK (signal_type IN (
    'licensing_demand','asset_category_trend','pricing_signal',
    'collector_behavior','dataset_request','marketplace_activity',
    'valuation_change','supply_shift')),
  category          TEXT,
  entity_id         TEXT,
  metric_name       TEXT NOT NULL,
  metric_value      REAL NOT NULL,
  previous_value    REAL,
  change_pct        REAL,
  period            TEXT NOT NULL DEFAULT 'daily',
  detail_json       TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_market_intel_type ON cortex_market_intelligence(signal_type);
CREATE INDEX IF NOT EXISTS idx_market_intel_category ON cortex_market_intelligence(category);
CREATE INDEX IF NOT EXISTS idx_market_intel_created ON cortex_market_intelligence(created_at);
CREATE INDEX IF NOT EXISTS idx_market_intel_metric ON cortex_market_intelligence(metric_name);
