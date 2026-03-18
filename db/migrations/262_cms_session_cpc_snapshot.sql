ALTER TABLE cms_sessions ADD COLUMN cpc_snapshot_json TEXT DEFAULT NULL;
ALTER TABLE cms_sessions ADD COLUMN cpc_snapshot_sha256 TEXT DEFAULT NULL;
ALTER TABLE cms_sessions ADD COLUMN cpc_id TEXT DEFAULT NULL;

UPDATE cms_sessions
SET cpc_id = policy_id
WHERE cpc_id IS NULL
  AND policy_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cms_sessions_cpc_id ON cms_sessions(cpc_id, updated_at DESC);
