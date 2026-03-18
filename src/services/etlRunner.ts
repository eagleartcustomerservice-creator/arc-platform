/**
 * ETL Runner — Canonical Job Control Plane
 *
 * Governs all ETL pipelines across Chroma / ARC / Eagle with:
 *   • Idempotency  — unique idempotency_key prevents double-runs
 *   • Retry        — three named policies with exponential backoff + jitter
 *   • Failure taxonomy — typed error codes, retry-eligible vs deadletter
 *   • Deadletter   — after max attempts; manual replay via force_replay
 *   • Observability — every run tracked in job_runs table
 *
 * Usage:
 *   const runner = new EtlRunner(db, log);
 *   const result = await runner.run({
 *     jobName: 'etl.arc.passport.issue.v1',
 *     entityType: 'master_asset',
 *     entityId: masterAssetId,
 *     idempotencyKey: `etl.arc.passport.issue.v1|master_asset:${masterAssetId}|${evidencePacketHash}|v1`,
 *     retryPolicy: 'default',
 *     handler: async () => {
 *       // ... do work, throw EtlError on failure
 *       return { passport_id: 'psp_...' };
 *     },
 *   });
 */

import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';

// ─── Failure Taxonomy ─────────────────────────────────────────────────────────

/** Standardised ETL error codes across all pipelines. */
export type EtlErrorCode =
  | 'E_INPUT_INVALID'      // schema fail, missing required fields
  | 'E_DEP_NOT_READY'      // required upstream records not present yet
  | 'E_CONFLICT'           // state machine conflict, stale version
  | 'E_IO_TRANSIENT'       // network / storage transient
  | 'E_DB_TRANSIENT'       // db locked, deadlock
  | 'E_RATE_LIMIT'         // external rate limiting
  | 'E_TIMEOUT'            // job timed out
  | 'E_BUG'                // unexpected exception
  | 'E_POLICY_VIOLATION'   // rights or compliance fail
  | 'E_CORRUPT_ARTIFACT';  // file unreadable, hash mismatch

/** Whether an error code is retry-eligible (vs immediate deadletter). */
const RETRY_ELIGIBLE = new Set<EtlErrorCode>([
  'E_IO_TRANSIENT',
  'E_DB_TRANSIENT',
  'E_RATE_LIMIT',
  'E_DEP_NOT_READY',
  'E_TIMEOUT',
]);

/** Bug errors: retry once then deadletter. */
const BUG_CODES = new Set<EtlErrorCode>(['E_BUG']);

/** Immediate deadletter — no retry. */
const DEADLETTER_IMMEDIATELY = new Set<EtlErrorCode>([
  'E_INPUT_INVALID',
  'E_POLICY_VIOLATION',
  'E_CORRUPT_ARTIFACT',
  'E_CONFLICT',
]);

export class EtlError extends Error {
  constructor(
    public readonly code: EtlErrorCode,
    message: string,
    public readonly retryAfterMs?: number, // for E_RATE_LIMIT
  ) {
    super(message);
    this.name = 'EtlError';
  }
}

// ─── Retry Policies ───────────────────────────────────────────────────────────

export type RetryPolicyName = 'default' | 'dependency_wait' | 'external_provider';

interface RetryPolicy {
  maxAttempts: number;
  backoffMs: number[]; // indexed by attempt number (0-based)
}

/**
 * Three canonical retry policies from the upgrade spec.
 * Backoff values are base values; actual delay adds ±20% jitter.
 */
const RETRY_POLICIES: Record<RetryPolicyName, RetryPolicy> = {
  /** Most jobs: 6 attempts, exponential from 1m → 12h. */
  default: {
    maxAttempts: 6,
    backoffMs: [
      60_000,        // 1m
      300_000,       // 5m
      900_000,       // 15m
      3_600_000,     // 1h
      14_400_000,    // 4h
      43_200_000,    // 12h
    ],
  },

  /** Upstream dependency not ready yet: 10 attempts, longer spacing. */
  dependency_wait: {
    maxAttempts: 10,
    backoffMs: [
      60_000,        // 1m
      120_000,       // 2m
      300_000,       // 5m
      600_000,       // 10m
      1_800_000,     // 30m
      3_600_000,     // 1h
      7_200_000,     // 2h
      14_400_000,    // 4h
      28_800_000,    // 8h
      43_200_000,    // 12h
    ],
  },

  /** External providers (Stripe/shipping/chain): 8 attempts, shorter early spacing. */
  external_provider: {
    maxAttempts: 8,
    backoffMs: [
      30_000,        // 30s
      120_000,       // 2m
      300_000,       // 5m
      900_000,       // 15m
      1_800_000,     // 30m
      3_600_000,     // 1h
      10_800_000,    // 3h
      21_600_000,    // 6h
    ],
  },
};

function withJitter(ms: number): number {
  const factor = 0.8 + Math.random() * 0.4; // ±20%
  return Math.round(ms * factor);
}

function nextRetryAt(policy: RetryPolicy, attemptNumber: number): string | null {
  const idx = Math.min(attemptNumber, policy.backoffMs.length - 1);
  const delayMs = withJitter(policy.backoffMs[idx]);
  return new Date(Date.now() + delayMs).toISOString();
}

// ─── Run Options + Result ─────────────────────────────────────────────────────

export interface EtlRunOptions<T = unknown> {
  jobName: string;
  entityType: string;
  entityId: string;
  idempotencyKey: string;
  retryPolicy?: RetryPolicyName;
  correlationId?: string;
  causationId?: string;
  timeoutMs?: number;
  handler: () => Promise<T>;
}

export type EtlRunStatus =
  | 'succeeded'
  | 'failed'
  | 'deadletter'
  | 'duplicate';  // idempotency hit — already succeeded

export interface EtlRunResult<T = unknown> {
  status: EtlRunStatus;
  runId: string;
  result?: T;
  errorCode?: EtlErrorCode;
  errorMessage?: string;
  attempts: number;
}

// ─── EtlRunner ────────────────────────────────────────────────────────────────

export class EtlRunner {
  constructor(
    private readonly db: Database,
    private readonly log: FastifyBaseLogger,
  ) {}

  /**
   * Run a single ETL job handler under the governance of the control plane.
   *
   * Guarantees:
   *   • Idempotent: if idempotencyKey already succeeded, returns 'duplicate' immediately.
   *   • Retry-aware: on transient failure, sets next_retry_at for the poller.
   *   • Deadletter: after max attempts or non-retryable error, marks deadletter.
   *   • Observability: all state transitions written to job_runs.
   *
   * NOTE: This method runs the handler SYNCHRONOUSLY within the call —
   * it is not a background queue. Use the job poller (or a scheduler)
   * to invoke run() for queued/retry jobs.
   */
  async run<T = unknown>(opts: EtlRunOptions<T>): Promise<EtlRunResult<T>> {
    const policy = RETRY_POLICIES[opts.retryPolicy ?? 'default'];
    const now = new Date().toISOString();

    // ── Idempotency check ──────────────────────────────────────────────────
    const existing = this.db
      .prepare(`SELECT run_id, status, attempts, result_summary FROM job_runs WHERE idempotency_key = ?`)
      .get(opts.idempotencyKey) as any;

    if (existing) {
      if (existing.status === 'succeeded') {
        this.log.debug({ job: opts.jobName, runId: existing.run_id }, 'ETL job duplicate — already succeeded');
        return {
          status: 'duplicate',
          runId: existing.run_id,
          result: existing.result_summary ? JSON.parse(existing.result_summary) : undefined,
          attempts: existing.attempts,
        };
      }

      if (existing.status === 'deadletter' && !existing.force_replay) {
        return {
          status: 'deadletter',
          runId: existing.run_id,
          attempts: existing.attempts,
        };
      }

      if (existing.status === 'running') {
        // Stale running record (crash recovery) — allow re-entry
        this.log.warn({ job: opts.jobName, runId: existing.run_id }, 'ETL job stale running record — re-entering');
      }
    }

    // ── Upsert job_runs record ─────────────────────────────────────────────
    let runId: string;
    if (existing) {
      runId = existing.run_id;
      this.db.prepare(`
        UPDATE job_runs
        SET status = 'running', started_at = ?, updated_at = ?, force_replay = 0
        WHERE run_id = ?
      `).run(now, now, runId);
    } else {
      const row = this.db.prepare(`
        INSERT INTO job_runs
          (job_name, entity_type, entity_id, idempotency_key,
           status, max_attempts, scheduled_at, started_at,
           correlation_id, causation_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?)
        RETURNING run_id
      `).get(
        opts.jobName, opts.entityType, opts.entityId, opts.idempotencyKey,
        policy.maxAttempts, now, now,
        opts.correlationId ?? null, opts.causationId ?? null,
        now, now,
      ) as any;
      runId = row.run_id;
    }

    this.log.info({ job: opts.jobName, runId, entity: `${opts.entityType}:${opts.entityId}` }, 'ETL job started');

    // ── Execute handler with optional timeout ──────────────────────────────
    let handlerResult: T | undefined;
    let errorCode: EtlErrorCode | undefined;
    let errorMessage: string | undefined;

    try {
      if (opts.timeoutMs) {
        handlerResult = await Promise.race([
          opts.handler(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new EtlError('E_TIMEOUT', `Job timed out after ${opts.timeoutMs}ms`)), opts.timeoutMs),
          ),
        ]);
      } else {
        handlerResult = await opts.handler();
      }
    } catch (err: any) {
      if (err instanceof EtlError) {
        errorCode = err.code;
        errorMessage = err.message.slice(0, 1000);
      } else {
        errorCode = 'E_BUG';
        errorMessage = (err?.message ?? String(err)).slice(0, 1000);
      }
    }

    const finishedAt = new Date().toISOString();

    // ── Success path ───────────────────────────────────────────────────────
    if (!errorCode) {
      this.db.prepare(`
        UPDATE job_runs
        SET status = 'succeeded', finished_at = ?, result_summary = ?,
            updated_at = ?, last_error_code = NULL, last_error_message = NULL
        WHERE run_id = ?
      `).run(finishedAt, handlerResult !== undefined ? JSON.stringify(handlerResult) : null, finishedAt, runId);

      this.log.info({ job: opts.jobName, runId }, 'ETL job succeeded');
      return { status: 'succeeded', runId, result: handlerResult, attempts: (existing?.attempts ?? 0) + 1 };
    }

    // ── Failure path ───────────────────────────────────────────────────────
    const currentAttempts = ((existing?.attempts ?? 0) + 1);
    const bugMaxAttempts = 1;

    const shouldDeadletter =
      DEADLETTER_IMMEDIATELY.has(errorCode) ||
      (BUG_CODES.has(errorCode) && currentAttempts > bugMaxAttempts) ||
      (!RETRY_ELIGIBLE.has(errorCode) && !BUG_CODES.has(errorCode)) ||
      currentAttempts >= policy.maxAttempts;

    if (shouldDeadletter) {
      const deadletterReason = `${errorCode}: ${errorMessage}`;
      this.db.prepare(`
        UPDATE job_runs
        SET status = 'deadletter', attempts = ?, finished_at = ?,
            last_error_code = ?, last_error_message = ?,
            deadletter_reason = ?, updated_at = ?
        WHERE run_id = ?
      `).run(currentAttempts, finishedAt, errorCode, errorMessage, deadletterReason, finishedAt, runId);

      this.log.error({ job: opts.jobName, runId, errorCode, currentAttempts }, 'ETL job deadlettered');
      return { status: 'deadletter', runId, errorCode, errorMessage, attempts: currentAttempts };
    }

    // Retryable failure
    const retryAt = nextRetryAt(policy, currentAttempts);
    this.db.prepare(`
      UPDATE job_runs
      SET status = 'failed', attempts = ?, finished_at = ?,
          last_error_code = ?, last_error_message = ?,
          next_retry_at = ?, updated_at = ?
      WHERE run_id = ?
    `).run(currentAttempts, finishedAt, errorCode, errorMessage, retryAt, finishedAt, runId);

    this.log.warn({ job: opts.jobName, runId, errorCode, currentAttempts, retryAt }, 'ETL job failed — scheduled for retry');
    return { status: 'failed', runId, errorCode, errorMessage, attempts: currentAttempts };
  }

  // ─── Asset Readiness (fan-in gate) ──────────────────────────────────────

  /** Upsert an asset_readiness row and set a specific readiness flag. */
  setReadinessFlag(
    masterAssetId: string,
    flag: 'has_master_hash' | 'has_fingerprint' | 'has_calibration' | 'has_qc',
  ): void {
    const timestampCol: Record<string, string> = {
      has_master_hash: 'master_hash_at',
      has_fingerprint: 'fingerprint_at',
      has_calibration: 'calibration_at',
      has_qc:          'qc_at',
    };
    const tsCol = timestampCol[flag];
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO asset_readiness (master_asset_id, ${flag}, ${tsCol}, created_at, updated_at)
      VALUES (?, 1, ?, ?, ?)
      ON CONFLICT(master_asset_id) DO UPDATE
        SET ${flag} = 1, ${tsCol} = excluded.${tsCol}, updated_at = excluded.updated_at
    `).run(masterAssetId, now, now, now);
  }

  /** Check whether all four upstream flags are set (evidence packet ready to build). */
  isEvidenceReady(masterAssetId: string): boolean {
    const row = this.db.prepare(`
      SELECT has_master_hash, has_fingerprint, has_calibration, has_qc
      FROM asset_readiness WHERE master_asset_id = ?
    `).get(masterAssetId) as any;
    return !!(row?.has_master_hash && row?.has_fingerprint && row?.has_calibration && row?.has_qc);
  }

  /** Mark evidence packet as built. */
  markEvidenceReady(masterAssetId: string, evidencePacketId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE asset_readiness
      SET evidence_ready_at = ?, evidence_packet_id = ?, updated_at = ?
      WHERE master_asset_id = ?
    `).run(now, evidencePacketId, now, masterAssetId);
  }

  /** Mark passport as issued. */
  markPassportIssued(masterAssetId: string, passportId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE asset_readiness
      SET passport_issued_at = ?, passport_id = ?, updated_at = ?
      WHERE master_asset_id = ?
    `).run(now, passportId, now, masterAssetId);
  }

  // ─── Monitoring helpers ───────────────────────────────────────────────────

  /** List jobs by status, optionally filtered by job_name prefix. */
  listJobs(opts: { status?: string; jobNamePrefix?: string; limit?: number }): any[] {
    const conditions: string[] = [];
    const params: any[] = [];

    if (opts.status) { conditions.push('status = ?'); params.push(opts.status); }
    if (opts.jobNamePrefix) { conditions.push("job_name LIKE ?"); params.push(opts.jobNamePrefix + '%'); }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = opts.limit ?? 50;

    return this.db.prepare(`
      SELECT run_id, job_name, entity_type, entity_id, status, attempts,
             last_error_code, scheduled_at, finished_at, next_retry_at, deadletter_reason
      FROM job_runs ${where}
      ORDER BY created_at DESC LIMIT ?
    `).all(...params, limit) as any[];
  }

  /** Return aggregate stats per status. */
  getStats(): Record<string, number> {
    const rows = this.db.prepare(`
      SELECT status, COUNT(*) as count FROM job_runs GROUP BY status
    `).all() as any[];
    const stats: Record<string, number> = {};
    for (const row of rows) { stats[row.status] = row.count; }
    return stats;
  }

  /** Mark a deadletter job for replay (sets force_replay=1, status='queued'). */
  markForReplay(runId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE job_runs
      SET force_replay = 1, status = 'queued', next_retry_at = ?, updated_at = ?
      WHERE run_id = ? AND status = 'deadletter'
    `).run(now, now, runId);
  }
}
