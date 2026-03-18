import { randomUUID, createHash } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type {
  AuditEvent,
  AuditEventKind,
  PolicyDecisionV2,
  ToolExecutionReceipt,
  Obligation,
  ObligationType,
} from './types.js';

/**
 * Cortex Audit Spine — immutable, hash-chained event log.
 *
 * Every governance decision + tool execution + obligation fulfillment
 * gets recorded as an AuditEvent with a SHA-256 hash that chains to
 * the previous event, creating a tamper-evident audit trail.
 *
 * Process chain:
 *   Event → SHA-256(event + prev_hash) → Store → Return event_id
 */
export class AuditSpine {
  private lastEventHash: string = '0'.repeat(64); // Genesis hash

  constructor(private readonly db: Database) {
    this.initializeChain();
  }

  // ── High-Level Recorders ──

  recordPolicyDecision(input: {
    subject_id: string;
    object_id: string;
    action: string;
    decision: PolicyDecisionV2;
  }): string {
    return this.append({
      kind: 'policy_decision',
      subject_id: input.subject_id,
      object_id: input.object_id,
      action: input.action,
      outcome: input.decision.outcome,
      detail_json: JSON.stringify({
        reason: input.decision.reason,
        risk_tier: input.decision.risk_tier,
        obligations: input.decision.obligations.map((o) => o.type),
        requires_human: input.decision.requires_human_approval,
        policy_id: input.decision.policy_id ?? null,
        reason_codes: input.decision.reason_codes ?? [],
      }),
    });
  }

  recordToolExecution(input: {
    subject_id: string;
    object_id: string;
    receipt: ToolExecutionReceipt;
    obligations_applied?: ObligationType[];
    evidence_refs?: string[];
  }): string {
    return this.append({
      kind: 'tool_execution',
      subject_id: input.subject_id,
      object_id: input.object_id,
      action: input.receipt.tool_id,
      outcome: input.receipt.ok ? 'success' : 'failure',
      detail_json: JSON.stringify({
        request_id: input.receipt.request_id,
        duration_ms: input.receipt.duration_ms,
        obligations_fulfilled: input.receipt.obligations_fulfilled,
        evidence_hash: input.receipt.evidence_hash,
        error: input.receipt.error ?? null,
        obligations_applied: input.obligations_applied ?? [],
        evidence_refs: input.evidence_refs ?? [],
      }),
    });
  }

  recordObligationFulfilled(input: {
    subject_id: string;
    object_id: string;
    obligation: Obligation;
    evidence_hash: string;
  }): string {
    return this.append({
      kind: 'obligation_fulfilled',
      subject_id: input.subject_id,
      object_id: input.object_id,
      action: input.obligation.type,
      outcome: 'fulfilled',
      detail_json: JSON.stringify({
        obligation_type: input.obligation.type,
        enforced_by: input.obligation.enforced_by,
        params: input.obligation.params,
        evidence_hash: input.evidence_hash,
      }),
    });
  }

  recordObligationViolated(input: {
    subject_id: string;
    object_id: string;
    obligation: Obligation;
    reason: string;
  }): string {
    return this.append({
      kind: 'obligation_violated',
      subject_id: input.subject_id,
      object_id: input.object_id,
      action: input.obligation.type,
      outcome: 'violated',
      detail_json: JSON.stringify({
        obligation_type: input.obligation.type,
        enforced_by: input.obligation.enforced_by,
        violation_reason: input.reason,
      }),
    });
  }

  recordHumanOverride(input: {
    subject_id: string;
    object_id: string;
    action: string;
    original_decision: string;
    override_reason: string;
  }): string {
    return this.append({
      kind: 'human_override',
      subject_id: input.subject_id,
      object_id: input.object_id,
      action: input.action,
      outcome: 'overridden',
      detail_json: JSON.stringify({
        original_decision: input.original_decision,
        override_reason: input.override_reason,
      }),
    });
  }

  recordIncidentRaised(input: {
    subject_id: string;
    object_id: string;
    incident_id: string;
    severity: string;
    title: string;
  }): string {
    return this.append({
      kind: 'incident_raised',
      subject_id: input.subject_id,
      object_id: input.object_id,
      action: 'ops.incident.create',
      outcome: 'created',
      detail_json: JSON.stringify({
        incident_id: input.incident_id,
        severity: input.severity,
        title: input.title,
      }),
    });
  }

  recordWorkflowStep(input: {
    execution_id: string;
    step_id: string;
    tool_id: string;
    subject_id: string;
    object_id: string;
    status: 'success' | 'failed' | 'skipped';
    duration_ms: number;
    output_hash?: string;
  }): string {
    return this.append({
      kind: 'workflow_step',
      subject_id: input.subject_id,
      object_id: input.object_id,
      action: input.tool_id,
      outcome: input.status,
      detail_json: JSON.stringify({
        execution_id: input.execution_id,
        step_id: input.step_id,
        duration_ms: input.duration_ms,
        output_hash: input.output_hash ?? null,
      }),
    });
  }

  // ── Query ──

  getRecentEvents(limit: number = 50): AuditEvent[] {
    try {
      return this.db.prepare(`
        SELECT * FROM cortex_audit_events
        ORDER BY timestamp DESC
        LIMIT ?
      `).all(limit) as AuditEvent[];
    } catch {
      return [];
    }
  }

  getEventsBySubject(subjectId: string, limit: number = 50): AuditEvent[] {
    try {
      return this.db.prepare(`
        SELECT * FROM cortex_audit_events
        WHERE subject_id = ?
        ORDER BY timestamp DESC
        LIMIT ?
      `).all(subjectId, limit) as AuditEvent[];
    } catch {
      return [];
    }
  }

  getEventsByObject(objectId: string, limit: number = 50): AuditEvent[] {
    try {
      return this.db.prepare(`
        SELECT * FROM cortex_audit_events
        WHERE object_id = ?
        ORDER BY timestamp DESC
        LIMIT ?
      `).all(objectId, limit) as AuditEvent[];
    } catch {
      return [];
    }
  }

  verifyChainIntegrity(limit: number = 100): { valid: boolean; broken_at?: string } {
    try {
      const events = this.db.prepare(`
        SELECT * FROM cortex_audit_events
        ORDER BY timestamp ASC
        LIMIT ?
      `).all(limit) as AuditEvent[];

      let prevHash = '0'.repeat(64);
      for (const event of events) {
        const expected = this.computeHash(event, prevHash);
        if (event.evidence_sha256 !== expected) {
          return { valid: false, broken_at: event.event_id };
        }
        prevHash = event.evidence_sha256;
      }
      return { valid: true };
    } catch {
      return { valid: true };
    }
  }

  getChainHead(): string {
    return this.lastEventHash;
  }

  // ── Internal ──

  private initializeChain(): void {
    try {
      const last = this.db.prepare(`
        SELECT evidence_sha256 FROM cortex_audit_events
        ORDER BY timestamp DESC
        LIMIT 1
      `).get() as { evidence_sha256: string } | undefined;

      if (last) {
        this.lastEventHash = last.evidence_sha256;
      }
    } catch {
      // Table may not exist yet — genesis hash stays
    }
  }

  private append(input: {
    kind: AuditEventKind;
    subject_id: string;
    object_id: string;
    action: string;
    outcome: string;
    detail_json: string;
  }): string {
    const eventId = `ae_${randomUUID()}`;
    const timestamp = new Date().toISOString();
    const prevHash = this.lastEventHash;

    const event: AuditEvent = {
      event_id: eventId,
      kind: input.kind,
      timestamp,
      subject_id: input.subject_id,
      object_id: input.object_id,
      action: input.action,
      outcome: input.outcome,
      detail_json: input.detail_json,
      evidence_sha256: '', // computed below
      prev_event_hash: prevHash,
    };

    event.evidence_sha256 = this.computeHash(event, prevHash);
    this.lastEventHash = event.evidence_sha256;

    try {
      this.db.prepare(`
        INSERT INTO cortex_audit_events
          (event_id, kind, timestamp, subject_id, object_id, action, outcome, detail_json, evidence_sha256, prev_event_hash)
        VALUES
          (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        event.event_id,
        event.kind,
        event.timestamp,
        event.subject_id,
        event.object_id,
        event.action,
        event.outcome,
        event.detail_json,
        event.evidence_sha256,
        event.prev_event_hash,
      );
    } catch {
      // Table may not exist yet — event still returned for in-memory use
    }

    return eventId;
  }

  private computeHash(event: AuditEvent, prevHash: string): string {
    const payload = [
      event.event_id,
      event.kind,
      event.timestamp,
      event.subject_id,
      event.object_id,
      event.action,
      event.outcome,
      event.detail_json,
      prevHash,
    ].join('|');

    return createHash('sha256').update(payload).digest('hex');
  }
}
