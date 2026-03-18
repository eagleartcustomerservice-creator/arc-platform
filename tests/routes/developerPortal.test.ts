/**
 * Developer Portal Route Tests
 *
 * Covers: developer CRUD, API keys, usage tracking, webhooks,
 * subscriptions, support tickets, dashboard.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import developerPortalRoutes from '../../dist-app/routes/developerPortal.js';

describe('Developer Portal Routes', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    // Seed a person for FK satisfaction
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, full_name, email, identity_type, created_at, updated_at)
       VALUES ('user-route-dev', 'Route Dev', 'rdev@test.com', 'collector', ?, ?)`
    ).run(now, now);

    await app.register(developerPortalRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // Helper: create a developer and return its ID
  async function createDev(userId?: string): Promise<string> {
    const uid = userId || `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, full_name, email, identity_type, created_at, updated_at)
       VALUES (?, ?, ?, 'collector', ?, ?)`
    ).run(uid, uid, `${uid}@test.com`, now, now);

    const res = await app.inject({
      method: 'POST',
      url: '/api/developers',
      payload: { user_id: uid, developer_type: 'individual' },
    });
    return res.json().data.developer_id;
  }

  // ─── Developer Accounts ────────────────────────────────────────

  it('POST /api/developers creates a developer account', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/developers',
      payload: { user_id: 'user-route-dev', developer_type: 'individual' },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.success, true);
    assert.ok(body.data.developer_id.startsWith('dev_'));
    assert.equal(body.data.tier, 'free');
  });

  it('GET /api/developers/:id returns developer', async () => {
    const devId = await createDev();
    const res = await app.inject({ method: 'GET', url: `/api/developers/${devId}` });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.developer_id, devId);
  });

  it('GET /api/developers/:id returns 404 for unknown', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/developers/dev_nonexistent' });
    assert.equal(res.statusCode, 404);
  });

  it('PATCH /api/developers/:id/tier upgrades tier', async () => {
    const devId = await createDev();
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/developers/${devId}/tier`,
      payload: { tier: 'professional' },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.tier, 'professional');
    assert.equal(res.json().data.monthly_quota, 100000);
  });

  it('POST /api/developers/:id/suspend suspends account', async () => {
    const devId = await createDev();
    const res = await app.inject({
      method: 'POST',
      url: `/api/developers/${devId}/suspend`,
    });
    assert.equal(res.statusCode, 200);

    // Verify suspended
    const devRes = await app.inject({ method: 'GET', url: `/api/developers/${devId}` });
    assert.equal(devRes.json().data.account_status, 'suspended');
  });

  // ─── API Keys ──────────────────────────────────────────────────

  it('POST /api/developers/:id/keys creates API key', async () => {
    const devId = await createDev();
    const res = await app.inject({
      method: 'POST',
      url: `/api/developers/${devId}/keys`,
      payload: { key_name: 'Test Key', key_type: 'live' },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.data.api_key.startsWith('arc_live_'));
    assert.ok(body.data.key_id.startsWith('key_'));
  });

  it('GET /api/developers/:id/keys lists keys (no secrets)', async () => {
    const devId = await createDev();
    await app.inject({
      method: 'POST',
      url: `/api/developers/${devId}/keys`,
      payload: { key_name: 'K1', key_type: 'live' },
    });

    const res = await app.inject({ method: 'GET', url: `/api/developers/${devId}/keys` });
    assert.equal(res.statusCode, 200);
    const keys = res.json().data;
    assert.ok(keys.length >= 1);
    // Should not include key_hash
    assert.equal(keys[0].key_hash, undefined);
  });

  it('POST /api/auth/verify-key returns 400 if no api_key', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-key',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /api/auth/verify-key returns 401 for invalid key', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-key',
      payload: { api_key: 'nonexistent_key_000000' },
    });
    assert.equal(res.statusCode, 401);
  });

  it('DELETE /api/developers/:id/keys/:keyId revokes key', async () => {
    const devId = await createDev();
    const createRes = await app.inject({
      method: 'POST',
      url: `/api/developers/${devId}/keys`,
      payload: { key_name: 'Temp', key_type: 'live' },
    });
    const keyId = createRes.json().data.key_id;

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/developers/${devId}/keys/${keyId}`,
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().success, true);
  });

  // ─── Usage & Rate Limiting ─────────────────────────────────────

  it('GET /api/developers/:id/rate-limit returns rate limit info', async () => {
    const devId = await createDev();
    const res = await app.inject({
      method: 'GET',
      url: `/api/developers/${devId}/rate-limit`,
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.allowed, true);
    assert.equal(res.json().data.quotaRemaining, 1000);
  });

  it('GET /api/developers/:id/usage/current returns null when no usage', async () => {
    const devId = await createDev();
    const res = await app.inject({
      method: 'GET',
      url: `/api/developers/${devId}/usage/current`,
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.total_requests, 0);
  });

  // ─── Webhooks ──────────────────────────────────────────────────

  it('POST /api/developers/:id/webhooks creates webhook', async () => {
    const devId = await createDev();
    const res = await app.inject({
      method: 'POST',
      url: `/api/developers/${devId}/webhooks`,
      payload: { url: 'https://example.com/wh', events: ['artwork.created'] },
    });
    assert.equal(res.statusCode, 201);
    assert.ok(res.json().data.endpoint_id.startsWith('wh_'));
  });

  it('GET /api/developers/:id/webhooks lists webhooks (no secrets)', async () => {
    const devId = await createDev();
    await app.inject({
      method: 'POST',
      url: `/api/developers/${devId}/webhooks`,
      payload: { url: 'https://example.com/a', events: ['order.created'] },
    });

    const res = await app.inject({ method: 'GET', url: `/api/developers/${devId}/webhooks` });
    assert.equal(res.statusCode, 200);
    const webhooks = res.json().data;
    assert.ok(webhooks.length >= 1);
    // Secret should be stripped
    assert.equal(webhooks[0].secret, undefined);
  });

  it('DELETE /api/webhooks/:endpointId deletes webhook', async () => {
    const devId = await createDev();
    const createRes = await app.inject({
      method: 'POST',
      url: `/api/developers/${devId}/webhooks`,
      payload: { url: 'https://example.com/del', events: ['order.deleted'] },
    });
    const endpointId = createRes.json().data.endpoint_id;

    const res = await app.inject({ method: 'DELETE', url: `/api/webhooks/${endpointId}` });
    assert.equal(res.statusCode, 200);

    // Verify gone
    const getRes = await app.inject({ method: 'GET', url: `/api/webhooks/${endpointId}` });
    assert.equal(getRes.statusCode, 404);
  });

  // ─── Plans & Subscriptions ─────────────────────────────────────

  it('GET /api/plans returns all available plans', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/plans' });
    assert.equal(res.statusCode, 200);
    const plans = res.json().data;
    assert.ok(plans.length >= 4);
    assert.equal(plans[0].plan_code, 'free');
  });

  it('GET /api/plans/:planCode returns plan details', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/plans/professional' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.plan_code, 'professional');
    assert.ok(Array.isArray(res.json().data.features));
  });

  it('GET /api/plans/:planCode returns 404 for unknown plan', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/plans/platinum' });
    assert.equal(res.statusCode, 404);
  });

  it('POST /api/developers/:id/subscription creates subscription', async () => {
    const devId = await createDev();
    const res = await app.inject({
      method: 'POST',
      url: `/api/developers/${devId}/subscription`,
      payload: { plan_code: 'starter', billing_interval: 'monthly' },
    });
    assert.equal(res.statusCode, 201);
    assert.equal(res.json().data.billing_interval, 'monthly');
    assert.equal(res.json().data.status, 'active');
  });

  it('GET /api/developers/:id/subscription returns active subscription', async () => {
    const devId = await createDev();
    await app.inject({
      method: 'POST',
      url: `/api/developers/${devId}/subscription`,
      payload: { plan_code: 'professional', billing_interval: 'annual' },
    });

    const res = await app.inject({ method: 'GET', url: `/api/developers/${devId}/subscription` });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.billing_interval, 'annual');
  });

  // ─── Support Tickets ───────────────────────────────────────────

  it('POST /api/developers/:id/tickets creates ticket', async () => {
    const devId = await createDev();
    const res = await app.inject({
      method: 'POST',
      url: `/api/developers/${devId}/tickets`,
      payload: { subject: 'Bug', description: 'Something broke', category: 'technical' },
    });
    assert.equal(res.statusCode, 201);
    assert.ok(res.json().data.ticket_id.startsWith('tkt_'));
    assert.equal(res.json().data.status, 'open');
  });

  it('PATCH /api/tickets/:id/status updates ticket status', async () => {
    const devId = await createDev();
    const createRes = await app.inject({
      method: 'POST',
      url: `/api/developers/${devId}/tickets`,
      payload: { subject: 'Issue', description: 'Needs fix', category: 'api' },
    });
    const ticketId = createRes.json().data.ticket_id;

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/tickets/${ticketId}/status`,
      payload: { status: 'resolved' },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.status, 'resolved');
    assert.ok(res.json().data.resolved_at);
  });

  // ─── Dashboard ─────────────────────────────────────────────────

  it('GET /api/developers/:id/dashboard returns complete dashboard', async () => {
    const devId = await createDev();
    const res = await app.inject({
      method: 'GET',
      url: `/api/developers/${devId}/dashboard`,
    });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.ok(data.developer);
    assert.ok(data.stats);
    assert.ok(data.onboarding);
    assert.ok(data.rate_limit);
    assert.equal(data.developer.developer_id, devId);
  });

  it('GET /api/developers/:id/dashboard returns 404 for unknown', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/developers/dev_nonexistent/dashboard',
    });
    assert.equal(res.statusCode, 404);
  });

  // ─── Stats & Onboarding ────────────────────────────────────────

  it('GET /api/developers/:id/stats returns developer stats', async () => {
    const devId = await createDev();
    const res = await app.inject({
      method: 'GET',
      url: `/api/developers/${devId}/stats`,
    });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.equal(data.total_requests, 0);
    assert.equal(data.active_api_keys, 0);
  });

  it('GET /api/developers/:id/onboarding returns progress', async () => {
    const devId = await createDev();
    const res = await app.inject({
      method: 'GET',
      url: `/api/developers/${devId}/onboarding`,
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.completion_percent, 0);
  });
});
