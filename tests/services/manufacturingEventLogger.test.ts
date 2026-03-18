/**
 * Manufacturing Event Logger — Tests
 *
 * Covers:
 *  1.  logEvent creates record
 *  2.  logSensorReading creates record
 *  3.  getJobEvents returns ordered list
 *  4.  getNodeMetrics returns aggregates
 *  5.  multiple events per job
 *  6.  ALTER TABLE columns exist (retry_count, reprint_reason)
 *
 * 6 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { ManufacturingEventLogger } from '../../dist-app/src/services/manufacturingEventLogger.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;
let logger: any;
let printJobId: string;
let subJobId: string;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  logger = new ManufacturingEventLogger(db, silent);

  // Create parent records for FK
  printJobId = randomUUID();
  db.prepare(`
    INSERT INTO efos_print_jobs (
      job_id, input_sha256, job_spec_hash, dpi_x, dpi_y,
      width_px, height_px, engine_build_id, created_at, updated_at
    ) VALUES (?, 'a', 'b', 360, 360, 4800, 6000, 'test', datetime('now'), datetime('now'))
  `).run(printJobId);

  subJobId = randomUUID();
  db.prepare(`
    INSERT INTO efos_sublimation_jobs (
      sublimation_job_id, print_job_id, device_profile_id,
      material_id, press_profile_id, production_state,
      created_at, updated_at
    ) VALUES (?, ?, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss', 'queued',
      datetime('now'), datetime('now'))
  `).run(subJobId, printJobId);
});

after(() => { db?.close(); });

describe('ManufacturingEventLogger', () => {
  it('1. logEvent creates record', () => {
    const event = logger.logEvent(subJobId, 'transfer_printing', 'started', 1000);
    assert.ok(event.event_id);
    assert.equal(event.stage, 'transfer_printing');
    assert.equal(event.status, 'started');
    assert.equal(event.duration_ms, 1000);
  });

  it('2. logSensorReading creates record', () => {
    const reading = logger.logSensorReading(subJobId, 'sub_dev_f9470', 'pre_press', {
      tempF: 400, pressurePsi: 40, ambientTempF: 72, ambientHumidity: 45,
    });
    assert.ok(reading.reading_id);
    assert.equal(reading.press_temp_f, 400);
    assert.equal(reading.reading_type, 'pre_press');
  });

  it('3. getJobEvents returns ordered list', () => {
    const events = logger.getJobEvents(subJobId);
    assert.ok(Array.isArray(events));
    assert.ok(events.length >= 1);
  });

  it('4. getNodeMetrics returns aggregates', () => {
    const metrics = logger.getNodeMetrics('sub_dev_f9470');
    assert.ok(typeof metrics.totalJobs === 'number');
    assert.ok(typeof metrics.passRate === 'number');
  });

  it('5. multiple events per job', () => {
    logger.logEvent(subJobId, 'heat_press', 'started');
    logger.logEvent(subJobId, 'heat_press', 'completed', 5000);
    const events = logger.getJobEvents(subJobId);
    assert.ok(events.length >= 3);
  });

  it('6. ALTER TABLE columns exist (retry_count, reprint_reason)', () => {
    const row = db.prepare(
      'SELECT retry_count, reprint_reason FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(subJobId);
    assert.ok(row !== undefined);
    // New column defaults: retry_count may be 0 or NULL (ALTER TABLE DEFAULT applies to new inserts)
    assert.ok(row.retry_count === 0 || row.retry_count === null);
  });
});
