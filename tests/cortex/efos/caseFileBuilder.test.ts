import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../../dist-app/src/db/migrate.js';
import { CaseFileBuilder } from '../../../dist-app/src/cortex/services/efos/CaseFileBuilder.js';
import { computeRiskScore, type RiskFactors } from '../../../dist-app/src/cortex/services/efos/RiskScorer.js';
import type { DiagnosticBundle } from '../../../dist-app/src/cortex/services/efos/EvidenceGatherer.js';

const mockLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, child: () => mockLogger } as any;

function makeBundle(overrides: Partial<{ driftDeltaE: number; calibrationAgeDays: number; incidents: Array<{ kind: string; message: string }> }> = {}): DiagnosticBundle {
  return {
    printerId: 'printer-1',
    drift: { printerId: 'printer-1', driftDeltaE: overrides.driftDeltaE ?? 1.0, lastMeasuredAt: '2026-01-01T00:00:00Z', profileId: 'prof-1', driftStatus: 'ok' },
    calibration: { printerId: 'printer-1', calibrationId: 'cal-1', status: 'approved', calibratedAt: '2026-01-01T00:00:00Z', ageDays: overrides.calibrationAgeDays ?? 5 },
    recentIncidents: (overrides.incidents ?? []).map((inc, i) => ({
      incidentId: `inc-${i}`,
      jobId: 'job-1',
      severity: 'warning',
      kind: inc.kind,
      message: inc.message,
      createdAt: '2026-01-01T00:00:00Z',
      resolvedAt: null,
    })),
    recentJobs: [],
    evidenceRefs: [],
    gatheredAt: new Date().toISOString(),
  };
}

describe('CaseFileBuilder', () => {
  let db: any;
  let builder: CaseFileBuilder;
  let previousDbPath: string | undefined;

  beforeEach(() => {
    previousDbPath = process.env.DB_PATH;
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    builder = new CaseFileBuilder(db, mockLogger);
  });

  afterEach(() => {
    db.close();
    if (previousDbPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = previousDbPath;
  });

  it('builds case file with evidence hash', () => {
    const bundle = makeBundle();
    const risk = computeRiskScore({ calibrationAgeDays: 5, incidentRecurrence: 0, driftSeverity: 1.0, nozzleHealth: 0.9, profileMismatch: 0 });
    const runId = randomUUID();

    const caseFile = builder.buildCaseFile(runId, null, bundle, risk);
    assert.ok(caseFile.caseFileId);
    assert.equal(caseFile.evidenceHash.length, 64);
    assert.equal(caseFile.status, 'open');
    assert.equal(caseFile.printerId, 'printer-1');
  });

  it('persists and retrieves case file', () => {
    const bundle = makeBundle();
    const risk = computeRiskScore({ calibrationAgeDays: 5, incidentRecurrence: 0, driftSeverity: 1.0, nozzleHealth: 0.9, profileMismatch: 0 });
    const runId = randomUUID();

    const created = builder.buildCaseFile(runId, null, bundle, risk);
    const retrieved = builder.getCaseFile(created.caseFileId);
    assert.ok(retrieved);
    assert.equal(retrieved!.caseFileId, created.caseFileId);
    assert.equal(retrieved!.evidenceHash, created.evidenceHash);
  });

  it('returns null for unknown case file', () => {
    const result = builder.getCaseFile(randomUUID());
    assert.equal(result, null);
  });

  it('infers root cause for severe drift', () => {
    const bundle = makeBundle({ driftDeltaE: 6.0 });
    const risk = computeRiskScore({ calibrationAgeDays: 5, incidentRecurrence: 0, driftSeverity: 6.0, nozzleHealth: 0.9, profileMismatch: 0 });
    const runId = randomUUID();

    const caseFile = builder.buildCaseFile(runId, null, bundle, risk);
    assert.ok(caseFile.rootCauseHypothesis.toLowerCase().includes('drift'));
  });

  it('infers root cause for overdue calibration', () => {
    const bundle = makeBundle({ calibrationAgeDays: 90, driftDeltaE: 0.5 });
    const risk = computeRiskScore({ calibrationAgeDays: 90, incidentRecurrence: 0, driftSeverity: 0.5, nozzleHealth: 0.9, profileMismatch: 0 });
    const runId = randomUUID();

    const caseFile = builder.buildCaseFile(runId, null, bundle, risk);
    assert.ok(caseFile.rootCauseHypothesis.toLowerCase().includes('calibration'));
  });

  it('infers nozzle wear from recurring nozzle incidents', () => {
    const incidents = [
      { kind: 'nozzle', message: 'Nozzle clog detected' },
      { kind: 'nozzle', message: 'Nozzle misfire' },
    ];
    const bundle = makeBundle({ incidents, driftDeltaE: 0.5 });
    const risk = computeRiskScore({ calibrationAgeDays: 5, incidentRecurrence: 2, driftSeverity: 0.5, nozzleHealth: 0.5, profileMismatch: 0 });
    const runId = randomUUID();

    const caseFile = builder.buildCaseFile(runId, null, bundle, risk);
    assert.ok(caseFile.rootCauseHypothesis.toLowerCase().includes('nozzle') || caseFile.rootCauseHypothesis.toLowerCase().includes('printhead'));
  });

  it('suggests pause for critical risk', () => {
    const bundle = makeBundle({ driftDeltaE: 8.0, calibrationAgeDays: 120 });
    const risk = computeRiskScore({ calibrationAgeDays: 120, incidentRecurrence: 10, driftSeverity: 8.0, nozzleHealth: 0.1, profileMismatch: 0.9 });
    const runId = randomUUID();

    const caseFile = builder.buildCaseFile(runId, null, bundle, risk);
    const hasHalt = caseFile.suggestedActions.some((a) => a.toLowerCase().includes('pause') || a.toLowerCase().includes('halt'));
    assert.ok(hasHalt, 'Expected halt/pause action for critical risk');
  });

  it('links incident_id to case file', () => {
    const bundle = makeBundle();
    const risk = computeRiskScore({ calibrationAgeDays: 5, incidentRecurrence: 0, driftSeverity: 1.0, nozzleHealth: 0.9, profileMismatch: 0 });
    const runId = randomUUID();
    const incidentId = randomUUID();

    const caseFile = builder.buildCaseFile(runId, incidentId, bundle, risk);
    assert.equal(caseFile.incidentId, incidentId);
  });
});
