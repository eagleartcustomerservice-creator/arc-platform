/**
 * Cortex Queue Manager — SQLite-backed workflow execution queue with priority.
 *
 * Provides durable, priority-ordered workflow execution:
 *   - Enqueue: persist workflow execution requests with priority + metadata
 *   - Dequeue: pull next eligible item (FIFO within priority tier)
 *   - Lifecycle: pending → running → completed | failed | dead_letter
 *   - Dead letter: failed items exceeding max attempts move to DLQ
 *   - Visibility timeout: running items auto-requeue after timeout
 *
 * Backed by `cortex_execution_queue` SQLite table.
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';

// ── Types ──

export type QueueItemStatus = 'pending' | 'running' | 'completed' | 'failed' | 'dead_letter';

export interface QueueItem {
  queue_id: string;
  workflow_id: string;
  priority: number;          // lower = higher priority (0 = highest)
  status: QueueItemStatus;
  attempt: number;
  max_attempts: number;
  subject_id: string;
  payload_json: string;
  result_json: string | null;
  error_message: string | null;
  enqueued_at: string;
  started_at: string | null;
  completed_at: string | null;
  visibility_timeout_at: string | null;
}

export interface EnqueueOptions {
  workflow_id: string;
  subject_id: string;
  payload: Record<string, unknown>;
  priority?: number;          // default: 5
  max_attempts?: number;      // default: 3
}

export interface QueueStats {
  pending: number;
  running: number;
  completed: number;
  failed: number;
  dead_letter: number;
  total: number;
}

export interface QueueConfig {
  /** Visibility timeout in seconds — running items auto-requeue after this. Default: 300 */
  visibilityTimeoutSec: number;
  /** Max items returned by dequeue. Default: 1 */
  dequeueBatchSize: number;
}

const DEFAULT_CONFIG: QueueConfig = {
  visibilityTimeoutSec: 300,
  dequeueBatchSize: 1,
};

// ── Queue Manager ──

export class QueueManager {
  private readonly cfg: QueueConfig;

  constructor(private readonly db: Database, cfg?: Partial<QueueConfig>) {
    this.cfg = { ...DEFAULT_CONFIG, ...cfg };
    this.ensureTable();
  }

  private ensureTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS cortex_execution_queue (
        queue_id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL,
        priority INTEGER NOT NULL DEFAULT 5,
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending','running','completed','failed','dead_letter')),
        attempt INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        subject_id TEXT NOT NULL,
        payload_json TEXT NOT NULL DEFAULT '{}',
        result_json TEXT,
        error_message TEXT,
        enqueued_at TEXT NOT NULL DEFAULT (datetime('now')),
        started_at TEXT,
        completed_at TEXT,
        visibility_timeout_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_jeq_status_priority
        ON cortex_execution_queue (status, priority, enqueued_at);
      CREATE INDEX IF NOT EXISTS idx_jeq_workflow
        ON cortex_execution_queue (workflow_id, status);
      CREATE INDEX IF NOT EXISTS idx_jeq_subject
        ON cortex_execution_queue (subject_id, enqueued_at);
    `);
  }

  /**
   * Enqueue a workflow execution request.
   */
  enqueue(opts: EnqueueOptions): QueueItem {
    const queueId = `jq_${randomUUID()}`;
    const priority = opts.priority ?? 5;
    const maxAttempts = opts.max_attempts ?? 3;
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO cortex_execution_queue
        (queue_id, workflow_id, priority, status, attempt, max_attempts,
         subject_id, payload_json, enqueued_at)
      VALUES (?, ?, ?, 'pending', 0, ?, ?, ?, ?)
    `).run(queueId, opts.workflow_id, priority, maxAttempts,
      opts.subject_id, JSON.stringify(opts.payload), now);

    return this.get(queueId)!;
  }

  /**
   * Dequeue the next eligible item(s) — transitions to 'running'.
   * Respects priority ordering (lower = first) and FIFO within priority.
   * Also recovers items past their visibility timeout.
   */
  dequeue(batchSize?: number): QueueItem[] {
    const limit = batchSize ?? this.cfg.dequeueBatchSize;
    const now = new Date().toISOString();

    // First, recover timed-out running items
    this.db.prepare(`
      UPDATE cortex_execution_queue
      SET status = 'pending', started_at = NULL, visibility_timeout_at = NULL
      WHERE status = 'running'
        AND visibility_timeout_at IS NOT NULL
        AND visibility_timeout_at < ?
    `).run(now);

    // Fetch pending items ordered by priority, then enqueued_at
    const rows = this.db.prepare(`
      SELECT queue_id FROM cortex_execution_queue
      WHERE status = 'pending'
      ORDER BY priority ASC, enqueued_at ASC
      LIMIT ?
    `).all(limit) as { queue_id: string }[];

    if (rows.length === 0) return [];

    const timeoutAt = new Date(Date.now() + this.cfg.visibilityTimeoutSec * 1000).toISOString();
    const items: QueueItem[] = [];

    for (const row of rows) {
      this.db.prepare(`
        UPDATE cortex_execution_queue
        SET status = 'running',
            attempt = attempt + 1,
            started_at = ?,
            visibility_timeout_at = ?
        WHERE queue_id = ? AND status = 'pending'
      `).run(now, timeoutAt, row.queue_id);

      const item = this.get(row.queue_id);
      if (item) items.push(item);
    }

    return items;
  }

  /**
   * Mark item as completed with result.
   */
  complete(queueId: string, result: Record<string, unknown>): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_execution_queue
      SET status = 'completed',
          result_json = ?,
          completed_at = ?,
          visibility_timeout_at = NULL
      WHERE queue_id = ?
    `).run(JSON.stringify(result), now, queueId);
  }

  /**
   * Mark item as failed. If max attempts exceeded, move to dead letter.
   */
  fail(queueId: string, errorMessage: string): void {
    const item = this.get(queueId);
    if (!item) return;

    const now = new Date().toISOString();

    if (item.attempt >= item.max_attempts) {
      // Dead letter
      this.db.prepare(`
        UPDATE cortex_execution_queue
        SET status = 'dead_letter',
            error_message = ?,
            completed_at = ?,
            visibility_timeout_at = NULL
        WHERE queue_id = ?
      `).run(errorMessage, now, queueId);
    } else {
      // Back to pending for retry
      this.db.prepare(`
        UPDATE cortex_execution_queue
        SET status = 'pending',
            error_message = ?,
            started_at = NULL,
            visibility_timeout_at = NULL
        WHERE queue_id = ?
      `).run(errorMessage, queueId);
    }
  }

  /**
   * Get a single queue item.
   */
  get(queueId: string): QueueItem | null {
    return (this.db.prepare(
      'SELECT * FROM cortex_execution_queue WHERE queue_id = ?',
    ).get(queueId) as QueueItem | undefined) ?? null;
  }

  /**
   * List items by status with pagination.
   */
  list(opts?: { status?: QueueItemStatus; workflow_id?: string; limit?: number; offset?: number }): QueueItem[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (opts?.status) {
      conditions.push('status = ?');
      params.push(opts.status);
    }
    if (opts?.workflow_id) {
      conditions.push('workflow_id = ?');
      params.push(opts.workflow_id);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(opts?.limit ?? 50, 200);
    const offset = opts?.offset ?? 0;

    return this.db.prepare(`
      SELECT * FROM cortex_execution_queue
      ${where}
      ORDER BY priority ASC, enqueued_at ASC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset) as QueueItem[];
  }

  /**
   * Get queue statistics.
   */
  stats(): QueueStats {
    const rows = this.db.prepare(`
      SELECT status, COUNT(*) as count
      FROM cortex_execution_queue
      GROUP BY status
    `).all() as { status: QueueItemStatus; count: number }[];

    const counts: Record<string, number> = {};
    for (const r of rows) counts[r.status] = r.count;

    return {
      pending: counts.pending ?? 0,
      running: counts.running ?? 0,
      completed: counts.completed ?? 0,
      failed: counts.failed ?? 0,
      dead_letter: counts.dead_letter ?? 0,
      total: Object.values(counts).reduce((a, b) => a + b, 0),
    };
  }

  /**
   * Purge completed/dead_letter items older than retention days.
   */
  purge(retentionDays: number = 30): number {
    const cutoff = new Date(Date.now() - retentionDays * 86400_000).toISOString();
    const result = this.db.prepare(`
      DELETE FROM cortex_execution_queue
      WHERE status IN ('completed', 'dead_letter')
        AND completed_at < ?
    `).run(cutoff);
    return result.changes;
  }

  /**
   * Requeue a dead-letter item (reset to pending with fresh attempts).
   */
  requeue(queueId: string): QueueItem | null {
    this.db.prepare(`
      UPDATE cortex_execution_queue
      SET status = 'pending',
          attempt = 0,
          error_message = NULL,
          started_at = NULL,
          completed_at = NULL,
          visibility_timeout_at = NULL
      WHERE queue_id = ? AND status = 'dead_letter'
    `).run(queueId);
    return this.get(queueId);
  }
}
