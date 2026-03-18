-- Migration 170: Add suspended_at column to people table
-- Enables explicit suspension tracking for admin user management.
-- NULL = not suspended; ISO timestamp = suspension date/time.

ALTER TABLE people ADD COLUMN suspended_at TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_people_suspended_at
  ON people(suspended_at)
  WHERE suspended_at IS NOT NULL;
