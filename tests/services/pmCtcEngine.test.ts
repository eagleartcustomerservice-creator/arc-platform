/**
 * PM-CTC Engine — Tests
 *
 *  1.  runNodeHealthCheck returns report
 *  2.  getNodeStatus returns combined view
 *  3.  processPostJobFeedback runs without error
 *  4.  FSMA without pmCtcEngine still works
 *  5.  production readiness reflects health + maintenance
 *
 * 5 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { PMCTCEngine } from '../../dist-app/src/services/pmCtcEngine.js';
import { NodeHealthMonitor } from '../../dist-app/src/services/nodeHealthMonitor.js';
import { MaintenanceScheduler } from '../../dist-app/src/services/maintenanceScheduler.js';
import { ContinuousThermalCalibration } from '../../dist-app/src/services/continuousThermalCalibration.js';
import { FSMAEngine } from '../../dist-app/src/services/fsmaEngine.js';
import { SublimationPipelineService } from '../../dist-app/src/services/sublimationPipelineService.js';
import { ManufacturingEventLogger } from '../../dist-app/src/services/manufacturingEventLogger.js';
import { QualityVerificationService } from '../../dist-app/src/services/qualityVerificationService.js';
import { StubTransferPrinter, StubHeatPressController, StubVerificationScanner } from '../../dist-app/src/services/fsmaStubs.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let pmctc: any;
let scheduler: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  const monitor = new NodeHealthMonitor(db, silent);
  scheduler = new MaintenanceScheduler(db, silent);
  const ctc = new ContinuousThermalCalibration(db, silent);
  pmctc = new PMCTCEngine(db, silent, monitor, scheduler, ctc);
});

after(() => { db?.close(); });

describe('PMCTCEngine', () => {
  it('1. runNodeHealthCheck returns report', () => {
    const report = pmctc.runNodeHealthCheck('sub_dev_f9470');
    assert.ok(report.healthScore >= 0);
    assert.ok(report.deviceProfileId === 'sub_dev_f9470');
    assert.ok(Array.isArray(report.alerts));
  });

  it('2. getNodeStatus returns combined view', () => {
    const status = pmctc.getNodeStatus('sub_dev_f9470');
    assert.ok(status.healthReport);
    assert.ok(Array.isArray(status.pendingMaintenance));
    assert.ok(Array.isArray(status.driftTrend));
    assert.ok(typeof status.productionReady === 'boolean');
  });

  it('3. processPostJobFeedback runs without error', () => {
    // No job exists — should handle gracefully
    assert.doesNotThrow(() => pmctc.processPostJobFeedback('nonexistent'));
  });

  it('4. FSMA without pmCtcEngine still works', async () => {
    const pipeline = new SublimationPipelineService(db, silent);
    const eventLogger = new ManufacturingEventLogger(db, silent);
    const quality = new QualityVerificationService(silent);
    const scanner = new StubVerificationScanner([{ L: 50, a: 20, b: -10 }], 0.1);

    // No pmCtcEngine passed — should still work
    const fsma = new FSMAEngine(db, silent, {
      pipelineService: pipeline,
      eventLogger,
      qualityService: quality,
      printer: new StubTransferPrinter(),
      pressController: new StubHeatPressController(),
      scanner,
    });
    assert.ok(fsma);
  });

  it('5. production readiness reflects maintenance state', () => {
    // Schedule critical maintenance
    scheduler.scheduleMaintenance('sub_dev_f570', 'press_recalibration', 'critical');
    const status = pmctc.getNodeStatus('sub_dev_f570');
    assert.equal(status.productionReady, false);
  });
});
