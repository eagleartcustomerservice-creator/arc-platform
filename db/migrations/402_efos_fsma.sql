-- Migration 402: EFOS FSMA — Manufacturing Events + Sensor Readings
-- Adds production event logging, sensor data capture, and retry tracking.

-- ── Manufacturing Events (append-only, no updated_at) ───────────────────
CREATE TABLE IF NOT EXISTS efos_manufacturing_events (
  event_id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  sublimation_job_id    TEXT NOT NULL
    REFERENCES efos_sublimation_jobs(sublimation_job_id),
  stage                 TEXT NOT NULL
    CHECK(stage IN ('transfer_printing','heat_press','cooling','inspection',
                    'authentication','completed','failed','reprint_scheduled')),
  status                TEXT NOT NULL
    CHECK(status IN ('started','completed','failed','skipped')),
  duration_ms           INTEGER,
  metadata_json         TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_mfg_events_job
  ON efos_manufacturing_events(sublimation_job_id);
CREATE INDEX IF NOT EXISTS idx_efos_mfg_events_stage
  ON efos_manufacturing_events(stage);
CREATE INDEX IF NOT EXISTS idx_efos_mfg_events_created
  ON efos_manufacturing_events(created_at);

-- ── Sensor Readings (append-only, no updated_at) ────────────────────────
CREATE TABLE IF NOT EXISTS efos_sensor_readings (
  reading_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  sublimation_job_id    TEXT NOT NULL
    REFERENCES efos_sublimation_jobs(sublimation_job_id),
  device_profile_id     TEXT NOT NULL
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  press_temp_f          REAL,
  press_pressure_psi    REAL,
  ambient_temp_f        REAL,
  ambient_humidity      REAL,
  reading_type          TEXT NOT NULL
    CHECK(reading_type IN ('pre_press','during_press','post_press','post_cooling')),
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_sensor_job
  ON efos_sensor_readings(sublimation_job_id);
CREATE INDEX IF NOT EXISTS idx_efos_sensor_type
  ON efos_sensor_readings(reading_type);

-- ── Add retry tracking to sublimation jobs ──────────────────────────────
ALTER TABLE efos_sublimation_jobs ADD COLUMN retry_count INTEGER DEFAULT 0;
ALTER TABLE efos_sublimation_jobs ADD COLUMN reprint_reason TEXT;
