-- Migration 419: Creator Notification Preferences

CREATE TABLE IF NOT EXISTS creator_notification_preferences (
  pref_id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id         TEXT NOT NULL,
  notification_type TEXT NOT NULL
    CHECK(notification_type IN ('follow','reaction','message','sale','bid','moderation','system')),
  email_enabled     INTEGER NOT NULL DEFAULT 1 CHECK(email_enabled IN (0, 1)),
  push_enabled      INTEGER NOT NULL DEFAULT 1 CHECK(push_enabled IN (0, 1)),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_creator_notif_prefs_unique
  ON creator_notification_preferences(person_id, notification_type);
CREATE INDEX IF NOT EXISTS idx_creator_notif_prefs_person
  ON creator_notification_preferences(person_id);
