-- Migration 415: Community Messaging + Notifications

CREATE TABLE IF NOT EXISTS community_conversations (
  conversation_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  type            TEXT NOT NULL DEFAULT 'direct'
    CHECK(type IN ('direct','group')),
  title           TEXT,
  created_by      TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_community_convos_type ON community_conversations(type);

CREATE TABLE IF NOT EXISTS community_conversation_members (
  member_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  conversation_id TEXT NOT NULL
    REFERENCES community_conversations(conversation_id),
  person_id       TEXT NOT NULL,
  last_read_at    TEXT,
  status          TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','muted','left')),
  joined_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_community_convo_members_unique
  ON community_conversation_members(conversation_id, person_id);
CREATE INDEX IF NOT EXISTS idx_community_convo_members_person
  ON community_conversation_members(person_id);

CREATE TABLE IF NOT EXISTS community_messages (
  message_id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  conversation_id TEXT NOT NULL
    REFERENCES community_conversations(conversation_id),
  sender_id       TEXT NOT NULL,
  body            TEXT NOT NULL,
  message_type    TEXT NOT NULL DEFAULT 'text'
    CHECK(message_type IN ('text','image','link','system')),
  edited_at       TEXT,
  deleted_at      TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_community_msgs_convo
  ON community_messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_community_msgs_sender
  ON community_messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_community_msgs_created
  ON community_messages(created_at);

CREATE TABLE IF NOT EXISTS community_notifications (
  notification_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id       TEXT NOT NULL,
  type            TEXT NOT NULL
    CHECK(type IN ('follow','reaction','message','mention','sale','bid','moderation','system')),
  title           TEXT NOT NULL,
  body            TEXT,
  source_type     TEXT,
  source_id       TEXT,
  actor_id        TEXT,
  read            INTEGER NOT NULL DEFAULT 0
    CHECK(read IN (0, 1)),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_community_notif_person
  ON community_notifications(person_id);
CREATE INDEX IF NOT EXISTS idx_community_notif_read
  ON community_notifications(person_id, read);
CREATE INDEX IF NOT EXISTS idx_community_notif_type
  ON community_notifications(type);
CREATE INDEX IF NOT EXISTS idx_community_notif_created
  ON community_notifications(created_at);
