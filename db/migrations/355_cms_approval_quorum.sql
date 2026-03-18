-- Quorum model for approval requests
-- required_approvals defaults to 1 (backward compatible)
ALTER TABLE cms_approval_requests ADD COLUMN required_approvals INTEGER DEFAULT 1;

-- Votes table: records each approver's individual vote
CREATE TABLE IF NOT EXISTS cms_approval_votes (
  id TEXT PRIMARY KEY,
  approval_request_id TEXT NOT NULL,
  action_id TEXT NOT NULL,
  voter_id TEXT NOT NULL,
  decision TEXT NOT NULL CHECK(decision IN ('approved','rejected')),
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_cms_approval_vote_once
  ON cms_approval_votes(approval_request_id, voter_id);

CREATE INDEX IF NOT EXISTS idx_cms_approval_votes_req
  ON cms_approval_votes(approval_request_id, decision);
