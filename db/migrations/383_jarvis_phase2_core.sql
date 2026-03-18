-- Cortex Phase II — Operational Intelligence Layer
-- Identity Graph, Memory (3 tiers), Authenticity, Market, Perception, Intake

-- ═══════════════════════════════════════════════════════════════════════
-- Identity Graph (adjacency list)
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS cortex_identity_graph (
  edge_id         TEXT PRIMARY KEY,
  subject_id      TEXT NOT NULL,
  subject_type    TEXT NOT NULL CHECK (subject_type IN (
    'person','institution','master_asset','token','passport','collection','exhibition','contract')),
  relation        TEXT NOT NULL CHECK (relation IN (
    'CREATED','OWNS','COLLECTED','EXHIBITED_AT','SOLD_TO',
    'DERIVATIVE_OF','CERTIFIED_BY','LICENSED_TO','COLLABORATED_WITH',
    'APPRAISED_BY','PRINTED_BY','CURATED_BY')),
  object_id       TEXT NOT NULL,
  object_type     TEXT NOT NULL CHECK (object_type IN (
    'person','institution','master_asset','token','passport','collection','exhibition','contract')),
  weight          REAL NOT NULL DEFAULT 1.0,
  metadata_json   TEXT NOT NULL DEFAULT '{}',
  source          TEXT NOT NULL DEFAULT 'system',
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  expired_at      TEXT
);

CREATE INDEX IF NOT EXISTS idx_jig_subject_relation
  ON cortex_identity_graph (subject_id, relation) WHERE expired_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_jig_object_relation
  ON cortex_identity_graph (object_id, relation) WHERE expired_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_jig_active_edge
  ON cortex_identity_graph (subject_id, relation, object_id) WHERE expired_at IS NULL;

-- ═══════════════════════════════════════════════════════════════════════
-- Memory: Short-Term (TTL-based auto-expire)
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS cortex_memory_short (
  memory_id     TEXT PRIMARY KEY,
  context_key   TEXT NOT NULL,
  memory_type   TEXT NOT NULL,
  payload_json  TEXT NOT NULL,
  ttl_seconds   INTEGER NOT NULL DEFAULT 3600,
  created_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jms_context_expires
  ON cortex_memory_short (context_key, expires_at);

-- ═══════════════════════════════════════════════════════════════════════
-- Memory: Long-Term (permanent, importance-ranked)
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS cortex_memory_long (
  memory_id     TEXT PRIMARY KEY,
  category      TEXT NOT NULL,
  entity_id     TEXT,
  entity_type   TEXT,
  summary       TEXT NOT NULL,
  detail_json   TEXT NOT NULL,
  importance    REAL NOT NULL DEFAULT 0.5,
  access_count  INTEGER NOT NULL DEFAULT 0,
  last_accessed TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jml_category ON cortex_memory_long (category);
CREATE INDEX IF NOT EXISTS idx_jml_entity   ON cortex_memory_long (entity_id, entity_type);
CREATE INDEX IF NOT EXISTS idx_jml_importance ON cortex_memory_long (importance DESC);

-- ═══════════════════════════════════════════════════════════════════════
-- Memory: Behavioral Patterns
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS cortex_memory_patterns (
  pattern_id       TEXT PRIMARY KEY,
  pattern_type     TEXT NOT NULL,
  description      TEXT NOT NULL,
  evidence_json    TEXT NOT NULL DEFAULT '[]',
  confidence       REAL NOT NULL DEFAULT 0.5,
  occurrence_count INTEGER NOT NULL DEFAULT 1,
  first_seen       TEXT NOT NULL,
  last_seen        TEXT NOT NULL,
  active           INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_jmp_type_active
  ON cortex_memory_patterns (pattern_type) WHERE active = 1;

-- ═══════════════════════════════════════════════════════════════════════
-- Authenticity Scores (AIx 0-100)
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS cortex_authenticity_scores (
  score_id              TEXT PRIMARY KEY,
  master_id             TEXT NOT NULL,
  aix_score             REAL NOT NULL CHECK (aix_score >= 0 AND aix_score <= 100),
  vision_match          REAL,
  provenance_depth      REAL,
  material_analysis     REAL,
  forensic_verdict      REAL,
  quality_tier          REAL,
  component_scores_json TEXT NOT NULL DEFAULT '{}',
  model_version         TEXT NOT NULL DEFAULT 'v1',
  computed_at           TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jas_master ON cortex_authenticity_scores (master_id, computed_at DESC);

-- ═══════════════════════════════════════════════════════════════════════
-- Market Scores
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS cortex_market_scores (
  score_id    TEXT PRIMARY KEY,
  entity_id   TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  score_type  TEXT NOT NULL,
  score       REAL NOT NULL,
  factors_json TEXT NOT NULL DEFAULT '{}',
  computed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jmsc_entity_type
  ON cortex_market_scores (entity_id, score_type, computed_at DESC);

-- ═══════════════════════════════════════════════════════════════════════
-- Perception Results
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS cortex_perception_results (
  perception_id       TEXT PRIMARY KEY,
  master_id           TEXT NOT NULL,
  vision_analysis_id  TEXT,
  embedding_id        TEXT,
  quality_score_id    TEXT,
  features_json       TEXT NOT NULL DEFAULT '{}',
  analysis_summary    TEXT NOT NULL DEFAULT '',
  similar_assets_json TEXT NOT NULL DEFAULT '[]',
  computed_at         TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jpr_master ON cortex_perception_results (master_id, computed_at DESC);

-- ═══════════════════════════════════════════════════════════════════════
-- Intake Runs
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS cortex_intake_runs (
  intake_id       TEXT PRIMARY KEY,
  master_id       TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN (
    'pending','perception','authenticity','trust_pipeline',
    'anchoring','completed','failed','needs_review')),
  steps_json      TEXT NOT NULL DEFAULT '[]',
  confidence      REAL,
  error_message   TEXT,
  requires_human  INTEGER NOT NULL DEFAULT 0,
  started_at      TEXT NOT NULL,
  completed_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_jir_status ON cortex_intake_runs (status);
CREATE INDEX IF NOT EXISTS idx_jir_master ON cortex_intake_runs (master_id);
