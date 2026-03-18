/**
 * Auth Plugin Integration Tests
 *
 * Covers: bearer token extraction, spoofed header stripping,
 * public route passthrough, protected route 401/403,
 * capability enforcement, token enrichment with IP/device.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import authPlugin from '../../dist-app/auth/plugin.js';
import { generateToken } from '../../dist-app/auth/token.js';
import { CAPABILITIES } from '../../dist-app/auth/capabilities.js';

describe('Auth Plugin', () => {
  let app: FastifyInstance;

  before(async () => {
    process.env.JWT_SECRET = 'test-jwt-secret-for-auth-plugin-32chars!!';
    app = Fastify({ logger: false });
    await app.register(authPlugin);

    // Register test routes matching ROUTE_MAP entries
    // GET /health is public
    app.get('/health', async (req) => ({
      ok: true,
      actor: req.actor ? { person_id: req.actor.actor_person_id, caps: req.actor.caps } : null,
    }));

    // GET /health/live is public
    app.get('/health/live', async () => ({ ok: true }));

    await app.ready();
  });

  after(async () => {
    await app.close();
  });

  // ─── Public routes ─────────────────────────────────────────

  it('allows public routes without token', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.actor, null);
  });

  it('public routes accept valid token and enrich actor', async () => {
    const token = generateToken('person-1', [CAPABILITIES.AUTH_ME_READ], ['user']);
    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.actor.person_id, 'person-1');
    assert.ok(body.actor.caps.includes(CAPABILITIES.AUTH_ME_READ));
  });

  it('public routes ignore invalid tokens silently', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { authorization: 'Bearer invalid-token' },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().actor, null);
  });

  // ─── Spoofed header stripping ──────────────────────────────

  it('strips spoofed headers like x-actor-id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: {
        'x-actor-id': 'evil-admin',
        'x-roles': 'admin',
        'x-admin': 'true',
      },
    });
    assert.equal(res.statusCode, 200);
    // Actor should be null since no Bearer token provided
    assert.equal(res.json().actor, null);
  });
});

describe('Auth Plugin - Protected Routes', () => {
  let app: FastifyInstance;
  const metricsScrapeToken = 'test-metrics-scrape-token';

  before(async () => {
    process.env.JWT_SECRET = 'test-jwt-secret-for-auth-plugin-32chars!!';
    process.env.METRICS_SCRAPE_TOKEN = metricsScrapeToken;
    app = Fastify({ logger: false });
    await app.register(authPlugin);

    // These match ROUTE_MAP entries that require auth
    // POST /ops/master-assets requires cap:ops.master_assets.create
    app.post('/ops/master-assets', async (req) => ({
      ok: true,
      actor: { person_id: req.actor?.actor_person_id, ip_ref: req.actor?.ip_ref },
    }));

    app.get('/metrics', async (req) => ({
      ok: true,
      actor: { person_id: req.actor?.actor_person_id, caps: req.actor?.caps ?? [] },
    }));

    await app.ready();
  });

  after(async () => {
    await app.close();
    delete process.env.METRICS_SCRAPE_TOKEN;
  });

  it('returns 401 for protected routes without token', async () => {
    const res = await app.inject({ method: 'POST', url: '/ops/master-assets', payload: {} });
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().error, 'AUTH_REQUIRED');
  });

  it('returns 401 for protected routes with invalid token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/master-assets',
      headers: { authorization: 'Bearer bad-token' },
      payload: {},
    });
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().error, 'INVALID_TOKEN');
  });

  it('returns 403 when token lacks required capability', async () => {
    // Generate token with only AUTH_ME_READ — not enough for master assets create
    const token = generateToken('person-1', [CAPABILITIES.AUTH_ME_READ], ['user']);
    const res = await app.inject({
      method: 'POST',
      url: '/ops/master-assets',
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().error, 'FORBIDDEN');
    assert.equal(res.json().reason, 'CAPABILITY_REQUIRED');
  });

  it('allows access with correct capability', async () => {
    const token = generateToken('person-1', [CAPABILITIES.OPS_MASTER_ASSETS_CREATE], ['operator']);
    const res = await app.inject({
      method: 'POST',
      url: '/ops/master-assets',
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.actor.person_id, 'person-1');
    assert.ok(body.actor.ip_ref); // enriched with IP
  });

  it('rejects non-Bearer auth headers', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/master-assets',
      headers: { authorization: 'Basic dXNlcjpwYXNz' },
      payload: {},
    });
    assert.equal(res.statusCode, 401);
  });

  it('allows /metrics with METRICS_SCRAPE_TOKEN', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/metrics',
      headers: { authorization: `Bearer ${metricsScrapeToken}` },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.actor.person_id, 'system:prometheus');
    assert.ok(body.actor.caps.includes(CAPABILITIES.OPS_METRICS_READ));
  });

  it('rejects invalid METRICS_SCRAPE_TOKEN for /metrics', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/metrics',
      headers: { authorization: 'Bearer wrong-token' },
    });
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().error, 'INVALID_TOKEN');
  });
});
