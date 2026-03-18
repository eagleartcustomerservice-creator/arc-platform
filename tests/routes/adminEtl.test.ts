/**
 * Admin ETL Route Tests — Sprint 7
 *
 * Covers:
 *   GET  /admin/etl/jobs                — list jobs (with filters)
 *   GET  /admin/etl/jobs/:run_id        — single job detail
 *   POST /admin/etl/jobs/:run_id/replay — requeue a deadletter job
 *   GET  /admin/etl/stats               — aggregate counts by status
 *   GET  /admin/etl/verify-cache/stats  — verify cache stats
 *
 * Uses Fastify inject() with cap-decorated actor.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import adminEtlRoutes from '../../dist-app/routes/adminEtl.js';

let app: FastifyInstance;
let db: any;
const now = new Date().toISOString();

// Track run IDs seeded for test isolation
let deadletterRunId: string;
let succeededRunId: string;
let failedRunId: string;

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  // Seed job_runs rows for testing
  const insertRun = db.prepare(`
    INSERT INTO job_runs
      (run_id, job_name, entity_type, entity_id, idempotency_key,
       status, attempts, created_at, updated_at)
    VALUES (?, ?, 'entity', ?, ?, ?, 1, ?, ?)
  `);

  deadletterRunId = 'run-dl-test-001';
  succeededRunId  = 'run-ok-test-001';
  failedRunId     = 'run-fail-test-001';

  insertRun.run(
    deadletterRunId,
    'etl.test.deadletter.v1',
    'entity-dl-1',
    `etl.test.deadletter.v1|entity:entity-dl-1|v1`,
    'deadletter',
    now, now,
  );

  insertRun.run(
    succeededRunId,
    'etl.test.succeeded.v1',
    'entity-ok-1',
    `etl.test.succeeded.v1|entity:entity-ok-1|v1`,
    'succeeded',
    now, now,
  );

  insertRun.run(
    failedRunId,
    'etl.test.failed.v1',
    'entity-fail-1',
    `etl.test.failed.v1|entity:entity-fail-1|v1`,
    'failed',
    now, now,
  );

  // Update deadletter row to have a reason
  db.prepare(`UPDATE job_runs SET deadletter_reason = 'E_INPUT_INVALID' WHERE run_id = ?`)
    .run(deadletterRunId);

  // Build Fastify app with ETL admin routes + full cap set
  app = Fastify({ logger: false });
  (app as any).decorate('db', db);
  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: 'etl-admin-user',
      roles: ['admin'],
      caps: ['cap:etl.admin'],
      scopes: ['admin'],
      ip_ref: '127.0.0.1',
      device_ref: 'test',
      session_id: 'sess-etl-test',
    };
  });

  await app.register(adminEtlRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

// ════════════════════════════════════════════════════════════════
// GET /admin/etl/jobs
// ════════════════════════════════════════════════════════════════

describe('GET /admin/etl/jobs', () => {
  it('returns 200 with all jobs by default', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/etl/jobs' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(Array.isArray(body.jobs));
    assert.ok(typeof body.total === 'number');
    assert.ok(body.total >= 3, 'should have at least our 3 seeded jobs');
  });

  it('filters by status=succeeded', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/etl/jobs?status=succeeded',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    for (const j of body.jobs) {
      assert.equal(j.status, 'succeeded');
    }
  });

  it('filters by status=deadletter', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/etl/jobs?status=deadletter',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.jobs.length >= 1);
    for (const j of body.jobs) {
      assert.equal(j.status, 'deadletter');
    }
  });

  it('filters by job_name_prefix', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/etl/jobs?job_name_prefix=etl.test.deadletter',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.jobs.length >= 1);
    for (const j of body.jobs) {
      assert.ok(j.job_name.startsWith('etl.test.deadletter'));
    }
  });

  it('filters by entity_id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/etl/jobs?entity_id=entity-ok-1',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.jobs.length >= 1);
    for (const j of body.jobs) {
      assert.equal(j.entity_id, 'entity-ok-1');
    }
  });

  it('respects limit parameter', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/etl/jobs?limit=2',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.jobs.length <= 2);
  });

  it('returns 400 for invalid limit', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/etl/jobs?limit=999',
    });
    assert.equal(res.statusCode, 400);
  });

  it('returns 400 for non-numeric limit', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/etl/jobs?limit=abc',
    });
    assert.equal(res.statusCode, 400);
  });
});

// ════════════════════════════════════════════════════════════════
// GET /admin/etl/stats
// ════════════════════════════════════════════════════════════════

describe('GET /admin/etl/stats', () => {
  it('returns 200 with stats object and total', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/etl/stats' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(typeof body.stats === 'object');
    assert.ok(typeof body.total === 'number');
    assert.ok(body.total >= 3, 'should count at least 3 seeded jobs');
  });

  it('stats includes succeeded, deadletter, and failed keys', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/etl/stats' });
    const body = res.json();
    assert.ok(body.stats.succeeded >= 1);
    assert.ok(body.stats.deadletter >= 1);
    assert.ok(body.stats.failed >= 1);
  });

  it('total equals sum of all status counts', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/etl/stats' });
    const body = res.json();
    const sum = Object.values(body.stats as Record<string, number>).reduce(
      (acc, v) => acc + Number(v),
      0,
    );
    assert.equal(body.total, sum);
  });
});

// ════════════════════════════════════════════════════════════════
// GET /admin/etl/jobs/:run_id
// ════════════════════════════════════════════════════════════════

describe('GET /admin/etl/jobs/:run_id', () => {
  it('returns 200 with full job detail', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/etl/jobs/${succeededRunId}`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.job);
    assert.equal(body.job.run_id, succeededRunId);
    assert.equal(body.job.status, 'succeeded');
  });

  it('includes deadletter_reason for deadletter jobs', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/etl/jobs/${deadletterRunId}`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.job.status, 'deadletter');
    assert.equal(body.job.deadletter_reason, 'E_INPUT_INVALID');
  });

  it('returns 404 for nonexistent run_id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/etl/jobs/run-does-not-exist',
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.ok(body.error);
  });
});

// ════════════════════════════════════════════════════════════════
// POST /admin/etl/jobs/:run_id/replay
// ════════════════════════════════════════════════════════════════

describe('POST /admin/etl/jobs/:run_id/replay', () => {
  it('returns 200 and requeues a deadletter job', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/etl/jobs/${deadletterRunId}/replay`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.run_id, deadletterRunId);
    assert.equal(body.status, 'queued');
  });

  it('job is now queued in DB after replay', async () => {
    const row = db.prepare(`SELECT status, force_replay FROM job_runs WHERE run_id = ?`)
      .get(deadletterRunId) as any;
    assert.equal(row.status, 'queued');
    assert.equal(row.force_replay, 1);
  });

  it('returns 404 for nonexistent run_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/etl/jobs/run-does-not-exist/replay',
    });
    assert.equal(res.statusCode, 404);
  });

  it('returns 409 when replaying a non-deadletter job', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/etl/jobs/${succeededRunId}/replay`,
    });
    assert.equal(res.statusCode, 409);
    const body = res.json();
    assert.ok(body.error);
    assert.equal(body.current_status, 'succeeded');
  });

  it('returns 409 when replaying a failed (not deadletter) job', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/etl/jobs/${failedRunId}/replay`,
    });
    assert.equal(res.statusCode, 409);
    const body = res.json();
    assert.equal(body.current_status, 'failed');
  });
});

// ════════════════════════════════════════════════════════════════
// GET /admin/etl/verify-cache/stats
// ════════════════════════════════════════════════════════════════

describe('GET /admin/etl/verify-cache/stats', () => {
  it('returns 200 with stats object', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/etl/verify-cache/stats',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(typeof body.total === 'number');
    assert.ok(typeof body.stale === 'number');
    assert.ok(typeof body.fresh === 'number');
    assert.equal(body.total, body.stale + body.fresh);
  });

  it('oldest_built_at is null or a valid ISO string', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/etl/verify-cache/stats',
    });
    const body = res.json();
    if (body.oldest_built_at !== null) {
      assert.ok(!isNaN(Date.parse(body.oldest_built_at)));
    }
  });
});
