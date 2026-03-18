/**
 * Manual Settlement + Ops Diagnostics Route Tests
 *
 * Covers: manual-settle, checkout-sessions detail, authz-check.
 *
 * Uses requireAny(CAPABILITIES.OPS_MARKETPLACE_SETTLE) guard.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import manualSettlementRoutes from '../../dist-app/routes/manualSettlement.js';
import opsDiagnosticsRoutes from '../../dist-app/routes/opsDiagnostics.js';
import { errorHandler } from '../../dist-app/utils/response.js';

describe('Manual Settlement Routes', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    app = Fastify({ logger: false });
    app.setErrorHandler(errorHandler);
    (app as any).decorate('db', db);

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: 'ops-user',
        roles: ['admin'],
        caps: ['cap:ops.marketplace.settle'],
        scopes: ['admin'],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
        tier: 'admin',
        email: 'ops@example.com',
        exp: Math.floor(Date.now() / 1000) + 3600,
      };
    });

    await app.register(manualSettlementRoutes);
    await app.register(opsDiagnosticsRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── POST /ops/marketplace/manual-settle ────────────────────

  it('POST /ops/marketplace/manual-settle returns 400 for missing fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/marketplace/manual-settle',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error, 'validation.schema_failed');
  });

  it('POST /ops/marketplace/manual-settle returns 400 for missing payment_method', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/marketplace/manual-settle',
      payload: { checkout_session_id: 'cs-1', payment_reference: 'CHK-123' },
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error, 'validation.schema_failed');
    assert.ok(res.json().reason);
  });

  it('POST /ops/marketplace/manual-settle returns 404 for unknown session', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/marketplace/manual-settle',
      payload: {
        checkout_session_id: 'nonexistent',
        payment_reference: 'CHK-123',
        payment_method: 'check',
      },
    });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().error, 'NOT_FOUND');
  });

  // ─── GET /ops/marketplace/checkout-sessions/:id ─────────────

  it('GET /ops/marketplace/checkout-sessions/:id returns 404 for unknown', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/marketplace/checkout-sessions/nonexistent',
    });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().error, 'NOT_FOUND');
  });

  it('GET /ops/marketplace/checkout-sessions/:id returns session detail', async () => {
    // Seed checkout session
    db.prepare(`
      INSERT OR IGNORE INTO checkout_sessions (session_id, cart_id, person_id, email, status, total_usd, created_at)
      VALUES ('cs-test-1', 'cart-1', 'ops-user', 'ops@example.com', 'pending', 100.00, ?)
    `).run(now);

    const res = await app.inject({
      method: 'GET',
      url: '/ops/marketplace/checkout-sessions/cs-test-1',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.session_id, 'cs-test-1');
    assert.equal(body.data.status, 'pending');
  });

  // ─── Auth guard for settlement ──────────────────────────────

  describe('Auth guards without actor', () => {
    let noAuthApp: FastifyInstance;

    before(async () => {
      const noAuthDb = migrate();
      noAuthDb.pragma('foreign_keys = OFF');
      noAuthApp = Fastify({ logger: false });
      noAuthApp.setErrorHandler(errorHandler);
      (noAuthApp as any).decorate('db', noAuthDb);
      noAuthApp.decorateRequest('actor', undefined);
      await noAuthApp.register(manualSettlementRoutes);
      await noAuthApp.register(opsDiagnosticsRoutes);
      await noAuthApp.ready();
    });

    after(async () => { await noAuthApp.close(); });

    it('POST /ops/marketplace/manual-settle returns 401 without actor', async () => {
      const res = await noAuthApp.inject({
        method: 'POST',
        url: '/ops/marketplace/manual-settle',
        payload: {
          checkout_session_id: 'cs-1',
          payment_reference: 'CHK-123',
          payment_method: 'check',
        },
      });
      assert.equal(res.statusCode, 401);
    });

    it('GET /ops/marketplace/checkout-sessions/:id returns 401 without actor', async () => {
      const res = await noAuthApp.inject({
        method: 'GET',
        url: '/ops/marketplace/checkout-sessions/cs-1',
      });
      assert.equal(res.statusCode, 401);
    });
  });

  // ─── Ops Diagnostics ───────────────────────────────────────

  describe('Ops Diagnostics', () => {
    it('GET /ops/_authz-check returns actor info', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/ops/_authz-check',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.actor.person_id, 'ops-user');
      assert.ok(Array.isArray(body.actor.caps));
      assert.equal(body.actor.tier, 'admin');
    });

    it('GET /ops/_authz-check returns 401 without actor', async () => {
      // Use the no-auth app from parent describe
      const noAuthDb = migrate();
      const noAuthApp = Fastify({ logger: false });
      (noAuthApp as any).decorate('db', noAuthDb);
      noAuthApp.decorateRequest('actor', undefined);
      await noAuthApp.register(opsDiagnosticsRoutes);
      await noAuthApp.ready();

      const res = await noAuthApp.inject({
        method: 'GET',
        url: '/ops/_authz-check',
      });
      assert.equal(res.statusCode, 401);
      assert.equal(res.json().error, 'AUTH_REQUIRED');
      await noAuthApp.close();
      noAuthDb.close();
    });
  });
});
