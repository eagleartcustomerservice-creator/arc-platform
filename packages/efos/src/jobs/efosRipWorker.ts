/**
 * EFOS RIP Worker
 *
 * Poll-claim background worker that autonomously processes EFOS RIP jobs.
 * Polls the job queue at a configurable interval, claims the next queued job,
 * runs the full pipeline (Stage 2 with CUPS transport), and optionally polls
 * CUPS job state until completion or timeout.
 *
 * Environment Variables:
 *   EFOS_RIP_WORKER_ENABLED      — 'true' to enable (default: disabled)
 *   EFOS_RIP_WORKER_POLL_MS      — poll interval in ms (default: 5000)
 *   EFOS_RIP_WORKER_ID           — worker identity string
 *   EFOS_RIP_WORKER_DRY_RUN      — 'true' for dry-run CUPS (default: auto from NODE_ENV)
 *   EFOS_RIP_CUPS_POLL_MS        — CUPS job poll interval (default: 5000)
 *   EFOS_RIP_CUPS_TIMEOUT_MS     — CUPS job timeout (default: 300000 = 5 min)
 */

import type { Database } from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import EfosRipService from '../services/efosRipService.js';
import EfosTransportService from '../services/efosTransportService.js';
import { createStage3Pipeline } from '../services/efosRipPipeline.js';
import { cupsGetJobState } from '../services/efosCupsAdapter.js';
import {
  getPipelineConfig,
  loadProfileBytes,
  findWorkingSpaceProfile,
  findGrayProfile,
} from '../services/efosIccProfileService.js';

interface Logger {
  info(obj: Record<string, unknown>, msg?: string): void;
  warn(obj: Record<string, unknown>, msg?: string): void;
  error(obj: Record<string, unknown>, msg?: string): void;
}

export interface EfosRipWorkerOpts {
  poll_interval_ms?: number;
  max_retries?: number;
  cups_poll_ms?: number;
  cups_timeout_ms?: number;
  dry_run?: boolean;
  worker_id?: string;
  output_dir?: string;
}

export interface RunResult {
  processed: number;
  jobId?: string;
  success?: boolean;
  error?: string;
}

function parseEnvBool(value: string | undefined, defaultValue: boolean): boolean {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (!normalized) return defaultValue;
  return ['1', 'true', 'yes', 'on'].includes(normalized);
}

function parseEnvInt(value: string | undefined, defaultValue: number, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return defaultValue;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

export class EfosRipWorker {
  private db: Database;
  private log: Logger;
  private pollIntervalMs: number;
  private maxRetries: number;
  private cupsPollMs: number;
  private cupsTimeoutMs: number;
  private dryRun: boolean;
  private workerId: string;
  private outputDir?: string;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(db: Database, logger?: Logger, opts?: EfosRipWorkerOpts) {
    this.db = db;
    this.log = logger || (console as unknown as Logger);

    this.pollIntervalMs = opts?.poll_interval_ms
      ?? parseEnvInt(process.env.EFOS_RIP_WORKER_POLL_MS, 5000, 500, 300000);
    this.maxRetries = opts?.max_retries ?? 3;
    this.cupsPollMs = opts?.cups_poll_ms
      ?? parseEnvInt(process.env.EFOS_RIP_CUPS_POLL_MS, 5000, 1000, 60000);
    this.cupsTimeoutMs = opts?.cups_timeout_ms
      ?? parseEnvInt(process.env.EFOS_RIP_CUPS_TIMEOUT_MS, 300000, 10000, 3600000);
    this.dryRun = opts?.dry_run
      ?? parseEnvBool(process.env.EFOS_RIP_WORKER_DRY_RUN, process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'development');
    this.workerId = (opts?.worker_id || process.env.EFOS_RIP_WORKER_ID || 'efos-rip-worker-01').trim();
    this.outputDir = opts?.output_dir;
  }

  /**
   * Check if the worker should be enabled based on environment variable.
   */
  static isEnabledByEnv(): boolean {
    return parseEnvBool(process.env.EFOS_RIP_WORKER_ENABLED, false);
  }

  /**
   * Start the poll loop.
   */
  start(): void {
    if (this.timer) {
      this.log.warn({ workerId: this.workerId }, 'EFOS RIP worker already running');
      return;
    }

    this.log.info({
      workerId: this.workerId,
      pollIntervalMs: this.pollIntervalMs,
      dryRun: this.dryRun,
      cupsPollMs: this.cupsPollMs,
      cupsTimeoutMs: this.cupsTimeoutMs,
    }, 'Starting EFOS RIP worker');

    this.timer = setInterval(() => {
      this.run().catch((err) => {
        this.log.error({ error: (err as Error).message }, 'EFOS RIP worker poll error');
      });
    }, this.pollIntervalMs);

    // unref so the timer doesn't prevent Node from exiting
    if (this.timer && typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  /**
   * Stop the poll loop.
   */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.log.info({ workerId: this.workerId }, 'EFOS RIP worker stopped');
    }
  }

  /**
   * Single iteration of the worker loop.
   * Returns immediately if no queued jobs or if another run() is in progress.
   */
  async run(): Promise<RunResult> {
    // Re-entrance guard
    if (this.running) {
      return { processed: 0 };
    }
    this.running = true;

    try {
      const ripService = new EfosRipService(this.db, this.log);
      const transportService = new EfosTransportService(this.db, this.log);

      // Peek at queue
      const nextJob = ripService.selectNextQueuedJob();
      if (!nextJob) {
        return { processed: 0 };
      }

      // Claim the job atomically
      const claimed = ripService.claimNextJob(this.workerId);
      if (!claimed) {
        return { processed: 0 };
      }

      const jobId = claimed.job_id;
      this.log.info({ jobId, workerId: this.workerId, retryCount: claimed.retry_count ?? 0 }, 'EFOS RIP worker claimed job');

      // ── Load pipeline configuration & ICC profiles from DB ──────────
      const pipelineCfg = getPipelineConfig(this.db);
      const pipelineMode = (pipelineCfg?.mode === 'icc_v1' ? 'icc_v1' : 'identity') as 'identity' | 'icc_v1';

      // Per-job rendering intents override global pipeline defaults
      const jobRow = ripService.getJob(jobId);
      const normalizationIntent = jobRow?.normalization_intent
        ?? pipelineCfg?.normalization_intent
        ?? 'relative_colorimetric';
      const outputIntent = jobRow?.output_intent
        ?? pipelineCfg?.output_intent
        ?? 'relative_colorimetric';

      // ICC data directory — relative to project root
      const iccDataDir = path.join(process.cwd(), 'data', 'icc');

      // Load working space ICC profile (AdobeRGB)
      let workingSpaceIcc: Buffer | undefined;
      const workingSpaceRec = findWorkingSpaceProfile(this.db);
      if (workingSpaceRec) {
        workingSpaceIcc = loadProfileBytes(this.db, iccDataDir, workingSpaceRec.profile_id) ?? undefined;
      }

      // Load media/device ICC profile — per-job selection overrides transport profile default
      let deviceProfileIcc: Buffer | undefined;
      const jobMediaProfileId = jobRow?.media_icc_profile_id;
      if (jobMediaProfileId) {
        // Job-level media ICC profile selected by the user in the print submit UI
        deviceProfileIcc = loadProfileBytes(this.db, iccDataDir, jobMediaProfileId) ?? undefined;
      } else if (claimed.transport_profile_id) {
        // Fall back to the transport/printer profile's default media ICC
        const tp = transportService.getProfile(claimed.transport_profile_id);
        if (tp?.media_icc_profile_id) {
          deviceProfileIcc = loadProfileBytes(this.db, iccDataDir, tp.media_icc_profile_id) ?? undefined;
        }
      }

      // Load default gray profile (Generic Gray Gamma 2.2) for grayscale sources
      let grayProfileIcc: Buffer | undefined;
      if (pipelineCfg?.gray_profile_id) {
        grayProfileIcc = loadProfileBytes(this.db, iccDataDir, pipelineCfg.gray_profile_id) ?? undefined;
      } else {
        // Fallback: auto-detect from registry if not configured in pipeline
        const grayRec = findGrayProfile(this.db);
        if (grayRec) {
          grayProfileIcc = loadProfileBytes(this.db, iccDataDir, grayRec.profile_id) ?? undefined;
        }
      }

      this.log.info({
        jobId,
        pipelineMode,
        normalizationIntent,
        outputIntent,
        jobMediaProfileId: jobMediaProfileId ?? null,
        hasWorkingSpaceIcc: !!workingSpaceIcc,
        hasDeviceProfileIcc: !!deviceProfileIcc,
        hasGrayProfileIcc: !!grayProfileIcc,
      }, 'EFOS RIP worker: pipeline config loaded');

      // Create Stage 3 pipeline with tile cache + resume + ICC color
      const orchestrator = createStage3Pipeline(this.db, ripService, transportService, this.log, {
        dryRun: this.dryRun,
        outputDir: this.outputDir,
        pipelineMode,
        normalizationIntent,
        outputIntent,
        workingSpaceIcc,
        deviceProfileIcc,
        grayProfileIcc,
        blackPointComp: pipelineCfg?.black_point_comp ?? true,
      });

      const result = await orchestrator.processJobCachedTileStream(jobId);

      if (!result.success) {
        this.log.warn({ jobId, error: result.error, errorCode: result.errorCode }, 'EFOS RIP worker: job failed');

        // Hard fail on render immutability violation — no retries
        if (result.errorCode === 'RENDER_IMMUTABILITY_VIOLATION') {
          this.log.error(
            { jobId, error: result.error },
            'Render immutability violation — hard fail, no retry',
          );
          return { processed: 1, jobId, success: false, error: result.error };
        }

        // Clean up partial PDF but keep tile cache (that's the whole point of resume)
        const failedJob = ripService.getJob(jobId);
        if (failedJob?.pdf_path) {
          try { fs.unlinkSync(failedJob.pdf_path); } catch { /* non-fatal */ }
        }

        // Attempt to re-queue for retry (preserves tile cache)
        const requeued = ripService.requeueFailedJob(jobId, this.maxRetries);
        if (requeued) {
          this.log.info({ jobId, retryCount: (failedJob?.retry_count ?? 0) + 1 }, 'EFOS RIP worker: job re-queued for retry');
        }

        return { processed: 1, jobId, success: false, error: result.error };
      }

      // Poll CUPS job state if the job completed and has a transport_job_id
      const updatedJob = ripService.getJob(jobId);
      if (updatedJob?.transport_job_id && updatedJob.transport_job_id !== 'dry-run-0') {
        await this._pollCupsState(updatedJob.transport_job_id, jobId, ripService);
      }

      this.log.info({ jobId, jobHash: result.jobHash }, 'EFOS RIP worker: job completed');
      return { processed: 1, jobId, success: true };
    } catch (err: unknown) {
      const error = err as Error;
      this.log.error({ error: error.message }, 'EFOS RIP worker run error');
      return { processed: 0, error: error.message };
    } finally {
      this.running = false;
    }
  }

  /**
   * Poll CUPS for job completion with timeout.
   */
  private async _pollCupsState(
    cupsJobId: string,
    jobId: string,
    ripService: EfosRipService,
  ): Promise<void> {
    const startTime = Date.now();

    ripService.logEvent(jobId, 'transport_poll', 'started', {
      metadata: { cupsJobId },
    });

    while (Date.now() - startTime < this.cupsTimeoutMs) {
      const state = await cupsGetJobState(cupsJobId, {
        dryRun: this.dryRun,
        logger: this.log,
      });

      if (state === 'completed') {
        ripService.logEvent(jobId, 'transport_poll', 'completed', {
          metadata: { cupsJobId, state, elapsedMs: Date.now() - startTime },
        });
        return;
      }

      if (state === 'canceled' || state === 'aborted') {
        ripService.logEvent(jobId, 'transport_poll', 'failed', {
          message: `CUPS job ${state}`,
          metadata: { cupsJobId, state },
        });
        return;
      }

      // Wait before next poll
      await new Promise((resolve) => setTimeout(resolve, this.cupsPollMs));
    }

    // Timeout
    ripService.logEvent(jobId, 'transport_poll', 'failed', {
      message: `CUPS poll timeout after ${this.cupsTimeoutMs}ms`,
      metadata: { cupsJobId, timeoutMs: this.cupsTimeoutMs },
    });
    this.log.warn({ cupsJobId, jobId, timeoutMs: this.cupsTimeoutMs }, 'CUPS poll timeout');
  }
}
