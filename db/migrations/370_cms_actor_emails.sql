-- Map CMS actor IDs to email addresses for notification delivery
-- Seeded manually for approvers; one email per actor

CREATE TABLE IF NOT EXISTS cms_actor_emails (
  actor_id  TEXT PRIMARY KEY,
  email     TEXT NOT NULL
);
