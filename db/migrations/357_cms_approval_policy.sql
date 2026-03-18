-- Pinned group quorum + cooling-off delay for high-risk approval requests
ALTER TABLE cms_approval_requests ADD COLUMN required_groups_json TEXT;
ALTER TABLE cms_approval_requests ADD COLUMN cooldown_seconds INTEGER;
