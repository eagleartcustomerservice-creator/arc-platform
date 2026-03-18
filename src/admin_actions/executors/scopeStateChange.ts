import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { prefixedId, nowIso, sha256HexUtf8, stableJson, writeRollbackBundle, evidenceSha } from './_shared.js';

const ALLOWED_SCOPE_TABLES = ['printers', 'media', 'queues'] as const;
const ALLOWED_STATES = ['active', 'disabled', 'archived'] as const;
const TICKET_PATTERN = /^[A-Z][A-Z0-9]+-\d{1,10}$/;
const MIN_REASON_LENGTH = 30;

type ScopeTable = typeof ALLOWED_SCOPE_TABLES[number];

const TABLE_NAME_MAP: Record<ScopeTable, string> = {
  printers: 'scope_printers',
  media: 'scope_media',
  queues: 'scope_queues',
};

function assertEnum<T extends string>(value: string, allowed: readonly T[], code: string): asserts value is T {
  if (!allowed.includes(value as T)) {
    throw Object.assign(new Error(`Invalid value: ${value}`), { code });
  }
}

export interface ScopeStateChangeAction {
  id: string;
  canonical_json: string;
  actor_user_id: string;
}

export interface ScopeStateChangeResult {
  ok: boolean;
  noop?: boolean;
  scope_table: string;
  scope_id: string;
  from_state: string;
  to_state: string;
  rollback_bundle_sha256?: string;
  incident_id: string | null;
  frozen_queues: string[];
  recommendation_id: string | null;
}

export function execScopeStateChange(db: Database, action: ScopeStateChangeAction): ScopeStateChangeResult {
  const c = JSON.parse(action.canonical_json);

  if (c.action_version !== 'scope.state.change.v1') {
    throw Object.assign(new Error('Wrong action_version'), { code: 'scope.state.change.wrong_version' });
  }

  const scopeTable = String(c.scope_table ?? '');
  const scopeId = String(c.scope_id ?? '');
  const toState = String(c.to_state ?? '');
  const ticketId = String(c.ticket_id ?? '');
  const reason = String(c.reason ?? '');

  assertEnum(scopeTable, ALLOWED_SCOPE_TABLES, 'scope.table.invalid');
  assertEnum(toState, ALLOWED_STATES, 'scope.state.invalid');

  if (!scopeId) {
    throw Object.assign(new Error('scope_id required'), { code: 'scope.id.required' });
  }
  if (!TICKET_PATTERN.test(ticketId)) {
    throw Object.assign(new Error('ticket_id invalid — expected format: ABC-123'), { code: 'scope.ticket.invalid' });
  }
  if (reason.trim().length < MIN_REASON_LENGTH) {
    throw Object.assign(new Error(`reason too short (min ${MIN_REASON_LENGTH} chars)`), { code: 'scope.reason.too_short' });
  }

  const tableName = TABLE_NAME_MAP[scopeTable];

  const before = db.prepare(`SELECT * FROM ${tableName} WHERE id = ?`).get(scopeId) as Record<string, unknown> | undefined;
  if (!before) {
    throw Object.assign(new Error('Scope record not found'), { code: 'scope.not_found' });
  }

  const fromState = String(before.state ?? 'active');
  if (fromState === toState) {
    return { ok: true, noop: true, scope_table: scopeTable, scope_id: scopeId, from_state: fromState, to_state: toState, incident_id: null, frozen_queues: [], recommendation_id: null };
  }

  // Apply state change
  db.prepare(`UPDATE ${tableName} SET state = ?, updated_at = ? WHERE id = ?`).run(toState, nowIso(), scopeId);
  const after = db.prepare(`SELECT * FROM ${tableName} WHERE id = ?`).get(scopeId) as Record<string, unknown>;

  // Rollback bundle
  const rb = writeRollbackBundle(db, {
    action_id: action.id,
    kind: `scope.state.change:${scopeTable}`,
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
    action.id,
    scopeTable,
    scopeId,
    fromState,
    toState,
    ticketId,
    reason,
    action.actor_user_id,
    nowIso(),
  );

  // ── Production Printer Decommission: incident + freeze + recommendation ──
  let incidentId: string | null = null;
  const frozenQueues: string[] = [];
  let recommendationId: string | null = null;

  const isProdDecommission =
    scopeTable === 'printers' &&
    Number(before.is_production ?? 0) === 1 &&
    (toState === 'disabled' || toState === 'archived');

  if (isProdDecommission) {
    const ts = nowIso();
    const printerCode = String(before.code ?? scopeId);

    // ── 1. Create operational incident ──
    incidentId = prefixedId('inc');
    db.prepare(`
      INSERT INTO ops_incidents
        (id, status, severity, subject_type, subject_id, title, description, created_by, created_at, updated_at)
      VALUES
        (?, 'open', 'high', 'scope_printer', ?, ?, ?, ?, ?, ?)
    `).run(
      incidentId,
      scopeId,
      `Production printer ${toState.toUpperCase()}: ${printerCode}`,
      `Auto-raised: production printer "${printerCode}" state changed from ${fromState} to ${toState}. Ticket: ${ticketId}. Reason: ${reason}`,
      action.actor_user_id,
      ts,
      ts,
    );

    // Attach evidence
    const evidence = {
      schema: 'incident.evidence.scope_state_change.v1',
      scope_table: scopeTable,
      scope_id: scopeId,
      printer_code: printerCode,
      from_state: fromState,
      to_state: toState,
      ticket_id: ticketId,
      reason,
      action_id: action.id,
      rollback_bundle_sha256: rb.bundle_sha256,
      before_row_sha256: sha256HexUtf8(stableJson(before)),
      after_row_sha256: sha256HexUtf8(stableJson(after)),
      created_at: ts,
    };
    const ev = evidenceSha(evidence);
    db.prepare(`
      INSERT INTO ops_incident_evidence
        (id, incident_id, evidence_type, evidence_json, evidence_sha256, created_at)
      VALUES
        (?, ?, 'scope_state_change', ?, ?, ?)
    `).run(prefixedId('iev'), incidentId, ev.json, ev.sha256, ts);

    // ── 2. Freeze dispatch: printer + bound queues ──
    const freezeReason = `Frozen: production printer ${toState} (${ticketId})`;

    // Freeze the printer itself (+ frozen_incident_id for proof gate)
    try {
      db.prepare(`
        UPDATE scope_printers
        SET is_frozen = 1, frozen_reason = ?, frozen_action_id = ?, frozen_at = ?, frozen_incident_id = ?, updated_at = ?
        WHERE id = ?
      `).run(freezeReason, action.id, ts, incidentId, ts, scopeId);
    } catch { /* freeze columns may not exist yet */ }

    // Freeze all queues bound to this printer
    try {
      const queues = db.prepare(
        `SELECT id, code FROM scope_queues WHERE bound_printer_id = ? AND state = 'active'`,
      ).all(scopeId) as Array<{ id: string; code: string }>;

      for (const q of queues) {
        db.prepare(`
          UPDATE scope_queues
          SET is_frozen = 1, frozen_reason = ?, frozen_action_id = ?, frozen_at = ?, frozen_incident_id = ?, updated_at = ?
          WHERE id = ?
        `).run(freezeReason, action.id, ts, incidentId, ts, q.id);
        frozenQueues.push(q.id);
      }
    } catch { /* freeze columns may not exist yet */ }

    // ── 3. Cortex auto-rebind recommendation ──
    recommendationId = createRebindRecommendation(db, {
      printerId: scopeId,
      printerCode,
      toState,
      ticketId,
      reason,
      incidentId,
      actionId: action.id,
      frozenQueues,
      actorUserId: action.actor_user_id,
      ts,
    });
  }

  return {
    ok: true,
    scope_table: scopeTable,
    scope_id: scopeId,
    from_state: fromState,
    to_state: toState,
    rollback_bundle_sha256: rb.bundle_sha256,
    incident_id: incidentId,
    frozen_queues: frozenQueues,
    recommendation_id: recommendationId,
  };
}

// ── Cortex Rebind Recommendation ──

interface RebindRecommendationInput {
  printerId: string;
  printerCode: string;
  toState: string;
  ticketId: string;
  reason: string;
  incidentId: string;
  actionId: string;
  frozenQueues: string[];
  actorUserId: string;
  ts: string;
}

function createRebindRecommendation(db: Database, input: RebindRecommendationInput): string | null {
  const recId = `rec_${randomUUID()}`;

  // Enumerate affected queues with their details
  let affectedQueues: Array<{ queue_id: string; code: string; state: string }> = [];
  try {
    affectedQueues = db.prepare(
      `SELECT id AS queue_id, code, state FROM scope_queues WHERE bound_printer_id = ?`,
    ).all(input.printerId) as typeof affectedQueues;
  } catch { /* table may not exist */ }

  const proposedChange = JSON.stringify({
    type: 'cr.create',
    cr_kind: 'transport_rebind.plan',
    payload: {
      printer_id: input.printerId,
      printer_code: input.printerCode,
      affected_queues: affectedQueues,
      recommended_next_steps: [
        'Select backup printer scope (prn_...)',
        'Create/approve transport profile for backup queue/printer',
        'Rebind affected queues to backup printer',
        'Unfreeze bindings after verification',
      ],
    },
  });

  const evidenceRefs = JSON.stringify([
    { type: 'incident', id: input.incidentId, label: 'Auto-raised incident' },
    { type: 'action', id: input.actionId, label: 'Scope state change action' },
  ]);

  try {
    db.prepare(`
      INSERT INTO efos_epis_recommendations
        (recommendation_id, type, category, title, summary, confidence, risk_level,
         proposed_change, status, required_approver_role,
         evidence_refs, ref_type, ref_id,
         source_model, source_version, reasoning,
         created_at, updated_at)
      VALUES
        (?, 'transport', 'transport_rebind', ?, ?, 1.0, 'critical',
         ?, 'pending', 'operator',
         ?, 'scope_printer', ?,
         'cortex-governance', 'v1', ?,
         ?, ?)
    `).run(
      recId,
      `Rebind queues: production printer ${input.toState} — ${input.printerCode}`,
      `Dispatch is frozen for printer "${input.printerCode}" and ${input.frozenQueues.length} bound queue(s). Rebind affected queues to a backup printer and promote an approved transport profile before unfreezing.`,
      proposedChange,
      evidenceRefs,
      input.printerId,
      `Production printer "${input.printerCode}" was ${input.toState} (ticket: ${input.ticketId}). ${input.frozenQueues.length} queue(s) are now frozen. Reason: ${input.reason}`,
      input.ts,
      input.ts,
    );
  } catch {
    // efos_epis_recommendations table may not exist — recommendation is still returned
    return recId;
  }

  return recId;
}
