/**
 * Provider Webhook + Provider API Tests
 *
 * Tests inbound partner webhook handler and provider API v1 endpoints.
 * Uses Fastify inject() for HTTP-level testing without a real server.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { errorHandler } from '../../dist-app/utils/response.js';

// Build a minimal Fastify app with just the routes under test
async function buildTestApp() {
  const { default: Fastify } = await import('fastify');
  const { default: providerWebhookRoutes } = await import('../../dist-app/routes/providerWebhooks.js');
  const { default: providerApiRoutes } = await import('../../dist-app/routes/providerApi.js');

  const db = migrate();
  db.pragma('foreign_keys = OFF');

  const app = Fastify({ logger: false });
  app.decorate('db', db);
  app.setErrorHandler(errorHandler);

  await app.register(providerWebhookRoutes);
  await app.register(providerApiRoutes);

  await app.ready();
  return { app, db };
}

describe('Provider Webhooks', () => {
  let app: any;
  let db: any;
  const now = new Date().toISOString();
  const webhookSecret = 'test-webhook-secret-12345';

  before(async () => {
    process.env.NODE_ENV = 'test';
    // Set JWT_SECRET for asset authorization tests
    process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars-long';

    const result = await buildTestApp();
    app = result.app;
    db = result.db;

    // Add webhook_secret to EFA master lab partner
    db.prepare(
      `UPDATE print_partners SET webhook_secret = ? WHERE partner_id = 'partner_efa_master'`
    ).run(webhookSecret);

    // Seed a requester person
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('wh-requester', 'collector', 'Webhook Test Requester', ?, ?)`
    ).run(now, now);

    // Seed a print order that webhooks can update
    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, quantity, print_size, paper_type, status,
         partner_id, partner_order_id, partner_status, created_at, updated_at)
       VALUES ('wh-order-1', 'wh-requester', 2, '24x36', 'matte', 'print_job_issued',
               'partner_efa_master', 'EFA-WH001', 'accepted', ?, ?)`
    ).run(now, now);
  });

  // ─────────────────────────────────────────────────────
  // Webhook Tests
  // ─────────────────────────────────────────────────────

  it('returns 404 for unknown partner', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/print-partner/partner_nonexistent',
      payload: { event: 'order.received' },
    });
    assert.equal(res.statusCode, 404);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, false);
    assert.equal(body.error, 'PARTNER_NOT_FOUND');
  });

  it('returns 401 when signature missing (partner has webhook_secret)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/print-partner/partner_efa_master',
      payload: { event: 'order.received', partner_order_id: 'EFA-WH001' },
      // No X-ARC-Signature header
    });
    assert.equal(res.statusCode, 401);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, false);
    assert.equal(body.error, 'MISSING_SIGNATURE');
  });

  it('returns 401 for invalid signature', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/print-partner/partner_efa_master',
      payload: { event: 'order.received', partner_order_id: 'EFA-WH001' },
      headers: { 'x-arc-signature': 'invalid-signature-123' },
    });
    assert.equal(res.statusCode, 401);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, false);
    assert.equal(body.error, 'INVALID_SIGNATURE');
  });

  it('returns 200 and logs webhook for valid payload with correct signature', async () => {
    const payload = { event: 'order.printing', partner_order_id: 'EFA-WH001' };
    const payloadStr = JSON.stringify(payload);
    const signature = createHmac('sha256', webhookSecret).update(payloadStr).digest('hex');

    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/print-partner/partner_efa_master',
      payload,
      headers: {
        'x-arc-signature': signature,
        'content-type': 'application/json',
      },
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.received, true);
    assert.ok(body.webhook_id, 'should return a webhook_id');

    // Verify webhook was logged
    const log = db.prepare(
      `SELECT * FROM partner_webhook_log WHERE webhook_id = ?`
    ).get(body.webhook_id) as any;
    assert.ok(log, 'webhook should be logged');
    assert.equal(log.partner_id, 'partner_efa_master');
    assert.equal(log.event_type, 'order.printing');
  });

  it('updates order partner_status and status when transition is valid', async () => {
    // order.accepted maps to 'claimed', which is a valid transition from 'print_job_issued'
    const payload = { event: 'order.accepted', partner_order_id: 'EFA-WH001', tracking_number: 'TRK-12345' };
    const payloadStr = JSON.stringify(payload);
    const signature = createHmac('sha256', webhookSecret).update(payloadStr).digest('hex');

    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/print-partner/partner_efa_master',
      payload,
      headers: {
        'x-arc-signature': signature,
        'content-type': 'application/json',
      },
    });

    assert.equal(res.statusCode, 200);

    // Verify the order was updated — state machine allows print_job_issued → claimed
    const order = db.prepare(
      `SELECT status, partner_status, partner_tracking_number FROM print_orders WHERE order_id = 'wh-order-1'`
    ).get() as any;
    assert.equal(order.partner_status, 'claimed', 'partner_status should be updated to claimed');
    assert.equal(order.status, 'claimed', 'order status should advance to claimed');
    assert.equal(order.partner_tracking_number, 'TRK-12345', 'tracking number should be set');
  });

  // ─────────────────────────────────────────────────────
  // Provider API Tests
  // ─────────────────────────────────────────────────────

  it('GET /provider/capabilities returns sizes, papers, and regions', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/provider/capabilities',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.ok(body.ok, 'response should be ok');
    const data = body.data;
    assert.equal(data.provider, 'efa_master');
    assert.ok(Array.isArray(data.sizes), 'sizes should be an array');
    assert.ok(Array.isArray(data.papers), 'papers should be an array');
    assert.ok(Array.isArray(data.regions), 'regions should be an array');
    assert.ok(data.sizes.includes('24x36'), 'should support 24x36');
  });

  it('POST /provider/assets/authorize issues scoped token for valid order', async () => {
    // First, create an order in a valid state
    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, quantity, print_size, paper_type, status, created_at, updated_at)
       VALUES ('auth-order-1', 'wh-requester', 1, '24x36', 'matte', 'print_job_issued', ?, ?)`
    ).run(now, now);

    const res = await app.inject({
      method: 'POST',
      url: '/provider/assets/authorize',
      payload: {
        order_id: 'auth-order-1',
        master_id: 'auth-master-1',
        partner_id: 'partner_efa_master',
        scope: 'print_file',
      },
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.ok(body.ok, 'response should be ok');
    const data = body.data;
    assert.ok(data.token, 'should return a token');
    assert.ok(data.token.includes('.'), 'token should have payload.signature format');
    assert.ok(data.expires_at, 'should return expires_at');
    assert.equal(data.scope, 'print_file');
    assert.equal(data.order_id, 'auth-order-1');
    assert.equal(data.partner_id, 'partner_efa_master');
  });

  it('POST /provider/assets/authorize rejects order in wrong state', async () => {
    // Create an order that's already completed
    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, quantity, print_size, paper_type, status, created_at, updated_at)
       VALUES ('auth-order-done', 'wh-requester', 1, '24x36', 'matte', 'completed', ?, ?)`
    ).run(now, now);

    const res = await app.inject({
      method: 'POST',
      url: '/provider/assets/authorize',
      payload: {
        order_id: 'auth-order-done',
        master_id: 'auth-master-1',
        partner_id: 'partner_efa_master',
      },
    });

    assert.equal(res.statusCode, 422);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, false, 'response should indicate failure');
    assert.ok(body.reason.includes('completed'), 'error should mention current state');
  });
});
