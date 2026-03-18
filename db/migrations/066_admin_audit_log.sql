-- ================================================================================
-- Migration: Admin Audit Log
-- Version: 066
-- Description: Create comprehensive audit log table for all admin actions
-- ================================================================================

-- Admin Audit Log Table
-- Tracks all administrative actions for security, compliance, and accountability
CREATE TABLE IF NOT EXISTS admin_audit_log (
  -- Primary identifiers
  audit_id TEXT PRIMARY KEY,                    -- Unique audit entry ID (e.g., 'audit_xxx')
  timestamp TEXT NOT NULL DEFAULT (datetime('now')),  -- When the action occurred

  -- Actor information (who performed the action)
  actor_person_id TEXT NOT NULL,                -- Admin user who performed the action
  actor_email TEXT,                             -- Actor's email for quick reference
  actor_role TEXT,                              -- Actor's role at time of action

  -- Action details (what was done)
  action_type TEXT NOT NULL,                    -- Type of action (e.g., 'user.suspend', 'transaction.refund')
  action_category TEXT NOT NULL,                -- Category: 'user_management', 'financial', 'content', 'security', 'system'
  resource_type TEXT NOT NULL,                  -- Type of resource affected (e.g., 'user', 'transaction', 'certification')
  resource_id TEXT,                             -- ID of the affected resource

  -- Context information (where and how)
  ip_address TEXT,                              -- IP address of the actor
  user_agent TEXT,                              -- Browser/client user agent
  request_id TEXT,                              -- Request ID for correlation

  -- Change tracking (what changed)
  before_state TEXT,                            -- JSON snapshot of state before action
  after_state TEXT,                             -- JSON snapshot of state after action
  changes_summary TEXT,                         -- Human-readable summary of changes

  -- Outcome and metadata
  success INTEGER NOT NULL DEFAULT 1,           -- 1 = success, 0 = failure
  failure_reason TEXT,                          -- Reason for failure (if applicable)
  metadata TEXT,                                -- Additional JSON metadata

  -- Security flags
  sensitive_data INTEGER NOT NULL DEFAULT 0,    -- 1 = action involved sensitive data
  requires_review INTEGER NOT NULL DEFAULT 0,   -- 1 = action requires manual review
  flagged_for_investigation INTEGER DEFAULT 0,  -- 1 = flagged as suspicious

  FOREIGN KEY (actor_person_id) REFERENCES people(person_id) ON DELETE CASCADE,

  CHECK (success IN (0, 1)),
  CHECK (sensitive_data IN (0, 1)),
  CHECK (requires_review IN (0, 1)),
  CHECK (flagged_for_investigation IN (0, 1)),
  CHECK (action_category IN ('user_management', 'financial', 'content', 'security', 'system', 'blockchain', 'settings'))
);

-- Indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_admin_audit_timestamp ON admin_audit_log(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_actor ON admin_audit_log(actor_person_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_action ON admin_audit_log(action_type, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_resource ON admin_audit_log(resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_category ON admin_audit_log(action_category, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_flagged ON admin_audit_log(flagged_for_investigation, timestamp DESC) WHERE flagged_for_investigation = 1;
CREATE INDEX IF NOT EXISTS idx_admin_audit_request ON admin_audit_log(request_id);

-- Sample data for testing
-- INSERT INTO admin_audit_log (
--   audit_id, actor_person_id, actor_email, actor_role,
--   action_type, action_category, resource_type, resource_id,
--   ip_address, user_agent, request_id,
--   before_state, after_state, changes_summary,
--   success, sensitive_data
-- ) VALUES (
--   'audit_sample_001',
--   'admin-001',
--   'admin@arc.io',
--   'platform_admin',
--   'user.suspend',
--   'user_management',
--   'user',
--   'usr_123',
--   '203.0.113.42',
--   'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
--   'req_abc123',
--   '{"status":"active","verified":true}',
--   '{"status":"suspended","verified":true,"suspension_reason":"Terms violation"}',
--   'Suspended user usr_123 for terms violation',
--   1,
--   0
-- );

-- ================================================================================
-- Migration Notes
-- ================================================================================
--
-- Action Types:
-- - user.create, user.update, user.suspend, user.reactivate, user.delete
-- - transaction.refund, transaction.export
-- - certification.approve, certification.reject
-- - featured.add, featured.update, featured.remove
-- - blockchain.mint_retry, blockchain.mint_cancel
-- - settings.update
-- - security.ip_whitelist_update, security.session_revoke
--
-- Categories:
-- - user_management: User-related actions
-- - financial: Transaction/payment actions
-- - content: Certifications, featured content
-- - security: Security-related actions
-- - system: Platform settings, configuration
-- - blockchain: NFT minting, blockchain operations
--
-- Best Practices:
-- - Always log before_state and after_state for sensitive operations
-- - Set sensitive_data=1 for actions involving PII or financial data
-- - Set requires_review=1 for high-risk actions (bulk operations, deletions)
-- - Include meaningful changes_summary for audit trail readability
-- - Capture request_id for correlation with application logs
--
-- ================================================================================
