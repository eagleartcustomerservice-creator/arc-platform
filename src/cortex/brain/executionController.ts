// executionController.ts
// Dynamic workflow supervision with escalation ladder.
// Wraps workflow executions with retry logic, failure handling, and escalation.

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { ReasoningEngine, EscalationDecision } from './reasoningEngine.js';
import type { AuditSpine } from '../governance/AuditSpine.js';

// ── Types ──

export interface SupervisedExecution {
  supervision_id: string;
  execution_id: string;
  workflow_id: string;
  trace_id: string;
  status: 'active' | 'paused' | 'escalated' | 'completed' | 'failed' | 'aborted';
  retry_count: number;
  max_retries: number;
  escalation_level: number;
  escalation_reason: string | null;
  last_step_id: string | null;
  last_error: string | null;
  supervisor_notes: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface EscalationRecord {
  escalation_id: string;
  supervision_id: string;
  level: number;
  reason: string;
  action_taken: string;
  resolution: string | null;
  resolved_by: string | null;
  created_at: string;
  resolved_at: string | null;
}

export class ExecutionController {
  private readonly db: Database;
  private readonly reasoning: ReasoningEngine;
  private readonly auditSpine: AuditSpine | null;
  private readonly log: { info: (...a: any[]) => void; warn: (...a: any[]) => void; error: (...a: any[]) => void };

  constructor(
    db: Database,
    reasoningEngine: ReasoningEngine,
    auditSpine?: AuditSpine | null,
    logger?: any,
  ) {
    this.db = db;
    this.reasoning = reasoningEngine;
    this.auditSpine = auditSpine ?? null;
    this.log = logger ?? { info() {}, warn() {}, error() {} };
  }

  /**
   * Start supervising a workflow execution.
   */
  supervise(executionId: string, workflowId: string, traceId: string): SupervisedExecution {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO cortex_supervised_executions
        (supervision_id, execution_id, workflow_id, trace_id, status,
         retry_count, max_retries, escalation_level, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'active', 0, 3, 0, ?, ?)
    `).run(id, executionId, workflowId, traceId, now, now);

    this.log.info({ supervision_id: id, execution_id: executionId }, 'Supervision started');

    return this.get(id)!;
  }

  /**
   * Record a successful step completion.
   */
  onStepComplete(supervisionId: string, stepId: string, output: any): void {
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE cortex_supervised_executions
      SET last_step_id = ?, last_error = NULL, updated_at = ?
      WHERE supervision_id = ?
    `).run(stepId, now, supervisionId);

    this.log.info({ supervision_id: supervisionId, step_id: stepId }, 'Step completed');
  }

  /**
   * Handle a step failure — uses ReasoningEngine to decide retry vs. escalate.
   */
  onStepFailure(supervisionId: string, stepId: string, error: string): EscalationDecision {
    const now = new Date().toISOString();
    const exec = this.get(supervisionId);
    if (!exec) {
      return { should_escalate: true, target_level: 4, action: 'abort', reason: 'Supervision not found' };
    }

    const newRetryCount = exec.retry_count + 1;

    this.db.prepare(`
      UPDATE cortex_supervised_executions
      SET last_step_id = ?, last_error = ?, retry_count = ?, updated_at = ?
      WHERE supervision_id = ?
    `).run(stepId, error, newRetryCount, now, supervisionId);

    // Ask reasoning engine
    const decision = this.reasoning.shouldEscalate(supervisionId, newRetryCount);

    if (decision.should_escalate) {
      this.escalate(supervisionId, decision.reason, decision.target_level);
    }

    this.log.warn(
      { supervision_id: supervisionId, step_id: stepId, decision: decision.action },
      'Step failure handled',
    );

    return decision;
  }

  /**
   * Escalate to a specific level.
   */
  escalate(supervisionId: string, reason: string, level?: number): void {
    const exec = this.get(supervisionId);
    if (!exec) return;

    const targetLevel = level ?? exec.escalation_level + 1;
    const now = new Date().toISOString();
    const escalationId = randomUUID();

    // Determine action based on level
    const actions = ['retry', 'skip_step', 'pause', 'escalate_human', 'abort'] as const;
    const actionTaken = actions[Math.min(targetLevel, actions.length - 1)];

    // Insert escalation record
    this.db.prepare(`
      INSERT INTO cortex_escalations
        (escalation_id, supervision_id, level, reason, action_taken, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(escalationId, supervisionId, targetLevel, reason, actionTaken, now);

    // Update supervision
    const newStatus = targetLevel >= 4 ? 'aborted'
      : targetLevel >= 2 ? 'paused'
      : 'escalated';

    this.db.prepare(`
      UPDATE cortex_supervised_executions
      SET escalation_level = ?, escalation_reason = ?, status = ?, updated_at = ?
      WHERE supervision_id = ?
    `).run(targetLevel, reason, newStatus, now, supervisionId);

    // Audit trail
    if (this.auditSpine) {
      this.auditSpine.recordIncidentRaised({
        subject_id: 'cortex.execution_controller',
        object_id: supervisionId,
        incident_id: escalationId,
        severity: targetLevel >= 3 ? 'critical' : 'warning',
        title: `Escalation L${targetLevel}: ${reason}`,
      });
    }

    this.log.warn({ supervision_id: supervisionId, level: targetLevel, action: actionTaken }, 'Escalation recorded');
  }

  /**
   * Resolve a pending escalation.
   */
  resolveEscalation(escalationId: string, resolution: string, resolvedBy: string): void {
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE cortex_escalations
      SET resolution = ?, resolved_by = ?, resolved_at = ?
      WHERE escalation_id = ?
    `).run(resolution, resolvedBy, now, escalationId);
  }

  /**
   * Pause a supervised execution.
   */
  pause(supervisionId: string, reason: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_supervised_executions
      SET status = 'paused', escalation_reason = ?, updated_at = ?
      WHERE supervision_id = ?
    `).run(reason, now, supervisionId);

    this.log.info({ supervision_id: supervisionId }, 'Execution paused');
  }

  /**
   * Resume a paused execution.
   */
  resume(supervisionId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_supervised_executions
      SET status = 'active', updated_at = ?
      WHERE supervision_id = ?
    `).run(now, supervisionId);

    this.log.info({ supervision_id: supervisionId }, 'Execution resumed');
  }

  /**
   * Abort a supervised execution.
   */
  abort(supervisionId: string, reason: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_supervised_executions
      SET status = 'aborted', escalation_reason = ?, updated_at = ?, completed_at = ?
      WHERE supervision_id = ?
    `).run(reason, now, now, supervisionId);

    this.log.warn({ supervision_id: supervisionId, reason }, 'Execution aborted');
  }

  /**
   * Mark a supervised execution as completed.
   */
  complete(supervisionId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_supervised_executions
      SET status = 'completed', updated_at = ?, completed_at = ?
      WHERE supervision_id = ?
    `).run(now, now, supervisionId);

    this.log.info({ supervision_id: supervisionId }, 'Execution completed');
  }

  /**
   * List active supervised executions.
   */
  getActive(): SupervisedExecution[] {
    return this.db.prepare(`
      SELECT * FROM cortex_supervised_executions
      WHERE status IN ('active', 'paused', 'escalated')
      ORDER BY created_at DESC
    `).all() as SupervisedExecution[];
  }

  /**
   * List escalation records with optional filtering.
   */
  getEscalations(opts?: { unresolved?: boolean; supervision_id?: string; limit?: number }): EscalationRecord[] {
    let sql = 'SELECT * FROM cortex_escalations WHERE 1=1';
    const params: unknown[] = [];

    if (opts?.unresolved) {
      sql += ' AND resolved_at IS NULL';
    }
    if (opts?.supervision_id) {
      sql += ' AND supervision_id = ?';
      params.push(opts.supervision_id);
    }
    sql += ' ORDER BY created_at DESC';
    if (opts?.limit) {
      sql += ' LIMIT ?';
      params.push(opts.limit);
    }

    return this.db.prepare(sql).all(...params) as EscalationRecord[];
  }

  // ── Internal ──

  private get(supervisionId: string): SupervisedExecution | null {
    return (this.db.prepare(
      'SELECT * FROM cortex_supervised_executions WHERE supervision_id = ?',
    ).get(supervisionId) as SupervisedExecution | undefined) ?? null;
  }
}
