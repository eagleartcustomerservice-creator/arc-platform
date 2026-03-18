/**
 * Webhook Auth Denial Tests
 *
 * Verifies that public webhook routes properly reject malformed,
 * missing, or replayed requests — without requiring Bearer auth.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert';
import { createHmac, randomUUID } from 'crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildServer } from '../../dist-app/server.js';

type FastifyInstance = import('fastify').FastifyInstance;

describe('Webhook auth denial', () => {
  let app: FastifyInstance;
  let db: any;
  let tempRoot = '';
  const envBackup = new Map<string, string | undefined>();
  const partnerId = 'partner_webhook_denial_test';
  const webhookSecret = 'whsec-denial-test-secret-key-2026';

  before(async () => {
    // Backup env vars
    for (const key of ['NODE_ENV', 'DB_PATH', 'JWT_SECRET', 'MEDIA_STORAGE_PROVIDER', 'MEDIA_STORAGE_PATH']) {
      envBackup.set(key, process.env[key]);
    }

    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'arc-webhook-deny-'));
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'webhook-denial-test-jwt-secret-key-that-is-long-enough';
    process.env.MEDIA_STORAGE_PROVIDER = 'filesystem';
    process.env.MEDIA_STORAGE_PATH = path.join(tempRoot, 'objects');
    process.env.DB_PATH = path.join(tempRoot, 'arc.sqlite');

    app = await buildServer();
    db = (app as any).db;

    // Seed a person for FK references, then a test print partner with webhook_secret
    const now = new Date().toISOString();
    const systemPersonId = 'person-webhook-deny-test';
    db.prepare(
      `INSERT OR IGNORE INTO people
         (person_id, identity_type, full_name, email, verified, tier, created_at, updated_at)
       VALUES (?, 'artist', 'Webhook Deny Test', 'wh-deny@example.com', 1, 'established', ?, ?)`
    ).run(systemPersonId, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO print_partners
         (partner_id, partner_code, partner_name, partner_type, country, capabilities_json,
          contact_email, webhook_secret, is_active, created_by_person_id, created_at, updated_at)
       VALUES (?, ?, 'Denial Test Partner', 'certified_partner', 'US', '["giclée"]',
               'deny-test@example.com', ?, 1, ?, ?, ?)`
    ).run(partnerId, 'deny_test_lab', webhookSecret, systemPersonId, now, now);
  });

  after(async () => {
    if (app) await app.close();
    for (const [key, value] of envBackup.entries()) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    if (tempRoot) await fs.rm(tempRoot, { recursive: true, force: true });
  });

  // ── Stripe webhook denial ──────────────────────────────────

  it('POST /webhooks/stripe without stripe-signature → 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      payload: '{"type":"payment_intent.succeeded"}',
      headers: { 'content-type': 'application/json' }
    });

    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'MISSING_SIGNATURE');
  });

  it('POST /webhooks/stripe does NOT require Bearer token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      payload: '{"type":"payment_intent.succeeded"}',
      headers: { 'content-type': 'application/json' }
    });

    // Should get 400 (missing signature), NOT 401 (unauthorized)
    assert.notEqual(res.statusCode, 401, 'Webhook routes should not require Bearer auth');
  });

  // ── Provider webhook denial ────────────────────────────────

  it('POST /webhooks/print-partner/:id with wrong HMAC → 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/webhooks/print-partner/${partnerId}`,
      payload: { event: 'order.received', partner_order_id: 'WH-DENY-001' },
      headers: { 'x-arc-signature': 'invalid-signature-garbage' }
    });

    assert.equal(res.statusCode, 401);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'INVALID_SIGNATURE');
  });

  it('POST /webhooks/print-partner/:id without signature → 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/webhooks/print-partner/${partnerId}`,
      payload: { event: 'order.received', partner_order_id: 'WH-DENY-002' }
    });

    assert.equal(res.statusCode, 401);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'MISSING_SIGNATURE');
  });

  it('POST /webhooks/print-partner/:id for unknown partner → 404', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/print-partner/partner_does_not_exist',
      payload: { event: 'order.received' }
    });

    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'PARTNER_NOT_FOUND');
  });

  it('POST /webhooks/print-partner/:id does NOT require Bearer token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/webhooks/print-partner/${partnerId}`,
      payload: { event: 'order.received' }
    });

    // Should get 401 (missing signature), NOT because of missing Bearer
    assert.notEqual(res.statusCode, 403, 'Webhook routes should not use capability auth');
    // Either 401 (missing sig) or 200 (partner without secret) is acceptable
    assert.ok([401, 200].includes(res.statusCode));
  });

  // ── Replay protection ──────────────────────────────────────

  it('POST /webhooks/print-partner/:id with replayed nonce → 409', async () => {
    const nonce = `nonce-${randomUUID().slice(0, 8)}`;
    const payload = { event: 'order.printing', partner_order_id: 'WH-DENY-REPLAY', provider_event_id: nonce };
    const payloadStr = JSON.stringify(payload);
    const signature = createHmac('sha256', webhookSecret).update(payloadStr).digest('hex');

    // First request — should succeed
    const res1 = await app.inject({
      method: 'POST',
      url: `/webhooks/print-partner/${partnerId}`,
      payload,
      headers: {
        'x-arc-signature': signature,
        'content-type': 'application/json'
      }
    });

    assert.equal(res1.statusCode, 200, `First webhook should succeed, got ${res1.statusCode}: ${res1.body}`);

    // Replay with same nonce — should be rejected
    const res2 = await app.inject({
      method: 'POST',
      url: `/webhooks/print-partner/${partnerId}`,
      payload,
      headers: {
        'x-arc-signature': signature,
        'content-type': 'application/json'
      }
    });

    assert.equal(res2.statusCode, 409, `Replayed webhook should return 409, got ${res2.statusCode}`);
    const body = res2.json();
    assert.ok(body.error.includes('Duplicate'), `Expected duplicate error, got ${body.error}`);
  });
});
