-- Migration 180: Anchor Config Snapshot — Immutable Batch Configuration
--
-- Extends tail anchor batches with full anchor config snapshot fields and
-- a deterministic hash for tamper detection. Once a batch is created, its
-- anchor config is frozen — later registry edits cannot rewrite history.
--
-- Also adds a monotonic version counter to the chain registry so batches
-- can record which registry revision they were created against.
--
-- Process chain:
--   batch created → snapshot anchor config → compute anchor_config_hash
--   → on submit/verify/confirm: recompute hash → must match
--   → any drift → fail with anchor.snapshot_tampered error

-- ── Batch-level snapshot extension ──────────────────────────────

ALTER TABLE efos_tail_anchor_batches
  ADD COLUMN anchor_fn_sig TEXT;

ALTER TABLE efos_tail_anchor_batches
  ADD COLUMN chain_registry_version INTEGER;

ALTER TABLE efos_tail_anchor_batches
  ADD COLUMN rpc_provider_key TEXT;

ALTER TABLE efos_tail_anchor_batches
  ADD COLUMN anchor_config_json TEXT;

ALTER TABLE efos_tail_anchor_batches
  ADD COLUMN anchor_config_hash TEXT;

-- ── Chain registry version counter ──────────────────────────────

ALTER TABLE efos_chain_network_registry
  ADD COLUMN version INTEGER DEFAULT 1;

UPDATE efos_chain_network_registry
  SET version = COALESCE(version, 1);
