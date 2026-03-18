PRAGMA foreign_keys = ON;

-- =============================================================================
-- 111 — Eagle Fulfillment Operating System (EFOS) Foundation
--
-- Introduces deterministic site-level production governance primitives:
--   - Site + printer class/lane topology
--   - Preset bundle registry (versioned + hash + optional signature)
--   - Canonical media catalog + alias map for device-sensed media
--   - Immutable job package store (job_id + job_version)
--   - QC records, exceptions, telemetry, integrity findings
--
-- This migration is additive and does not replace legacy print_queue flows.
-- =============================================================================

-- =============================================================================
-- Site topology
-- =============================================================================

CREATE TABLE IF NOT EXISTS eagle_sites (
  site_id        TEXT PRIMARY KEY,
  site_name      TEXT NOT NULL,
  timezone       TEXT NOT NULL DEFAULT 'UTC',
  status         TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS eagle_site_printers (
  printer_id                   TEXT PRIMARY KEY,
  site_id                      TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE CASCADE,
  lane                         TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class                TEXT NOT NULL CHECK(printer_class IN ('AQ44', 'AQ64', 'SOL64')),
  adapter                      TEXT NOT NULL DEFAULT 'snmp',
  host                         TEXT,
  calibration_max_age_hours    INTEGER NOT NULL DEFAULT 24 CHECK(calibration_max_age_hours > 0),
  media_source                 TEXT NOT NULL DEFAULT 'device_sensed' CHECK(media_source IN ('device_sensed', 'operator_confirmed')),
  enabled                      INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  created_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_eagle_site_printers_site
ON eagle_site_printers(site_id, lane, printer_class, enabled);

CREATE TABLE IF NOT EXISTS eagle_dispatch_queues (
  dispatch_queue_id   TEXT PRIMARY KEY,
  site_id             TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE CASCADE,
  printer_id          TEXT NOT NULL REFERENCES eagle_site_printers(printer_id) ON DELETE CASCADE,
  lane                TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class       TEXT NOT NULL CHECK(printer_class IN ('AQ44', 'AQ64', 'SOL64')),
  queue_path          TEXT,
  state               TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active', 'paused', 'quarantined')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(printer_id)
);

CREATE INDEX IF NOT EXISTS idx_eagle_dispatch_queues_site
ON eagle_dispatch_queues(site_id, lane, printer_class, state);

-- =============================================================================
-- Preset bundles (deterministic print truth)
-- =============================================================================

CREATE TABLE IF NOT EXISTS eagle_preset_bundles (
  bundle_row_id             TEXT PRIMARY KEY,
  preset_id                 TEXT NOT NULL,
  lane                      TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class             TEXT NOT NULL CHECK(printer_class IN ('AQ44', 'AQ64', 'SOL64')),
  version                   INTEGER NOT NULL CHECK(version >= 1),
  bundle_payload_json       TEXT NOT NULL,
  bundle_hash               TEXT NOT NULL, -- sha256:<hex>
  signature                 TEXT,          -- optional ed25519:<base64>
  allowed_media_skus_json   TEXT NOT NULL DEFAULT '[]',
  status                    TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'deprecated', 'revoked')),
  published_by              TEXT,
  created_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(preset_id, version),
  UNIQUE(bundle_hash)
);

CREATE INDEX IF NOT EXISTS idx_eagle_preset_bundles_active
ON eagle_preset_bundles(lane, printer_class, status, preset_id, version);

-- =============================================================================
-- Media catalog + alias resolution (device-sensed media mapping)
-- =============================================================================

CREATE TABLE IF NOT EXISTS eagle_media_catalog (
  canonical_media_sku           TEXT PRIMARY KEY,
  display_name                  TEXT NOT NULL,
  lane                          TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  allowed_printer_classes_json  TEXT NOT NULL DEFAULT '[]',
  attributes_json               TEXT,
  is_active                     INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
  created_at                    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_eagle_media_catalog_lane
ON eagle_media_catalog(lane, is_active);

CREATE TABLE IF NOT EXISTS eagle_media_aliases (
  alias_id                       TEXT PRIMARY KEY,
  canonical_media_sku            TEXT NOT NULL REFERENCES eagle_media_catalog(canonical_media_sku) ON DELETE CASCADE,
  original_device_media_id       TEXT NOT NULL,
  normalized_device_media_id     TEXT NOT NULL,
  source                         TEXT NOT NULL DEFAULT 'global',
  created_at                     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(normalized_device_media_id, source)
);

CREATE INDEX IF NOT EXISTS idx_eagle_media_aliases_canonical
ON eagle_media_aliases(canonical_media_sku);

CREATE TABLE IF NOT EXISTS eagle_lane_class_media_allowlist (
  lane                 TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class        TEXT NOT NULL CHECK(printer_class IN ('AQ44', 'AQ64', 'SOL64')),
  canonical_media_sku  TEXT NOT NULL REFERENCES eagle_media_catalog(canonical_media_sku) ON DELETE CASCADE,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (lane, printer_class, canonical_media_sku)
);

CREATE INDEX IF NOT EXISTS idx_eagle_lane_class_media
ON eagle_lane_class_media_allowlist(lane, printer_class);

-- =============================================================================
-- Immutable job package registry
-- =============================================================================

CREATE TABLE IF NOT EXISTS eagle_job_packages (
  eagle_job_package_id   TEXT PRIMARY KEY,
  job_id                 TEXT NOT NULL,
  job_version            INTEGER NOT NULL CHECK(job_version >= 1),
  idempotency_key        TEXT NOT NULL,
  account_id             TEXT,
  project_id             TEXT,
  site_id                TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE RESTRICT,
  lane                   TEXT NOT NULL CHECK(lane IN ('AQ', 'SOL')),
  printer_class          TEXT NOT NULL CHECK(printer_class IN ('AQ44', 'AQ64', 'SOL64')),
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

CREATE INDEX IF NOT EXISTS idx_eagle_job_packages_status
ON eagle_job_packages(site_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_eagle_job_packages_target
ON eagle_job_packages(target_printer_id, status, created_at);

-- =============================================================================
-- QC, exceptions, telemetry, integrity findings
-- =============================================================================

CREATE TABLE IF NOT EXISTS eagle_qc_records (
  qc_record_id          TEXT PRIMARY KEY,
  job_id                TEXT NOT NULL,
  job_version           INTEGER NOT NULL,
  operator_id           TEXT,
  printer_id            TEXT,
  media_sku             TEXT,
  qc_result             TEXT NOT NULL CHECK(qc_result IN ('PASS', 'FAIL')),
  reason_codes_json     TEXT,
  notes                 TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY(job_id, job_version) REFERENCES eagle_job_packages(job_id, job_version) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_eagle_qc_records_job
ON eagle_qc_records(job_id, job_version, created_at);

CREATE TABLE IF NOT EXISTS eagle_exception_requests (
  exception_id          TEXT PRIMARY KEY,
  job_id                TEXT NOT NULL,
  job_version           INTEGER NOT NULL,
  reason_code           TEXT NOT NULL,
  details_json          TEXT,
  status                TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'denied', 'applied')),
  requested_by          TEXT,
  approved_by           TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  resolved_at           TEXT,
  FOREIGN KEY(job_id, job_version) REFERENCES eagle_job_packages(job_id, job_version) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_eagle_exception_requests_status
ON eagle_exception_requests(status, created_at);

CREATE TABLE IF NOT EXISTS eagle_telemetry_events (
  telemetry_event_id    TEXT PRIMARY KEY,
  site_id               TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE CASCADE,
  printer_id            TEXT,
  lane                  TEXT CHECK(lane IN ('AQ', 'SOL')),
  printer_class         TEXT CHECK(printer_class IN ('AQ44', 'AQ64', 'SOL64')),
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

CREATE INDEX IF NOT EXISTS idx_eagle_telemetry_printer
ON eagle_telemetry_events(printer_id, event_ts);

CREATE INDEX IF NOT EXISTS idx_eagle_telemetry_job
ON eagle_telemetry_events(job_id, job_version, event_ts);

CREATE TABLE IF NOT EXISTS eagle_integrity_findings (
  finding_id            TEXT PRIMARY KEY,
  finding_type          TEXT NOT NULL,
  severity              TEXT NOT NULL CHECK(severity IN ('warn', 'error', 'critical')),
  site_id               TEXT NOT NULL REFERENCES eagle_sites(site_id) ON DELETE CASCADE,
  job_id                TEXT,
  job_version           INTEGER,
  printer_id            TEXT,
  lane                  TEXT CHECK(lane IN ('AQ', 'SOL')),
  details_json          TEXT,
  status                TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'resolved', 'ignored')),
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  resolved_at           TEXT,
  resolved_by           TEXT
);

CREATE INDEX IF NOT EXISTS idx_eagle_integrity_findings_status
ON eagle_integrity_findings(site_id, status, severity, created_at);

-- =============================================================================
-- Seed baseline site and AQ media pack (v1)
-- =============================================================================

INSERT OR IGNORE INTO eagle_sites (site_id, site_name, timezone, status)
VALUES ('site_eagle_single_01', 'Eagle Main Production', 'America/New_York', 'active');

INSERT OR IGNORE INTO eagle_media_catalog (
  canonical_media_sku,
  display_name,
  lane,
  allowed_printer_classes_json,
  attributes_json,
  is_active
) VALUES
  (
    'AQ_MEDIA_EPSON_ENHANCED_MATTE',
    'Epson Enhanced Matte',
    'AQ',
    '["AQ44","AQ64"]',
    '{"finish":"matte","media_type":"paper","brand":"Epson"}',
    1
  ),
  (
    'AQ_MEDIA_EPSON_COLD_PRESS',
    'Epson Cold Press',
    'AQ',
    '["AQ44","AQ64"]',
    '{"finish":"matte","media_type":"fine_art_paper","brand":"Epson"}',
    1
  ),
  (
    'AQ_MEDIA_EPSON_HOT_PRESS',
    'Epson Hot Press',
    'AQ',
    '["AQ44","AQ64"]',
    '{"finish":"matte","media_type":"fine_art_paper","brand":"Epson"}',
    1
  );

INSERT OR IGNORE INTO eagle_lane_class_media_allowlist (lane, printer_class, canonical_media_sku)
VALUES
  ('AQ', 'AQ44', 'AQ_MEDIA_EPSON_ENHANCED_MATTE'),
  ('AQ', 'AQ44', 'AQ_MEDIA_EPSON_COLD_PRESS'),
  ('AQ', 'AQ44', 'AQ_MEDIA_EPSON_HOT_PRESS'),
  ('AQ', 'AQ64', 'AQ_MEDIA_EPSON_ENHANCED_MATTE'),
  ('AQ', 'AQ64', 'AQ_MEDIA_EPSON_COLD_PRESS'),
  ('AQ', 'AQ64', 'AQ_MEDIA_EPSON_HOT_PRESS');
