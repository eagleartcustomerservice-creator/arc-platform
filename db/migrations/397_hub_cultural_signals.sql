-- Hub Phase 4b: Cultural Signal Strategy
-- Institutional endorsements, curatorial picks, cultural significance scoring

CREATE TABLE IF NOT EXISTS hub_institutional_partners (
  partner_id TEXT PRIMARY KEY,
  institution_name TEXT NOT NULL,
  institution_type TEXT NOT NULL CHECK(institution_type IN ('museum','gallery','university','foundation','archive','media')),
  contact_person_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','pending')),
  prestige_weight REAL NOT NULL DEFAULT 1.0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hub_endorsements (
  endorsement_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  master_id TEXT,
  artist_person_id TEXT,
  endorsement_type TEXT NOT NULL CHECK(endorsement_type IN ('curatorial_pick','exhibition_feature','academic_citation','media_mention','permanent_collection','acquisition_interest')),
  title TEXT NOT NULL,
  description TEXT,
  significance_weight REAL NOT NULL DEFAULT 1.0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_hub_endorse_master ON hub_endorsements(master_id);
CREATE INDEX IF NOT EXISTS idx_hub_endorse_artist ON hub_endorsements(artist_person_id);
CREATE INDEX IF NOT EXISTS idx_hub_endorse_partner ON hub_endorsements(partner_id);

CREATE TABLE IF NOT EXISTS hub_cultural_scores (
  master_id TEXT PRIMARY KEY,
  exhibition_signal REAL NOT NULL DEFAULT 0,
  quality_signal REAL NOT NULL DEFAULT 0,
  community_signal REAL NOT NULL DEFAULT 0,
  institutional_signal REAL NOT NULL DEFAULT 0,
  market_signal REAL NOT NULL DEFAULT 0,
  overall_cultural_score REAL NOT NULL DEFAULT 0,
  computed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hub_cultural_score_history (
  history_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  dimension TEXT NOT NULL CHECK(dimension IN ('exhibition','quality','community','institutional','market')),
  delta REAL NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_hub_cultural_hist_master ON hub_cultural_score_history(master_id);
