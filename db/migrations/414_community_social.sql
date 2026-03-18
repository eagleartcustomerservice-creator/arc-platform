-- Migration 414: Community Social Features — follows, reactions, bookmarks

CREATE TABLE IF NOT EXISTS community_follows (
  follow_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  follower_id   TEXT NOT NULL,
  following_id  TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_community_follows_pair
  ON community_follows(follower_id, following_id);
CREATE INDEX IF NOT EXISTS idx_community_follows_follower ON community_follows(follower_id);
CREATE INDEX IF NOT EXISTS idx_community_follows_following ON community_follows(following_id);

CREATE TABLE IF NOT EXISTS community_reactions (
  reaction_id   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id     TEXT NOT NULL,
  target_type   TEXT NOT NULL
    CHECK(target_type IN ('thread','reply','artwork','listing')),
  target_id     TEXT NOT NULL,
  reaction_type TEXT NOT NULL
    CHECK(reaction_type IN ('like','love','fire','clap','think','wow')),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_community_reactions_unique
  ON community_reactions(person_id, target_type, target_id, reaction_type);
CREATE INDEX IF NOT EXISTS idx_community_reactions_target
  ON community_reactions(target_type, target_id);

CREATE TABLE IF NOT EXISTS community_bookmarks (
  bookmark_id   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id     TEXT NOT NULL,
  target_type   TEXT NOT NULL
    CHECK(target_type IN ('thread','artwork','listing','artist')),
  target_id     TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_community_bookmarks_unique
  ON community_bookmarks(person_id, target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_community_bookmarks_person
  ON community_bookmarks(person_id);
