/**
 * Capture Route Tests
 *
 * Covers: create session, list sessions, get session detail,
 * QC checkpoint, approve session, upload (auth guard).
 *
 * Uses executeMutation for mutations — tests cover both success
 * paths and auth guards.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import captureRoutes from '../../dist-app/routes/capture.js';

describe('Capture Routes', () => {
  let app: FastifyInstance;
  let db: any;
  let sessionId: string;
  const now = new Date().toISOString();

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.STORAGE_PATH = '/tmp/arc-test-captures';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: 'photographer-1',
        roles: ['admin'],
        caps: [],
        scopes: ['capture:create', 'capture:qc', 'capture:approve', 'admin'],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Seed person + master asset for FK
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('photographer-1', 'staff', 'Test Photographer', ?, ?)`
    ).run(now, now);
    db.prepare(
      `INSERT OR IGNORE INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
       VALUES ('master-cap', 'Capture Test', 'photographer-1', 'era1', 'captured', 'active_circulation', ?, ?, ?)`
    ).run('d'.repeat(64), now, now);

    await app.register(captureRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── GET /ops/capture/sessions (empty) ──────────────────────

  it('GET /ops/capture/sessions returns empty list initially', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/capture/sessions' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.pagination);
    assert.ok(typeof body.pagination.total === 'number');
  });

  // ─── POST /ops/capture/sessions ─────────────────────────────

  it('POST /ops/capture/sessions returns 400 for missing master_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/capture/sessions',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /ops/capture/sessions creates a session', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/capture/sessions',
      payload: {
        master_id: 'master-cap',
        session_type: 'standard',
        notes: 'Test session',
      },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.session_id);
    assert.equal(body.data.master_id, 'master-cap');
    assert.equal(body.data.status, 'setup');
    sessionId = body.data.session_id;
  });

  it('POST /ops/capture/sessions rejects unknown master_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/capture/sessions',
      payload: { master_id: 'nonexistent-master' },
    });
    // executeMutation wraps errors
    assert.ok([400, 404, 500].includes(res.statusCode));
  });

  // ─── GET /ops/capture/sessions (with data) ─────────────────

  it('GET /ops/capture/sessions returns created session', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/capture/sessions' });
    assert.equal(res.statusCode, 200);
    assert.ok(res.json().data.length >= 1);
  });

  it('GET /ops/capture/sessions accepts filter params', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/capture/sessions?status=setup&session_type=standard',
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
  });

  // ─── GET /ops/capture/sessions/:id ──────────────────────────

  it('GET /ops/capture/sessions/:id returns 404 for unknown', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/capture/sessions/nonexistent',
    });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().error, 'NOT_FOUND');
  });

  it('GET /ops/capture/sessions/:id returns session detail', async () => {
    if (!sessionId) return;
    const res = await app.inject({
      method: 'GET',
      url: `/ops/capture/sessions/${sessionId}`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.session_id, sessionId);
    assert.ok(Array.isArray(body.data.checkpoints));
    assert.ok(Array.isArray(body.data.files));
  });

  // ─── POST /ops/capture/sessions/:id/qc ─────────────────────

  it('POST /ops/capture/sessions/:id/qc returns 400 for missing fields', async () => {
    if (!sessionId) return;
    const res = await app.inject({
      method: 'POST',
      url: `/ops/capture/sessions/${sessionId}/qc`,
      payload: {},
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /ops/capture/sessions/:id/qc creates checkpoint', async () => {
    if (!sessionId) return;
    const res = await app.inject({
      method: 'POST',
      url: `/ops/capture/sessions/${sessionId}/qc`,
      payload: {
        checkpoint_type: 'color_accuracy',
        passed: true,
        score: 95,
        notes: 'Excellent color accuracy',
      },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.checkpoint_id);
    assert.equal(body.data.session_id, sessionId);
  });

  // ─── POST /ops/capture/sessions/:id/approve ────────────────

  it('POST /ops/capture/sessions/:id/approve approves session', async () => {
    if (!sessionId) return;
    const res = await app.inject({
      method: 'POST',
      url: `/ops/capture/sessions/${sessionId}/approve`,
      payload: {},
    });
    // Should succeed since we added a passing QC checkpoint above
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.status, 'approved');
  });

  // ─── PATCH /ops/capture/sessions/:id/upload (auth guard) ────

  it('PATCH /ops/capture/sessions/:id/upload returns 400 without multipart', async () => {
    if (!sessionId) return;
    const res = await app.inject({
      method: 'PATCH',
      url: `/ops/capture/sessions/${sessionId}/upload`,
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error, 'INVALID_REQUEST');
  });

  // ─── Auth guard ─────────────────────────────────────────────

  describe('Auth guards without actor', () => {
    let noAuthApp: FastifyInstance;

    before(async () => {
      const noAuthDb = migrate();
      noAuthDb.pragma('foreign_keys = OFF');
      noAuthApp = Fastify({ logger: false });
      (noAuthApp as any).decorate('db', noAuthDb);
      noAuthApp.decorateRequest('actor', undefined);
      await noAuthApp.register(captureRoutes);
      await noAuthApp.ready();
    });

    after(async () => { await noAuthApp.close(); });

    it('POST /ops/capture/sessions returns 401 without actor', async () => {
      const res = await noAuthApp.inject({
        method: 'POST',
        url: '/ops/capture/sessions',
        payload: { master_id: 'master-cap' },
      });
      assert.equal(res.statusCode, 401);
    });

    it('GET /ops/capture/sessions still works without actor (read-only)', async () => {
      const res = await noAuthApp.inject({ method: 'GET', url: '/ops/capture/sessions' });
      assert.equal(res.statusCode, 200);
    });
  });
});
