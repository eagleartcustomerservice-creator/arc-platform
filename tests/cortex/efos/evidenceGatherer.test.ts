import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../dist-app/src/db/migrate.js';
import { EvidenceGatherer } from '../../../dist-app/src/cortex/services/efos/EvidenceGatherer.js';

const mockLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, child: () => mockLogger } as any;

// Helper to insert drift state with all NOT NULL cols
function insertDrift(db: any, id: string, printerId: string, deltaE: number | null, qaAt: string | null, profileId: string | null, status: string) {
  db.prepare(`
    INSERT INTO efos_drift_state (drift_state_id, printer_device_id, media_sku, last_delta_e_mean, last_qa_at, profile_id, drift_status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run(id, printerId, 'test-media', deltaE, qaAt, profileId, status);
}

// Helper to insert calibration with all NOT NULL cols
function insertCalibration(db: any, calId: string, status: string, printerId: string, createdAt: string, approvedAt: string | null) {
  db.prepare(`
    INSERT INTO efos_calibration_states
      (cal_id, status, cal_sha256, cal_json, printer_id, media_id, printer_family, ink_set, channelset_id, channelset_sha256, created_at, updated_at, approved_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?)
  `).run(calId, status, 'sha256-test', '{}', printerId, 'media-1', 'family-1', 'CMYK', 'cs-1', 'cs-sha-1', createdAt, approvedAt);
}

// Helper to insert print job with all NOT NULL cols
function insertPrintJob(db: any, jobId: string, printerFamily: string | null, status: string, manifestId?: string | null) {
  db.prepare(`
    INSERT INTO efos_print_jobs
      (job_id, input_sha256, job_spec_hash, dpi_x, dpi_y, width_px, height_px, engine_build_id, status, printer_family, manifest_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run(jobId, 'sha256-input', 'spec-hash', 300, 300, 1000, 1000, 'build-1', status, printerFamily, manifestId ?? null);
}

// Helper to insert incident with all NOT NULL cols
function insertIncident(db: any, incidentId: string, incidentKey: string, kind: string, severity: string, status: string, jobId: string, message: string, createdAt: string) {
  db.prepare(`
    INSERT INTO efos_incidents
      (incident_id, incident_key, kind, severity, status, job_id, message, first_detected_at, last_detected_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(incidentId, incidentKey, kind, severity, status, jobId, message, createdAt, createdAt, createdAt);
}

describe('EvidenceGatherer', () => {
  let db: any;
  let gatherer: EvidenceGatherer;
  let previousDbPath: string | undefined;

  beforeEach(() => {
    previousDbPath = process.env.DB_PATH;
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    gatherer = new EvidenceGatherer(db, mockLogger);
  });

  afterEach(() => {
    db.close();
    if (previousDbPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = previousDbPath;
  });

  it('returns empty drift snapshot for unknown printer', () => {
    const drift = gatherer.getDriftSnapshot('unknown-printer');
    assert.equal(drift.printerId, 'unknown-printer');
    assert.equal(drift.driftDeltaE, null);
    assert.equal(drift.lastMeasuredAt, null);
  });

  it('returns drift data for known printer', () => {
    insertDrift(db, 'ds-1', 'p1', 2.5, '2026-01-01T00:00:00Z', 'prof-1', 'ok');
    const drift = gatherer.getDriftSnapshot('p1');
    assert.equal(drift.driftDeltaE, 2.5);
    assert.equal(drift.profileId, 'prof-1');
  });

  it('returns empty calibration snapshot for unknown printer', () => {
    const cal = gatherer.getCalibrationSnapshot('unknown-printer');
    assert.equal(cal.calibrationId, null);
    assert.equal(cal.ageDays, Infinity);
  });

  it('returns calibration data with age calculation', () => {
    const recentDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    insertCalibration(db, 'cal-1', 'approved', 'p1', recentDate, recentDate);
    const cal = gatherer.getCalibrationSnapshot('p1');
    assert.equal(cal.calibrationId, 'cal-1');
    assert.equal(cal.status, 'approved');
    assert.ok(cal.ageDays >= 4.9 && cal.ageDays <= 5.2);
  });

  it('returns empty incidents for unknown printer', () => {
    const incidents = gatherer.getRecentIncidents('unknown-printer');
    assert.equal(incidents.length, 0);
  });

  it('returns incidents matched by printer_family', () => {
    insertPrintJob(db, 'job-1', 'p1', 'completed');
    insertIncident(db, 'inc-1', 'inc-key-1', 'nozzle', 'warning', 'open', 'job-1', 'Nozzle clog', '2026-01-01T00:00:00Z');

    const incidents = gatherer.getRecentIncidents('p1');
    assert.equal(incidents.length, 1);
    assert.equal(incidents[0].incidentId, 'inc-1');
    assert.equal(incidents[0].kind, 'nozzle');
  });

  it('returns empty print jobs for unknown printer', () => {
    const jobs = gatherer.getRecentPrintJobs('unknown-printer');
    assert.equal(jobs.length, 0);
  });

  it('returns print job data by printer_family', () => {
    insertPrintJob(db, 'job-1', 'p1', 'completed', 'man-123');
    const jobs = gatherer.getRecentPrintJobs('p1');
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].jobId, 'job-1');
    assert.equal(jobs[0].manifestId, 'man-123');
  });

  it('gathers full diagnostic bundle', () => {
    insertDrift(db, 'ds-1', 'p1', 3.2, '2026-01-15T00:00:00Z', 'prof-1', 'warning');
    const recentDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    insertCalibration(db, 'cal-1', 'approved', 'p1', recentDate, recentDate);
    insertPrintJob(db, 'job-1', 'p1', 'completed');

    const bundle = gatherer.gatherFullDiagnosticBundle('p1');
    assert.equal(bundle.printerId, 'p1');
    assert.equal(bundle.drift.driftDeltaE, 3.2);
    assert.equal(bundle.calibration.calibrationId, 'cal-1');
    assert.ok(bundle.gatheredAt);
  });

  it('evidence refs include drift and calibration types', () => {
    insertDrift(db, 'ds-1', 'p1', 1.0, '2026-01-01T00:00:00Z', 'prof-1', 'ok');
    insertCalibration(db, 'cal-1', 'approved', 'p1', new Date().toISOString(), null);

    const bundle = gatherer.gatherFullDiagnosticBundle('p1');
    const types = bundle.evidenceRefs.map((r: any) => r.type);
    assert.ok(types.includes('drift_snapshot'));
    assert.ok(types.includes('calibration_state'));
  });

  it('evidence refs include incident types', () => {
    insertPrintJob(db, 'job-1', 'p1', 'completed');
    insertIncident(db, 'inc-1', 'inc-key-1', 'drift', 'critical', 'open', 'job-1', 'Bad drift', new Date().toISOString());

    const bundle = gatherer.gatherFullDiagnosticBundle('p1');
    const incRefs = bundle.evidenceRefs.filter((r: any) => r.type === 'incident');
    assert.equal(incRefs.length, 1);
    assert.ok(incRefs[0].id.includes('inc-1'));
  });

  it('gracefully handles missing tables', () => {
    const bundle = gatherer.gatherFullDiagnosticBundle('nonexistent-printer');
    assert.equal(bundle.printerId, 'nonexistent-printer');
    assert.equal(bundle.drift.driftDeltaE, null);
    assert.equal(bundle.recentIncidents.length, 0);
    assert.equal(bundle.recentJobs.length, 0);
  });
});
