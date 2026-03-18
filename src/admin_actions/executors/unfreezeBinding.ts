import type { Database } from 'better-sqlite3';
import { prefixedId, nowIso, sha256HexUtf8, stableJson, writeRollbackBundle } from './_shared.js';
import { findRecentUnfreezeProof, PROOF_WINDOW_HOURS, ACCEPTED_PROOF_KINDS } from '../gates/unfreezeProofGate.js';

const TICKET_PATTERN = /^[A-Z][A-Z0-9]+-\d{1,10}$/;
const MIN_REASON_LENGTH = 30;
const ACTION_TTL_MS = 5 * 60 * 1000; // 5 minutes

// ── Prepare ──────────────────────────────────────────────────────────────

export interface UnfreezePrepareInput {
  scope_type: string;
  scope_id: string;
  ticket_id: string;
  reason: string;
  actor_id: string;
}

export interface UnfreezePrepareResult {
  action_id: string;
  canonical_json: string;
  canonical_sha256: string;
  approval: {
    required: boolean;
    approval_request_id: string | null;
    reason: string | null;
  };
}

export function prepareUnfreezeBinding(db: Database, input: UnfreezePrepareInput): UnfreezePrepareResult {
  const scopeType = String(input.scope_type ?? '');
  const scopeId = String(input.scope_id ?? '');
  const ticketId = String(input.ticket_id ?? '').trim().toUpperCase();
  const reason = String(input.reason ?? '').trim();

  // ── Validation ──
  if (scopeType !== 'printer' && scopeType !== 'queue') {
    throw Object.assign(new Error('scope_type must be "printer" or "queue"'), { code: 'unfreeze.scope_type.invalid' });
  }
  if (!scopeId) {
    throw Object.assign(new Error('scope_id required'), { code: 'unfreeze.scope_id.required' });
  }
  if (!TICKET_PATTERN.test(ticketId)) {
    throw Object.assign(new Error('ticket_id invalid — expected format: ABC-123'), { code: 'unfreeze.ticket.invalid' });
  }
  if (reason.length < MIN_REASON_LENGTH) {
    throw Object.assign(new Error(`reason too short (min ${MIN_REASON_LENGTH} chars)`), { code: 'unfreeze.reason.too_short' });
  }

  // ── Check binding exists and is frozen ──
  const tableName = scopeType === 'printer' ? 'scope_printers' : 'scope_queues';
  const row = db.prepare(`SELECT * FROM ${tableName} WHERE id = ?`).get(scopeId) as Record<string, unknown> | undefined;
  if (!row) {
    throw Object.assign(new Error(`${scopeType} not found`), { code: 'unfreeze.not_found' });
  }
  if (Number(row.is_frozen ?? 0) === 0) {
    throw Object.assign(new Error(`${scopeType} is not frozen`), { code: 'unfreeze.not_frozen' });
  }

  // ── Build canonical JSON ──
  const canonical = {
    action_version: 'transport.binding.unfreeze.v1',
    scope_type: scopeType,
    scope_id: scopeId,
    ticket_id: ticketId,
    reason,
  };
  const canonicalJson = stableJson(canonical);
  const canonicalSha256 = sha256HexUtf8(canonicalJson);

  // ── Approval gate ──
  const requiresApproval = isProductionScope(db, scopeType as 'printer' | 'queue', scopeId);

  const ts = nowIso();
  const actionId = prefixedId('oaa');
  const expiresAt = new Date(Date.now() + ACTION_TTL_MS).toISOString();

  const status = requiresApproval ? 'pending_approval' : 'prepared';

  try {
    db.prepare(`
      INSERT INTO ops_admin_actions
        (id, action_type, actor_id, canonical_json, canonical_sha256, status, subject_type, subject_id, expires_at, created_at)
      VALUES (?, 'transport.binding.unfreeze.v1', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      actionId,
      input.actor_id,
      canonicalJson,
      canonicalSha256,
      status,
      scopeType === 'printer' ? 'scope_printer' : 'scope_queue',
      scopeId,
      expiresAt,
      ts,
    );
  } catch {
    // ops_admin_actions table may not exist yet
  }

  let approvalRequestId: string | null = null;
  let approvalReason: string | null = null;

  if (requiresApproval) {
    approvalRequestId = prefixedId('oar');
    approvalReason = `Production ${scopeType} unfreeze requires approval (${ticketId})`;

    try {
      db.prepare(`
        INSERT INTO ops_approval_requests (id, action_id, reason, status, created_at)
        VALUES (?, ?, ?, 'pending', ?)
      `).run(approvalRequestId, actionId, approvalReason, ts);
    } catch {
      // ops_approval_requests table may not exist yet
    }
  }

  return {
    action_id: actionId,
    canonical_json: canonicalJson,
    canonical_sha256: canonicalSha256,
    approval: {
      required: requiresApproval,
      approval_request_id: approvalRequestId,
      reason: approvalReason,
    },
  };
}

// ── Commit (execute) ─────────────────────────────────────────────────────

export interface UnfreezeCommitInput {
  action_id: string;
  actor_id: string;
}

export interface UnfreezeCommitResult {
  ok: boolean;
  noop?: boolean;
  scope_type: 'printer' | 'queue';
  scope_id: string;
  rollback_bundle_sha256?: string;
  approval_pending?: boolean;
  proof_evidence_id?: string;
  proof_source?: 'incident' | 'scope';
}

export function commitUnfreezeBinding(db: Database, input: UnfreezeCommitInput): UnfreezeCommitResult {
  // ── Load action ──
  let action: Record<string, unknown> | undefined;
  try {
    action = db.prepare(`SELECT * FROM ops_admin_actions WHERE id = ?`).get(input.action_id) as Record<string, unknown> | undefined;
  } catch {
    throw Object.assign(new Error('ops_admin_actions table not found'), { code: 'unfreeze.infra_missing' });
  }

  if (!action) {
    throw Object.assign(new Error('Action not found'), { code: 'unfreeze.action_not_found' });
  }

  const status = String(action.status);

  // ── Check approval gate ──
  if (status === 'pending_approval') {
    // Check if approval was granted
    try {
      const approval = db.prepare(
        `SELECT status FROM ops_approval_requests WHERE action_id = ? ORDER BY created_at DESC LIMIT 1`,
      ).get(input.action_id) as { status: string } | undefined;

      if (!approval || approval.status !== 'approved') {
        return {
          ok: false,
          approval_pending: true,
          scope_type: 'printer',
          scope_id: String(action.subject_id ?? ''),
        };
      }

      // Approval granted — update action status to allow execution
      db.prepare(`UPDATE ops_admin_actions SET status = 'approved' WHERE id = ?`).run(input.action_id);
    } catch {
      return {
        ok: false,
        approval_pending: true,
        scope_type: 'printer',
        scope_id: String(action.subject_id ?? ''),
      };
    }
  } else if (status === 'executed') {
    throw Object.assign(new Error('Action already executed'), { code: 'unfreeze.already_executed' });
  } else if (status === 'rejected') {
    throw Object.assign(new Error('Action was rejected'), { code: 'unfreeze.rejected' });
  } else if (status === 'expired') {
    throw Object.assign(new Error('Action expired'), { code: 'unfreeze.expired' });
  } else if (status !== 'prepared' && status !== 'approved') {
    throw Object.assign(new Error(`Invalid action status: ${status}`), { code: 'unfreeze.invalid_status' });
  }

  // ── TTL check (for prepared actions) ──
  if (status === 'prepared' && action.expires_at) {
    const expiresAt = new Date(String(action.expires_at)).getTime();
    if (Date.now() > expiresAt) {
      db.prepare(`UPDATE ops_admin_actions SET status = 'expired' WHERE id = ?`).run(input.action_id);
      throw Object.assign(new Error('Action expired'), { code: 'unfreeze.expired' });
    }
  }

  // ── Execute unfreeze ──
  const c = JSON.parse(String(action.canonical_json));
  const scopeType = String(c.scope_type) as 'printer' | 'queue';
  const scopeId = String(c.scope_id);
  const ticketId = String(c.ticket_id);
  const reason = String(c.reason);
  const tableName = scopeType === 'printer' ? 'scope_printers' : 'scope_queues';

  const before = db.prepare(`SELECT * FROM ${tableName} WHERE id = ?`).get(scopeId) as Record<string, unknown> | undefined;
  if (!before) {
    throw Object.assign(new Error(`${scopeType} not found`), { code: 'unfreeze.not_found' });
  }

  if (Number(before.is_frozen ?? 0) === 0) {
    db.prepare(`UPDATE ops_admin_actions SET status = 'executed', executed_at = ? WHERE id = ?`)
      .run(nowIso(), input.action_id);
    return { ok: true, noop: true, scope_type: scopeType, scope_id: scopeId };
  }

  // ── Proof gate: require documented evidence before unfreeze ──
  const incidentId = before.frozen_incident_id ? String(before.frozen_incident_id) : null;
  const proof = findRecentUnfreezeProof(db, {
    scope_type: scopeType,
    scope_id: scopeId,
    incident_id: incidentId,
    window_hours: PROOF_WINDOW_HOURS,
    accepted_kinds: ACCEPTED_PROOF_KINDS,
  });

  if (!proof.ok) {
    throw Object.assign(
      new Error(`Unfreeze blocked: proof required within last ${PROOF_WINDOW_HOURS}h`),
      {
        code: 'binding.unfreeze.proof_required',
        details: {
          scope_type: scopeType,
          scope_id: scopeId,
          since: proof.since,
          accepted_kinds: Array.from(ACCEPTED_PROOF_KINDS),
          incident_id: incidentId,
        },
      },
    );
  }

  const ts = nowIso();
  db.prepare(`
    UPDATE ${tableName}
    SET is_frozen = 0, frozen_reason = NULL, frozen_action_id = NULL, frozen_at = NULL, frozen_incident_id = NULL, updated_at = ?
    WHERE id = ?
  `).run(ts, scopeId);

  const after = db.prepare(`SELECT * FROM ${tableName} WHERE id = ?`).get(scopeId) as Record<string, unknown>;

  // Rollback bundle
  const rb = writeRollbackBundle(db, {
    action_id: input.action_id,
    kind: `transport.binding.unfreeze:${scopeType}`,
    before,
    after,
  });

  // Audit log
  db.prepare(`
    INSERT INTO scope_state_changes
      (id, action_id, scope_table, scope_id, from_state, to_state, ticket_id, reason, actor_user_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    prefixedId('ssc'),
    input.action_id,
    scopeType === 'printer' ? 'printers' : 'queues',
    scopeId,
    'frozen',
    'unfrozen',
    ticketId,
    reason,
    input.actor_id,
    ts,
  );

  // Mark action as executed
  const resultJson = JSON.stringify({
    scope_type: scopeType,
    scope_id: scopeId,
    rollback_bundle_sha256: rb.bundle_sha256,
  });
  try {
    db.prepare(`UPDATE ops_admin_actions SET status = 'executed', result_json = ?, executed_at = ? WHERE id = ?`)
      .run(resultJson, ts, input.action_id);
  } catch {
    // table may not exist
  }

  return {
    ok: true,
    scope_type: scopeType,
    scope_id: scopeId,
    rollback_bundle_sha256: rb.bundle_sha256,
    proof_evidence_id: proof.proof.evidence_id,
    proof_source: proof.source,
  };
}

// ── Decide approval ──────────────────────────────────────────────────────

export interface ApprovalDecision {
  approval_request_id: string;
  decision: 'approved' | 'rejected';
  decided_by: string;
}

export function decideUnfreezeApproval(db: Database, input: ApprovalDecision): { ok: boolean; action_id: string; status: string } {
  const approval = db.prepare(`SELECT * FROM ops_approval_requests WHERE id = ?`).get(input.approval_request_id) as Record<string, unknown> | undefined;
  if (!approval) {
    throw Object.assign(new Error('Approval request not found'), { code: 'unfreeze.approval_not_found' });
  }
  if (String(approval.status) !== 'pending') {
    throw Object.assign(new Error('Approval already decided'), { code: 'unfreeze.approval_decided' });
  }

  const actionId = String(approval.action_id);
  const ts = nowIso();

  // Two-person rule: requester cannot approve their own action
  const action = db.prepare(`SELECT actor_id FROM ops_admin_actions WHERE id = ?`).get(actionId) as Record<string, unknown> | undefined;
  if (action && String(action.actor_id) === input.decided_by && input.decision === 'approved') {
    throw Object.assign(new Error('Cannot approve your own action (two-person rule)'), { code: 'unfreeze.self_approve' });
  }

  db.prepare(`UPDATE ops_approval_requests SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?`)
    .run(input.decision, input.decided_by, ts, input.approval_request_id);

  if (input.decision === 'rejected') {
    db.prepare(`UPDATE ops_admin_actions SET status = 'rejected' WHERE id = ?`).run(actionId);
  }

  return { ok: true, action_id: actionId, status: input.decision };
}

// ── Production scope detection ───────────────────────────────────────────

function isProductionScope(db: Database, scopeType: 'printer' | 'queue', scopeId: string): boolean {
  try {
    if (scopeType === 'printer') {
      const p = db.prepare(`SELECT is_production FROM scope_printers WHERE id = ?`).get(scopeId) as { is_production: number } | undefined;
      return p ? Number(p.is_production) === 1 : false;
    }

    // Queue: check if its bound printer is production
    const q = db.prepare(`SELECT bound_printer_id FROM scope_queues WHERE id = ?`).get(scopeId) as { bound_printer_id: string | null } | undefined;
    if (q?.bound_printer_id) {
      const p = db.prepare(`SELECT is_production FROM scope_printers WHERE id = ?`).get(q.bound_printer_id) as { is_production: number } | undefined;
      return p ? Number(p.is_production) === 1 : false;
    }

    return false;
  } catch {
    return false;
  }
}
