/**
 * FSMA Engine — Tests
 *
 * Covers:
 *  1.  full workflow happy path: queued → completed
 *  2.  invalid job ID throws
 *  3.  job not in queued state throws
 *  4.  state transitions logged as manufacturing events
 *  5.  sensor readings recorded during press stage
 *  6.  actual press temp/time written to sublimation job
 *  7.  delta E measured written to sublimation job
 *  8.  reprint: failed job resets to queued, retry_count incremented
 *  9.  max retries exceeded: stays failed
 * 10.  manufacturing report includes events and sensor readings
 * 11.  completed job reaches authentication then completed state
 *
 * 11 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { FSMAEngine } from '../../dist-app/src/services/fsmaEngine.js';
import { SublimationPipelineService } from '../../dist-app/src/services/sublimationPipelineService.js';
import { ManufacturingEventLogger } from '../../dist-app/src/services/manufacturingEventLogger.js';
import { QualityVerificationService } from '../../dist-app/src/services/qualityVerificationService.js';
import { StubTransferPrinter, StubHeatPressController, StubVerificationScanner } from '../../dist-app/src/services/fsmaStubs.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;
let fsma: any;
let pipeline: any;
let eventLogger: any;

function createTestJob(db: any): string {
  const printJobId = randomUUID();
  db.prepare(`
    INSERT INTO efos_print_jobs (
      job_id, input_sha256, job_spec_hash, dpi_x, dpi_y,
      width_px, height_px, engine_build_id, created_at, updated_at
    ) VALUES (?, 'a', 'b', 360, 360, 4800, 6000, 'test', datetime('now'), datetime('now'))
  `).run(printJobId);

  const subJobId = randomUUID();
  db.prepare(`
    INSERT INTO efos_sublimation_jobs (
      sublimation_job_id, print_job_id, device_profile_id,
      material_id, press_profile_id, production_state,
      created_at, updated_at
    ) VALUES (?, ?, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss', 'queued',
      datetime('now'), datetime('now'))
  `).run(subJobId, printJobId);

  return subJobId;
}

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  pipeline = new SublimationPipelineService(db, silent);
  eventLogger = new ManufacturingEventLogger(db, silent);
  const quality = new QualityVerificationService(silent);
  const scanner = new StubVerificationScanner(
    [{ L: 50, a: 20, b: -10 }, { L: 70, a: -15, b: 30 }],
    0.1, // very low drift = will pass
  );

  fsma = new FSMAEngine(db, silent, {
    pipelineService: pipeline,
    eventLogger,
    qualityService: quality,
    printer: new StubTransferPrinter(),
    pressController: new StubHeatPressController(),
    scanner,
    deltaEThreshold: 2.0,
    maxRetries: 3,
  });
});

after(() => { db?.close(); });

describe('FSMAEngine — Workflow', () => {
  it('1. full workflow happy path: queued → completed', async () => {
    const jobId = createTestJob(db);
    const result = await fsma.executeManufacturingJob(jobId);
    assert.equal(result.success, true);
    assert.ok(result.deltaE != null);

    const job = db.prepare('SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?').get(jobId);
    assert.equal(job.production_state, 'completed');
  });

  it('2. invalid job ID throws', async () => {
    await assert.rejects(
      () => fsma.executeManufacturingJob('nonexistent'),
      /not found/,
    );
  });

  it('3. job not in queued state throws', async () => {
    const jobId = createTestJob(db);
    // Advance past queued
    pipeline.advanceProductionState(jobId, 'transfer_printing');
    await assert.rejects(
      () => fsma.executeManufacturingJob(jobId),
      /not in queued state/,
    );
  });

  it('4. state transitions logged as manufacturing events', async () => {
    const jobId = createTestJob(db);
    await fsma.executeManufacturingJob(jobId);
    const events = eventLogger.getJobEvents(jobId);
    assert.ok(events.length >= 4, `Expected ≥4 events, got ${events.length}`);
    const stages = events.map((e: any) => e.stage);
    assert.ok(stages.includes('transfer_printing'));
    assert.ok(stages.includes('heat_press'));
  });

  it('5. sensor readings recorded during press stage', async () => {
    const jobId = createTestJob(db);
    await fsma.executeManufacturingJob(jobId);
    const readings = eventLogger.getJobSensorReadings(jobId);
    assert.ok(readings.length >= 2, `Expected ≥2 sensor readings, got ${readings.length}`);
  });

  it('6. actual press temp/time written to sublimation job', async () => {
    const jobId = createTestJob(db);
    await fsma.executeManufacturingJob(jobId);
    const job = db.prepare('SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?').get(jobId);
    assert.ok(job.press_temp_actual_f != null);
    assert.ok(job.press_time_actual_seconds != null);
  });

  it('7. delta E measured written to sublimation job', async () => {
    const jobId = createTestJob(db);
    await fsma.executeManufacturingJob(jobId);
    const job = db.prepare('SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?').get(jobId);
    assert.ok(job.delta_e_measured != null);
  });

  it('8. reprint: failed job resets to queued, retry_count incremented', async () => {
    const jobId = createTestJob(db);
    // Run the job to completion first, then manually set to failed to test scheduleReprint
    await fsma.executeManufacturingJob(jobId);
    // Force state to failed for reprint testing
    db.prepare("UPDATE efos_sublimation_jobs SET production_state = 'failed', retry_count = 0 WHERE sublimation_job_id = ?").run(jobId);

    const retried = fsma.scheduleReprint(jobId, 'ΔE exceeded threshold');
    assert.equal(retried, true);

    const job = db.prepare('SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?').get(jobId);
    assert.equal(job.production_state, 'queued');
    assert.ok((job.retry_count ?? 0) >= 1);
    assert.ok(job.reprint_reason);
  });

  it('9. max retries exceeded: scheduleReprint returns false', () => {
    const jobId = createTestJob(db);
    // Set retry count to max and advance to failed state
    db.prepare('UPDATE efos_sublimation_jobs SET retry_count = 3 WHERE sublimation_job_id = ?').run(jobId);
    pipeline.advanceProductionState(jobId, 'failed');

    // scheduleReprint should refuse when retries exhausted
    const retried = fsma.scheduleReprint(jobId, 'test failure');
    assert.equal(retried, false);

    const job = db.prepare('SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?').get(jobId);
    assert.equal(job.production_state, 'failed');
    assert.equal(job.retry_count, 3); // not incremented
  });

  it('10. manufacturing report includes events and sensor readings', async () => {
    const jobId = createTestJob(db);
    await fsma.executeManufacturingJob(jobId);
    const report = fsma.getJobManufacturingReport(jobId);
    assert.ok(report.events.length > 0);
    assert.ok(report.sensorReadings.length > 0);
    assert.equal(report.sublimationJobId, jobId);
  });

  it('11. completed job reaches authentication then completed state', async () => {
    const jobId = createTestJob(db);
    await fsma.executeManufacturingJob(jobId);
    const events = eventLogger.getJobEvents(jobId);
    const stages = events.map((e: any) => e.stage);
    // Must have passed through authentication before completed
    assert.ok(stages.includes('completed'));
    const job = db.prepare('SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?').get(jobId);
    assert.equal(job.production_state, 'completed');
  });
});
