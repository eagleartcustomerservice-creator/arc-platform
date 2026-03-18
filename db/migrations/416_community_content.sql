-- Migration 416: Community Content — Events, Galleries, Badges

CREATE TABLE IF NOT EXISTS community_events (
  event_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  title           TEXT NOT NULL,
  description     TEXT,
  event_type      TEXT NOT NULL DEFAULT 'exhibition'
    CHECK(event_type IN ('exhibition','meetup','workshop','auction','launch')),
  organizer_id    TEXT NOT NULL,
  start_date      TEXT NOT NULL,
  end_date        TEXT,
  location        TEXT,
  max_attendees   INTEGER,
  status          TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','published','live','completed','cancelled')),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_community_events_status ON community_events(status);
CREATE INDEX IF NOT EXISTS idx_community_events_organizer ON community_events(organizer_id);
CREATE INDEX IF NOT EXISTS idx_community_events_start ON community_events(start_date);

CREATE TABLE IF NOT EXISTS community_event_attendees (
  attendee_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  event_id        TEXT NOT NULL REFERENCES community_events(event_id),
  person_id       TEXT NOT NULL,
  rsvp_status     TEXT NOT NULL DEFAULT 'interested'
    CHECK(rsvp_status IN ('going','interested','declined')),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_community_attendees_unique
  ON community_event_attendees(event_id, person_id);
CREATE INDEX IF NOT EXISTS idx_community_attendees_person
  ON community_event_attendees(person_id);

CREATE TABLE IF NOT EXISTS community_galleries (
  gallery_id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  curator_id      TEXT NOT NULL,
  title           TEXT NOT NULL,
  description     TEXT,
  visibility      TEXT NOT NULL DEFAULT 'public'
    CHECK(visibility IN ('public','private','unlisted')),
  artwork_count   INTEGER DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','archived')),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_community_galleries_curator ON community_galleries(curator_id);
CREATE INDEX IF NOT EXISTS idx_community_galleries_status ON community_galleries(status);

CREATE TABLE IF NOT EXISTS community_gallery_items (
  item_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  gallery_id      TEXT NOT NULL REFERENCES community_galleries(gallery_id),
  artwork_id      TEXT NOT NULL,
  position        INTEGER DEFAULT 0,
  curator_note    TEXT,
  added_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_community_gallery_items_unique
  ON community_gallery_items(gallery_id, artwork_id);
CREATE INDEX IF NOT EXISTS idx_community_gallery_items_gallery
  ON community_gallery_items(gallery_id);

CREATE TABLE IF NOT EXISTS community_badges (
  badge_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  name            TEXT NOT NULL,
  description     TEXT,
  icon            TEXT,
  category        TEXT NOT NULL
    CHECK(category IN ('creator','collector','community','trust','achievement')),
  criteria_json   TEXT,
  status          TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','retired')),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_community_badges_category ON community_badges(category);

CREATE TABLE IF NOT EXISTS community_badge_awards (
  award_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  badge_id        TEXT NOT NULL REFERENCES community_badges(badge_id),
  person_id       TEXT NOT NULL,
  awarded_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_community_badge_awards_unique
  ON community_badge_awards(badge_id, person_id);
CREATE INDEX IF NOT EXISTS idx_community_badge_awards_person
  ON community_badge_awards(person_id);

-- Seed: Default badges
INSERT OR IGNORE INTO community_badges (badge_id, name, description, icon, category) VALUES
  ('badge_first_upload', 'First Upload', 'Uploaded your first artwork', '🎨', 'creator'),
  ('badge_verified_artist', 'Verified Artist', 'Identity verified by ARC', '✓', 'trust'),
  ('badge_first_sale', 'First Sale', 'Sold your first artwork', '💰', 'creator'),
  ('badge_collector', 'Collector', 'Purchased your first artwork', '🖼️', 'collector'),
  ('badge_10_followers', '10 Followers', 'Reached 10 followers', '⭐', 'community'),
  ('badge_trusted_creator', 'Trusted Creator', 'Trust score above 90', '🛡️', 'trust'),
  ('badge_founding_artist', 'Founding Artist', 'Member of the founding artist program', '🏛️', 'achievement'),
  ('badge_contributor', 'Community Contributor', '50+ forum posts or replies', '💬', 'community');
