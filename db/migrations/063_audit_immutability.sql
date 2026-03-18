-- Migration 063: Audit Event Immutability Triggers
-- Purpose: Enforce immutability on audit_events to prevent tampering
-- Strategy:
--   - BEFORE DELETE: Block all deletions unconditionally
--   - BEFORE UPDATE: Allow GDPR-permitted field changes (actor_person_id, note,
--     before_snapshot_json, after_snapshot_json, ip_ref, device_ref)
--     but reject any modification to immutable core fields
--     (event_id, timestamp, action, object_type, object_id, reason_code, signature_hash)

-- ── Block all DELETE operations ──────────────────────────────────────────
CREATE TRIGGER IF NOT EXISTS audit_events_no_delete
BEFORE DELETE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_IMMUTABLE: deletion of audit events is prohibited');
END;

-- ── Block UPDATE on immutable core fields ────────────────────────────────
-- Allows GDPR erasure to update actor_person_id, note, snapshot fields,
-- ip_ref, and device_ref while protecting the audit integrity fields.
CREATE TRIGGER IF NOT EXISTS audit_events_immutable_fields
BEFORE UPDATE ON audit_events
WHEN
  OLD.event_id       IS NOT NEW.event_id
  OR OLD.timestamp   IS NOT NEW.timestamp
  OR OLD.action      IS NOT NEW.action
  OR OLD.object_type IS NOT NEW.object_type
  OR OLD.object_id   IS NOT NEW.object_id
  OR OLD.reason_code IS NOT NEW.reason_code
  OR OLD.signature_hash IS NOT NEW.signature_hash
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_IMMUTABLE: modification of core audit fields is prohibited');
END;
