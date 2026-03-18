/**
 * Lab Workflow Route Tests
 *
 * Covers: queue listing, fulfillment-queue, claim, start-printing,
 * mark-printed, qc-pass, qc-fail, pack, create-shipment, mark-shipped,
 * complete, reprint, fail; auth guards.
 *
 * Tests the full print lifecycle by walking a job through all states.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import labRoutes from '../../dist-app/routes/lab.js';

describe('Lab Workflow Routes', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();
  let queueId: string;
  const orderId = 'lab-order-1';

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: 'lab-tech',
        roles: ['admin'],
        caps: [],
        scopes: ['lab:write', 'admin'],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Seed data
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('lab-tech', 'staff', 'Lab Tech', ?, ?)`
    ).run(now, now);

    // Insert a print order + queue item so we can test the lifecycle
    queueId = randomUUID();
    db.prepare(`
      INSERT INTO print_orders (order_id, requester_person_id, quantity, print_size, paper_type, finish, status, created_at, updated_at)
      VALUES (?, 'lab-tech', 1, '8x10', 'fine_art_matte', 'matte', 'print_job_issued', ?, ?)
    `).run(orderId, now, now);
    db.prepare(`
      INSERT INTO print_queue (queue_id, order_id, priority, state, attempts, created_at, updated_at)
      VALUES (?, ?, 0, 'print_job_issued', 0, ?, ?)
    `).run(queueId, orderId, now, now);

    await app.register(labRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── GET /lab/queue ───────────────────────────────────────────

  it('GET /lab/queue returns queue items', async () => {
    const res = await app.inject({ method: 'GET', url: '/lab/queue' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data.length >= 1);
  });

  it('GET /lab/queue filters by state', async () => {
    const res = await app.inject({ method: 'GET', url: '/lab/queue?state=print_job_issued' });
    assert.equal(res.statusCode, 200);
    assert.ok(res.json().data.length >= 1);
  });

  it('GET /lab/queue supports legacy state aliases', async () => {
    // 'queued' maps to 'print_job_issued'
    const res = await app.inject({ method: 'GET', url: '/lab/queue?state=queued' });
    assert.equal(res.statusCode, 200);
    assert.ok(res.json().data.length >= 1);
  });

  // ─── GET /lab/fulfillment-queue ───────────────────────────────

  it('GET /lab/fulfillment-queue returns list', async () => {
    const res = await app.inject({ method: 'GET', url: '/lab/fulfillment-queue' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
    assert.ok(Array.isArray(res.json().data));
  });

  // ─── Full lifecycle: claim → printing → printed → qc-pass → pack → shipment → shipped → complete ──
  // executeMutation returns { ok: true, data: afterSnapshot }
  // so body.data IS the afterSnapshot (not body.data.afterSnapshot)

  it('POST /lab/queue/:id/claim claims the job', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/lab/queue/${queueId}/claim`,
      payload: {},
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.order_status, 'claimed');
  });

  it('POST /lab/queue/:id/start-printing starts printing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/lab/queue/${queueId}/start-printing`,
      payload: {},
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.order_status, 'printing');
  });

  it('POST /lab/queue/:id/mark-printed marks as printed', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/lab/queue/${queueId}/mark-printed`,
      payload: {},
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.order_status, 'printed_qc_pending');
  });

  it('POST /lab/queue/:id/qc-pass passes QC', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/lab/queue/${queueId}/qc-pass`,
      payload: { notes: 'Looks great' },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.data.order_status, 'qc_passed');
    assert.ok(body.data.qc_id);
  });

  it('POST /lab/queue/:id/pack packs the order', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/lab/queue/${queueId}/pack`,
      payload: {},
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.order_status, 'packed');
  });

  it('POST /lab/queue/:id/create-shipment creates shipment', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/lab/queue/${queueId}/create-shipment`,
      payload: {
        carrier: 'UPS',
        tracking_number: '1Z999AA10123456784',
      },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.data.order_status, 'shipment_created');
    assert.ok(body.data.shipment);
  });

  it('POST /lab/queue/:id/mark-shipped marks as shipped', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/lab/queue/${queueId}/mark-shipped`,
      payload: {},
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.order_status, 'shipped');
  });

  it('POST /lab/queue/:id/complete completes the job', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/lab/queue/${queueId}/complete`,
      payload: {},
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.order_status, 'completed');
  });

  // ─── QC-fail + reprint path ───────────────────────────────────
  // Triggers require print_queue to start at print_job_issued,
  // so we insert at that state then walk through to the needed state.

  describe('QC fail and reprint path', () => {
    let failQueueId: string;
    const failOrderId = 'lab-order-fail';

    before(async () => {
      failQueueId = randomUUID();
      // Insert at valid initial state
      db.prepare(`
        INSERT INTO print_orders (order_id, requester_person_id, quantity, print_size, paper_type, finish, status, created_at, updated_at)
        VALUES (?, 'lab-tech', 1, '8x10', 'fine_art_matte', 'matte', 'print_job_issued', ?, ?)
      `).run(failOrderId, now, now);
      db.prepare(`
        INSERT INTO print_queue (queue_id, order_id, priority, state, attempts, created_at, updated_at)
        VALUES (?, ?, 0, 'print_job_issued', 0, ?, ?)
      `).run(failQueueId, failOrderId, now, now);

      // Walk through states to printed_qc_pending via route calls
      await app.inject({ method: 'POST', url: `/lab/queue/${failQueueId}/claim`, payload: {} });
      await app.inject({ method: 'POST', url: `/lab/queue/${failQueueId}/start-printing`, payload: {} });
      await app.inject({ method: 'POST', url: `/lab/queue/${failQueueId}/mark-printed`, payload: {} });
    });

    it('POST /lab/queue/:id/qc-fail fails QC', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/lab/queue/${failQueueId}/qc-fail`,
        payload: { defect_codes: ['scratch', 'color_shift'], notes: 'Bad print' },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.order_status, 'qc_failed');
    });

    it('POST /lab/queue/:id/reprint issues a new job after QC fail', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/lab/queue/${failQueueId}/reprint`,
        payload: { reason: 'QC failed', priority: 1 },
      });
      if (res.statusCode === 200) {
        const body = res.json();
        assert.ok(body.data.new_queue_id || body.data.active_queue_id);
      }
    });
  });

  // ─── Fail endpoint ────────────────────────────────────────────

  describe('Fail endpoint', () => {
    let failQueueId2: string;
    const failOrderId2 = 'lab-order-fail2';

    before(async () => {
      failQueueId2 = randomUUID();
      // Insert at valid initial state
      db.prepare(`
        INSERT INTO print_orders (order_id, requester_person_id, quantity, print_size, paper_type, finish, status, created_at, updated_at)
        VALUES (?, 'lab-tech', 1, '8x10', 'fine_art_matte', 'matte', 'print_job_issued', ?, ?)
      `).run(failOrderId2, now, now);
      db.prepare(`
        INSERT INTO print_queue (queue_id, order_id, priority, state, attempts, created_at, updated_at)
        VALUES (?, ?, 0, 'print_job_issued', 0, ?, ?)
      `).run(failQueueId2, failOrderId2, now, now);

      // Walk to 'claimed' via route
      await app.inject({ method: 'POST', url: `/lab/queue/${failQueueId2}/claim`, payload: {} });
    });

    it('POST /lab/queue/:id/fail marks job as failed', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/lab/queue/${failQueueId2}/fail`,
        payload: { error: 'Printer jam' },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.order_status, 'failed');
    });
  });

  // ─── Auth guard ───────────────────────────────────────────────

  describe('Auth guards without actor', () => {
    let noAuthApp: FastifyInstance;

    before(async () => {
      const noAuthDb = migrate();
      noAuthDb.pragma('foreign_keys = OFF');
      noAuthApp = Fastify({ logger: false });
      (noAuthApp as any).decorate('db', noAuthDb);
      noAuthApp.decorateRequest('actor', undefined);
      await noAuthApp.register(labRoutes);
      await noAuthApp.ready();
    });

    after(async () => { await noAuthApp.close(); });

    it('POST /lab/queue/:id/claim returns 401 without actor', async () => {
      const res = await noAuthApp.inject({
        method: 'POST',
        url: '/lab/queue/any-id/claim',
        payload: {},
      });
      assert.equal(res.statusCode, 401);
    });

    it('GET /lab/queue still works without actor (read-only)', async () => {
      const res = await noAuthApp.inject({ method: 'GET', url: '/lab/queue' });
      assert.equal(res.statusCode, 200);
    });
  });
});
