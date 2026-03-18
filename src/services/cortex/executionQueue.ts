/**
 * Cortex Execution Queue — workflow-aware execution queue with priority tiers.
 *
 * Sits above QueueManager, adding:
 *   - Priority tier mapping: workflow type → priority level
 *   - Trace ID tracking: every queued job has a Cortex trace
 *   - Full PolicyTuple preservation: jobs carry their auth context
 *   - Retry scheduling: failed jobs get delay-based requeueing
 *
 * Priority tiers:
 *   HIGH (1)   — certificate issuance, license delivery
 *   MEDIUM (5) — asset ingest, metadata normalization
 *   LOW (10)   — derivative generation, preview rendering
 *
 * Process chain:
 *   Submit Request → Assign Priority → Queue Job → Worker Claims → Execute → Store Result
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { PolicyTuple } from './types.js';

// ── Types ──

export type PriorityTier = 'high' | 'medium' | 'low';

export type ExecutionJobStatus = 'pending' | 'running' | 'completed' | 'failed' | 'retrying' | 'dead_letter' | 'timed_out';

export interface ExecutionJob {
  job_id: string;
  trace_id: string;
  workflow_id: string;
  priority: number;
  priority_tier: PriorityTier;
  status: ExecutionJobStatus;
  attempts: number;
  max_attempts: number;
  subject_id: string;
  tuple_json: string;
  payload_json: string;
  result_json: string | null;
  error_message: string | null;
  retry_after: string | null;
  timeout_at: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface SubmitJobOptions {
  workflow_id: string;
  tuple: PolicyTuple;
  payload?: Record<string, unknown>;
  priority_tier?: PriorityTier;
  max_attempts?: number;
  timeout_ms?: number;
}

export interface ExecutionQueueStats {
  pending: number;
  running: number;
  completed: number;
  failed: number;
  retrying: number;
  dead_letter: number;
  timed_out: number;
  total: number;
  by_tier: { high: number; medium: number; low: number };
}

// ── Priority tier mapping ──

const TIER_PRIORITY: Record<PriorityTier, number> = {
  high: 1,
  medium: 5,
  low: 10,
};

/**
 * Workflow ID prefix → priority tier.
 * Falls back to 'medium' for unmapped workflows.
 */
const WORKFLOW_PRIORITY_MAP: Record<string, PriorityTier> = {
  // HIGH — time-sensitive, compliance-critical
  'wf.certificate': 'high',
  'wf.certification': 'high',
  'wf.license.delivery': 'high',
  'wf.license.grant': 'high',
  'wf.mint.provenance': 'high',

  // MEDIUM — standard operational workflows
  'wf.chroma.intake': 'medium',
  'wf.chroma_intake': 'medium',
  'wf.asset.ingest': 'medium',
  'wf.metadata': 'medium',
  'wf.cms': 'medium',
  'wf.print': 'medium',

  // LOW — resource-intensive, can wait
  'wf.derivative': 'low',
  'wf.preview': 'low',
  'wf.downsample': 'low',
  'wf.watermark': 'low',
  'wf.analytics': 'low',
};

/** Retry delay schedule: attempt → delay in ms */
const RETRY_DELAYS: number[] = [
  0,          // attempt 1: immediate
  30_000,     // attempt 2: 30 seconds
  300_000,    // attempt 3: 5 minutes
  1_800_000,  // attempt 4: 30 minutes
];

// ── Execution Queue ──

export class ExecutionQueue {
  constructor(private readonly db: Database) {
    this.ensureTable();
  }

  private ensureTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS cortex_execution_jobs (
        job_id TEXT PRIMARY KEY,
        trace_id TEXT NOT NULL,
        workflow_id TEXT NOT NULL,
        priority INTEGER NOT NULL DEFAULT 5,
        priority_tier TEXT NOT NULL DEFAULT 'medium'
          CHECK (priority_tier IN ('high','medium','low')),
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending','running','completed','failed','retrying','dead_letter','timed_out')),
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 4,
        subject_id TEXT NOT NULL,
        tuple_json TEXT NOT NULL,
        payload_json TEXT NOT NULL DEFAULT '{}',
        result_json TEXT,
        error_message TEXT,
        retry_after TEXT,
        timeout_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        started_at TEXT,
        completed_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_jej_status_priority
        ON cortex_execution_jobs (status, priority, created_at);
      CREATE INDEX IF NOT EXISTS idx_jej_trace
        ON cortex_execution_jobs (trace_id);
      CREATE INDEX IF NOT EXISTS idx_jej_workflow_status
        ON cortex_execution_jobs (workflow_id, status);
      CREATE INDEX IF NOT EXISTS idx_jej_subject
        ON cortex_execution_jobs (subject_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_jej_retry_after
        ON cortex_execution_jobs (status, retry_after);
    `);
  }

  /**
   * Resolve priority tier for a workflow ID.
   * Matches longest prefix first.
   */
  resolveTier(workflowId: string): PriorityTier {
    let bestMatch = '';
    let bestTier: PriorityTier = 'medium';

    for (const [prefix, tier] of Object.entries(WORKFLOW_PRIORITY_MAP)) {
      if (workflowId.startsWith(prefix) && prefix.length > bestMatch.length) {
        bestMatch = prefix;
        bestTier = tier;
      }
    }

    return bestTier;
  }

  /**
   * Submit a workflow execution job.
   */
  submit(opts: SubmitJobOptions): ExecutionJob {
    const jobId = `jxq_${randomUUID()}`;
    const traceId = `trc_${randomUUID()}`;
    const tier = opts.priority_tier ?? this.resolveTier(opts.workflow_id);
    const priority = TIER_PRIORITY[tier];
    const maxAttempts = opts.max_attempts ?? 4;
    const now = new Date().toISOString();

    let timeoutAt: string | null = null;
    if (opts.timeout_ms) {
      timeoutAt = new Date(Date.now() + opts.timeout_ms).toISOString();
    }

    this.db.prepare(`
      INSERT INTO cortex_execution_jobs
        (job_id, trace_id, workflow_id, priority, priority_tier, status,
         attempts, max_attempts, subject_id, tuple_json, payload_json,
         timeout_at, created_at)
      VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?, ?, ?, ?)
    `).run(
      jobId, traceId, opts.workflow_id, priority, tier,
      maxAttempts, opts.tuple.subject.principal_id,
      JSON.stringify(opts.tuple), JSON.stringify(opts.payload ?? {}),
      timeoutAt, now,
    );

    return this.get(jobId)!;
  }

  /**
   * Claim the next eligible job for execution.
   * Skips jobs with retry_after in the future.
   * Returns null if no eligible jobs.
   */
  claim(): ExecutionJob | null {
    const now = new Date().toISOString();

    // Promote retrying → pending if retry_after has elapsed
    this.db.prepare(`
      UPDATE cortex_execution_jobs
      SET status = 'pending'
      WHERE status = 'retrying'
        AND retry_after IS NOT NULL
        AND retry_after <= ?
    `).run(now);

    // Find next pending job ordered by priority, then created_at
    const row = this.db.prepare(`
      SELECT job_id FROM cortex_execution_jobs
      WHERE status = 'pending'
      ORDER BY priority ASC, created_at ASC
      LIMIT 1
    `).get() as { job_id: string } | undefined;

    if (!row) return null;

    // Claim it: pending → running
    this.db.prepare(`
      UPDATE cortex_execution_jobs
      SET status = 'running',
          attempts = attempts + 1,
          started_at = ?
      WHERE job_id = ? AND status = 'pending'
    `).run(now, row.job_id);

    return this.get(row.job_id);
  }

  /**
   * Mark job as completed with result.
   */
  complete(jobId: string, result: Record<string, unknown>): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_execution_jobs
      SET status = 'completed',
          result_json = ?,
          completed_at = ?
      WHERE job_id = ?
    `).run(JSON.stringify(result), now, jobId);
  }

  /**
   * Mark job as failed. Schedules retry or moves to dead letter.
   */
  fail(jobId: string, errorMessage: string): void {
    const job = this.get(jobId);
    if (!job) return;

    const now = new Date().toISOString();

    if (job.attempts >= job.max_attempts) {
      // Exhausted retries → dead letter
      this.db.prepare(`
        UPDATE cortex_execution_jobs
        SET status = 'dead_letter',
            error_message = ?,
            completed_at = ?
        WHERE job_id = ?
      `).run(errorMessage, now, jobId);
    } else {
      // Schedule retry with backoff
      const delayMs = RETRY_DELAYS[job.attempts] ?? RETRY_DELAYS[RETRY_DELAYS.length - 1];
      const retryAfter = new Date(Date.now() + delayMs).toISOString();

      this.db.prepare(`
        UPDATE cortex_execution_jobs
        SET status = 'retrying',
            error_message = ?,
            retry_after = ?,
            started_at = NULL
        WHERE job_id = ?
      `).run(errorMessage, retryAfter, jobId);
    }
  }

  /**
   * Mark job as timed out.
   */
  timeout(jobId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_execution_jobs
      SET status = 'timed_out',
          error_message = 'CORTEX_WORKFLOW_TIMEOUT',
          completed_at = ?
      WHERE job_id = ?
    `).run(now, jobId);
  }

  /**
   * Get job by ID.
   */
  get(jobId: string): ExecutionJob | null {
    return (this.db.prepare(
      'SELECT * FROM cortex_execution_jobs WHERE job_id = ?',
    ).get(jobId) as ExecutionJob | undefined) ?? null;
  }

  /**
   * Get job by trace ID.
   */
  getByTrace(traceId: string): ExecutionJob | null {
    return (this.db.prepare(
      'SELECT * FROM cortex_execution_jobs WHERE trace_id = ? ORDER BY created_at DESC LIMIT 1',
    ).get(traceId) as ExecutionJob | undefined) ?? null;
  }

  /**
   * List jobs with filtering.
   */
  list(opts?: {
    status?: ExecutionJobStatus;
    workflow_id?: string;
    priority_tier?: PriorityTier;
    limit?: number;
    offset?: number;
  }): ExecutionJob[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (opts?.status) { conditions.push('status = ?'); params.push(opts.status); }
    if (opts?.workflow_id) { conditions.push('workflow_id = ?'); params.push(opts.workflow_id); }
    if (opts?.priority_tier) { conditions.push('priority_tier = ?'); params.push(opts.priority_tier); }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(opts?.limit ?? 50, 200);
    const offset = opts?.offset ?? 0;

    return this.db.prepare(`
      SELECT * FROM cortex_execution_jobs
      ${where}
      ORDER BY priority ASC, created_at ASC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset) as ExecutionJob[];
  }

  /**
   * Check for timed-out running jobs.
   */
  reapTimedOut(): number {
    const now = new Date().toISOString();
    const result = this.db.prepare(`
      UPDATE cortex_execution_jobs
      SET status = 'timed_out',
          error_message = 'CORTEX_WORKFLOW_TIMEOUT',
          completed_at = ?
      WHERE status = 'running'
        AND timeout_at IS NOT NULL
        AND timeout_at < ?
    `).run(now, now);
    return result.changes;
  }

  /**
   * Get queue statistics.
   */
  stats(): ExecutionQueueStats {
    const statusRows = this.db.prepare(`
      SELECT status, COUNT(*) as count
      FROM cortex_execution_jobs
      GROUP BY status
    `).all() as { status: string; count: number }[];

    const tierRows = this.db.prepare(`
      SELECT priority_tier, COUNT(*) as count
      FROM cortex_execution_jobs
      WHERE status IN ('pending', 'running', 'retrying')
      GROUP BY priority_tier
    `).all() as { priority_tier: string; count: number }[];

    const counts: Record<string, number> = {};
    for (const r of statusRows) counts[r.status] = r.count;

    const tierCounts: Record<string, number> = {};
    for (const r of tierRows) tierCounts[r.priority_tier] = r.count;

    return {
      pending: counts.pending ?? 0,
      running: counts.running ?? 0,
      completed: counts.completed ?? 0,
      failed: counts.failed ?? 0,
      retrying: counts.retrying ?? 0,
      dead_letter: counts.dead_letter ?? 0,
      timed_out: counts.timed_out ?? 0,
      total: Object.values(counts).reduce((a, b) => a + b, 0),
      by_tier: {
        high: tierCounts.high ?? 0,
        medium: tierCounts.medium ?? 0,
        low: tierCounts.low ?? 0,
      },
    };
  }

  /**
   * Requeue a dead-letter or timed-out job.
   */
  requeue(jobId: string): ExecutionJob | null {
    this.db.prepare(`
      UPDATE cortex_execution_jobs
      SET status = 'pending',
          attempts = 0,
          error_message = NULL,
          retry_after = NULL,
          started_at = NULL,
          completed_at = NULL
      WHERE job_id = ? AND status IN ('dead_letter', 'timed_out')
    `).run(jobId);
    return this.get(jobId);
  }

  /**
   * Purge completed/dead_letter/timed_out jobs older than retention days.
   */
  purge(retentionDays: number = 30): number {
    const cutoff = new Date(Date.now() - retentionDays * 86400_000).toISOString();
    const result = this.db.prepare(`
      DELETE FROM cortex_execution_jobs
      WHERE status IN ('completed', 'dead_letter', 'timed_out')
        AND completed_at < ?
    `).run(cutoff);
    return result.changes;
  }
}
