-- Migration 403: EFOS PM-CTC — Health Thresholds, Maintenance, Snapshots
-- Predictive maintenance + continuous thermal calibration infrastructure.

-- ── Node Health Thresholds ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_node_health_thresholds (
  threshold_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  device_profile_id   TEXT NOT NULL
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  metric              TEXT NOT NULL
    CHECK(metric IN ('press_temp_drift','ambient_temp_range','ambient_humidity_range','delta_e_avg')),
  warn_value          REAL NOT NULL,
  critical_value      REAL NOT NULL,
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','disabled')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_health_thresh_device
  ON efos_node_health_thresholds(device_profile_id);
CREATE INDEX IF NOT EXISTS idx_efos_health_thresh_status
  ON efos_node_health_thresholds(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_health_thresh_device_metric_active
  ON efos_node_health_thresholds(device_profile_id, metric) WHERE status = 'active';

-- ── Maintenance Schedules ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_maintenance_schedules (
  schedule_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  device_profile_id   TEXT NOT NULL
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  task                TEXT NOT NULL
    CHECK(task IN ('nozzle_clean','press_recalibration','ink_flow_check','full_calibration','general_maintenance')),
  priority            TEXT NOT NULL
    CHECK(priority IN ('low','medium','high','critical')),
  triggered_by        TEXT,
  triggered_value     REAL,
  threshold_value     REAL,
  status              TEXT NOT NULL DEFAULT 'scheduled'
    CHECK(status IN ('scheduled','in_progress','completed','cancelled')),
  scheduled_at        TEXT NOT NULL,
  completed_at        TEXT,
  notes               TEXT,
  created_by          TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_maint_device_status
  ON efos_maintenance_schedules(device_profile_id, status);
CREATE INDEX IF NOT EXISTS idx_efos_maint_scheduled
  ON efos_maintenance_schedules(scheduled_at);

-- ── Node Health Snapshots (append-only, no updated_at) ──────────────────
CREATE TABLE IF NOT EXISTS efos_node_health_snapshots (
  snapshot_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  device_profile_id   TEXT NOT NULL
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  health_score        REAL NOT NULL,
  pass_rate           REAL,
  avg_delta_e         REAL,
  press_stability     REAL,
  env_stability       REAL,
  alerts_json         TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_health_snap_device
  ON efos_node_health_snapshots(device_profile_id);
CREATE INDEX IF NOT EXISTS idx_efos_health_snap_created
  ON efos_node_health_snapshots(created_at);

-- ── Seed: Default Health Thresholds (4 metrics × 2 printers = 8 rows) ──
INSERT OR IGNORE INTO efos_node_health_thresholds (
  threshold_id, device_profile_id, metric, warn_value, critical_value, status
) VALUES
  ('thresh_f570_temp',     'sub_dev_f570',  'press_temp_drift',       3.0,  5.0,  'active'),
  ('thresh_f570_ambient',  'sub_dev_f570',  'ambient_temp_range',    10.0, 20.0,  'active'),
  ('thresh_f570_humidity', 'sub_dev_f570',  'ambient_humidity_range', 15.0, 30.0,  'active'),
  ('thresh_f570_deltae',   'sub_dev_f570',  'delta_e_avg',            1.5,  3.0,  'active'),
  ('thresh_f9470_temp',    'sub_dev_f9470', 'press_temp_drift',       3.0,  5.0,  'active'),
  ('thresh_f9470_ambient', 'sub_dev_f9470', 'ambient_temp_range',    10.0, 20.0,  'active'),
  ('thresh_f9470_humidity','sub_dev_f9470', 'ambient_humidity_range', 15.0, 30.0,  'active'),
  ('thresh_f9470_deltae',  'sub_dev_f9470', 'delta_e_avg',            1.5,  3.0,  'active');
