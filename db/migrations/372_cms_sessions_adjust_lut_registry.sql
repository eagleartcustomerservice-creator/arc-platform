-- Adjustment LUT Registry: pinned, immutable LUT artifact references on sessions.
-- Once locked at recipe commit time, the registry becomes the authoritative source
-- for which LUT artifacts the proof pipeline must use.

ALTER TABLE cms_sessions ADD COLUMN adjust_lut_registry_json TEXT;
ALTER TABLE cms_sessions ADD COLUMN adjust_lut_registry_sha256 TEXT;

CREATE INDEX IF NOT EXISTS idx_cms_sessions_adjust_lut_sha ON cms_sessions(adjust_lut_registry_sha256);
