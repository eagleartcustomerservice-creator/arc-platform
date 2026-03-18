-- EFOS Scheduler State
--
-- Key/value store for periodic job deduplication.
-- Used by the tail anchor scheduler tick to track the last processed
-- hour boundary, preventing duplicate batch creation on restart.

CREATE TABLE IF NOT EXISTS efos_scheduler_state (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
