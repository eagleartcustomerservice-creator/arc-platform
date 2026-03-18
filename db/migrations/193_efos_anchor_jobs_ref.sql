-- EFOS Anchor Jobs — ref_kind / ref_id linkage
--
-- Adds direct "why was this anchor job created" traceability to every job row.
-- For critical mismatch anchors: ref_kind='incident', ref_id=incident_id.
-- For routine tail-anchor batches: ref_kind and ref_id remain NULL.
--
-- The index enables the Recommendations list query to look up the latest
-- anchor job for a given incident in one O(log n) seek instead of a full scan.

ALTER TABLE efos_anchor_jobs ADD COLUMN ref_kind TEXT NULL;  -- "incident" | "recommendation" | NULL
ALTER TABLE efos_anchor_jobs ADD COLUMN ref_id   TEXT NULL;  -- incident_id / recommendation_id

CREATE INDEX IF NOT EXISTS idx_anchor_jobs_ref
ON efos_anchor_jobs(ref_kind, ref_id, created_at DESC);
