-- =============================================================================
-- 437 — Canon imagePROGRAF PRO Support
--
-- Extends aqueous RIP system for Canon PRO-2600/4600/6600 printers:
--   1. Add 'manufacturer' column to eagle_site_printers
--   2. Rebuild CHECK constraints on 7 tables: AQ24, AQ60 added
--   3. Seed Canon media catalog (5 paper SKUs)
--   4. Seed Canon media allowlist for AQ24, AQ44, AQ60
--
-- Uses PRAGMA foreign_keys = OFF + transaction for safe table recreation.
-- eagle_integrity_findings has lane but NO printer_class — not rebuilt.
-- =============================================================================

PRAGMA foreign_keys = OFF;

-- =============================================================================
-- 1. eagle_site_printers — add manufacturer + new printer_class values
-- =============================================================================

CREATE TABLE eagle_site_printers_new (
  printer_id                   TEXT PRIMARY KEY,
  site_id                      TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE CASCADE,
  lane                         TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class                TEXT NOT NULL CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  manufacturer                 TEXT NOT NULL DEFAULT 'epson' CHECK(manufacturer IN ('epson', 'canon')),
  adapter                      TEXT NOT NULL DEFAULT 'snmp',
  host                         TEXT,
  calibration_max_age_hours    INTEGER NOT NULL DEFAULT 24 CHECK(calibration_max_age_hours > 0),
  media_source                 TEXT NOT NULL DEFAULT 'device_sensed' CHECK(media_source IN ('device_sensed', 'operator_confirmed')),
  enabled                      INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  created_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO eagle_site_printers_new (printer_id, site_id, lane, printer_class, adapter, host, calibration_max_age_hours, media_source, enabled, created_at, updated_at)
SELECT printer_id, site_id, lane, printer_class, adapter, host, calibration_max_age_hours, media_source, enabled, created_at, updated_at
FROM eagle_site_printers;

DROP TABLE eagle_site_printers;
ALTER TABLE eagle_site_printers_new RENAME TO eagle_site_printers;

CREATE INDEX IF NOT EXISTS idx_eagle_site_printers_site
ON eagle_site_printers(site_id, lane, printer_class, enabled);

CREATE INDEX IF NOT EXISTS idx_eagle_site_printers_manufacturer
ON eagle_site_printers(manufacturer, lane, printer_class, enabled);

-- =============================================================================
-- 2. eagle_dispatch_queues — new printer_class values
-- =============================================================================

CREATE TABLE eagle_dispatch_queues_new (
  dispatch_queue_id   TEXT PRIMARY KEY,
  site_id             TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE CASCADE,
  printer_id          TEXT NOT NULL REFERENCES eagle_site_printers(printer_id) ON DELETE CASCADE,
  lane                TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class       TEXT NOT NULL CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  queue_path          TEXT,
  state               TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active', 'paused', 'quarantined')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(printer_id)
);

INSERT INTO eagle_dispatch_queues_new SELECT * FROM eagle_dispatch_queues;
DROP TABLE eagle_dispatch_queues;
ALTER TABLE eagle_dispatch_queues_new RENAME TO eagle_dispatch_queues;

CREATE INDEX IF NOT EXISTS idx_eagle_dispatch_queues_site
ON eagle_dispatch_queues(site_id, lane, printer_class, state);

-- =============================================================================
-- 3. eagle_rip_queues — new printer_class values
-- =============================================================================

CREATE TABLE eagle_rip_queues_new (
  rip_queue_id          TEXT PRIMARY KEY,
  site_id               TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE CASCADE,
  lane                  TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class         TEXT NOT NULL CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  hotfolder_root        TEXT NOT NULL,
  allowed_media_prefix  TEXT NOT NULL,
  state                 TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active', 'paused', 'retired')),
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO eagle_rip_queues_new SELECT * FROM eagle_rip_queues;
DROP TABLE eagle_rip_queues;
ALTER TABLE eagle_rip_queues_new RENAME TO eagle_rip_queues;

CREATE INDEX IF NOT EXISTS idx_eagle_rip_queues_site
ON eagle_rip_queues(site_id, lane, printer_class, state);

-- =============================================================================
-- 4. eagle_preset_bundles — new printer_class values
-- =============================================================================

CREATE TABLE eagle_preset_bundles_new (
  bundle_row_id             TEXT PRIMARY KEY,
  preset_id                 TEXT NOT NULL,
  lane                      TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class             TEXT NOT NULL CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  version                   INTEGER NOT NULL CHECK(version >= 1),
  bundle_payload_json       TEXT NOT NULL,
  bundle_hash               TEXT NOT NULL,
  signature                 TEXT,
  allowed_media_skus_json   TEXT NOT NULL DEFAULT '[]',
  status                    TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'deprecated', 'revoked')),
  published_by              TEXT,
  created_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(preset_id, version),
  UNIQUE(bundle_hash)
);

INSERT INTO eagle_preset_bundles_new SELECT * FROM eagle_preset_bundles;
DROP TABLE eagle_preset_bundles;
ALTER TABLE eagle_preset_bundles_new RENAME TO eagle_preset_bundles;

CREATE INDEX IF NOT EXISTS idx_eagle_preset_bundles_active
ON eagle_preset_bundles(lane, printer_class, status, preset_id, version);

-- =============================================================================
-- 5. eagle_job_packages — new printer_class values
-- =============================================================================

CREATE TABLE eagle_job_packages_new (
  eagle_job_package_id   TEXT PRIMARY KEY,
  job_id                 TEXT NOT NULL,
  job_version            INTEGER NOT NULL CHECK(job_version >= 1),
  idempotency_key        TEXT NOT NULL,
  account_id             TEXT,
  project_id             TEXT,
  site_id                TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE RESTRICT,
  lane                   TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class          TEXT NOT NULL CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  target_printer_id      TEXT REFERENCES eagle_site_printers(printer_id),
  media_sku              TEXT NOT NULL REFERENCES eagle_media_catalog(canonical_media_sku),
  preset_id              TEXT NOT NULL,
  preset_version         INTEGER NOT NULL CHECK(preset_version >= 1),
  preset_hash            TEXT NOT NULL,
  manifest_json          TEXT NOT NULL,
  manifest_hash          TEXT NOT NULL,
  manifest_signature     TEXT,
  status                 TEXT NOT NULL DEFAULT 'SEALED' CHECK(status IN (
    'SEALED','VALIDATED','DISPATCHED','PRINTING','QC','CLOSED','FAILED','CANCELED'
  )),
  created_by             TEXT,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(job_id, job_version),
  UNIQUE(idempotency_key)
);

INSERT INTO eagle_job_packages_new SELECT * FROM eagle_job_packages;
DROP TABLE eagle_job_packages;
ALTER TABLE eagle_job_packages_new RENAME TO eagle_job_packages;

CREATE INDEX IF NOT EXISTS idx_eagle_job_packages_status
ON eagle_job_packages(site_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_eagle_job_packages_target
ON eagle_job_packages(target_printer_id, status, created_at);

-- =============================================================================
-- 6. eagle_telemetry_events — new printer_class values (NULLABLE)
-- =============================================================================

CREATE TABLE eagle_telemetry_events_new (
  telemetry_event_id    TEXT PRIMARY KEY,
  site_id               TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE CASCADE,
  printer_id            TEXT,
  lane                  TEXT CHECK(lane IN ('AQ', 'SOL')),
  printer_class         TEXT CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  job_id                TEXT,
  job_version           INTEGER,
  spool_hash            TEXT,
  event_type            TEXT NOT NULL,
  severity              TEXT NOT NULL CHECK(severity IN ('info', 'warn', 'error', 'critical')),
  event_ts              TEXT NOT NULL,
  payload_json          TEXT,
  raw_payload_ref       TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO eagle_telemetry_events_new SELECT * FROM eagle_telemetry_events;
DROP TABLE eagle_telemetry_events;
ALTER TABLE eagle_telemetry_events_new RENAME TO eagle_telemetry_events;

CREATE INDEX IF NOT EXISTS idx_eagle_telemetry_printer
ON eagle_telemetry_events(printer_id, event_ts);

CREATE INDEX IF NOT EXISTS idx_eagle_telemetry_job
ON eagle_telemetry_events(job_id, job_version, event_ts);

-- =============================================================================
-- 7. eagle_lane_class_media_allowlist — new printer_class values
-- =============================================================================

CREATE TABLE eagle_lane_class_media_allowlist_new (
  lane                 TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class        TEXT NOT NULL CHECK(printer_class IN ('AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64')),
  canonical_media_sku  TEXT NOT NULL REFERENCES eagle_media_catalog(canonical_media_sku) ON DELETE CASCADE,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (lane, printer_class, canonical_media_sku)
);

INSERT INTO eagle_lane_class_media_allowlist_new SELECT * FROM eagle_lane_class_media_allowlist;
DROP TABLE eagle_lane_class_media_allowlist;
ALTER TABLE eagle_lane_class_media_allowlist_new RENAME TO eagle_lane_class_media_allowlist;

CREATE INDEX IF NOT EXISTS idx_eagle_lane_class_media
ON eagle_lane_class_media_allowlist(lane, printer_class);

-- =============================================================================
-- 8. Seed Canon media catalog
-- =============================================================================

INSERT OR IGNORE INTO eagle_media_catalog (
  canonical_media_sku, display_name, lane, allowed_printer_classes_json, attributes_json, is_active
) VALUES
  ('AQ_MEDIA_CANON_PLATINUM_PRO', 'Canon Pro Platinum (PT-101)', 'AQ',
   '["AQ24","AQ44","AQ60"]',
   '{"finish":"glossy","media_type":"photo_paper","brand":"Canon"}', 1),
  ('AQ_MEDIA_CANON_LUSTER', 'Canon Pro Luster (LU-101)', 'AQ',
   '["AQ24","AQ44","AQ60"]',
   '{"finish":"luster","media_type":"photo_paper","brand":"Canon"}', 1),
  ('AQ_MEDIA_CANON_PREM_MATTE', 'Canon Premium Fine Art Smooth (FA-SM1)', 'AQ',
   '["AQ24","AQ44","AQ60"]',
   '{"finish":"matte","media_type":"fine_art_paper","brand":"Canon"}', 1),
  ('AQ_MEDIA_CANON_ROUGH', 'Canon Premium Fine Art Rough (FA-RG1)', 'AQ',
   '["AQ24","AQ44","AQ60"]',
   '{"finish":"matte","media_type":"fine_art_paper","brand":"Canon"}', 1),
  ('AQ_MEDIA_CANON_BARYTA', 'Canon Baryta Photo Paper', 'AQ',
   '["AQ24","AQ44","AQ60"]',
   '{"finish":"semi_gloss","media_type":"baryta","brand":"Canon"}', 1);

-- =============================================================================
-- 9. Seed Canon media allowlist for AQ24, AQ44, AQ60
-- =============================================================================

INSERT OR IGNORE INTO eagle_lane_class_media_allowlist (lane, printer_class, canonical_media_sku)
VALUES
  ('AQ', 'AQ24', 'AQ_MEDIA_CANON_PLATINUM_PRO'),
  ('AQ', 'AQ24', 'AQ_MEDIA_CANON_LUSTER'),
  ('AQ', 'AQ24', 'AQ_MEDIA_CANON_PREM_MATTE'),
  ('AQ', 'AQ24', 'AQ_MEDIA_CANON_ROUGH'),
  ('AQ', 'AQ24', 'AQ_MEDIA_CANON_BARYTA'),
  ('AQ', 'AQ44', 'AQ_MEDIA_CANON_PLATINUM_PRO'),
  ('AQ', 'AQ44', 'AQ_MEDIA_CANON_LUSTER'),
  ('AQ', 'AQ44', 'AQ_MEDIA_CANON_PREM_MATTE'),
  ('AQ', 'AQ44', 'AQ_MEDIA_CANON_ROUGH'),
  ('AQ', 'AQ44', 'AQ_MEDIA_CANON_BARYTA'),
  ('AQ', 'AQ60', 'AQ_MEDIA_CANON_PLATINUM_PRO'),
  ('AQ', 'AQ60', 'AQ_MEDIA_CANON_LUSTER'),
  ('AQ', 'AQ60', 'AQ_MEDIA_CANON_PREM_MATTE'),
  ('AQ', 'AQ60', 'AQ_MEDIA_CANON_ROUGH'),
  ('AQ', 'AQ60', 'AQ_MEDIA_CANON_BARYTA');

PRAGMA foreign_keys = ON;
