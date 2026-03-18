import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../../dist-app/src/db/migrate.js';
import { RecommendationEngine } from '../../../dist-app/src/cortex/services/efos/RecommendationEngine.js';
import { computeRiskScore, type RiskFactors } from '../../../dist-app/src/cortex/services/efos/RiskScorer.js';
import type { DiagnosticBundle } from '../../../dist-app/src/cortex/services/efos/EvidenceGatherer.js';

const mockLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, child: () => mockLogger } as any;

function makeBundleAndRisk(overrides: Partial<{
  driftDeltaE: number | null;
  calibrationAgeDays: number;
  incidentCount: number;
  nozzleHealth: number;
}> = {}): { bundle: DiagnosticBundle; risk: ReturnType<typeof computeRiskScore> } {
  const bundle: DiagnosticBundle = {
    printerId: 'printer-1',
    drift: {
      printerId: 'printer-1',
      driftDeltaE: overrides.driftDeltaE ?? 1.0,
      lastMeasuredAt: '2026-01-01T00:00:00Z',
      profileId: 'prof-1',
      driftStatus: 'ok',
    },
    calibration: {
      printerId: 'printer-1',
      calibrationId: 'cal-1',
      status: 'approved',
      calibratedAt: '2026-01-01T00:00:00Z',
      ageDays: overrides.calibrationAgeDays ?? 5,
    },
    recentIncidents: Array.from({ length: overrides.incidentCount ?? 0 }, (_, i) => ({
      incidentId: `inc-${i}`,
      jobId: 'job-1',
      severity: 'warning',
      kind: 'general',
      message: `Test incident ${i}`,
      createdAt: '2026-01-01T00:00:00Z',
      resolvedAt: null,
    })),
    recentJobs: [],
    evidenceRefs: [],
    gatheredAt: new Date().toISOString(),
  };

  const factors: RiskFactors = {
    calibrationAgeDays: bundle.calibration.ageDays,
    incidentRecurrence: bundle.recentIncidents.length,
    driftSeverity: bundle.drift.driftDeltaE ?? 0,
    nozzleHealth: overrides.nozzleHealth ?? 0.9,
    profileMismatch: 0,
  };

  return { bundle, risk: computeRiskScore(factors) };
}

describe('RecommendationEngine', () => {
  let db: any;
  let engine: RecommendationEngine;
  let previousDbPath: string | undefined;

  beforeEach(() => {
    previousDbPath = process.env.DB_PATH;
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    engine = new RecommendationEngine(db, mockLogger);
  });

  afterEach(() => {
    db.close();
    if (previousDbPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = previousDbPath;
  });

  it('creates recommendation with attestation hash', () => {
    const { bundle, risk } = makeBundleAndRisk();
    const runId = randomUUID();
    const result = engine.createRecommendation(runId, bundle, risk);

    assert.ok(result.recommendationId);
    assert.ok(result.attestationHash);
    assert.equal(result.attestationHash.length, 64);
    assert.ok(result.createdAt);
  });

  it('links recommendation to run', () => {
    const { bundle, risk } = makeBundleAndRisk();
    const runId = randomUUID();
    engine.createRecommendation(runId, bundle, risk);

    const links = engine.getRecommendationsByRun(runId);
    assert.equal(links.length, 1);
    assert.ok(links[0].attestationHash);
  });

  it('categorizes as color_drift for high drift', () => {
    const { bundle, risk } = makeBundleAndRisk({ driftDeltaE: 5.0 });
    const runId = randomUUID();
    const result = engine.createRecommendation(runId, bundle, risk);
    assert.equal(result.payload.category, 'color_drift');
  });

  it('categorizes as calibration_overdue for old calibration', () => {
    const { bundle, risk } = makeBundleAndRisk({ calibrationAgeDays: 45, driftDeltaE: 0.5 });
    const runId = randomUUID();
    const result = engine.createRecommendation(runId, bundle, risk);
    assert.equal(result.payload.category, 'calibration_overdue');
  });

  it('categorizes as recurring_incidents for many incidents', () => {
    const { bundle, risk } = makeBundleAndRisk({ incidentCount: 5, driftDeltaE: 0.5, calibrationAgeDays: 5 });
    const runId = randomUUID();
    const result = engine.createRecommendation(runId, bundle, risk);
    assert.equal(result.payload.category, 'recurring_incidents');
  });

  it('includes suggested actions', () => {
    const { bundle, risk } = makeBundleAndRisk({ driftDeltaE: 5.0 });
    const runId = randomUUID();
    const result = engine.createRecommendation(runId, bundle, risk);
    assert.ok(result.payload.suggestedActions.length > 0);
  });

  it('severity matches risk grade', () => {
    const { bundle, risk } = makeBundleAndRisk({ driftDeltaE: 0.1, nozzleHealth: 0.99 });
    const runId = randomUUID();
    const result = engine.createRecommendation(runId, bundle, risk);
    assert.equal(result.payload.severity, 'info');
  });

  it('multiple recommendations for same run are all linked', () => {
    const runId = randomUUID();
    const { bundle: b1, risk: r1 } = makeBundleAndRisk({ driftDeltaE: 3.5 });
    const { bundle: b2, risk: r2 } = makeBundleAndRisk({ calibrationAgeDays: 60, driftDeltaE: 0.5 });

    engine.createRecommendation(runId, b1, r1);
    engine.createRecommendation(runId, b2, r2);

    const links = engine.getRecommendationsByRun(runId);
    assert.equal(links.length, 2);
  });

  it('returns empty array for unknown run', () => {
    const links = engine.getRecommendationsByRun(randomUUID());
    assert.equal(links.length, 0);
  });

  it('recommendation body contains risk score', () => {
    const { bundle, risk } = makeBundleAndRisk({ driftDeltaE: 2.5 });
    const runId = randomUUID();
    const result = engine.createRecommendation(runId, bundle, risk);
    assert.ok(result.payload.body.includes(String(risk.overallScore)));
  });
});
