/**
 * Cortex Worker Engine — polls execution queue and runs governed workflows.
 *
 * The Worker Engine is the runtime brain of Cortex. It turns queued
 * job requests into fully governed workflow executions:
 *
 *   poll queue
 *        ↓
 *   claim job
 *        ↓
 *   circuit breaker check
 *        ↓
 *   concurrency guard
 *        ↓
 *   timeout guard
 *        ↓
 *   policy decision
 *        ↓
 *   run workflowRunner
 *        ↓
 *   verification engine
 *        ↓
 *   evidence capture
 *        ↓
 *   delivery guard
 *        ↓
 *   ledger anchor
 *        ↓
 *   store results
 *        ↓
 *   mark job complete
 *
 * Failure handling:
 *   - Retryable errors → requeue with backoff
 *   - Non-retryable errors → dead letter
 *   - Timeouts → abort + mark timed_out
 *   - Circuit open → skip job, requeue
 *   - Concurrency limit → skip job, requeue
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { CortexRequest, PolicyTuple } from './types.js';
import type { ExecutionQueue, ExecutionJob } from './executionQueue.js';
import type { CircuitBreakerRegistry } from './circuitBreaker.js';
import type { ConcurrencyLimiter } from './concurrencyLimiter.js';
import type { WorkflowTimeoutManager, TimeoutGuard } from './workflowTimeout.js';
import type { FailureRecoveryManager } from './failureRecovery.js';
import type { WorkflowRunner } from './workflowRunner.js';
import type { CortexAuditWriter } from './auditWriter.js';
import type { CortexEvidenceLinker } from './evidenceLinker.js';
import type { ProofPacketReporter } from './proofPacketReporter.js';
import type { CortexChainAnchorer } from './chainAnchorer.js';
import type { PolicyEngine } from './policyEngine.js';
import type { WorkflowStore } from './workflowLoader.js';
import type { VerificationEngine } from './verificationEngine.js';

// ── Types ──

export type WorkerStatus = 'idle' | 'running' | 'stopped';

export interface WorkerConfig {
  /** Poll interval in ms when queue is empty. Default: 1000 */
  pollIntervalMs: number;
  /** Max jobs to process per tick. Default: 1 */
  batchSize: number;
  /** Whether to start polling automatically. Default: false */
  autoStart: boolean;
}

export interface WorkerStats {
  status: WorkerStatus;
  jobs_processed: number;
  jobs_succeeded: number;
  jobs_failed: number;
  jobs_timed_out: number;
  jobs_retried: number;
  jobs_dead_lettered: number;
  jobs_circuit_blocked: number;
  jobs_concurrency_blocked: number;
  uptime_ms: number;
  last_poll_at: number | null;
  last_job_at: number | null;
}

export interface WorkerDeps {
  db: Database;
  executionQueue: ExecutionQueue;
  circuitBreaker: CircuitBreakerRegistry;
  concurrency: ConcurrencyLimiter;
  timeouts: WorkflowTimeoutManager;
  recovery: FailureRecoveryManager;
  workflowRunner: WorkflowRunner;
  workflows: WorkflowStore;
  audit: CortexAuditWriter;
  policy: PolicyEngine;
  evidence: CortexEvidenceLinker;
  reporter: ProofPacketReporter;
  chainAnchorer: CortexChainAnchorer;
  verification?: VerificationEngine;
}

const DEFAULT_CONFIG: WorkerConfig = {
  pollIntervalMs: 1_000,
  batchSize: 1,
  autoStart: false,
};

/** Errors that should not trigger retry */
const NON_RETRYABLE_ERRORS = [
  'CORTEX_POLICY_DENY',
  'CORTEX_TOOL_NOT_FOUND',
  'CORTEX_VALIDATION_FAILED',
  'CORTEX_AUTH_DENIED',
  'CORTEX_IDEMPOTENCY_DUPLICATE',
  'CORTEX_CAPABILITY_GRAPH_CYCLE_DETECTED',
  'WORKFLOW_NOT_FOUND',
];

// ── Worker Engine ──

export class WorkerEngine {
  private readonly cfg: WorkerConfig;
  private readonly deps: WorkerDeps;
  private status: WorkerStatus = 'idle';
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private startedAt: number | null = null;
  private lastPollAt: number | null = null;
  private lastJobAt: number | null = null;

  // Counters
  private jobsProcessed = 0;
  private jobsSucceeded = 0;
  private jobsFailed = 0;
  private jobsTimedOut = 0;
  private jobsRetried = 0;
  private jobsDeadLettered = 0;
  private jobsCircuitBlocked = 0;
  private jobsConcurrencyBlocked = 0;

  constructor(deps: WorkerDeps, cfg?: Partial<WorkerConfig>) {
    this.cfg = { ...DEFAULT_CONFIG, ...cfg };
    this.deps = deps;

    if (this.cfg.autoStart) this.start();
  }

  /**
   * Start the worker polling loop.
   */
  start(): void {
    if (this.status === 'running') return;

    this.status = 'running';
    this.startedAt = Date.now();

    this.pollTimer = setInterval(() => {
      this.tick();
    }, this.cfg.pollIntervalMs);
  }

  /**
   * Stop the worker polling loop.
   */
  stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.status = 'stopped';
  }

  /**
   * Process one tick — claim and execute jobs.
   * Can also be called manually for synchronous/test execution.
   */
  tick(): number {
    this.lastPollAt = Date.now();

    // Reap timed-out jobs first
    const reaped = this.deps.executionQueue.reapTimedOut();
    this.jobsTimedOut += reaped;

    let processed = 0;

    for (let i = 0; i < this.cfg.batchSize; i++) {
      const job = this.deps.executionQueue.claim();
      if (!job) break;

      this.processJob(job);
      processed++;
    }

    return processed;
  }

  /**
   * Process a single claimed job through the full governed pipeline.
   */
  private processJob(job: ExecutionJob): void {
    this.jobsProcessed++;
    this.lastJobAt = Date.now();

    const tuple: PolicyTuple = JSON.parse(job.tuple_json);
    const payload: Record<string, unknown> = JSON.parse(job.payload_json);

    // 1. Circuit breaker check
    try {
      this.deps.circuitBreaker.guard(job.workflow_id);
    } catch {
      this.jobsCircuitBlocked++;
      // Requeue — circuit will open eventually
      this.deps.executionQueue.fail(job.job_id, 'CORTEX_CIRCUIT_OPEN:' + job.workflow_id);
      return;
    }

    // 2. Concurrency guard
    const concurrencyRelease = this.deps.concurrency.acquireWorkflow(job.workflow_id);
    if (!concurrencyRelease) {
      this.jobsConcurrencyBlocked++;
      // Requeue — will retry when slot opens
      this.deps.executionQueue.fail(job.job_id, 'CORTEX_WORKFLOW_CONCURRENCY_LIMIT:' + job.workflow_id);
      return;
    }

    // 3. Timeout guard
    const timeoutGuard = this.deps.timeouts.start(job.workflow_id, job.job_id);

    try {
      this.executeGovernedPipeline(job, tuple, payload, timeoutGuard);
    } finally {
      concurrencyRelease();
      timeoutGuard.complete();
    }
  }

  /**
   * Execute the full governed pipeline for a job.
   */
  private executeGovernedPipeline(
    job: ExecutionJob,
    tuple: PolicyTuple,
    payload: Record<string, unknown>,
    timeoutGuard: TimeoutGuard,
  ): void {
    const traceId = job.trace_id;
    const requestId = `req_${randomUUID()}`;

    const req: CortexRequest = {
      trace_id: traceId,
      request_id: requestId,
      tuple,
    };

    // Open audit trace
    this.deps.audit.openTrace(req);

    // Policy decision
    const decision = this.deps.policy.evaluate(tuple);
    const decisionId = `dec_${randomUUID()}`;
    this.deps.audit.writeDecision(traceId, decisionId, tuple, decision);

    // Declare evidence requirements
    if (decision.obligations.length > 0) {
      this.deps.evidence.declareRequiredEvidence({
        trace_id: traceId,
        decision_id: decisionId,
        obligations: decision.obligations,
      });
    }

    if (decision.effect === 'deny') {
      this.deps.audit.closeTrace(traceId, 'failed');
      this.deps.circuitBreaker.recordFailure(job.workflow_id);
      this.deps.executionQueue.fail(job.job_id, 'CORTEX_POLICY_DENY');
      this.jobsFailed++;
      return;
    }

    // Load workflow definition
    let workflow;
    try {
      workflow = this.deps.workflows.load(job.workflow_id);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.deps.audit.closeTrace(traceId, 'failed');
      this.deps.executionQueue.fail(job.job_id, 'WORKFLOW_NOT_FOUND:' + msg);
      this.jobsFailed++;
      return;
    }

    // Create checkpoint for failure recovery
    const checkpointId = this.deps.recovery.createCheckpoint(workflow, req, decision);

    // Check timeout before execution
    timeoutGuard.checkOrThrow();

    // Execute workflow
    try {
      const ctx = this.deps.workflowRunner.run(workflow, req, decision, decisionId);

      // Check timeout after execution
      timeoutGuard.checkOrThrow();

      // Verification Engine — Layer 4: validate execution results
      if (this.deps.verification) {
        const stepOutputs = new Map<string, Record<string, unknown>>();
        for (const step of workflow.steps) {
          const key = step.save_as ?? step.id;
          const output = (ctx as Record<string, unknown>)[key];
          if (output && typeof output === 'object') {
            stepOutputs.set(step.id, output as Record<string, unknown>);
          }
        }
        const vReport = this.deps.verification.verifyWorkflow(
          workflow, traceId, stepOutputs, ctx as Record<string, unknown>,
        );
        if (vReport.overall === 'fail') {
          throw new Error(
            `CORTEX_VERIFICATION_FAILED: ${vReport.failed} check(s) failed in workflow ${workflow.workflow_id}`,
          );
        }
      }

      // Canonical close sequence: proof → compliance → chain anchor
      const proof = this.deps.evidence.generateProofPacket(traceId);
      const compliance = this.deps.reporter.generate(traceId);
      const chain = this.deps.chainAnchorer.appendForTrace(traceId, proof.manifest_sha256, {
        compliance_report_sha256: compliance.report_sha256,
      });

      // Mark everything as succeeded
      this.deps.audit.closeTrace(traceId, 'closed');
      this.deps.circuitBreaker.recordSuccess(job.workflow_id);
      this.deps.recovery.markCompleted(checkpointId, ctx);

      this.deps.executionQueue.complete(job.job_id, {
        trace_id: traceId,
        proof_sha256: proof.manifest_sha256,
        compliance_sha256: compliance.report_sha256,
        chain_sha256: chain.chain_sha256,
        context: ctx,
      });

      this.jobsSucceeded++;
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);

      // Record failure in circuit breaker
      this.deps.circuitBreaker.recordFailure(job.workflow_id);

      // Record failure in checkpoint
      this.deps.recovery.recordStepFailure(checkpointId, 'unknown', errorMsg);

      // Close audit trace
      this.deps.audit.closeTrace(traceId, 'failed');

      // Handle timeout vs retryable vs non-retryable
      if (errorMsg.includes('CORTEX_WORKFLOW_TIMEOUT')) {
        this.deps.executionQueue.timeout(job.job_id);
        this.jobsTimedOut++;
      } else if (this.isNonRetryable(errorMsg)) {
        // Force to dead letter — no point retrying
        this.db_forceDeadLetter(job.job_id, errorMsg);
        this.jobsDeadLettered++;
      } else {
        this.deps.executionQueue.fail(job.job_id, errorMsg);
        // Check if fail() scheduled a retry or dead-lettered
        const updated = this.deps.executionQueue.get(job.job_id);
        if (updated?.status === 'retrying') {
          this.jobsRetried++;
        } else if (updated?.status === 'dead_letter') {
          this.jobsDeadLettered++;
        }
      }

      this.jobsFailed++;
    }
  }

  /**
   * Check if an error is non-retryable.
   */
  private isNonRetryable(errorMsg: string): boolean {
    return NON_RETRYABLE_ERRORS.some((p) => errorMsg.includes(p));
  }

  /**
   * Force a job to dead_letter status (bypassing retry logic).
   */
  private db_forceDeadLetter(jobId: string, errorMessage: string): void {
    const now = new Date().toISOString();
    this.deps.db.prepare(`
      UPDATE cortex_execution_jobs
      SET status = 'dead_letter',
          error_message = ?,
          completed_at = ?
      WHERE job_id = ?
    `).run(errorMessage, now, jobId);
  }

  /**
   * Get worker statistics.
   */
  getStats(): WorkerStats {
    return {
      status: this.status,
      jobs_processed: this.jobsProcessed,
      jobs_succeeded: this.jobsSucceeded,
      jobs_failed: this.jobsFailed,
      jobs_timed_out: this.jobsTimedOut,
      jobs_retried: this.jobsRetried,
      jobs_dead_lettered: this.jobsDeadLettered,
      jobs_circuit_blocked: this.jobsCircuitBlocked,
      jobs_concurrency_blocked: this.jobsConcurrencyBlocked,
      uptime_ms: this.startedAt ? Date.now() - this.startedAt : 0,
      last_poll_at: this.lastPollAt,
      last_job_at: this.lastJobAt,
    };
  }

  /**
   * Reset worker statistics.
   */
  resetStats(): void {
    this.jobsProcessed = 0;
    this.jobsSucceeded = 0;
    this.jobsFailed = 0;
    this.jobsTimedOut = 0;
    this.jobsRetried = 0;
    this.jobsDeadLettered = 0;
    this.jobsCircuitBlocked = 0;
    this.jobsConcurrencyBlocked = 0;
  }
}
