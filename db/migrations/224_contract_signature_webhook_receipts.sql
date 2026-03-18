-- =============================================================================
-- 224 — Contract Signature Webhook Receipts (Replay Protection)
--
-- Stores inbound e-sign webhook receipts for deterministic replay protection.
-- Unique(provider, provider_event_id) is the idempotency gate.
-- =============================================================================

CREATE TABLE IF NOT EXISTS contract_signature_webhook_receipts (
  receipt_id         TEXT PRIMARY KEY,
  provider           TEXT NOT NULL,
  provider_event_id  TEXT NOT NULL,
  envelope_id        TEXT,
  payload_sha256     TEXT NOT NULL,
  signature          TEXT,
  received_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_contract_sig_webhook_provider_event
  ON contract_signature_webhook_receipts(provider, provider_event_id);

CREATE INDEX IF NOT EXISTS idx_contract_sig_webhook_envelope
  ON contract_signature_webhook_receipts(envelope_id, received_at DESC);
