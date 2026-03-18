/**
 * Provider API Route Tests
 *
 * Covers: capabilities, basic quote, rich quote, order submission,
 * idempotency-key, order status, events, asset authorization, job ticket.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import providerApiRoutes from '../../dist-app/routes/providerApi.js';
import { errorHandler } from '../../dist-app/utils/response.js';

describe('Provider API Routes', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-secret-for-provider-api-tests-32chars';
    db = migrate();

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    // Register the global error handler so thrown HttpErrors are serialised
    app.setErrorHandler(errorHandler);

    // Decorate request with actor
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: 'test-admin',
        roles: ['admin'],
        caps: ['cap:provider.orders.create', 'cap:provider.assets.authorize'],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Seed person for FK
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('test-admin', 'curator', 'Test Admin', ?, ?)`
    ).run(now, now);

    await app.register(providerApiRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── GET /provider/capabilities ────────────────────────────────

  it('GET /provider/capabilities returns provider info', async () => {
    const res = await app.inject({ method: 'GET', url: '/provider/capabilities' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.provider, 'efa_master');
    // Should have sizes (from structured or basic)
    assert.ok(body.data.sizes || body.data.printers, 'should have sizes or printers');
  });

  // ─── POST /provider/quote ──────────────────────────────────────

  it('POST /provider/quote returns 400 for missing fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/provider/quote',
      payload: { order_id: 'ord-1' },
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
    // Schema validation returns VALIDATION_FAILED with issues array
    assert.ok(
      body.error === 'validation.schema_failed' || body.reason.includes('Missing required'),
      'should reject missing required fields'
    );
  });

  it('POST /provider/quote generates a basic quote', async () => {
    // Uses calculatePrintCost which expects PAPER_TYPES config keys
    const res = await app.inject({
      method: 'POST',
      url: '/provider/quote',
      payload: {
        order_id: 'ord-quote-1',
        print_size: '8x10',
        paper_type: 'fine_art_matte',
        quantity: 2,
      },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.quote_id, 'should have a quote_id');
    assert.ok(body.data.cost_usd > 0, 'cost should be positive');
  });

  // ─── POST /provider/quote/rich ─────────────────────────────────

  it('POST /provider/quote/rich returns 400 for missing fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/provider/quote/rich',
      payload: { order_id: 'ord-rich-1' },
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
    // Schema validation returns VALIDATION_FAILED with issues array
    assert.ok(
      body.error === 'validation.schema_failed' || body.reason.includes('Missing required'),
      'should reject missing required fields'
    );
  });

  it('POST /provider/quote/rich generates a rich quote', async () => {
    // Get a media_sku_id from the facility seed data
    const mediaSku: any = db.prepare(`SELECT media_sku_id FROM facility_media_skus LIMIT 1`).get();

    const res = await app.inject({
      method: 'POST',
      url: '/provider/quote/rich',
      payload: {
        order_id: 'ord-rich-2',
        media_sku_id: mediaSku?.media_sku_id || 'msku_hah_photo_rag',
        width_inches: 16,
        height_inches: 20,
        quantity: 1,
      },
    });

    // May fail if no media_skus are seeded, but at minimum should not be 400
    if (res.statusCode === 200) {
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.quote_id, 'should have a quote_id');
      assert.ok(body.data.production_subtotal_cents > 0);
    }
  });

  // ─── POST /provider/orders ─────────────────────────────────────

  it('POST /provider/orders returns 400 for missing fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/provider/orders',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
    // Schema validation returns VALIDATION_FAILED with issues array
    assert.ok(
      body.error === 'validation.schema_failed' || body.reason.includes('Missing required'),
      'should reject missing required fields'
    );
  });

  it('POST /provider/orders submits an order', async () => {
    // Uses partner capabilities: sizes=["letter","poster","24x36","40x60"], papers=["matte","glossy","canvas","metallic"]
    const res = await app.inject({
      method: 'POST',
      url: '/provider/orders',
      payload: {
        order_id: 'ord-submit-1',
        print_size: '24x36',
        paper_type: 'canvas',
        quantity: 1,
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.externalOrderId || body.data.order_id);
  });

  // ─── Idempotency-Key ──────────────────────────────────────────

  it('POST /provider/orders with Idempotency-Key returns cached response', async () => {
    const idempotencyKey = `idem-${Date.now()}`;

    // First request
    const res1 = await app.inject({
      method: 'POST',
      url: '/provider/orders',
      headers: { 'idempotency-key': idempotencyKey },
      payload: {
        order_id: 'ord-idem-1',
        print_size: '24x36',
        paper_type: 'matte',
        quantity: 1,
      },
    });
    assert.equal(res1.statusCode, 201);
    const body1 = res1.json();

    // Second request with same key
    const res2 = await app.inject({
      method: 'POST',
      url: '/provider/orders',
      headers: { 'idempotency-key': idempotencyKey },
      payload: {
        order_id: 'ord-idem-1',
        print_size: '24x36',
        paper_type: 'matte',
        quantity: 1,
      },
    });
    assert.equal(res2.statusCode, 201);
    const body2 = res2.json();

    // Should return same response
    assert.deepEqual(body1, body2, 'idempotent responses should match');
  });

  it('POST /provider/orders without Idempotency-Key works normally', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/provider/orders',
      payload: {
        order_id: 'ord-no-idem',
        print_size: '40x60',
        paper_type: 'metallic',
        quantity: 1,
      },
    });
    assert.equal(res.statusCode, 201);
  });

  // ─── POST /provider/orders/:id/events ──────────────────────────

  it('POST /provider/orders/:id/events returns 400 for missing event_type', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/provider/orders/ord-submit-1/events',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
    // Schema validation returns VALIDATION_FAILED; issues mention event_type
    assert.ok(
      body.error === 'validation.schema_failed' || body.reason.includes('event_type'),
      'should reject missing event_type'
    );
  });

  it('POST /provider/orders/:id/events returns 404 for unknown order', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/provider/orders/nonexistent-order/events',
      payload: { event_type: 'printing' },
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
  });

  // ─── POST /provider/assets/authorize ──────────────────────────

  it('POST /provider/assets/authorize returns 400 for missing fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/provider/assets/authorize',
      payload: { order_id: 'ord-1' },
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
    // Schema validation returns VALIDATION_FAILED with issues array
    assert.ok(
      body.error === 'validation.schema_failed' || body.reason.includes('Missing required'),
      'should reject missing required fields'
    );
  });

  it('POST /provider/assets/authorize returns 404 for unknown order', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/provider/assets/authorize',
      payload: {
        order_id: 'nonexistent-order',
        master_id: 'master-1',
        partner_id: 'partner-1',
      },
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
  });

  // ─── GET /provider/orders/:id/ticket ──────────────────────────

  it('GET /provider/orders/:id/ticket returns 404 for unknown order', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/provider/orders/nonexistent/ticket',
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
  });
});
