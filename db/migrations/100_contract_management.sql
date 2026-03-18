-- =============================================================================
-- 100 — Contract Management
--
-- Templates, documents, and internal approval gates for licensing deals.
--
-- Tables:
--   1. contract_templates   — DOCX template registry
--   2. contract_documents   — drafts/redlines/final docs per deal
--   3. contract_approvals   — internal gates before sending for signature
-- =============================================================================

-- ── 1. contract_templates ───────────────────────────────────────────
-- DOCX template registry. Versioned by (name, version) unique.

CREATE TABLE IF NOT EXISTS contract_templates (
  template_id            TEXT PRIMARY KEY,
  name                   TEXT NOT NULL,
  version                INTEGER NOT NULL DEFAULT 1,
  doc_format             TEXT NOT NULL DEFAULT 'DOCX' CHECK(doc_format IN ('DOCX')),
  storage_uri            TEXT NOT NULL,
  sha256                 TEXT NOT NULL,
  variables_schema_json  TEXT NOT NULL,
  is_active              INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
  created_by             TEXT,
  created_at             TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(name, version)
);

CREATE INDEX IF NOT EXISTS idx_contract_templates_active_name
  ON contract_templates(is_active, name);

-- ── 2. contract_documents ───────────────────────────────────────────
-- Drafts, redlines, and final docs per deal.

CREATE TABLE IF NOT EXISTS contract_documents (
  doc_id        TEXT PRIMARY KEY,
  deal_id       TEXT NOT NULL,
  template_id   TEXT,
  status        TEXT NOT NULL CHECK(status IN (
    'DRAFT', 'IN_REVIEW', 'APPROVED', 'SENT_FOR_SIGNATURE', 'SIGNED', 'VOID'
  )),
  doc_format    TEXT NOT NULL CHECK(doc_format IN ('DOCX', 'PDF')),
  storage_uri   TEXT NOT NULL,
  sha256        TEXT NOT NULL,
  created_by    TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (deal_id) REFERENCES license_deals(deal_id) ON DELETE CASCADE,
  FOREIGN KEY (template_id) REFERENCES contract_templates(template_id)
);

CREATE INDEX IF NOT EXISTS idx_contract_documents_deal_status
  ON contract_documents(deal_id, status, created_at);

-- ── 3. contract_approvals ───────────────────────────────────────────
-- Internal approval gates before sending for signature.

CREATE TABLE IF NOT EXISTS contract_approvals (
  approval_id       TEXT PRIMARY KEY,
  deal_id           TEXT NOT NULL,
  doc_id            TEXT NOT NULL,
  approver_user_id  TEXT NOT NULL,
  status            TEXT NOT NULL CHECK(status IN ('PENDING', 'APPROVED', 'REJECTED')),
  comment           TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  decided_at        TEXT,
  FOREIGN KEY (deal_id) REFERENCES license_deals(deal_id) ON DELETE CASCADE,
  FOREIGN KEY (doc_id) REFERENCES contract_documents(doc_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_contract_approvals_doc_status
  ON contract_approvals(doc_id, status);
