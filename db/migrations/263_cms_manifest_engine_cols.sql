ALTER TABLE cms_master_manifests ADD COLUMN engine_build_id TEXT DEFAULT NULL;
ALTER TABLE cms_master_manifests ADD COLUMN worker_version TEXT DEFAULT NULL;
ALTER TABLE cms_master_manifests ADD COLUMN sharp_version TEXT DEFAULT NULL;
ALTER TABLE cms_master_manifests ADD COLUMN node_version TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_cms_manifest_build ON cms_master_manifests(engine_build_id, created_at DESC);
