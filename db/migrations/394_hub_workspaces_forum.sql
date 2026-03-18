-- Hub Phase 3: Collaboration Workspaces & Knowledge Forums

CREATE TABLE IF NOT EXISTS workspace (
  workspace_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  workspace_type TEXT NOT NULL CHECK(workspace_type IN ('exhibition','licensing','collection','custom')),
  owner_person_id TEXT NOT NULL REFERENCES people(person_id),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id TEXT NOT NULL REFERENCES workspace(workspace_id),
  person_id TEXT NOT NULL REFERENCES people(person_id),
  role TEXT NOT NULL DEFAULT 'viewer' CHECK(role IN ('owner','editor','viewer')),
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (workspace_id, person_id)
);

CREATE TABLE IF NOT EXISTS workspace_assets (
  workspace_id TEXT NOT NULL REFERENCES workspace(workspace_id),
  master_id TEXT NOT NULL REFERENCES master_assets(master_id),
  added_by TEXT NOT NULL REFERENCES people(person_id),
  note TEXT,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK(status IN ('proposed','approved','removed')),
  added_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (workspace_id, master_id)
);

CREATE TABLE IF NOT EXISTS workspace_activity (
  activity_id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspace(workspace_id),
  actor_id TEXT NOT NULL REFERENCES people(person_id),
  action TEXT NOT NULL,
  detail_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_workspace_owner ON workspace(owner_person_id);
CREATE INDEX IF NOT EXISTS idx_workspace_members_person ON workspace_members(person_id);
CREATE INDEX IF NOT EXISTS idx_workspace_assets_master ON workspace_assets(master_id);
CREATE INDEX IF NOT EXISTS idx_workspace_activity_ws ON workspace_activity(workspace_id, created_at DESC);

-- Knowledge Forums

CREATE TABLE IF NOT EXISTS forum_threads (
  thread_id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK(category IN ('market','artist_spotlight','technical','collecting','platform_news','general')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  author_person_id TEXT NOT NULL REFERENCES people(person_id),
  is_question INTEGER NOT NULL DEFAULT 0,
  entity_type TEXT CHECK(entity_type IN ('asset','artist','era')),
  entity_id TEXT,
  vote_count INTEGER NOT NULL DEFAULT 0,
  reply_count INTEGER NOT NULL DEFAULT 0,
  accepted_reply_id TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS forum_replies (
  reply_id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES forum_threads(thread_id),
  parent_reply_id TEXT REFERENCES forum_replies(reply_id),
  author_person_id TEXT NOT NULL REFERENCES people(person_id),
  body TEXT NOT NULL,
  is_accepted_answer INTEGER NOT NULL DEFAULT 0,
  vote_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS forum_votes (
  vote_id TEXT PRIMARY KEY,
  thread_id TEXT,
  reply_id TEXT,
  person_id TEXT NOT NULL REFERENCES people(person_id),
  value INTEGER NOT NULL CHECK(value IN (-1, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(thread_id, reply_id, person_id)
);

CREATE INDEX IF NOT EXISTS idx_forum_threads_category ON forum_threads(category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_forum_threads_entity ON forum_threads(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_forum_threads_author ON forum_threads(author_person_id);
CREATE INDEX IF NOT EXISTS idx_forum_replies_thread ON forum_replies(thread_id, created_at);
CREATE INDEX IF NOT EXISTS idx_forum_replies_parent ON forum_replies(parent_reply_id);
CREATE INDEX IF NOT EXISTS idx_forum_votes_person ON forum_votes(person_id);
