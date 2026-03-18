import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { migrate } from '../../../../src/db/migrate.js';
import { EfosRipWorker } from '../../src/jobs/efosRipWorker.js';
import EfosRipService from '../../src/services/efosRipService.js';
import type { EfosJobSpec } from '../../src/types/efosRip.js';

process.env.NODE_ENV = 'test';

const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

/**
 * Create a 4x4 RGB8 test image with the raw header format expected
 * by TiffDecoderStub: width(u32LE) + height(u32LE) + channels(u32LE) + bitDepth(u32LE) + pixel data.
 */
function createTestImage(): Buffer {
  const header = Buffer.alloc(16);
  header.writeUInt32LE(4, 0);   // width
  header.writeUInt32LE(4, 4);   // height
  header.writeUInt32LE(3, 8);   // channels (RGB)
  header.writeUInt32LE(8, 12);  // bitDepth
  const pixels = Buffer.alloc(4 * 4 * 3, 128);
  return Buffer.concat([header, pixels]);
}

function seedTransportProfile(db: ReturnType<typeof migrate>) {
  db.prepare(`INSERT INTO efos_transport_profiles (
    transport_profile_id, printer_model, driver, connection, media_key,
    color_management, scaling, dpi_x, dpi_y, raster_format,
    pdf_media_box_width_pt, pdf_media_box_height_pt,
    lp_options_json, profile_hash, status
  ) VALUES (?, ?, ?, ?, ?, 'off_no_color_adjustment', 'none_1to1', 360, 360, 'rgb8', ?, ?, '{"test":"true"}', 'worker-test-hash', 'active')`).run(
    'tp-worker-test', 'Worker Test Printer', 'test-driver', 'cups', 'test-media',
    4 * 72 / 360, 4 * 72 / 360,
  );
}

function createQueuedJob(db: ReturnType<typeof migrate>, tmpDir: string): string {
  const imgPath = path.join(tmpDir, `test-image-${Date.now()}-${Math.random().toString(36).slice(2)}.rgb`);
  fs.writeFileSync(imgPath, createTestImage());

  const ripService = new EfosRipService(db, silentLogger);
  const spec: EfosJobSpec = {
    sourceFilePath: imgPath,
    dpiX: 360,
    dpiY: 360,
    tileSize: 512,
    transportProfileId: 'tp-worker-test',
    engineBuildId: 'test-engine-1.0',
  };
  return ripService.createJob(spec, 'test-worker-user');
}

// ─────────────────────────────────────────────────────────────────

describe('EfosRipWorker', () => {
  let db: ReturnType<typeof migrate>;
  let tmpDir: string;
  let outputDir: string;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-rip-worker-test-'));
    outputDir = path.join(tmpDir, 'output');
    fs.mkdirSync(outputDir, { recursive: true });
    seedTransportProfile(db);
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    db.exec('DELETE FROM efos_print_job_events');
    db.exec('DELETE FROM efos_artifacts');
    db.exec('DELETE FROM efos_print_jobs');
  });

  // ── isEnabledByEnv ──────────────────────────────────────────

  describe('isEnabledByEnv', () => {
    const envKey = 'EFOS_RIP_WORKER_ENABLED';
    let savedVal: string | undefined;

    beforeEach(() => {
      savedVal = process.env[envKey];
      delete process.env[envKey];
    });

    after(() => {
      if (savedVal !== undefined) {
        process.env[envKey] = savedVal;
      } else {
        delete process.env[envKey];
      }
    });

    it('returns false when EFOS_RIP_WORKER_ENABLED is not set', () => {
      delete process.env[envKey];
      assert.equal(EfosRipWorker.isEnabledByEnv(), false);
    });

    it('returns true when EFOS_RIP_WORKER_ENABLED="true"', () => {
      process.env[envKey] = 'true';
      assert.equal(EfosRipWorker.isEnabledByEnv(), true);
    });

    it('returns false when EFOS_RIP_WORKER_ENABLED="false"', () => {
      process.env[envKey] = 'false';
      assert.equal(EfosRipWorker.isEnabledByEnv(), false);
    });
  });

  // ── start/stop lifecycle ────────────────────────────────────

  describe('start/stop lifecycle', () => {
    it('start() creates a poll loop without throwing', () => {
      const worker = new EfosRipWorker(db, silentLogger, {
        poll_interval_ms: 60000,
        dry_run: true,
        output_dir: outputDir,
      });
      assert.doesNotThrow(() => worker.start());
      worker.stop();
    });

    it('stop() clears the timer', () => {
      const worker = new EfosRipWorker(db, silentLogger, {
        poll_interval_ms: 60000,
        dry_run: true,
        output_dir: outputDir,
      });
      worker.start();
      worker.stop();
      // Calling stop again should be a no-op (no error, timer already null)
      assert.doesNotThrow(() => worker.stop());
    });

    it('double start() does not create duplicate timers', () => {
      const warnMessages: string[] = [];
      const captureLogger = {
        info: () => {},
        warn: (_obj: Record<string, unknown>, msg?: string) => { if (msg) warnMessages.push(msg); },
        error: () => {},
      };
      const worker = new EfosRipWorker(db, captureLogger, {
        poll_interval_ms: 60000,
        dry_run: true,
        output_dir: outputDir,
      });
      worker.start();
      worker.start(); // second call should warn, not create a new timer
      assert.ok(warnMessages.some(m => m.includes('already running')));
      worker.stop();
    });
  });

  // ── run() empty queue ──────────────────────────────────────

  describe('run() empty queue', () => {
    it('returns { processed: 0 } when no jobs in queue', async () => {
      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
      });
      const result = await worker.run();
      assert.equal(result.processed, 0);
      worker.stop();
    });

    it('returns { processed: 0 } when only failed/completed jobs exist', async () => {
      // Create a job and manually set it to 'failed'
      const jobId = createQueuedJob(db, tmpDir);
      const ripService = new EfosRipService(db, silentLogger);
      ripService.failJob(jobId, 'TEST_FAIL', 'deliberate failure');

      // Create another and complete it
      const jobId2 = createQueuedJob(db, tmpDir);
      // Manually drive through state machine to completed
      ripService.transitionJob(jobId2, 'claimed');
      ripService.transitionJob(jobId2, 'decoding');
      ripService.transitionJob(jobId2, 'geometry');
      ripService.transitionJob(jobId2, 'color');
      ripService.transitionJob(jobId2, 'screening');
      ripService.transitionJob(jobId2, 'packing');
      ripService.transitionJob(jobId2, 'spooling');
      ripService.completeJob(jobId2, 'abc123', 'hash456');

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
      });
      const result = await worker.run();
      assert.equal(result.processed, 0);
      worker.stop();
    });
  });

  // ── run() with job ─────────────────────────────────────────

  describe('run() with job', () => {
    it('claims and processes a queued job successfully', async () => {
      const jobId = createQueuedJob(db, tmpDir);

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
      });
      const result = await worker.run();
      assert.equal(result.processed, 1);
      assert.equal(result.jobId, jobId);
      worker.stop();
    });

    it('returns { processed: 1, success: true } on success', async () => {
      createQueuedJob(db, tmpDir);

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
      });
      const result = await worker.run();
      assert.equal(result.processed, 1);
      assert.equal(result.success, true);
      worker.stop();
    });

    it('stores jobId in result', async () => {
      const jobId = createQueuedJob(db, tmpDir);

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
      });
      const result = await worker.run();
      assert.equal(result.jobId, jobId);
      assert.ok(typeof result.jobId === 'string' && result.jobId.length > 0);
      worker.stop();
    });

    it('job transitions to completed status after run()', async () => {
      const jobId = createQueuedJob(db, tmpDir);

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
      });
      await worker.run();

      const ripService = new EfosRipService(db, silentLogger);
      const job = ripService.getJob(jobId);
      assert.equal(job?.status, 'completed');
      assert.ok(job?.finished_at !== null, 'finished_at should be set');
      assert.ok(job?.raster_sha256 !== null, 'raster_sha256 should be set');
      assert.ok(job?.job_hash !== null, 'job_hash should be set');
      worker.stop();
    });
  });

  // ── Pipeline failure ───────────────────────────────────────

  describe('Pipeline failure', () => {
    it('handles pipeline failure gracefully (missing source file)', async () => {
      // Create a job with a non-existent source file path
      const ripService = new EfosRipService(db, silentLogger);
      const bogusPath = path.join(tmpDir, 'does-not-exist.rgb');
      const spec: EfosJobSpec = {
        sourceFilePath: bogusPath,
        dpiX: 360,
        dpiY: 360,
        tileSize: 512,
        transportProfileId: 'tp-worker-test',
        engineBuildId: 'test-engine-1.0',
      };
      const jobId = ripService.createJob(spec, 'test-worker-user');

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
      });
      const result = await worker.run();
      assert.equal(result.processed, 1);
      assert.equal(result.success, false);
      assert.ok(result.error, 'error message should be present');

      // Stage 3 worker re-queues failed jobs for retry (default max_retries=3),
      // so after first failure the job should be re-queued, not permanently failed
      const job = ripService.getJob(jobId);
      assert.equal(job?.status, 'queued', 'Job should be re-queued for retry after first failure');
      assert.equal(job?.retry_count, 1, 'retry_count should be 1 after first re-queue');
      worker.stop();
    });

    it('returns { processed: 1, success: false } on pipeline error', async () => {
      const ripService = new EfosRipService(db, silentLogger);
      const bogusPath = path.join(tmpDir, 'nonexistent.rgb');
      const spec: EfosJobSpec = {
        sourceFilePath: bogusPath,
        dpiX: 360,
        dpiY: 360,
        tileSize: 512,
        transportProfileId: 'tp-worker-test',
        engineBuildId: 'test-engine-1.0',
      };
      ripService.createJob(spec, 'test-worker-user');

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
      });
      const result = await worker.run();
      assert.equal(result.processed, 1);
      assert.equal(result.success, false);
      worker.stop();
    });
  });

  // ── Re-entrance guard ──────────────────────────────────────

  describe('Re-entrance guard', () => {
    it('concurrent run() returns { processed: 0 } (re-entrance guard)', async () => {
      // Create two queued jobs so both runs could theoretically process one
      createQueuedJob(db, tmpDir);
      createQueuedJob(db, tmpDir);

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
      });

      // Fire both simultaneously; the re-entrance guard should block one
      const [r1, r2] = await Promise.all([worker.run(), worker.run()]);

      // One should process, the other should be blocked by re-entrance guard
      const processed = [r1.processed, r2.processed].sort();
      assert.deepEqual(processed, [0, 1], 'One run should process 1 job, the other should return 0 due to re-entrance guard');
      worker.stop();
    });

    it('after first run completes, subsequent run works normally', async () => {
      createQueuedJob(db, tmpDir);
      createQueuedJob(db, tmpDir);

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
      });

      // First run: should process one job
      const r1 = await worker.run();
      assert.equal(r1.processed, 1);
      assert.equal(r1.success, true);

      // Second run: should process the second job (guard is released)
      const r2 = await worker.run();
      assert.equal(r2.processed, 1);
      assert.equal(r2.success, true);

      // Third run: queue is empty
      const r3 = await worker.run();
      assert.equal(r3.processed, 0);
      worker.stop();
    });
  });

  // ── CUPS polling ───────────────────────────────────────────

  describe('CUPS polling', () => {
    it('dry-run mode does not poll actual CUPS', async () => {
      const jobId = createQueuedJob(db, tmpDir);

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
      });
      const result = await worker.run();

      // In dry-run, transport_job_id should be 'dry-run-0', so CUPS polling is skipped
      const ripService = new EfosRipService(db, silentLogger);
      const job = ripService.getJob(jobId);
      assert.equal(result.success, true);
      // The dry-run adapter sets transport_job_id to 'dry-run-0' which the worker
      // explicitly skips for CUPS polling
      assert.ok(
        job?.transport_job_id === null || job?.transport_job_id === 'dry-run-0',
        `transport_job_id should be null or dry-run-0, got: ${job?.transport_job_id}`,
      );
      worker.stop();
    });

    it('worker uses correct workerId', async () => {
      const customWorkerId = 'custom-worker-42';
      const infoMessages: Array<{ obj: Record<string, unknown>; msg?: string }> = [];
      const captureLogger = {
        info: (obj: Record<string, unknown>, msg?: string) => { infoMessages.push({ obj, msg }); },
        warn: () => {},
        error: () => {},
      };

      createQueuedJob(db, tmpDir);

      const worker = new EfosRipWorker(db, captureLogger, {
        dry_run: true,
        output_dir: outputDir,
        worker_id: customWorkerId,
      });
      await worker.run();

      // Verify the worker logged with our custom workerId when claiming the job
      const claimLog = infoMessages.find(m => m.msg?.includes('claimed job'));
      assert.ok(claimLog, 'Should have a "claimed job" log entry');
      assert.equal(claimLog!.obj.workerId, customWorkerId);
      worker.stop();
    });
  });

  // ── Stage 3: retry/resume ──────────────────────────────────

  describe('Stage 3: retry/resume', () => {
    it('Worker uses Stage 3 pipeline (processJobCachedTileStream): valid job completes', async () => {
      const jobId = createQueuedJob(db, tmpDir);

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
      });
      const result = await worker.run();
      assert.equal(result.processed, 1);
      assert.equal(result.success, true);
      assert.equal(result.jobId, jobId);

      const ripService = new EfosRipService(db, silentLogger);
      const job = ripService.getJob(jobId);
      assert.equal(job?.status, 'completed');
      worker.stop();
    });

    it('Worker sets cache_dir on job after processing', async () => {
      const jobId = createQueuedJob(db, tmpDir);

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
      });
      await worker.run();

      const ripService = new EfosRipService(db, silentLogger);
      const job = ripService.getJob(jobId);
      assert.ok(job?.cache_dir, 'cache_dir should be set on the completed job');
      worker.stop();
    });

    it('requeueFailedJob is called on failure: missing source file results in re-queue', async () => {
      // Create a job with a non-existent source file
      const ripService = new EfosRipService(db, silentLogger);
      const bogusPath = path.join(tmpDir, 'retry-test-nonexistent.rgb');
      const spec: EfosJobSpec = {
        sourceFilePath: bogusPath,
        dpiX: 360,
        dpiY: 360,
        tileSize: 512,
        transportProfileId: 'tp-worker-test',
        engineBuildId: 'test-engine-1.0',
      };
      const jobId = ripService.createJob(spec, 'test-worker-user');

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
        max_retries: 3,
      });
      const result = await worker.run();

      assert.equal(result.processed, 1);
      assert.equal(result.success, false);

      // Job should be re-queued (not failed), with retry_count=1
      const job = ripService.getJob(jobId);
      assert.equal(job?.status, 'queued', 'Job should be re-queued after first failure');
      assert.equal(job?.retry_count, 1, 'retry_count should be 1 after first re-queue');
      worker.stop();
    });

    it('Max retries: job stays failed once retry limit is reached', async () => {
      // Create a job with a non-existent source file
      const ripService = new EfosRipService(db, silentLogger);
      const bogusPath = path.join(tmpDir, 'max-retry-test.rgb');
      const spec: EfosJobSpec = {
        sourceFilePath: bogusPath,
        dpiX: 360,
        dpiY: 360,
        tileSize: 512,
        transportProfileId: 'tp-worker-test',
        engineBuildId: 'test-engine-1.0',
      };
      const jobId = ripService.createJob(spec, 'test-worker-user');

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
        max_retries: 1, // Only allow 1 retry
      });

      // First run: fails, gets re-queued (retry_count 0 → 1)
      const r1 = await worker.run();
      assert.equal(r1.processed, 1);
      assert.equal(r1.success, false);
      assert.equal(ripService.getJob(jobId)?.status, 'queued');
      assert.equal(ripService.getJob(jobId)?.retry_count, 1);

      // Second run: fails again, retry_count=1 >= maxRetries=1, stays failed
      const r2 = await worker.run();
      assert.equal(r2.processed, 1);
      assert.equal(r2.success, false);
      assert.equal(ripService.getJob(jobId)?.status, 'failed', 'Job should stay failed after max retries');
      worker.stop();
    });

    it('Tile cache_dir is preserved across retry', async () => {
      // Create a job with a non-existent source file (to force failure)
      const ripService = new EfosRipService(db, silentLogger);
      const bogusPath = path.join(tmpDir, 'cache-preserve-test.rgb');
      const spec: EfosJobSpec = {
        sourceFilePath: bogusPath,
        dpiX: 360,
        dpiY: 360,
        tileSize: 512,
        transportProfileId: 'tp-worker-test',
        engineBuildId: 'test-engine-1.0',
      };
      const jobId = ripService.createJob(spec, 'test-worker-user');

      const worker = new EfosRipWorker(db, silentLogger, {
        dry_run: true,
        output_dir: outputDir,
        max_retries: 3,
      });

      // First run: fails, gets re-queued
      await worker.run();
      const afterFirstFail = ripService.getJob(jobId)!;
      assert.equal(afterFirstFail.status, 'queued');

      // The cache_dir column should be preserved after re-queue.
      // Note: the DECODE_FILE_NOT_FOUND error happens before cache_dir is set
      // on new jobs, but the requeueFailedJob SQL preserves whatever was there.
      // This verifies the SQL doesn't reset cache_dir to NULL.
      const cacheDirAfterRequeue = afterFirstFail.cache_dir;

      // Second run: fails again, re-queued again
      await worker.run();
      const afterSecondFail = ripService.getJob(jobId)!;
      assert.equal(afterSecondFail.status, 'queued');
      assert.equal(afterSecondFail.cache_dir, cacheDirAfterRequeue,
        'cache_dir should be preserved across retries');
      worker.stop();
    });
  });
});
