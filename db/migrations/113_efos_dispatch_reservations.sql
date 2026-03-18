PRAGMA foreign_keys = ON;

-- =============================================================================
-- 113 — EFOS Dispatch Reservations
--
-- Adds soft-lock reservation windows for dispatch queues so orchestrators can
-- prevent double-dispatch while selecting a printer target.
-- =============================================================================

CREATE TABLE IF NOT EXISTS eagle_dispatch_reservations (
  reservation_id      TEXT PRIMARY KEY,
  dispatch_queue_id   TEXT NOT NULL REFERENCES eagle_dispatch_queues(dispatch_queue_id) ON DELETE CASCADE,
  printer_id          TEXT NOT NULL REFERENCES eagle_site_printers(printer_id) ON DELETE CASCADE,
  job_id              TEXT NOT NULL,
  job_version         INTEGER NOT NULL CHECK(job_version >= 1),
  status              TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'released', 'expired', 'consumed')),
  reserved_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at          TEXT NOT NULL,
  released_at         TEXT,
  released_by         TEXT,
  released_reason     TEXT
);

CREATE INDEX IF NOT EXISTS idx_eagle_dispatch_reservations_queue
ON eagle_dispatch_reservations(dispatch_queue_id, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_eagle_dispatch_reservations_job
ON eagle_dispatch_reservations(job_id, job_version, status, expires_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_eagle_dispatch_reservations_queue_active
ON eagle_dispatch_reservations(dispatch_queue_id)
WHERE status = 'active';

CREATE UNIQUE INDEX IF NOT EXISTS idx_eagle_dispatch_reservations_job_active
ON eagle_dispatch_reservations(job_id, job_version)
WHERE status = 'active';
