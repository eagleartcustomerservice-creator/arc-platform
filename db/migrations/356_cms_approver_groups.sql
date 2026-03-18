-- Approver group mapping for role-diversity enforcement
CREATE TABLE IF NOT EXISTS cms_approver_groups (
  actor_id TEXT PRIMARY KEY,
  approver_group TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cms_approver_groups_group
  ON cms_approver_groups(approver_group);

-- Record voter group at vote-time (audit-stable — group changes don't rewrite history)
ALTER TABLE cms_approval_votes ADD COLUMN voter_group TEXT;

CREATE INDEX IF NOT EXISTS idx_cms_approval_votes_group
  ON cms_approval_votes(approval_request_id, voter_group);
