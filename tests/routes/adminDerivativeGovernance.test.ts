import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import adminDerivativeGovernanceRoutes from '../../dist-app/routes/adminDerivativeGovernance.js';
import { DerivativeRenderingEngine } from '../../dist-app/services/derivativeRenderingEngine.js';

describe('Admin Derivative Governance Routes', () => {
  let db: any;
  let app: ReturnType<typeof Fastify>;
  const mockStorage = {
    readObjectBuffer: async () => Buffer.alloc(100),
    putImmutableBuffer: async () => ({ objectKey: 'test', filePath: 'test', provider: 'local', bucketName: 'b', etag: 'e' }),
    buildContentAddressedKey: () => 'test-key',
  };

  before(async () => {
    db = migrate();
    app = Fastify({ logger: false });
    app.decorate('db', db);

    const engine = new DerivativeRenderingEngine(db, mockStorage, app.log);
    app.decorate('derivativeEngine', engine);
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (req) => {
      (req as any).actor = { person_id: 'test-admin' };
    });

    await app.register(adminDerivativeGovernanceRoutes);
    await app.ready();
  });

  after(async () => {
    await app?.close();
    db?.close();
  });

  beforeEach(() => {
    db.pragma('foreign_keys = OFF');
    db.prepare('DELETE FROM derivative_job_queue').run();
    db.prepare('DELETE FROM asset_derivatives').run();
    db.prepare('DELETE FROM derivative_replan_log').run();

    // Seed config
    db.prepare(`DELETE FROM derivative_global_config`).run();
    db.prepare(`
      INSERT INTO derivative_global_config (config_key, config_value, description) VALUES
        ('worker_enabled', 'true', 'Master switch'),
        ('renderer_commit', 'abc123', 'Commit'),
        ('default_policy_hash', 'policy-v1', 'Policy'),
        ('replan_requires_approval', 'false', 'Approval'),
        ('dlq_auto_threshold', '3', 'DLQ threshold')
    `).run();

    // Seed quotas
    db.prepare(`DELETE FROM derivative_quota_config`).run();
    db.prepare(`
      INSERT INTO derivative_quota_config (quota_id, scope, scope_value, max_concurrent, max_per_hour, max_per_day) VALUES
        ('q_global', 'global', NULL, 10, 500, 5000),
        ('q_interactive', 'priority_class', 'interactive', 5, 200, 2000),
        ('q_standard', 'priority_class', 'standard', 5, 300, 3000),
        ('q_backfill', 'priority_class', 'backfill', 2, 100, 1000)
    `).run();
  });

  function insertDlqJob(overrides: Record<string, any> = {}) {
    const now = new Date().toISOString();
    const jobId = randomUUID();
    db.prepare(`
      INSERT INTO derivative_job_queue (
        job_id, job_type, master_id, priority, state, idempotency_key, payload_json,
        attempts, max_attempts, last_error, priority_class, error_category, dlq_at, dlq_reason,
        created_at, updated_at
      ) VALUES (?, ?, ?, 5, 'dead_letter', ?, '{}', 3, 3, ?, 'standard', ?, ?, ?, ?, ?)
    `).run(
      jobId,
      overrides.job_type || 'render.v1',
      overrides.master_id || randomUUID(),
      randomUUID(),
      overrides.last_error || 'test error',
      overrides.error_category || 'unknown',
      now, 'auto-dlq',
      now, now,
    );
    return jobId;
  }

  // ════════════════════════════════════════════════════════════════════════
  // DLQ ENDPOINTS
  // ════════════════════════════════════════════════════════════════════════

  describe('DLQ', () => {
    it('GET /v1/admin/derivatives/dlq — lists DLQ jobs', async () => {
      insertDlqJob();
      insertDlqJob();

      const res = await app.inject({ method: 'GET', url: '/v1/admin/derivatives/dlq' });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.length, 2);
    });

    it('GET /v1/admin/derivatives/dlq — filters by error_category', async () => {
      insertDlqJob({ error_category: 'deterministic' });
      insertDlqJob({ error_category: 'transient' });

      const res = await app.inject({ method: 'GET', url: '/v1/admin/derivatives/dlq?error_category=deterministic' });
      const body = res.json();
      assert.equal(body.data.length, 1);
      assert.equal(body.data[0].error_category, 'deterministic');
    });

    it('GET /v1/admin/derivatives/dlq/stats — returns stats', async () => {
      insertDlqJob({ error_category: 'deterministic' });
      insertDlqJob({ error_category: 'transient' });

      const res = await app.inject({ method: 'GET', url: '/v1/admin/derivatives/dlq/stats' });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.data.total, 2);
    });

    it('GET /v1/admin/derivatives/dlq/:job_id — gets single job', async () => {
      const jobId = insertDlqJob();

      const res = await app.inject({ method: 'GET', url: `/v1/admin/derivatives/dlq/${jobId}` });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.job_id, jobId);
    });

    it('GET /v1/admin/derivatives/dlq/:job_id — 404 for missing', async () => {
      const res = await app.inject({ method: 'GET', url: `/v1/admin/derivatives/dlq/${randomUUID()}` });
      assert.equal(res.statusCode, 404);
    });

    it('POST /v1/admin/derivatives/dlq/:job_id/retry — retries a job', async () => {
      const jobId = insertDlqJob();

      const res = await app.inject({ method: 'POST', url: `/v1/admin/derivatives/dlq/${jobId}/retry` });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.resolution, 'retried');

      const job = db.prepare('SELECT state FROM derivative_job_queue WHERE job_id = ?').get(jobId) as any;
      assert.equal(job.state, 'pending');
    });

    it('POST /v1/admin/derivatives/dlq/:job_id/skip — skips a job', async () => {
      const jobId = insertDlqJob();

      const res = await app.inject({ method: 'POST', url: `/v1/admin/derivatives/dlq/${jobId}/skip` });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.resolution, 'skipped');
    });

    it('POST /v1/admin/derivatives/dlq/:job_id/resolve — resolves manually', async () => {
      const jobId = insertDlqJob();

      const res = await app.inject({ method: 'POST', url: `/v1/admin/derivatives/dlq/${jobId}/resolve` });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.resolution, 'manual_fix');
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // QUOTA ENDPOINTS
  // ════════════════════════════════════════════════════════════════════════

  describe('Quotas', () => {
    it('GET /v1/admin/derivatives/quotas — lists all quotas', async () => {
      const res = await app.inject({ method: 'GET', url: '/v1/admin/derivatives/quotas' });
      assert.equal(res.statusCode, 200);
      assert.ok(res.json().data.length >= 4);
    });

    it('PUT /v1/admin/derivatives/quotas/:id — updates quota', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/v1/admin/derivatives/quotas/q_global',
        payload: { max_concurrent: 20 },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.updated, true);

      const q = db.prepare('SELECT max_concurrent FROM derivative_quota_config WHERE quota_id = ?').get('q_global') as any;
      assert.equal(q.max_concurrent, 20);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // GLOBAL CONFIG ENDPOINTS
  // ════════════════════════════════════════════════════════════════════════

  describe('Global Config', () => {
    it('GET /v1/admin/derivatives/config — lists all config', async () => {
      const res = await app.inject({ method: 'GET', url: '/v1/admin/derivatives/config' });
      assert.equal(res.statusCode, 200);
      assert.ok(res.json().data.length >= 5);
    });

    it('PUT /v1/admin/derivatives/config/:key — updates config', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/v1/admin/derivatives/config/renderer_commit',
        payload: { value: 'new-commit-xyz' },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.value, 'new-commit-xyz');
    });

    it('PUT /v1/admin/derivatives/config/:key — rejects without value', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/v1/admin/derivatives/config/renderer_commit',
        payload: {},
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // REPLAN ENDPOINTS
  // ════════════════════════════════════════════════════════════════════════

  describe('Replan', () => {
    it('POST /v1/admin/derivatives/replan/analyze — creates impact analysis', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/admin/derivatives/replan/analyze',
        payload: { trigger_type: 'manual', scope_type: 'all' },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.ok(body.data.replan_id);
      assert.ok(body.data.impact);
      assert.ok(typeof body.data.impact.stale_count === 'number');
    });

    it('POST /v1/admin/derivatives/replan/analyze — 400 without trigger_type', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/admin/derivatives/replan/analyze',
        payload: { scope_type: 'all' },
      });
      assert.equal(res.statusCode, 400);
    });

    it('POST /v1/admin/derivatives/replan/:id/approve — approves a replan', async () => {
      // Create a replan first
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/admin/derivatives/replan/analyze',
        payload: { trigger_type: 'manual', scope_type: 'all' },
      });
      const replanId = createRes.json().data.replan_id;

      const res = await app.inject({
        method: 'POST',
        url: `/v1/admin/derivatives/replan/${replanId}/approve`,
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.status, 'approved');
    });

    it('POST /v1/admin/derivatives/replan/:id/execute — executes a replan', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/admin/derivatives/replan/analyze',
        payload: { trigger_type: 'manual', scope_type: 'all' },
      });
      const replanId = createRes.json().data.replan_id;

      const res = await app.inject({
        method: 'POST',
        url: `/v1/admin/derivatives/replan/${replanId}/execute`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.ok(typeof body.data.jobs_enqueued === 'number');
    });

    it('POST /v1/admin/derivatives/replan/:id/cancel — cancels a replan', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/admin/derivatives/replan/analyze',
        payload: { trigger_type: 'manual', scope_type: 'all' },
      });
      const replanId = createRes.json().data.replan_id;

      const res = await app.inject({
        method: 'POST',
        url: `/v1/admin/derivatives/replan/${replanId}/cancel`,
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.status, 'cancelled');
    });

    it('GET /v1/admin/derivatives/replan — lists replans', async () => {
      // Create 2 replans
      await app.inject({
        method: 'POST',
        url: '/v1/admin/derivatives/replan/analyze',
        payload: { trigger_type: 'manual', scope_type: 'all' },
      });
      await app.inject({
        method: 'POST',
        url: '/v1/admin/derivatives/replan/analyze',
        payload: { trigger_type: 'renderer_upgrade', scope_type: 'all' },
      });

      const res = await app.inject({ method: 'GET', url: '/v1/admin/derivatives/replan' });
      assert.equal(res.statusCode, 200);
      assert.ok(res.json().data.length >= 2);
    });

    it('GET /v1/admin/derivatives/replan/:id — gets specific replan', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/admin/derivatives/replan/analyze',
        payload: { trigger_type: 'manual', scope_type: 'all' },
      });
      const replanId = createRes.json().data.replan_id;

      const res = await app.inject({
        method: 'GET',
        url: `/v1/admin/derivatives/replan/${replanId}`,
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.replan_id, replanId);
    });

    it('GET /v1/admin/derivatives/replan/:id — 404 for missing', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v1/admin/derivatives/replan/${randomUUID()}`,
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // IDENTITY & STALENESS
  // ════════════════════════════════════════════════════════════════════════

  describe('Identity & Staleness', () => {
    it('GET /v1/admin/derivatives/stale — finds stale derivatives', async () => {
      const res = await app.inject({ method: 'GET', url: '/v1/admin/derivatives/stale' });
      assert.equal(res.statusCode, 200);
      assert.ok(typeof res.json().data.stale_count === 'number');
    });

    it('GET /v1/admin/derivatives/:id/identity — checks derivative identity', async () => {
      const derivId = randomUUID();
      const masterId = randomUUID();

      db.prepare(`
        INSERT INTO asset_derivatives (
          derivative_id, master_id, spec_key, spec_version, status, renderer_version,
          source_sha256, derivative_identity_hash, is_active
        ) VALUES (?, ?, 'thumb_512', 1, 'ready', 'old-commit', 'sha256-test', 'old-hash', 1)
      `).run(derivId, masterId);

      const res = await app.inject({
        method: 'GET',
        url: `/v1/admin/derivatives/${derivId}/identity`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.ok(typeof body.data.stale === 'boolean');
    });
  });
});
