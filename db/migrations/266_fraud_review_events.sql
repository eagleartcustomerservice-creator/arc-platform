-- 266_fraud_review_events.sql
--
-- Immutable audit timeline for fraud review queue actions.

CREATE TABLE IF NOT EXISTS fraud_review_events (
  event_id TEXT PRIMARY KEY,
  review_id TEXT NOT NULL,
  master_id TEXT NOT NULL,
  event_kind TEXT NOT NULL CHECK(event_kind IN (
    'created',
    'scan_relinked',
    'assigned',
    'resolved'
  )),
  actor_person_id TEXT,
  from_status TEXT,
  to_status TEXT,
  decision TEXT CHECK(decision IN ('approve', 'reject', 'escalate', 'request_more_info')),
  detail_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (review_id) REFERENCES fraud_review_queue(review_id),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (actor_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_fraud_review_events_review
  ON fraud_review_events(review_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_fraud_review_events_master
  ON fraud_review_events(master_id, created_at DESC);
