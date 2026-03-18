-- anchor_jobs_supervisor_v2
--
-- Adds rebroadcast-tracking and supervisor decision-audit columns to
-- efos_anchor_jobs.  These columns are read and written exclusively by
-- anchorSupervisorV2 (and exposed on the admin API for ops visibility).
--
-- rebroadcast_count        : how many times the same signed bytes were re-sent
--                            to the network (drop-detector path).
-- last_rebroadcast_at      : ISO-8601 timestamp of the most-recent rebroadcast.
-- replacement_error_count  : consecutive errors while attempting a fee-bump
--                            replacement; job is marked failed once this
--                            exceeds policy.incident.maxReplacementErrors.
-- last_anchor_decision_json: free-form JSON blob written by the supervisor
--                            each cycle, recording what action (if any) it
--                            took and why (pending age, ladder stage, …).
-- last_anchor_decision_at  : ISO-8601 timestamp of that decision.

ALTER TABLE efos_anchor_jobs ADD COLUMN rebroadcast_count         INTEGER NOT NULL DEFAULT 0;
ALTER TABLE efos_anchor_jobs ADD COLUMN last_rebroadcast_at       TEXT    DEFAULT NULL;
ALTER TABLE efos_anchor_jobs ADD COLUMN replacement_error_count   INTEGER NOT NULL DEFAULT 0;
ALTER TABLE efos_anchor_jobs ADD COLUMN last_anchor_decision_json TEXT    DEFAULT NULL;
ALTER TABLE efos_anchor_jobs ADD COLUMN last_anchor_decision_at   TEXT    DEFAULT NULL;
