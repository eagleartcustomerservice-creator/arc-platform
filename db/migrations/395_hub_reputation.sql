-- Hub Phase 3: Reputation Engine

CREATE TABLE IF NOT EXISTS reputation_scores (
  person_id TEXT PRIMARY KEY REFERENCES people(person_id),
  creator_score REAL NOT NULL DEFAULT 0,
  collector_score REAL NOT NULL DEFAULT 0,
  community_score REAL NOT NULL DEFAULT 0,
  overall_score REAL NOT NULL DEFAULT 0,
  computed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reputation_history (
  history_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(person_id),
  dimension TEXT NOT NULL CHECK(dimension IN ('creator','collector','community')),
  delta REAL NOT NULL,
  reason TEXT NOT NULL,
  source_type TEXT,
  source_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_reputation_history_person ON reputation_history(person_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reputation_scores_overall ON reputation_scores(overall_score DESC);
CREATE INDEX IF NOT EXISTS idx_reputation_scores_creator ON reputation_scores(creator_score DESC);
CREATE INDEX IF NOT EXISTS idx_reputation_scores_collector ON reputation_scores(collector_score DESC);
CREATE INDEX IF NOT EXISTS idx_reputation_scores_community ON reputation_scores(community_score DESC);
