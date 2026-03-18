-- Idempotency column for quarantine auto-capture: prevents duplicate
-- scopes snapshots on repeated quarantine calls for the same session.
ALTER TABLE cms_sessions ADD COLUMN quarantine_scopes_evidence_id TEXT;
