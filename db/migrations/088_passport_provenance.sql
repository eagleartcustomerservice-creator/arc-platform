-- Migration 088: Passport Provenance
-- Provenance graph edges, revocation records, disputes, and dispute evidence.

-- ── Provenance Edges ────────────────────────────────────────────────────────
-- Directed DAG linking assets by provenance relationship type.
CREATE TABLE IF NOT EXISTS provenance_edges (
  edge_id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  src_asset_id TEXT NOT NULL REFERENCES master_assets(master_id),
  dst_asset_id TEXT NOT NULL REFERENCES master_assets(master_id),
  edge_type    TEXT NOT NULL CHECK(edge_type IN (
    'derivative_of','edition_of','restoration_of',
    'scan_of','reprint_of','license_deliverable_of'
  )),
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  created_by   TEXT
);
CREATE INDEX IF NOT EXISTS idx_prov_edges_src ON provenance_edges(src_asset_id);
CREATE INDEX IF NOT EXISTS idx_prov_edges_dst ON provenance_edges(dst_asset_id);

-- ── Passport Revocations ───────────────────────────────────────────────────
-- Audit trail of revoke/supersede actions on passports.
CREATE TABLE IF NOT EXISTS passport_revocations (
  revocation_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  passport_id   TEXT NOT NULL REFERENCES passports(passport_id),
  action        TEXT NOT NULL CHECK(action IN ('revoke','supersede')),
  reason_code   TEXT NOT NULL CHECK(reason_code IN (
    'fraud','owner_request','error','dispute_outcome',
    'lost_chain_of_custody','correction'
  )),
  notes         TEXT,
  superseded_by TEXT REFERENCES passports(passport_id),
  effective_at  TEXT NOT NULL DEFAULT (datetime('now')),
  created_by    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_revocations_passport ON passport_revocations(passport_id);

-- ── Passport Disputes ──────────────────────────────────────────────────────
-- Authenticity, rights, and ownership disputes for a passport.
CREATE TABLE IF NOT EXISTS passport_disputes (
  dispute_id    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  passport_id   TEXT NOT NULL REFERENCES passports(passport_id),
  opened_by     TEXT NOT NULL,
  dispute_type  TEXT NOT NULL CHECK(dispute_type IN (
    'authenticity','rights','ownership','misrepresentation'
  )),
  status        TEXT NOT NULL DEFAULT 'open' CHECK(status IN (
    'open','under_review','resolved','rejected'
  )),
  opened_at     TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at   TEXT,
  resolution_code TEXT
);
CREATE INDEX IF NOT EXISTS idx_passport_disputes_passport
  ON passport_disputes(passport_id, status);

-- ── Dispute Evidence ───────────────────────────────────────────────────────
-- Evidence items submitted in support of a dispute.
CREATE TABLE IF NOT EXISTS dispute_evidence (
  evidence_id   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  dispute_id    TEXT NOT NULL REFERENCES passport_disputes(dispute_id),
  evidence_type TEXT NOT NULL CHECK(evidence_type IN (
    'doc','photo','email','certificate','expert_report'
  )),
  evidence_hash TEXT NOT NULL,               -- sha256 of the evidence file/content
  submitted_by  TEXT NOT NULL,
  submitted_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_dispute_evidence_dispute ON dispute_evidence(dispute_id);
