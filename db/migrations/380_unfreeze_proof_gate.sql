-- Unfreeze proof gate: store freeze incident on bindings so the unfreeze gate
-- can look up required proof evidence linked to the originating incident.

ALTER TABLE scope_printers ADD COLUMN frozen_incident_id TEXT DEFAULT NULL;
ALTER TABLE scope_queues ADD COLUMN frozen_incident_id TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_scope_printers_frozen_incident ON scope_printers(frozen_incident_id);
CREATE INDEX IF NOT EXISTS idx_scope_queues_frozen_incident ON scope_queues(frozen_incident_id);
