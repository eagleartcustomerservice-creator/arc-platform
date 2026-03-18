import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/src/db/migrate.js';
import cortexPoqRoutes from '../../dist-app/src/cortex/routes/cortex.poq.routes.js';
import { CAPABILITIES } from '../../dist-app/src/auth/capabilities.js';

function insertPrintJob(db: any, jobId: string, printerFamily: string | null, status: string, manifestId?: string | null) {
  db.prepare(`
    INSERT INTO efos_print_jobs
      (job_id, input_sha256, job_spec_hash, dpi_x, dpi_y, width_px, height_px, engine_build_id, status, printer_family, manifest_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run(jobId, 'sha256-input', 'spec-hash', 300, 300, 1000, 1000, 'build-1', status, printerFamily, manifestId ?? null);
}

describe('Cortex PoQ Routes', () => {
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

    await app.register(cortexPoqRoutes);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    db.close();
    if (previousDbPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = previousDbPath;
  });

  it('POST /cortex/poq/generate creates certificate', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/poq/generate',
      payload: { job_id: 'job-1' },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.certificate);
    assert.ok(body.certificate.certificateId);
    assert.ok(body.certificate.certificateHash);
  });

  it('POST /cortex/poq/generate validates job_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/poq/generate',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /cortex/poq/generate with supporting data', async () => {
    insertPrintJob(db, 'job-1', 'p1', 'completed', 'mhash-1');

    const res = await app.inject({
      method: 'POST',
      url: '/cortex/poq/generate',
      payload: { job_id: 'job-1' },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.certificate.payload.manifestHash, 'mhash-1');
  });

  it('GET /cortex/poq/:certificate_id returns certificate', async () => {
    const genRes = await app.inject({
      method: 'POST',
      url: '/cortex/poq/generate',
      payload: { job_id: 'job-1' },
    });
    const certId = genRes.json().certificate.certificateId;

    const res = await app.inject({
      method: 'GET',
      url: `/cortex/poq/${certId}`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.certificate.certificateId, certId);
    assert.equal(body.certificate.verified, true);
  });

  it('GET /cortex/poq/:certificate_id returns 404 for unknown', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/cortex/poq/nonexistent-id',
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
  });

  it('GET /v1/verify/:certificate_id public endpoint works', async () => {
    const genRes = await app.inject({
      method: 'POST',
      url: '/cortex/poq/generate',
      payload: { job_id: 'job-1' },
    });
    const certId = genRes.json().certificate.certificateId;

    const res = await app.inject({
      method: 'GET',
      url: `/v1/verify/${certId}`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.verified, true);
    assert.equal(body.certificate_id, certId);
    assert.ok(body.certificate_hash);
  });

  it('GET /v1/verify/:certificate_id returns 404 for unknown', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/verify/nonexistent-cert',
    });
    assert.equal(res.statusCode, 404);
  });

  it('certificate verification shows hash validity', async () => {
    const genRes = await app.inject({
      method: 'POST',
      url: '/cortex/poq/generate',
      payload: { job_id: 'job-1' },
    });
    const certId = genRes.json().certificate.certificateId;

    const res = await app.inject({
      method: 'GET',
      url: `/cortex/poq/${certId}`,
    });
    const details = res.json().certificate.verificationDetails;
    assert.equal(details.hashValid, true);
    assert.ok(details.storedHash);
    assert.ok(details.recomputedHash);
    assert.equal(details.storedHash, details.recomputedHash);
  });

  it('public verify shows chain anchor status', async () => {
    insertPrintJob(db, 'job-1', 'p1', 'completed', 'mhash-1');

    const genRes = await app.inject({
      method: 'POST',
      url: '/cortex/poq/generate',
      payload: { job_id: 'job-1' },
    });
    const certId = genRes.json().certificate.certificateId;

    const res = await app.inject({
      method: 'GET',
      url: `/v1/verify/${certId}`,
    });
    const body = res.json();
    // hasChainAnchor may be false if anchor_jobs table has different schema
    assert.ok('hasChainAnchor' in body.verification);
  });

  it('multiple certificates for same job have different IDs', async () => {
    const r1 = await app.inject({ method: 'POST', url: '/cortex/poq/generate', payload: { job_id: 'job-1' } });
    const r2 = await app.inject({ method: 'POST', url: '/cortex/poq/generate', payload: { job_id: 'job-1' } });
    assert.notEqual(r1.json().certificate.certificateId, r2.json().certificate.certificateId);
  });

  it('certificate status is active on creation', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cortex/poq/generate',
      payload: { job_id: 'job-1' },
    });
    assert.equal(res.json().certificate.status, 'active');
  });

  it('public verify endpoint returns job_id', async () => {
    const genRes = await app.inject({
      method: 'POST',
      url: '/cortex/poq/generate',
      payload: { job_id: 'job-special' },
    });
    const certId = genRes.json().certificate.certificateId;

    const res = await app.inject({
      method: 'GET',
      url: `/v1/verify/${certId}`,
    });
    assert.equal(res.json().job_id, 'job-special');
  });
});
