-- 390_cortex_goals.sql — Cortex Goal Management System
-- Persistent goal hierarchy with lifecycle tracking, priority scheduling,
-- deadline enforcement, and cross-goal dependency orchestration.

-- ── Goals: persistent, hierarchical objectives ──

CREATE TABLE IF NOT EXISTS cortex_goals (
  goal_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  parent_goal_id  TEXT REFERENCES cortex_goals(goal_id),
  title           TEXT NOT NULL,
  description     TEXT,
  category        TEXT NOT NULL CHECK (category IN (
    'asset_verification','licensing_operation','security_event',
    'market_analysis','system_operation','user_request',
    'dataset_packaging','workflow_automation')),
  priority        TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN (
    'critical','high','medium','low')),
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending','scheduled','in_progress','blocked','paused',
    'completed','failed','cancelled','archived')),
  origin_event    TEXT,
  origin_intent   TEXT,
  assigned_agent  TEXT,
  plan_id         TEXT,
  supervision_id  TEXT,
  progress_pct    INTEGER NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  deadline_at     TEXT,
  started_at      TEXT,
  completed_at    TEXT,
  context_json    TEXT DEFAULT '{}',
  result_json     TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_goals_status ON cortex_goals(status);
CREATE INDEX IF NOT EXISTS idx_goals_priority ON cortex_goals(priority);
CREATE INDEX IF NOT EXISTS idx_goals_parent ON cortex_goals(parent_goal_id);
CREATE INDEX IF NOT EXISTS idx_goals_category ON cortex_goals(category);
CREATE INDEX IF NOT EXISTS idx_goals_deadline ON cortex_goals(deadline_at) WHERE deadline_at IS NOT NULL;

-- ── Goal Dependencies: cross-goal ordering constraints ──

CREATE TABLE IF NOT EXISTS cortex_goal_dependencies (
  goal_id         TEXT NOT NULL REFERENCES cortex_goals(goal_id),
  depends_on_id   TEXT NOT NULL REFERENCES cortex_goals(goal_id),
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (goal_id, depends_on_id)
);

CREATE INDEX IF NOT EXISTS idx_goal_deps_depends ON cortex_goal_dependencies(depends_on_id);
