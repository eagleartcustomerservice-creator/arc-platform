-- 323_cms_session_immutability_triggers.sql
-- Defense-in-depth: DB-level immutability for frozen governance IDs on cms_sessions.
-- Once set, color_spec_id, pipeline_version, and metrics_pack_id cannot be changed.
-- Service layer already enforces this; triggers catch any bypass.

DROP TRIGGER IF EXISTS trg_cms_sessions_color_spec_immutable;
CREATE TRIGGER trg_cms_sessions_color_spec_immutable
AFTER UPDATE OF color_spec_id ON cms_sessions
FOR EACH ROW
WHEN OLD.color_spec_id IS NOT NULL AND NEW.color_spec_id IS NOT OLD.color_spec_id
BEGIN
  SELECT RAISE(ABORT, 'cms_sessions.color_spec_id is immutable once set');
END;

DROP TRIGGER IF EXISTS trg_cms_sessions_pipeline_version_immutable;
CREATE TRIGGER trg_cms_sessions_pipeline_version_immutable
AFTER UPDATE OF pipeline_version ON cms_sessions
FOR EACH ROW
WHEN OLD.pipeline_version IS NOT NULL AND NEW.pipeline_version IS NOT OLD.pipeline_version
BEGIN
  SELECT RAISE(ABORT, 'cms_sessions.pipeline_version is immutable once set');
END;

DROP TRIGGER IF EXISTS trg_cms_sessions_metrics_pack_immutable;
CREATE TRIGGER trg_cms_sessions_metrics_pack_immutable
AFTER UPDATE OF metrics_pack_id ON cms_sessions
FOR EACH ROW
WHEN OLD.metrics_pack_id IS NOT NULL AND NEW.metrics_pack_id IS NOT OLD.metrics_pack_id
BEGIN
  SELECT RAISE(ABORT, 'cms_sessions.metrics_pack_id is immutable once set');
END;
