-- Dispatch freeze columns on scope_printers and scope_queues.
-- When a production printer is disabled/archived, its queues are frozen
-- to prevent EFOS dispatch from spooling jobs to a dead device.

ALTER TABLE scope_printers ADD COLUMN is_frozen INTEGER NOT NULL DEFAULT 0;
ALTER TABLE scope_printers ADD COLUMN frozen_reason TEXT DEFAULT NULL;
ALTER TABLE scope_printers ADD COLUMN frozen_action_id TEXT DEFAULT NULL;
ALTER TABLE scope_printers ADD COLUMN frozen_at TEXT DEFAULT NULL;

ALTER TABLE scope_queues ADD COLUMN is_frozen INTEGER NOT NULL DEFAULT 0;
ALTER TABLE scope_queues ADD COLUMN frozen_reason TEXT DEFAULT NULL;
ALTER TABLE scope_queues ADD COLUMN frozen_action_id TEXT DEFAULT NULL;
ALTER TABLE scope_queues ADD COLUMN frozen_at TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_scope_printers_frozen ON scope_printers(is_frozen);
CREATE INDEX IF NOT EXISTS idx_scope_queues_frozen ON scope_queues(is_frozen);
