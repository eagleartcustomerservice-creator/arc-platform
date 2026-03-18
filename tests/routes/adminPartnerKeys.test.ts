/**
 * Admin Partner Keys Route Tests
 *
 * Covers all admin partner key + webhook + snapshotter endpoints.
 *
 * POST /admin/partner-keys/issue
 * GET  /admin/partner-keys
 * GET  /admin/partner-keys/stats
 * GET  /admin/partner-keys/:key_id
 * POST /admin/partner-keys/:key_id/suspend
 * POST /admin/partner-keys/:key_id/activate
 * POST /admin/partner-keys/:key_id/revoke
 * POST /admin/partner-keys/:key_id/webhooks
 * GET  /admin/partner-keys/:key_id/webhooks
 * DELETE /admin/partner-webhooks/:subscription_id
 * POST /admin/rights-snapshotter/run
 * GET  /admin/rights-snapshotter/stats
 * GET  /admin/rights-snapshotter/runs
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import adminPartnerKeysRoutes from '../../dist-app/routes/adminPartnerKeys.js';

let app: FastifyInstance;
let db: any;
const now = new Date().toISOString();

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  app = Fastify({ logger: false });
  (app as any).decorate('db', db);
  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: 'apk-admin',
      roles: ['admin'],
      caps: [
        'cap:partner_keys.admin',
        'cap:passport.admin',
      ],
    };
  });

  await app.register(adminPartnerKeysRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
});

// ═══════════════════════════════════════════════════════════════
// ISSUE PARTNER KEYS
// ═══════════════════════════════════════════════════════════════

describe('POST /admin/partner-keys/issue', () => {
  it('201 — issues a partner key with required fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/partner-keys/issue',
      body: { org_name: 'Sotheby\'s', contact_email: 'tech@sothebys.com' },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.key_id);
    assert.ok(body.raw_key?.startsWith('arc_pk_'));
    assert.ok(body.key_prefix?.startsWith('arc_pk_'));
    assert.ok(body.warning); // "Save the raw_key now..."
  });

  it('201 — issues with premium_partner tier', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/partner-keys/issue',
      body: { org_name: 'Christie\'s', contact_email: 'dev@christies.com', rate_limit_tier: 'premium_partner' },
    });
    assert.equal(res.statusCode, 201);
  });

  it('400 — rejects when org_name is missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/partner-keys/issue',
      body: { contact_email: 'missing@org.com' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('400 — rejects when contact_email is missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/partner-keys/issue',
      body: { org_name: 'NoEmailOrg' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('raw_key is different each time', async () => {
    const r1 = await app.inject({
      method: 'POST', url: '/admin/partner-keys/issue',
      body: { org_name: 'UniqOrg1', contact_email: 'u1@u1.com' },
    });
    const r2 = await app.inject({
      method: 'POST', url: '/admin/partner-keys/issue',
      body: { org_name: 'UniqOrg2', contact_email: 'u2@u2.com' },
    });
    assert.notEqual(r1.json().raw_key, r2.json().raw_key);
  });
});

// ═══════════════════════════════════════════════════════════════
// LIST / GET PARTNER KEYS
// ═══════════════════════════════════════════════════════════════

describe('GET /admin/partner-keys', () => {
  it('200 — returns array of keys', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/partner-keys' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(Array.isArray(body.keys));
    assert.ok(typeof body.total === 'number');
  });

  it('key_hash is never exposed in listing', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/partner-keys' });
    for (const k of res.json().keys) {
      assert.equal(k.key_hash, undefined);
    }
  });
});

describe('GET /admin/partner-keys/stats', () => {
  it('200 — returns numeric stats', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/partner-keys/stats' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(typeof body.total_keys === 'number');
    assert.ok(typeof body.active_keys === 'number');
    assert.ok(typeof body.total_subscriptions === 'number');
  });
});

describe('GET /admin/partner-keys/:key_id', () => {
  let keyId: string;
  before(async () => {
    const res = await app.inject({
      method: 'POST', url: '/admin/partner-keys/issue',
      body: { org_name: 'GetByIdOrg', contact_email: 'gbi@gbi.com' },
    });
    keyId = res.json().key_id;
  });

  it('200 — returns key by key_id', async () => {
    const res = await app.inject({ method: 'GET', url: `/admin/partner-keys/${keyId}` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.key.key_id, keyId);
    assert.equal(body.key.key_hash, undefined); // never exposed
  });

  it('404 — returns error for unknown key_id', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/partner-keys/nonexistent-key' });
    assert.equal(res.statusCode, 404);
  });
});

// ═══════════════════════════════════════════════════════════════
// SUSPEND / ACTIVATE / REVOKE
// ═══════════════════════════════════════════════════════════════

describe('POST /admin/partner-keys/:key_id/suspend', () => {
  let keyId: string;
  before(async () => {
    const res = await app.inject({
      method: 'POST', url: '/admin/partner-keys/issue',
      body: { org_name: 'SuspOrg', contact_email: 'susp@susp.com' },
    });
    keyId = res.json().key_id;
  });

  it('200 — suspends the key', async () => {
    const res = await app.inject({ method: 'POST', url: `/admin/partner-keys/${keyId}/suspend` });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().status, 'suspended');
  });

  it('404 — unknown key', async () => {
    const res = await app.inject({ method: 'POST', url: '/admin/partner-keys/unknown/suspend' });
    assert.equal(res.statusCode, 404);
  });
});

describe('POST /admin/partner-keys/:key_id/activate', () => {
  let keyId: string;
  before(async () => {
    const issued = await app.inject({
      method: 'POST', url: '/admin/partner-keys/issue',
      body: { org_name: 'ActOrg', contact_email: 'act@act.com' },
    });
    keyId = issued.json().key_id;
    await app.inject({ method: 'POST', url: `/admin/partner-keys/${keyId}/suspend` });
  });

  it('200 — activates a suspended key', async () => {
    const res = await app.inject({ method: 'POST', url: `/admin/partner-keys/${keyId}/activate` });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().status, 'active');
  });
});

describe('POST /admin/partner-keys/:key_id/revoke', () => {
  let keyId: string;
  before(async () => {
    const issued = await app.inject({
      method: 'POST', url: '/admin/partner-keys/issue',
      body: { org_name: 'RevOrg', contact_email: 'rev@rev.com' },
    });
    keyId = issued.json().key_id;
  });

  it('200 — revokes the key', async () => {
    const res = await app.inject({ method: 'POST', url: `/admin/partner-keys/${keyId}/revoke` });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().status, 'revoked');
  });
});

// ═══════════════════════════════════════════════════════════════
// WEBHOOK SUBSCRIPTIONS
// ═══════════════════════════════════════════════════════════════

describe('POST /admin/partner-keys/:key_id/webhooks', () => {
  let keyId: string;
  before(async () => {
    const issued = await app.inject({
      method: 'POST', url: '/admin/partner-keys/issue',
      body: { org_name: 'WebhookOrg', contact_email: 'wh@wh.com' },
    });
    keyId = issued.json().key_id;
  });

  it('201 — creates a webhook subscription', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/partner-keys/${keyId}/webhooks`,
      body: { webhook_url: 'https://partner.com/events', webhook_secret: 'super-secret-123' },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.subscription?.subscription_id);
    assert.equal(body.subscription.webhook_url, 'https://partner.com/events');
    assert.equal(body.subscription.webhook_secret, undefined); // never exposed
  });

  it('201 — respects custom event_types', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/partner-keys/${keyId}/webhooks`,
      body: {
        webhook_url: 'https://partner.com/revoke',
        webhook_secret: 'sec2',
        event_types: ['passport.revoked'],
      },
    });
    assert.equal(res.statusCode, 201);
    const events = JSON.parse(res.json().subscription.event_types);
    assert.deepStrictEqual(events, ['passport.revoked']);
  });

  it('400 — rejects when webhook_url is missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/partner-keys/${keyId}/webhooks`,
      body: { webhook_secret: 'sec' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('400 — rejects when webhook_secret is missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/partner-keys/${keyId}/webhooks`,
      body: { webhook_url: 'https://partner.com/events' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('404 — returns error for unknown key_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/partner-keys/nonexistent/webhooks',
      body: { webhook_url: 'https://x.com', webhook_secret: 'sec' },
    });
    assert.equal(res.statusCode, 404);
  });

  it('400 — rejects webhook creation for suspended key', async () => {
    const issued = await app.inject({
      method: 'POST', url: '/admin/partner-keys/issue',
      body: { org_name: 'SuspWebhookOrg', contact_email: 'sw@sw.com' },
    });
    const suspKeyId = issued.json().key_id;
    await app.inject({ method: 'POST', url: `/admin/partner-keys/${suspKeyId}/suspend` });

    const res = await app.inject({
      method: 'POST',
      url: `/admin/partner-keys/${suspKeyId}/webhooks`,
      body: { webhook_url: 'https://example.com', webhook_secret: 'sec' },
    });
    assert.equal(res.statusCode, 400);
  });
});

describe('GET /admin/partner-keys/:key_id/webhooks', () => {
  let keyId: string;
  before(async () => {
    const issued = await app.inject({
      method: 'POST', url: '/admin/partner-keys/issue',
      body: { org_name: 'GetWebhookOrg', contact_email: 'gw@gw.com' },
    });
    keyId = issued.json().key_id;
    await app.inject({
      method: 'POST', url: `/admin/partner-keys/${keyId}/webhooks`,
      body: { webhook_url: 'https://example.com/a', webhook_secret: 'sec-a' },
    });
  });

  it('200 — returns subscriptions for key', async () => {
    const res = await app.inject({ method: 'GET', url: `/admin/partner-keys/${keyId}/webhooks` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(Array.isArray(body.subscriptions));
    assert.ok(body.subscriptions.length >= 1);
  });

  it('webhook_secret is never exposed in listing', async () => {
    const res = await app.inject({ method: 'GET', url: `/admin/partner-keys/${keyId}/webhooks` });
    for (const s of res.json().subscriptions) {
      assert.equal(s.webhook_secret, undefined);
    }
  });
});

describe('DELETE /admin/partner-webhooks/:subscription_id', () => {
  let subscriptionId: string;
  before(async () => {
    const issued = await app.inject({
      method: 'POST', url: '/admin/partner-keys/issue',
      body: { org_name: 'DelWebhookOrg', contact_email: 'dw@dw.com' },
    });
    const keyId = issued.json().key_id;
    const sub = await app.inject({
      method: 'POST', url: `/admin/partner-keys/${keyId}/webhooks`,
      body: { webhook_url: 'https://example.com/del', webhook_secret: 'sec-del' },
    });
    subscriptionId = sub.json().subscription.subscription_id;
  });

  it('200 — deactivates the subscription', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/admin/partner-webhooks/${subscriptionId}`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.is_active, false);
  });
});

// ═══════════════════════════════════════════════════════════════
// RIGHTS SNAPSHOTTER
// ═══════════════════════════════════════════════════════════════

describe('POST /admin/rights-snapshotter/run', () => {
  it('200 — runs the snapshotter and returns result', async () => {
    const res = await app.inject({ method: 'POST', url: '/admin/rights-snapshotter/run' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(typeof body.run_id === 'string');
    assert.ok(typeof body.passports_processed === 'number');
    assert.ok(typeof body.snapshots_written === 'number');
    assert.ok(typeof body.errors === 'number');
    assert.equal(body.trigger, 'manual');
  });
});

describe('GET /admin/rights-snapshotter/stats', () => {
  it('200 — returns snapshotter stats', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/rights-snapshotter/stats' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(typeof body.total_runs === 'number');
    assert.ok(typeof body.last_run_passports === 'number');
  });
});

describe('GET /admin/rights-snapshotter/runs', () => {
  it('200 — returns recent runs array', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/rights-snapshotter/runs' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(Array.isArray(body.runs));
    assert.ok(typeof body.total === 'number');
  });

  it('respects limit query param', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/rights-snapshotter/runs?limit=2' });
    const body = res.json();
    assert.ok(body.runs.length <= 2);
  });
});
