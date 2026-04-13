-- Add PTT regime_class to the cortex run audit trail.
-- Allows correlating every command execution with the active PTT regime at the time.
ALTER TABLE cortex_runs ADD COLUMN regime_class TEXT;
