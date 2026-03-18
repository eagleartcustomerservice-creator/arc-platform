/**
 * Webhook Route Tests
 *
 * Tests for POST /webhooks/stripe covering:
 * - Missing stripe-signature header
 * - Empty stripe-signature header
 * - Stripe disabled behaviour (returns { received: true, ignored: true })
 * - Route registration verification
 *
 * The route creates a StripeServiceImpl internally. When STRIPE_ENABLED and
 * STRIPE_SECRET_KEY are absent, isEnabled() returns false and the handler
 * short-circuits to the "ignored" response path.
 *
 * We register only the webhook plugin against a lightweight Fastify instance
 * decorated with a migrated test DB.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import webhookRoutes from '../../dist-app/routes/webhooks.js';

describe('Webhook Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';

    // Ensure Stripe is disabled so the handler takes the "ignored" path
    delete process.env.STRIPE_ENABLED;
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;

    // Migrate in-memory DB
    db = migrate();

    // Build a minimal Fastify instance with just the webhook route
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    await app.register(webhookRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ---------------------------------------------------------------
  // 1. Missing stripe-signature header returns 400
  // ---------------------------------------------------------------
  it('should return 400 when stripe-signature header is missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      payload: '{"type":"payment_intent.succeeded"}',
      headers: { 'content-type': 'application/json' },
    });

    assert.equal(res.statusCode, 400);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, false);
    assert.equal(body.error, 'MISSING_SIGNATURE');
    assert.ok(
      body.reason && body.reason.toLowerCase().includes('stripe-signature'),
      `expected reason about stripe-signature, got: ${body.reason}`
    );
  });

  // ---------------------------------------------------------------
  // 2. Empty stripe-signature header returns 400
  // ---------------------------------------------------------------
  it('should return 400 when stripe-signature header is empty string', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      payload: '{"type":"payment_intent.succeeded"}',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': '',
      },
    });

    assert.equal(res.statusCode, 400);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, false);
    assert.equal(body.error, 'MISSING_SIGNATURE');
    assert.ok(
      body.reason && body.reason.toLowerCase().includes('stripe-signature'),
      `expected reason about stripe-signature, got: ${body.reason}`
    );
  });

  // ---------------------------------------------------------------
  // 3. Whitespace-only stripe-signature header returns 400
  // ---------------------------------------------------------------
  it('should return 400 when stripe-signature header is whitespace only', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      payload: '{"type":"payment_intent.succeeded"}',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': '   ',
      },
    });

    assert.equal(res.statusCode, 400);
    const body = JSON.parse(res.payload);
    assert.ok(
      body.error,
      'response should contain an error field'
    );
  });

  // ---------------------------------------------------------------
  // 4. Stripe disabled returns 200 with { received: true, ignored: true }
  // ---------------------------------------------------------------
  it('should return { received: true, ignored: true } when Stripe is disabled', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      payload: '{"type":"payment_intent.succeeded"}',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': 't=1234567890,v1=abc123',
      },
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.received, true, 'expected received: true');
    assert.equal(body.ignored, true, 'expected ignored: true when Stripe is disabled');
  });

  // ---------------------------------------------------------------
  // 5. POST with valid-looking signature but Stripe disabled still ignored
  // ---------------------------------------------------------------
  it('should ignore a realistic-looking stripe signature when Stripe is disabled', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      payload: JSON.stringify({
        id: 'evt_test_123',
        type: 'payment_intent.payment_failed',
        data: { object: { id: 'pi_test_456' } },
      }),
      headers: {
        'content-type': 'application/json',
        'stripe-signature':
          't=1614960073,v1=5257a869e7ecebeda32affa62cdca3fa51cad7e77a0e56ff536d0ce8e108d8bd',
      },
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.received, true);
    assert.equal(body.ignored, true);
  });

  // ---------------------------------------------------------------
  // 6. Route is registered at the correct path
  // ---------------------------------------------------------------
  it('should have /webhooks/stripe route registered', async () => {
    // Attempt a GET to verify the route exists but rejects wrong method
    const res = await app.inject({
      method: 'GET',
      url: '/webhooks/stripe',
    });

    // Fastify returns 404 for unregistered routes, but 405 (or 404
    // depending on configuration) for wrong-method on registered routes.
    // A POST route definitely won't return 200 for GET.
    // We just confirm it is not a generic 404 by checking the POST works.
    const postRes = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      payload: '{}',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': 'test-sig',
      },
    });

    // With Stripe disabled and a non-empty signature, we should get 200 (ignored)
    assert.equal(postRes.statusCode, 200);
  });

  // ---------------------------------------------------------------
  // 7. Response content type is application/json
  // ---------------------------------------------------------------
  it('should return application/json content type', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      payload: '{"type":"test"}',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': 't=123,v1=abc',
      },
    });

    assert.equal(res.statusCode, 200);
    assert.ok(
      res.headers['content-type']?.toString().includes('application/json'),
      `expected application/json content type, got: ${res.headers['content-type']}`
    );
  });

  // ---------------------------------------------------------------
  // 8. Unknown URL under /webhooks returns 404
  // ---------------------------------------------------------------
  it('should return 404 for unknown webhook endpoints', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/unknown',
      payload: '{}',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': 'test-sig',
      },
    });

    assert.equal(res.statusCode, 404);
  });
});
