/**
 * Enterprise Licensing + Developer Portal Route Tests
 *
 * Tests institutional licensing (license types, clients, agreements)
 * and developer portal (accounts, API keys, webhooks) routes.
 *
 * 10 tests.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import Fastify from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import { randomUUID, createHash, randomBytes } from 'crypto';

describe('Enterprise Licensing Routes', () => {
  let app: any;
  let db: any;

  beforeEach(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request: any) => {
      request.actor = { actor_person_id: 'admin-1', roles: ['admin'] };
    });
    const routes = (await import('../../dist-app/routes/enterpriseLicensing.js')).default;
    await app.register(routes);
    await app.ready();

    // Seed enterprise client directly using correct column names
    const now = new Date().toISOString();
    const clientId = randomUUID();
    (app as any)._testClientId = clientId;
    const ctRow: any = db.prepare(`SELECT client_type_id FROM client_types WHERE type_code = 'museum' LIMIT 1`).get();
    if (ctRow) {
      db.prepare(`INSERT OR IGNORE INTO enterprise_clients (client_id, client_type_id, organization_name, organization_type, primary_contact_name, primary_contact_email, is_verified, created_at, updated_at) VALUES (?, ?, 'MoMA Test', 'museum', 'Test Contact', 'moma@test.com', 1, ?, ?)`).run(clientId, ctRow.client_type_id, now, now);
    }
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('GET /api/enterprise/license-types returns license catalog', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/enterprise/license-types' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data.length >= 1);
  });

  it('GET /api/enterprise/clients returns client list', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/enterprise/clients' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data));
  });

  it('GET /api/enterprise/clients/:clientId returns client details', async () => {
    const res = await app.inject({ method: 'GET', url: `/api/enterprise/clients/${(app as any)._testClientId}` });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.strictEqual(body.data.client_id, (app as any)._testClientId);
  });

  it('GET /api/enterprise/clients/:clientId returns 404 for unknown client', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/enterprise/clients/nonexistent' });
    assert.strictEqual(res.statusCode, 404);
  });

  it('GET /api/enterprise/licenses returns license list', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/enterprise/licenses' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data));
  });
});

describe('Developer Portal Routes', () => {
  let app: any;
  let db: any;

  beforeEach(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request: any) => {
      request.actor = { actor_person_id: 'admin-1', roles: ['admin'] };
    });
    const routes = (await import('../../dist-app/routes/developerPortal.js')).default;
    await app.register(routes);
    await app.ready();

    // Seed a person (FK target for developer_accounts.user_id → people.person_id)
    const isoNow = new Date().toISOString();
    db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, email, identity_type, created_at, updated_at) VALUES ('user-dev-1', 'Dev User', 'dev@test.com', 'collector', ?, ?)`).run(isoNow, isoNow);

    const now = Math.floor(Date.now() / 1000);
    const devId = randomUUID();
    const keyId = randomUUID();
    (app as any)._testDevId = devId;
    db.prepare(`INSERT INTO developer_accounts (developer_id, user_id, company_name, developer_type, account_status, tier, monthly_quota, monthly_price_cents, support_level, created_at, updated_at) VALUES (?, 'user-dev-1', 'Test Corp', 'startup', 'active', 'starter', 10000, 4900, 'email', ?, ?)`).run(devId, now, now);

    const rawKey = 'arc_live_' + randomBytes(24).toString('hex');
    const keyHash = createHash('sha256').update(rawKey).digest('hex');
    db.prepare(`INSERT INTO api_keys (key_id, developer_id, key_hash, key_prefix, key_name, key_type, is_active, created_at) VALUES (?, ?, ?, ?, 'Test Key', 'live', 1, ?)`).run(keyId, devId, keyHash, rawKey.slice(0, 12), now);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('GET /api/developers/:developerId returns account details', async () => {
    const res = await app.inject({ method: 'GET', url: `/api/developers/${(app as any)._testDevId}` });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.success);
    assert.strictEqual(body.data.developer_id, (app as any)._testDevId);
  });

  it('GET /api/developers/:developerId returns 404 for unknown developer', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/developers/nonexistent' });
    assert.strictEqual(res.statusCode, 404);
  });

  it('GET /api/developers/:developerId/keys returns API keys', async () => {
    const res = await app.inject({ method: 'GET', url: `/api/developers/${(app as any)._testDevId}/keys` });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.success);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data.length >= 1);
  });

  it('GET /api/developers/:developerId/stats returns developer statistics', async () => {
    const res = await app.inject({ method: 'GET', url: `/api/developers/${(app as any)._testDevId}/stats` });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.success);
    assert.ok(body.data);
  });

  it('GET /api/plans returns subscription plans', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/plans' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.success);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data.length >= 1);
  });
});
