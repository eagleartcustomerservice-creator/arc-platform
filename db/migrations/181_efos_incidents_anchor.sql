-- Extend efos_incidents for anchor immutability incidents.
-- batch_id: links the incident to a tail anchor batch.
-- drilldown_href: admin UI deep-link for operator click-through.

ALTER TABLE efos_incidents ADD COLUMN batch_id TEXT;
ALTER TABLE efos_incidents ADD COLUMN drilldown_href TEXT;

CREATE INDEX IF NOT EXISTS idx_efos_incidents_batch
ON efos_incidents(batch_id);

CREATE INDEX IF NOT EXISTS idx_efos_incidents_kind_status
ON efos_incidents(kind, status, created_at DESC);
