-- 222_contract_approval_idempotency.sql
--
-- Hardens approval request idempotency under concurrent writes:
-- only one PENDING approval is allowed per (deal_id, doc_id, approver_user_id).
-- Historical APPROVED/REJECTED rows remain allowed.

CREATE UNIQUE INDEX IF NOT EXISTS uq_contract_approvals_pending
  ON contract_approvals(deal_id, doc_id, approver_user_id)
  WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_contract_approvals_status_created
  ON contract_approvals(status, created_at);
