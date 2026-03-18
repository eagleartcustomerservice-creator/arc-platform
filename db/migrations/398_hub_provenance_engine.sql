-- Hub Provenance Engine: reports and bookmarks for provenance visualization
CREATE TABLE IF NOT EXISTS hub_provenance_reports (
  report_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  report_type TEXT NOT NULL CHECK(report_type IN ('lineage','chain_of_custody','authenticity','full')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','generating','complete','failed')),
  summary_json TEXT,
  edge_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS hub_provenance_bookmarks (
  bookmark_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  master_id TEXT NOT NULL,
  label TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(person_id, master_id)
);
