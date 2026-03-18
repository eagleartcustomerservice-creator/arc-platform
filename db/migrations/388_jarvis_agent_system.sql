-- Cortex Multi-Agent System — agent state, event log, coordination history
-- Migration 388

-- Agent state tracking
CREATE TABLE IF NOT EXISTS cortex_agent_state (
  agent_id TEXT PRIMARY KEY,
  agent_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'initializing'
    CHECK (status IN ('initializing','ready','busy','degraded','shutdown')),
  description TEXT,
  events_processed INTEGER NOT NULL DEFAULT 0,
  events_emitted INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  last_activity TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Inter-agent event log
CREATE TABLE IF NOT EXISTS cortex_agent_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  source_agent TEXT NOT NULL,
  trace_id TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_jae_type ON cortex_agent_events (event_type);
CREATE INDEX IF NOT EXISTS idx_jae_source ON cortex_agent_events (source_agent);
CREATE INDEX IF NOT EXISTS idx_jae_trace ON cortex_agent_events (trace_id);
CREATE INDEX IF NOT EXISTS idx_jae_created ON cortex_agent_events (created_at);

-- Coordination history (one row per agent-coordinated command execution)
CREATE TABLE IF NOT EXISTS cortex_agent_coordination (
  coordination_id TEXT PRIMARY KEY,
  command_id TEXT,
  trace_id TEXT NOT NULL,
  agents_involved_json TEXT NOT NULL DEFAULT '[]',
  plan_result_json TEXT,
  execution_result_json TEXT,
  governance_result_json TEXT,
  threat_level TEXT DEFAULT 'none'
    CHECK (threat_level IN ('none','low','medium','high','critical')),
  total_time_ms INTEGER,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','running','completed','failed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_jac_trace ON cortex_agent_coordination (trace_id);
CREATE INDEX IF NOT EXISTS idx_jac_status ON cortex_agent_coordination (status);
