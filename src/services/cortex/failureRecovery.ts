/**
 * Cortex Failure Recovery — workflow resumption from last successful step.
 *
 * When a workflow fails mid-execution:
 *   1. Checkpoint: saves step results after each successful step
 *   2. Resume: restarts execution from the failed step with accumulated context
 *   3. Replay protection: idempotency checks prevent re-executing completed steps
 *
 * Backed by `cortex_workflow_checkpoints` SQLite table.
 * Works with the synchronous WorkflowRunner.
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { WorkflowSpec, WorkflowStep, CortexRequest, PolicyDecision } from './types.js';

// ── Types ──

export type CheckpointStatus = 'running' | 'completed' | 'failed' | 'resumed';

export interface WorkflowCheckpoint {
  checkpoint_id: string;
  workflow_id: string;
  trace_id: string;
  status: CheckpointStatus;
  completed_steps: number;
  total_steps: number;
  /** Accumulated context JSON from completed steps */
  context_json: string;
  /** Step results JSON array */
  step_results_json: string;
  /** Error info if failed */
  error_step_id: string | null;
  error_message: string | null;
  /** Request + decision for resumption */
  request_json: string;
  decision_json: string;
  created_at: string;
  updated_at: string;
}

export interface StepCheckpointResult {
  step_id: string;
  tool_id: string;
  status: 'success' | 'failed' | 'skipped';
  output: Record<string, unknown> | null;
  duration_ms: number;
}

export interface ResumableWorkflow {
  checkpoint_id: string;
  workflow_id: string;
  trace_id: string;
  completed_steps: number;
  total_steps: number;
  error_step_id: string | null;
  error_message: string | null;
  remaining_steps: WorkflowStep[];
  accumulated_context: Record<string, unknown>;
}

// ── Recovery Manager ──

export class FailureRecoveryManager {
  constructor(private readonly db: Database) {
    this.ensureTable();
  }

  private ensureTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS cortex_workflow_checkpoints (
        checkpoint_id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL,
        trace_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'running'
          CHECK (status IN ('running','completed','failed','resumed')),
        completed_steps INTEGER NOT NULL DEFAULT 0,
        total_steps INTEGER NOT NULL,
        context_json TEXT NOT NULL DEFAULT '{}',
        step_results_json TEXT NOT NULL DEFAULT '[]',
        error_step_id TEXT,
        error_message TEXT,
        request_json TEXT NOT NULL,
        decision_json TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_jwc_trace
        ON cortex_workflow_checkpoints (trace_id);
      CREATE INDEX IF NOT EXISTS idx_jwc_workflow_status
        ON cortex_workflow_checkpoints (workflow_id, status);
    `);
  }

  /**
   * Create a checkpoint at the start of workflow execution.
   */
  createCheckpoint(
    workflowSpec: WorkflowSpec,
    req: CortexRequest,
    decision: PolicyDecision,
  ): string {
    const checkpointId = `ckpt_${randomUUID()}`;
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO cortex_workflow_checkpoints
        (checkpoint_id, workflow_id, trace_id, status, completed_steps,
         total_steps, context_json, step_results_json, request_json, decision_json,
         created_at, updated_at)
      VALUES (?, ?, ?, 'running', 0, ?, '{}', '[]', ?, ?, ?, ?)
    `).run(
      checkpointId,
      workflowSpec.workflow_id,
      req.trace_id,
      workflowSpec.steps.length,
      JSON.stringify(req),
      JSON.stringify(decision),
      now,
      now,
    );

    return checkpointId;
  }

  /**
   * Record a successful step completion.
   */
  recordStepSuccess(
    checkpointId: string,
    stepResult: StepCheckpointResult,
    accumulatedContext: Record<string, unknown>,
  ): void {
    const checkpoint = this.getCheckpoint(checkpointId);
    if (!checkpoint) return;

    const results: StepCheckpointResult[] = JSON.parse(checkpoint.step_results_json);
    results.push(stepResult);
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE cortex_workflow_checkpoints
      SET completed_steps = completed_steps + 1,
          context_json = ?,
          step_results_json = ?,
          updated_at = ?
      WHERE checkpoint_id = ?
    `).run(
      JSON.stringify(accumulatedContext),
      JSON.stringify(results),
      now,
      checkpointId,
    );
  }

  /**
   * Record a step failure.
   */
  recordStepFailure(
    checkpointId: string,
    stepId: string,
    errorMessage: string,
  ): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_workflow_checkpoints
      SET status = 'failed',
          error_step_id = ?,
          error_message = ?,
          updated_at = ?
      WHERE checkpoint_id = ?
    `).run(stepId, errorMessage, now, checkpointId);
  }

  /**
   * Mark checkpoint as completed.
   */
  markCompleted(checkpointId: string, finalContext: Record<string, unknown>): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_workflow_checkpoints
      SET status = 'completed',
          context_json = ?,
          updated_at = ?
      WHERE checkpoint_id = ?
    `).run(JSON.stringify(finalContext), now, checkpointId);
  }

  /**
   * Get a checkpoint by ID.
   */
  getCheckpoint(checkpointId: string): WorkflowCheckpoint | null {
    return (this.db.prepare(
      'SELECT * FROM cortex_workflow_checkpoints WHERE checkpoint_id = ?',
    ).get(checkpointId) as WorkflowCheckpoint | undefined) ?? null;
  }

  /**
   * Build a resumable workflow from a failed checkpoint.
   * Returns the remaining steps and accumulated context.
   */
  getResumable(checkpointId: string, workflowSpec: WorkflowSpec): ResumableWorkflow | null {
    const checkpoint = this.getCheckpoint(checkpointId);
    if (!checkpoint) return null;
    if (checkpoint.status !== 'failed') return null;

    const accumulatedContext = JSON.parse(checkpoint.context_json);
    const remainingSteps = workflowSpec.steps.slice(checkpoint.completed_steps);

    return {
      checkpoint_id: checkpointId,
      workflow_id: checkpoint.workflow_id,
      trace_id: checkpoint.trace_id,
      completed_steps: checkpoint.completed_steps,
      total_steps: checkpoint.total_steps,
      error_step_id: checkpoint.error_step_id,
      error_message: checkpoint.error_message,
      remaining_steps: remainingSteps,
      accumulated_context: accumulatedContext,
    };
  }

  /**
   * Mark a checkpoint as resumed (creates link to new checkpoint).
   */
  markResumed(checkpointId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_workflow_checkpoints
      SET status = 'resumed',
          updated_at = ?
      WHERE checkpoint_id = ? AND status = 'failed'
    `).run(now, checkpointId);
  }

  /**
   * List failed checkpoints eligible for resumption.
   */
  listFailed(opts?: { workflow_id?: string; limit?: number }): WorkflowCheckpoint[] {
    const conditions = ["status = 'failed'"];
    const params: unknown[] = [];

    if (opts?.workflow_id) {
      conditions.push('workflow_id = ?');
      params.push(opts.workflow_id);
    }

    const limit = Math.min(opts?.limit ?? 50, 200);

    return this.db.prepare(`
      SELECT * FROM cortex_workflow_checkpoints
      WHERE ${conditions.join(' AND ')}
      ORDER BY updated_at DESC
      LIMIT ?
    `).all(...params, limit) as WorkflowCheckpoint[];
  }

  /**
   * List all checkpoints for a trace.
   */
  listByTrace(traceId: string): WorkflowCheckpoint[] {
    return this.db.prepare(
      'SELECT * FROM cortex_workflow_checkpoints WHERE trace_id = ? ORDER BY created_at ASC',
    ).all(traceId) as WorkflowCheckpoint[];
  }

  /**
   * Purge old completed/resumed checkpoints.
   */
  purge(retentionDays: number = 30): number {
    const cutoff = new Date(Date.now() - retentionDays * 86400_000).toISOString();
    const result = this.db.prepare(`
      DELETE FROM cortex_workflow_checkpoints
      WHERE status IN ('completed', 'resumed')
        AND updated_at < ?
    `).run(cutoff);
    return result.changes;
  }
}
