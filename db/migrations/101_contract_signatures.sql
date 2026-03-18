-- =============================================================================
-- 101 — Contract Signatures (E-Sign Envelope Tracking)
--
-- Tracks e-sign envelopes per deal. Supports DocuSign, AdobeSign, HelloSign.
-- SIGNED_REDUCED is the idempotency marker: rights have been issued.
-- =============================================================================

CREATE TABLE IF NOT EXISTS contract_signatures (
  envelope_id          TEXT PRIMARY KEY,
  deal_id              TEXT NOT NULL,
  doc_id               TEXT NOT NULL,
  provider             TEXT NOT NULL CHECK(provider IN ('DOCUSIGN', 'ADOBESIGN', 'HELLOSIGN', 'OTHER')),
  status               TEXT NOT NULL CHECK(status IN (
    'CREATED', 'SENT', 'VIEWED', 'SIGNED', 'DECLINED', 'EXPIRED', 'VOID', 'SIGNED_REDUCED'
  )),
  signers_json         TEXT NOT NULL,
  provider_payload_json TEXT,
  signed_at            TEXT,
  audit_uri            TEXT,
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (deal_id) REFERENCES license_deals(deal_id) ON DELETE CASCADE,
  FOREIGN KEY (doc_id) REFERENCES contract_documents(doc_id)
);

CREATE INDEX IF NOT EXISTS idx_contract_signatures_deal_status
  ON contract_signatures(deal_id, status, created_at);
