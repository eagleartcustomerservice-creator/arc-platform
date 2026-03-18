-- Migration 143: Portal Licensing Domain Model
-- 
-- Creates the full licensing domain for the ARC Public Portal + Rights & Licensing Hub.
-- Core objects: licensing_rights, licensing_licenses, licensing_deals, licensing_contracts,
-- licensing_usage_reports, licensing_compliance_events.
-- Governance: licensing_organizations, licensing_teams, licensing_team_members,
-- licensing_approval_workflows, licensing_approval_steps.
-- Proof layer: licensing_artifacts (hashes + optional on-chain anchoring).

-- ────────────────────────────────────────────────────────────
-- 1) RIGHTS CATALOG — "what permissions exist"
-- ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS licensing_rights (
  right_id          TEXT PRIMARY KEY,
  asset_id          TEXT NOT NULL,
  right_type        TEXT NOT NULL CHECK (right_type IN (
    'print', 'web', 'broadcast', 'exhibit', 'merch',
    'editorial', 'commercial', 'derivative', 'archive',
    'educational', 'nft', 'sublicense'
  )),
  description       TEXT,
  territory         TEXT DEFAULT 'worldwide',
  exclusivity       TEXT DEFAULT 'non-exclusive' CHECK (exclusivity IN ('exclusive', 'non-exclusive')),
  available         INTEGER DEFAULT 1,
  max_concurrent    INTEGER,
  pricing_model     TEXT DEFAULT 'flat' CHECK (pricing_model IN ('flat', 'per_use', 'subscription', 'revenue_share', 'negotiated')),
  base_price_cents  INTEGER,
  currency          TEXT DEFAULT 'USD',
  metadata_json     TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_licensing_rights_asset ON licensing_rights(asset_id);
CREATE INDEX IF NOT EXISTS idx_licensing_rights_type ON licensing_rights(right_type);
CREATE INDEX IF NOT EXISTS idx_licensing_rights_available ON licensing_rights(available);

-- ────────────────────────────────────────────────────────────
-- 2) ORGANIZATIONS — enterprise accounts
-- ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS licensing_organizations (
  org_id            TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  org_type          TEXT NOT NULL CHECK (org_type IN (
    'brand', 'agency', 'museum', 'university', 'publisher',
    'production_studio', 'corporate_art_program', 'gallery', 'other'
  )),
  domain            TEXT,
  billing_email     TEXT,
  billing_address   TEXT,
  tax_id            TEXT,
  tier              TEXT DEFAULT 'standard' CHECK (tier IN ('standard', 'premium', 'enterprise')),
  status            TEXT DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'pending_review', 'archived')),
  onboarding_status TEXT DEFAULT 'pending' CHECK (onboarding_status IN ('pending', 'in_progress', 'complete')),
  metadata_json     TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_licensing_orgs_type ON licensing_organizations(org_type);
CREATE INDEX IF NOT EXISTS idx_licensing_orgs_status ON licensing_organizations(status);

-- ────────────────────────────────────────────────────────────
-- 3) TEAMS & ROLES
-- ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS licensing_teams (
  team_id     TEXT PRIMARY KEY,
  org_id      TEXT NOT NULL REFERENCES licensing_organizations(org_id),
  name        TEXT NOT NULL,
  description TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS licensing_team_members (
  member_id     TEXT PRIMARY KEY,
  team_id       TEXT NOT NULL REFERENCES licensing_teams(team_id),
  org_id        TEXT NOT NULL REFERENCES licensing_organizations(org_id),
  person_id     TEXT,
  email         TEXT NOT NULL,
  display_name  TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN (
    'admin', 'legal_approver', 'buyer', 'requester', 'auditor', 'viewer'
  )),
  status        TEXT DEFAULT 'active' CHECK (status IN ('active', 'invited', 'disabled')),
  invited_at    TEXT,
  accepted_at   TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_licensing_members_team ON licensing_team_members(team_id);
CREATE INDEX IF NOT EXISTS idx_licensing_members_org ON licensing_team_members(org_id);
CREATE INDEX IF NOT EXISTS idx_licensing_members_email ON licensing_team_members(email);

-- ────────────────────────────────────────────────────────────
-- 4) LICENSES — grant of specific rights
-- ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS licensing_licenses (
  license_id      TEXT PRIMARY KEY,
  right_id        TEXT NOT NULL REFERENCES licensing_rights(right_id),
  asset_id        TEXT NOT NULL,
  org_id          TEXT NOT NULL REFERENCES licensing_organizations(org_id),
  deal_id         TEXT,
  -- Scope
  territory       TEXT NOT NULL DEFAULT 'worldwide',
  channel         TEXT NOT NULL CHECK (channel IN ('web', 'tv', 'print', 'physical_exhibit', 'digital_exhibit', 'merch', 'editorial', 'all')),
  exclusivity     TEXT NOT NULL DEFAULT 'non-exclusive' CHECK (exclusivity IN ('exclusive', 'non-exclusive')),
  -- Term
  start_date      TEXT NOT NULL,
  end_date        TEXT,
  auto_renew      INTEGER DEFAULT 0,
  -- Caps
  max_impressions  INTEGER,
  max_units        INTEGER,
  max_seats        INTEGER,
  max_runs         INTEGER,
  -- Pricing
  fee_cents        INTEGER NOT NULL DEFAULT 0,
  fee_model        TEXT DEFAULT 'flat' CHECK (fee_model IN ('flat', 'per_use', 'subscription', 'revenue_share')),
  revenue_share_pct REAL,
  currency         TEXT DEFAULT 'USD',
  -- Status
  status           TEXT DEFAULT 'draft' CHECK (status IN (
    'draft', 'pending_approval', 'active', 'suspended', 'expired', 'terminated', 'revoked'
  )),
  -- Proof
  license_hash     TEXT,
  canonical_json   TEXT,
  anchored_tx      TEXT,
  anchored_at      TEXT,
  -- Metadata
  notes            TEXT,
  metadata_json    TEXT DEFAULT '{}',
  created_by       TEXT,
  approved_by      TEXT,
  approved_at      TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_licensing_licenses_right ON licensing_licenses(right_id);
CREATE INDEX IF NOT EXISTS idx_licensing_licenses_asset ON licensing_licenses(asset_id);
CREATE INDEX IF NOT EXISTS idx_licensing_licenses_org ON licensing_licenses(org_id);
CREATE INDEX IF NOT EXISTS idx_licensing_licenses_deal ON licensing_licenses(deal_id);
CREATE INDEX IF NOT EXISTS idx_licensing_licenses_status ON licensing_licenses(status);
CREATE INDEX IF NOT EXISTS idx_licensing_licenses_dates ON licensing_licenses(start_date, end_date);

-- ────────────────────────────────────────────────────────────
-- 5) DEALS — negotiation wrapper
-- ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS licensing_deals (
  deal_id           TEXT PRIMARY KEY,
  org_id            TEXT NOT NULL REFERENCES licensing_organizations(org_id),
  title             TEXT NOT NULL,
  description       TEXT,
  stage             TEXT DEFAULT 'inquiry' CHECK (stage IN (
    'inquiry', 'qualified', 'proposal', 'negotiation',
    'legal_review', 'pending_approval', 'approved',
    'signing', 'active', 'renewal',
    'closed_won', 'closed_lost'
  )),
  priority          TEXT DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  -- Value
  total_value_cents INTEGER DEFAULT 0,
  currency          TEXT DEFAULT 'USD',
  discount_pct      REAL DEFAULT 0,
  -- Contacts
  requester_id      TEXT,
  assignee_id       TEXT,
  -- Dates
  requested_at      TEXT,
  proposal_sent_at  TEXT,
  expected_close     TEXT,
  closed_at         TEXT,
  -- Metadata
  source            TEXT CHECK (source IN ('website', 'referral', 'outbound', 'event', 'partner', 'other')),
  tags_json         TEXT DEFAULT '[]',
  metadata_json     TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_licensing_deals_org ON licensing_deals(org_id);
CREATE INDEX IF NOT EXISTS idx_licensing_deals_stage ON licensing_deals(stage);
CREATE INDEX IF NOT EXISTS idx_licensing_deals_assignee ON licensing_deals(assignee_id);

-- Deal assets (many-to-many)
CREATE TABLE IF NOT EXISTS licensing_deal_assets (
  deal_id   TEXT NOT NULL REFERENCES licensing_deals(deal_id),
  asset_id  TEXT NOT NULL,
  right_ids TEXT DEFAULT '[]',  -- JSON array of right_id refs
  notes     TEXT,
  added_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (deal_id, asset_id)
);

-- Deal messages (deal room)
CREATE TABLE IF NOT EXISTS licensing_deal_messages (
  message_id  TEXT PRIMARY KEY,
  deal_id     TEXT NOT NULL REFERENCES licensing_deals(deal_id),
  sender_id   TEXT NOT NULL,
  sender_name TEXT,
  body        TEXT NOT NULL,
  attachments TEXT DEFAULT '[]',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_deal_messages_deal ON licensing_deal_messages(deal_id);

-- Deal revisions (terms changes)
CREATE TABLE IF NOT EXISTS licensing_deal_revisions (
  revision_id   TEXT PRIMARY KEY,
  deal_id       TEXT NOT NULL REFERENCES licensing_deals(deal_id),
  revision_num  INTEGER NOT NULL,
  changes_json  TEXT NOT NULL,
  reason        TEXT,
  created_by    TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ────────────────────────────────────────────────────────────
-- 6) CONTRACTS — signed document + immutable hash
-- ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS licensing_contracts (
  contract_id     TEXT PRIMARY KEY,
  deal_id         TEXT NOT NULL REFERENCES licensing_deals(deal_id),
  org_id          TEXT NOT NULL REFERENCES licensing_organizations(org_id),
  title           TEXT NOT NULL,
  version         INTEGER DEFAULT 1,
  status          TEXT DEFAULT 'draft' CHECK (status IN (
    'draft', 'review', 'pending_signature', 'signed',
    'countersigned', 'active', 'expired', 'terminated', 'voided'
  )),
  -- Document
  document_url    TEXT,
  document_hash   TEXT,  -- SHA-256 of PDF
  -- Signatures
  signer_name     TEXT,
  signer_email    TEXT,
  signed_at       TEXT,
  countersigner_name  TEXT,
  countersigner_email TEXT,
  countersigned_at    TEXT,
  -- Terms
  effective_date  TEXT,
  expiration_date TEXT,
  governing_law   TEXT DEFAULT 'US-NY',
  -- Proof
  contract_hash   TEXT,  -- hash of canonical contract JSON
  anchored_tx     TEXT,
  anchored_at     TEXT,
  -- Version chain
  parent_contract_id TEXT REFERENCES licensing_contracts(contract_id),
  supersedes_id   TEXT REFERENCES licensing_contracts(contract_id),
  -- Metadata
  metadata_json   TEXT DEFAULT '{}',
  created_by      TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_licensing_contracts_deal ON licensing_contracts(deal_id);
CREATE INDEX IF NOT EXISTS idx_licensing_contracts_org ON licensing_contracts(org_id);
CREATE INDEX IF NOT EXISTS idx_licensing_contracts_status ON licensing_contracts(status);

-- Contract events (audit trail)
CREATE TABLE IF NOT EXISTS licensing_contract_events (
  event_id      TEXT PRIMARY KEY,
  contract_id   TEXT NOT NULL REFERENCES licensing_contracts(contract_id),
  event_type    TEXT NOT NULL CHECK (event_type IN (
    'created', 'updated', 'submitted_for_review', 'approved',
    'rejected', 'sent_for_signature', 'signed', 'countersigned',
    'activated', 'expired', 'terminated', 'voided', 'comment'
  )),
  actor_id      TEXT,
  actor_name    TEXT,
  details_json  TEXT DEFAULT '{}',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_contract_events_contract ON licensing_contract_events(contract_id);

-- ────────────────────────────────────────────────────────────
-- 7) USAGE REPORTS — periodic evidence
-- ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS licensing_usage_reports (
  report_id       TEXT PRIMARY KEY,
  license_id      TEXT NOT NULL REFERENCES licensing_licenses(license_id),
  org_id          TEXT NOT NULL REFERENCES licensing_organizations(org_id),
  period_start    TEXT NOT NULL,
  period_end      TEXT NOT NULL,
  status          TEXT DEFAULT 'pending' CHECK (status IN (
    'pending', 'submitted', 'accepted', 'disputed', 'overdue'
  )),
  -- Metrics
  impressions     INTEGER DEFAULT 0,
  units_used      INTEGER DEFAULT 0,
  revenue_cents   INTEGER DEFAULT 0,
  -- Evidence
  evidence_url    TEXT,
  evidence_hash   TEXT,
  report_hash     TEXT,
  -- Submission
  submitted_by    TEXT,
  submitted_at    TEXT,
  reviewed_by     TEXT,
  reviewed_at     TEXT,
  notes           TEXT,
  metadata_json   TEXT DEFAULT '{}',
  -- Reminders
  reminder_sent_at TEXT,
  due_date        TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_usage_reports_license ON licensing_usage_reports(license_id);
CREATE INDEX IF NOT EXISTS idx_usage_reports_org ON licensing_usage_reports(org_id);
CREATE INDEX IF NOT EXISTS idx_usage_reports_status ON licensing_usage_reports(status);
CREATE INDEX IF NOT EXISTS idx_usage_reports_period ON licensing_usage_reports(period_start, period_end);

-- ────────────────────────────────────────────────────────────
-- 8) COMPLIANCE EVENTS — breach, late report, audit trail
-- ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS licensing_compliance_events (
  event_id        TEXT PRIMARY KEY,
  license_id      TEXT REFERENCES licensing_licenses(license_id),
  contract_id     TEXT REFERENCES licensing_contracts(contract_id),
  org_id          TEXT NOT NULL REFERENCES licensing_organizations(org_id),
  event_type      TEXT NOT NULL CHECK (event_type IN (
    'breach', 'late_report', 'term_expiration', 'cap_exceeded',
    'territory_violation', 'audit_triggered', 'audit_completed',
    'warning', 'resolved', 'escalated'
  )),
  severity        TEXT DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  description     TEXT NOT NULL,
  evidence_json   TEXT DEFAULT '{}',
  resolution      TEXT,
  resolved_at     TEXT,
  resolved_by     TEXT,
  created_by      TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_compliance_events_license ON licensing_compliance_events(license_id);
CREATE INDEX IF NOT EXISTS idx_compliance_events_org ON licensing_compliance_events(org_id);
CREATE INDEX IF NOT EXISTS idx_compliance_events_type ON licensing_compliance_events(event_type);
CREATE INDEX IF NOT EXISTS idx_compliance_events_severity ON licensing_compliance_events(severity);

-- ────────────────────────────────────────────────────────────
-- 9) APPROVAL WORKFLOWS
-- ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS licensing_approval_workflows (
  workflow_id     TEXT PRIMARY KEY,
  org_id          TEXT REFERENCES licensing_organizations(org_id),
  name            TEXT NOT NULL,
  trigger_type    TEXT NOT NULL CHECK (trigger_type IN (
    'deal_value_threshold', 'rights_type', 'territory_scope',
    'exclusivity', 'contract_signing', 'custom'
  )),
  trigger_config  TEXT DEFAULT '{}',
  is_active       INTEGER DEFAULT 1,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS licensing_approval_steps (
  step_id         TEXT PRIMARY KEY,
  workflow_id     TEXT NOT NULL REFERENCES licensing_approval_workflows(workflow_id),
  step_order      INTEGER NOT NULL,
  approver_role   TEXT NOT NULL CHECK (approver_role IN (
    'admin', 'legal_approver', 'buyer', 'requester', 'auditor'
  )),
  approver_id     TEXT,
  is_required     INTEGER DEFAULT 1,
  auto_approve_below_cents INTEGER,
  timeout_hours   INTEGER DEFAULT 72,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_approval_steps_workflow ON licensing_approval_steps(workflow_id);

CREATE TABLE IF NOT EXISTS licensing_approval_decisions (
  decision_id     TEXT PRIMARY KEY,
  workflow_id     TEXT NOT NULL REFERENCES licensing_approval_workflows(workflow_id),
  step_id         TEXT NOT NULL REFERENCES licensing_approval_steps(step_id),
  entity_type     TEXT NOT NULL CHECK (entity_type IN ('deal', 'license', 'contract')),
  entity_id       TEXT NOT NULL,
  decision        TEXT NOT NULL CHECK (decision IN ('approved', 'rejected', 'deferred')),
  decided_by      TEXT NOT NULL,
  reason          TEXT,
  decided_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_approval_decisions_entity ON licensing_approval_decisions(entity_type, entity_id);

-- ────────────────────────────────────────────────────────────
-- 10) LICENSING ARTIFACTS — proof layer
-- ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS licensing_artifacts (
  artifact_id     TEXT PRIMARY KEY,
  entity_type     TEXT NOT NULL CHECK (entity_type IN (
    'license', 'contract', 'usage_report', 'compliance_event', 'deal'
  )),
  entity_id       TEXT NOT NULL,
  artifact_type   TEXT NOT NULL CHECK (artifact_type IN (
    'license_hash', 'contract_hash', 'document_hash',
    'usage_report_hash', 'evidence_hash', 'canonical_json'
  )),
  hash_value      TEXT NOT NULL,
  algorithm       TEXT DEFAULT 'sha256',
  canonical_data  TEXT,
  -- Anchoring
  anchored        INTEGER DEFAULT 0,
  anchor_tx       TEXT,
  anchor_chain    TEXT,
  anchor_block    INTEGER,
  anchored_at     TEXT,
  -- Metadata
  created_by      TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_licensing_artifacts_entity ON licensing_artifacts(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_licensing_artifacts_hash ON licensing_artifacts(hash_value);

-- ────────────────────────────────────────────────────────────
-- 11) PUBLIC VERIFICATION — public_ref for human-friendly lookups
-- ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public_verification_refs (
  public_ref      TEXT PRIMARY KEY,
  entity_type     TEXT NOT NULL CHECK (entity_type IN (
    'asset', 'license', 'contract', 'certificate', 'passport'
  )),
  entity_id       TEXT NOT NULL,
  asset_hash      TEXT,
  status          TEXT DEFAULT 'verified' CHECK (status IN ('verified', 'revoked', 'pending', 'disputed', 'expired')),
  -- Provenance summary
  provenance_summary TEXT DEFAULT '{}',
  evidence_count  INTEGER DEFAULT 0,
  -- Display
  display_title   TEXT,
  display_artist  TEXT,
  display_medium  TEXT,
  display_year    TEXT,
  thumbnail_url   TEXT,
  -- Access
  is_public       INTEGER DEFAULT 1,
  view_count      INTEGER DEFAULT 0,
  last_viewed_at  TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_public_refs_entity ON public_verification_refs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_public_refs_status ON public_verification_refs(status);
CREATE INDEX IF NOT EXISTS idx_public_refs_hash ON public_verification_refs(asset_hash);

-- ────────────────────────────────────────────────────────────
-- 12) LICENSING REQUEST QUEUE (lead capture from public portal)
-- ────────────────────────────────────────────────────────────

-- NOTE: licensing_requests already exists from migration 040 (token utility domain).
-- This portal domain version uses a different table name to avoid schema collision.
CREATE TABLE IF NOT EXISTS portal_licensing_requests (
  request_id      TEXT PRIMARY KEY,
  -- Contact
  contact_name    TEXT NOT NULL,
  contact_email   TEXT NOT NULL,
  contact_phone   TEXT,
  organization    TEXT,
  org_type        TEXT,
  website         TEXT,
  -- Request
  request_type    TEXT NOT NULL CHECK (request_type IN (
    'licensing_inquiry', 'catalog_access', 'custom_rights',
    'bulk_licensing', 'institution_onboard', 'partnership'
  )),
  description     TEXT,
  asset_ids_json  TEXT DEFAULT '[]',
  rights_needed   TEXT DEFAULT '[]',
  territories     TEXT DEFAULT '[]',
  budget_range    TEXT,
  timeline        TEXT,
  -- Processing
  status          TEXT DEFAULT 'new' CHECK (status IN (
    'new', 'contacted', 'qualified', 'converted', 'declined', 'archived'
  )),
  assigned_to     TEXT,
  deal_id         TEXT REFERENCES licensing_deals(deal_id),
  notes           TEXT,
  metadata_json   TEXT DEFAULT '{}',
  source          TEXT DEFAULT 'website',
  utm_json        TEXT DEFAULT '{}',
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_portal_licensing_requests_status ON portal_licensing_requests(status);
CREATE INDEX IF NOT EXISTS idx_portal_licensing_requests_email ON portal_licensing_requests(contact_email);

-- ────────────────────────────────────────────────────────────
-- 13) INVOICES for licensing
-- ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS licensing_invoices (
  invoice_id      TEXT PRIMARY KEY,
  invoice_number  TEXT NOT NULL UNIQUE,
  deal_id         TEXT REFERENCES licensing_deals(deal_id),
  license_id      TEXT REFERENCES licensing_licenses(license_id),
  org_id          TEXT NOT NULL REFERENCES licensing_organizations(org_id),
  -- Amounts
  subtotal_cents  INTEGER NOT NULL DEFAULT 0,
  tax_cents       INTEGER DEFAULT 0,
  total_cents     INTEGER NOT NULL DEFAULT 0,
  currency        TEXT DEFAULT 'USD',
  -- Status
  status          TEXT DEFAULT 'draft' CHECK (status IN (
    'draft', 'sent', 'viewed', 'paid', 'overdue', 'voided', 'refunded'
  )),
  -- Dates
  issued_at       TEXT,
  due_date        TEXT,
  paid_at         TEXT,
  -- Payment
  payment_method  TEXT,
  payment_ref     TEXT,
  -- Line items stored as JSON
  line_items_json TEXT DEFAULT '[]',
  notes           TEXT,
  metadata_json   TEXT DEFAULT '{}',
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_licensing_invoices_org ON licensing_invoices(org_id);
CREATE INDEX IF NOT EXISTS idx_licensing_invoices_deal ON licensing_invoices(deal_id);
CREATE INDEX IF NOT EXISTS idx_licensing_invoices_status ON licensing_invoices(status);
