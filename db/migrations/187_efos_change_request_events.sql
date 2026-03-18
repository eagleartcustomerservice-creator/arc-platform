-- EFOS Change Request Event Log v1
--
-- Immutable append-only log of every status transition for a Change Request.
-- Supplements the Ops Ledger with CR-specific detail (actor, rationale).
-- Useful for the Admin UI event timeline without querying the full hash chain.

CREATE TABLE IF NOT EXISTS efos_change_request_events (
  event_id            TEXT  PRIMARY KEY,              -- crev_<uuid>
  change_request_id   TEXT  NOT NULL,                 -- cr_<uuid>

  kind                TEXT  NOT NULL,                 -- "proposed"|"approved"|"applied"|"rejected"|"cancelled"
  actor               TEXT  NOT NULL,                 -- "user:<id>"|"system"
  details_json        TEXT  NOT NULL,                 -- arbitrary detail payload

  created_at          TEXT  NOT NULL,

  FOREIGN KEY (change_request_id) REFERENCES efos_change_requests(change_request_id)
);

CREATE INDEX IF NOT EXISTS idx_cr_events_crid
ON efos_change_request_events(change_request_id, created_at ASC);
