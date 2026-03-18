-- Migration 060: IP Blocklist & Abuse Detection
-- Purpose: Persistent IP blocklisting that survives server restarts,
--          with abuse event tracking for auto-ban escalation.

CREATE TABLE IF NOT EXISTS ip_blocklist (
  entry_id TEXT PRIMARY KEY,
  ip_address TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(reason IN ('manual','rate_limit','abuse','geographic')),
  blocked_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT,           -- NULL = permanent
  blocked_by TEXT NOT NULL,  -- actor person_id or 'system'
  note TEXT,
  hit_count INTEGER NOT NULL DEFAULT 0,
  last_hit_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ip_blocklist_ip ON ip_blocklist(ip_address);
CREATE INDEX IF NOT EXISTS idx_ip_blocklist_expires ON ip_blocklist(expires_at) WHERE expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS abuse_events (
  event_id TEXT PRIMARY KEY,
  ip_address TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('rate_limit_exceeded','auth_failure','suspicious_pattern','blocked_request')),
  occurred_at TEXT NOT NULL DEFAULT (datetime('now')),
  endpoint TEXT,
  metadata TEXT  -- JSON
);

CREATE INDEX IF NOT EXISTS idx_abuse_events_ip ON abuse_events(ip_address);
CREATE INDEX IF NOT EXISTS idx_abuse_events_type ON abuse_events(event_type);
CREATE INDEX IF NOT EXISTS idx_abuse_events_time ON abuse_events(occurred_at);
