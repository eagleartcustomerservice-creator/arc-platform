import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/src/db/migrate.js';
import cortexEfosRoutes from '../../dist-app/src/cortex/routes/cortex.efos.routes.js';
import { CAPABILITIES } from '../../dist-app/src/auth/capabilities.js';

function insertPrintJob(db: any, jobId: string, printerFamily: string | null, status: string) {
  db.prepare(`
    INSERT INTO efos_print_jobs
      (job_id, input_sha256, job_spec_hash, dpi_x, dpi_y, width_px, height_px, engine_build_id, status, printer_family, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run(jobId, 'sha256-input', 'spec-hash', 300, 300, 1000, 1000, 'build-1', status, printerFamily);
}

function insertDrift(db: any, printerId: string, deltaE: number, qaAt: string) {
  db.prepare(`
    INSERT INTO efos_drift_state (drift_state_id, printer_device_id, media_sku, last_delta_e_mean, last_qa_at, profile_id, drift_status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run(randomUUID(), printerId, 'test-media', deltaE, qaAt, 'prof-1', 'warning');
}

describe('Cortex EFOS Routes', () => {
  let db: any;
  let app: ReturnType<typeof Fastify>;
  let previousDbPath: string | undefined;

  beforeEach(async () => {
    previousDbPath = process.env.DB_PATH;
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorate('requireCapability', () => async () => {});
    app.addHook('onRequest', (request: any, _reply: any, done: () => void) => {
      request.actor = {
        actor_person_id: 'test-person',
        person_id: 'test-person',
        caps: [CAPABILITIES.CORTEX_EFOS_READ, CAPABILITIES.CORTEX_EFOS_WRITE],
      };
      done();
    });

    await app.register(cortexEfosRoutes);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    db.close();
    if (previousDbPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = previousDbPath;
  });

  it('POST /cortex/diagnose returns recommendation', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/diagnose',
      payload: { printer_id: 'printer-1' },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.recommendation);
    assert.ok(body.riskAssessment);
    assert.ok(body.evidence);
  });

  it('POST /cortex/diagnose validates printer_id required', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/diagnose',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /cortex/diagnose with drift data produces drift category', async () => {
    insertDrift(db, 'printer-1', 5.0, '2026-01-01T00:00:00Z');
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/diagnose',
      payload: { printer_id: 'printer-1' },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.recommendation.payload.category, 'color_drift');
  });

  it('GET /cortex/fleet-status returns empty fleet', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/cortex/fleet-status',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.count, 0);
    assert.ok(Array.isArray(body.printers));
  });

  it('GET /cortex/fleet-status returns printers with risk scores', async () => {
    insertPrintJob(db, 'job-1', 'p1', 'completed');
    insertPrintJob(db, 'job-2', 'p2', 'completed');

    const res = await app.inject({
      method: 'GET',
      url: '/cortex/fleet-status',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.count, 2);
    assert.ok(body.printers[0].risk_score !== undefined);
    assert.ok(body.printers[0].risk_grade !== undefined);
  });

  it('POST /cortex/risk-assessment returns risk for printer', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/risk-assessment',
      payload: { printer_id: 'printer-1' },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.riskAssessment);
    assert.ok(body.riskAssessment.grade);
  });

  it('POST /cortex/risk-assessment validates printer_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/risk-assessment',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /cortex/risk-assessment accepts optional nozzle_health', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/risk-assessment',
      payload: { printer_id: 'printer-1', nozzle_health: 0.5 },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.riskAssessment.overallScore > 0);
  });

  it('POST /cortex/case-file creates case file', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/case-file',
      payload: { printer_id: 'printer-1' },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.caseFile);
    assert.ok(body.caseFile.caseFileId);
    assert.ok(body.caseFile.evidenceHash);
  });

  it('POST /cortex/case-file validates printer_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/case-file',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /cortex/case-file with incident_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/case-file',
      payload: { printer_id: 'printer-1', incident_id: 'inc-123' },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.caseFile.incidentId, 'inc-123');
  });

  it('POST /cortex/diagnose includes attestation hash', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/diagnose',
      payload: { printer_id: 'printer-1' },
    });
    const body = res.json();
    assert.ok(body.recommendation.attestationHash);
    assert.equal(body.recommendation.attestationHash.length, 64);
  });

  it('POST /cortex/diagnose recommendation has suggested actions', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/diagnose',
      payload: { printer_id: 'printer-1' },
    });
    const body = res.json();
    assert.ok(body.recommendation.payload.suggestedActions.length > 0);
  });

  it('POST /cortex/case-file evidence bundle contains risk data', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/case-file',
      payload: { printer_id: 'printer-1' },
    });
    const body = res.json();
    assert.ok(body.caseFile.evidenceBundle.riskAssessment);
  });
});
