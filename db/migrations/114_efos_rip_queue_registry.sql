PRAGMA foreign_keys = ON;

-- =============================================================================
-- 114 — EFOS RIP Queue Registry
--
-- Persists hotfolder RIP queue definitions deployed from site config packs.
-- This replaces hardcoded queue-id parsing in intake validation.
-- =============================================================================

CREATE TABLE IF NOT EXISTS eagle_rip_queues (
  rip_queue_id          TEXT PRIMARY KEY,
  site_id               TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE CASCADE,
  lane                  TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class         TEXT NOT NULL CHECK(printer_class IN ('AQ44', 'AQ64', 'SOL64')),
  hotfolder_root        TEXT NOT NULL,
  allowed_media_prefix  TEXT NOT NULL,
  state                 TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active', 'paused', 'retired')),
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_eagle_rip_queues_site
ON eagle_rip_queues(site_id, lane, printer_class, state);

INSERT OR IGNORE INTO eagle_rip_queues (
  rip_queue_id,
  site_id,
  lane,
  printer_class,
  hotfolder_root,
  allowed_media_prefix,
  state
) VALUES
  (
    'RIP_AQ44',
    'site_eagle_single_01',
    'AQ',
    'AQ44',
    '/eagle/hot/RIP_AQ44',
    'AQ_MEDIA_',
    'active'
  ),
  (
    'RIP_AQ64',
    'site_eagle_single_01',
    'AQ',
    'AQ64',
    '/eagle/hot/RIP_AQ64',
    'AQ_MEDIA_',
    'active'
  ),
  (
    'RIP_SOL64',
    'site_eagle_single_01',
    'SOL',
    'SOL64',
    '/eagle/hot/RIP_SOL64',
    'SOL_MEDIA_',
    'active'
  );
