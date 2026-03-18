/**
 * ARC Licensing Deal Room — Route Tests
 *
 * Tests all 10 endpoints:
 *   POST   /v1/arc/licensing/deals
 *   GET    /v1/arc/licensing/deals
 *   GET    /v1/arc/licensing/deals/:deal_id
 *   GET    /v1/arc/licensing/deals/:deal_id/events
 *   PATCH  /v1/arc/licensing/deals/:deal_id
 *   POST   /v1/arc/licensing/deals/:deal_id/assets
 *   DELETE /v1/arc/licensing/deals/:deal_id/assets/:asset_id
 *   POST   /v1/arc/licensing/deals/:deal_id/terms
 *   POST   /v1/arc/licensing/contacts
 *   GET    /v1/arc/licensing/contacts
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

function migrateInMemory() {
  const Database = require('better-sqlite3');
  const fs = require('fs');
  const path = require('path');
  const tmpDb = new Database(':memory:');
  tmpDb.pragma('journal_mode = WAL');
  tmpDb.pragma('foreign_keys = OFF');

  const migrationsDir = path.join(process.cwd(), 'db', 'migrations');
  const files = fs.readdirSync(migrationsDir)
    .filter((f: string) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    tmpDb.exec(sql);
  }
  return tmpDb;
}

const ACTOR_ID = 'test-licensing-admin';

describe('ARC Licensing Deals Routes', () => {
  let app: FastifyInstance;
  let db: any;
  let clientId: string;
  let masterId: string;

  function getClientTypeId(): string {
    const row = db.prepare(`SELECT client_type_id FROM client_types LIMIT 1`).get() as any;
    if (row) return row.client_type_id;
    const crypto = require('crypto');
    const ctId = `ct_${crypto.randomUUID().replace(/-/g, '').slice(0, 32)}`;
    db.prepare(`
      INSERT OR IGNORE INTO client_types (client_type_id, type_code, type_name)
      VALUES (?, ?, 'Test Type')
    `).run(ctId, `test_${crypto.randomUUID().slice(0, 8)}`);
    return ctId;
  }

  function seedClient(ctId: string): string {
    const crypto = require('crypto');
    const cid = `ec_${crypto.randomUUID().replace(/-/g, '').slice(0, 32)}`;
    db.prepare(`
      INSERT INTO enterprise_clients (client_id, client_type_id, organization_name, created_at, updated_at)
      VALUES (?, ?, 'Test Org', datetime('now'), datetime('now'))
    `).run(cid, ctId);
    return cid;
  }

  function seedMasterAsset(): string {
    const crypto = require('crypto');
    const personId = crypto.randomUUID();
    const eraId = crypto.randomUUID();
    const mid = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Route Test Artist', ?, ?)`).run(personId, now, now);
    db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES (?, 'active')`).run(eraId);
    db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, ?, 'Route Asset', ?, 'captured', 'active_circulation', 'hash_rt', ?, ?)`).run(mid, personId, eraId, now, now);
    return mid;
  }

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrateInMemory();

    const ctId = getClientTypeId();
    clientId = seedClient(ctId);
    masterId = seedMasterAsset();

    app = Fastify({ logger: false });
    app.decorate('db', db);

    // Create and decorate the LicensingDealRoomService
    const { LicensingDealRoomService } = await import('../../dist-app/src/services/licensingDealRoom.js');
    app.decorate('licensingDealRoomService', new LicensingDealRoomService(db, { info: () => {}, warn: () => {}, error: () => {} }));

    // Mock actor
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        sub: ACTOR_ID,
        actor_person_id: ACTOR_ID,
        roles: ['admin'],
        caps: [],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Register routes under /v1/arc prefix
    const arcLicensingDealsRoutes = (await import('../../dist-app/src/routes/arcLicensingDeals.js')).default;
    await app.register(arcLicensingDealsRoutes, { prefix: '/v1/arc' });

    await app.ready();
  });

  after(async () => {
    await app.close();
    if (db) db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/licensing/deals
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/licensing/deals', () => {
    it('creates a deal — 201', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: {
          client_id: clientId,
          title: 'Route Deal 1',
          owner_user_id: 'user-rt',
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.deal.deal_id);
      assert.equal(body.data.deal.stage, 'LEAD');
      assert.equal(body.data.deal.title, 'Route Deal 1');
    });

    it('creates a deal with all optional fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: {
          client_id: clientId,
          title: 'Full Deal',
          owner_user_id: 'user-rt',
          stage: 'QUALIFIED',
          estimated_value_cents: 100000,
          currency: 'EUR',
          probability: 60,
          notes: 'Test notes',
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.data.deal.stage, 'QUALIFIED');
      assert.equal(body.data.deal.estimated_value_cents, 100000);
    });

    it('returns 400 when required fields missing', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { title: 'No Client' },
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns 404 for nonexistent client', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: {
          client_id: 'nonexistent',
          title: 'Bad Client',
          owner_user_id: 'u1',
        },
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/licensing/deals
  // ═══════════════════════════════════════════════════════════════

  describe('GET /v1/arc/licensing/deals', () => {
    it('lists deals — 200', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/deals',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.deals));
      assert.ok(body.data.total >= 1);
    });

    it('filters by stage', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/deals?stage=LEAD',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      for (const d of body.data.deals) {
        assert.equal(d.stage, 'LEAD');
      }
    });

    it('pagination works', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/deals?limit=1&offset=0',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.data.deals.length, 1);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/licensing/deals/:deal_id
  // ═══════════════════════════════════════════════════════════════

  describe('GET /v1/arc/licensing/deals/:deal_id', () => {
    it('returns deal room DTO — 200', async () => {
      // Create a deal first
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { client_id: clientId, title: 'Get Deal', owner_user_id: 'u1' },
      });
      const dealId = createRes.json().data.deal.deal_id;

      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/deals/${dealId}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.room);
      assert.ok(body.data.room.deal);
      assert.ok(body.data.room.account);
      assert.ok(Array.isArray(body.data.room.contacts));
      assert.ok(Array.isArray(body.data.room.assets));
      assert.ok(Array.isArray(body.data.room.events));
    });

    it('returns 404 for nonexistent deal', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/deals/nonexistent-id',
      });
      assert.equal(res.statusCode, 404);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/licensing/deals/:deal_id/events
  // ═══════════════════════════════════════════════════════════════

  describe('GET /v1/arc/licensing/deals/:deal_id/events', () => {
    let eventsDealId: string;

    before(async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { client_id: clientId, title: 'Events Deal', owner_user_id: 'u1' },
      });
      eventsDealId = createRes.json().data.deal.deal_id;

      await app.inject({
        method: 'PATCH',
        url: `/v1/arc/licensing/deals/${eventsDealId}`,
        payload: { stage: 'QUALIFIED' },
      });
    });

    it('lists events for a deal — 200', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/deals/${eventsDealId}/events`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.events));
      assert.ok(body.data.total >= 2);
      assert.ok(body.data.events.every((evt: any) => evt.deal_id === eventsDealId));
    });

    it('supports event_type filter and pagination', async () => {
      const filteredRes = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/deals/${eventsDealId}/events?event_type=STAGE_CHANGED`,
      });
      assert.equal(filteredRes.statusCode, 200);
      const filtered = filteredRes.json();
      assert.ok(filtered.data.events.every((evt: any) => evt.event_type === 'STAGE_CHANGED'));

      const pagedRes = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/deals/${eventsDealId}/events?limit=1&offset=0`,
      });
      assert.equal(pagedRes.statusCode, 200);
      assert.equal(pagedRes.json().data.events.length, 1);
    });

    it('returns 404 for nonexistent deal', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/deals/nonexistent/events',
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // PATCH /v1/arc/licensing/deals/:deal_id
  // ═══════════════════════════════════════════════════════════════

  describe('PATCH /v1/arc/licensing/deals/:deal_id', () => {
    it('updates deal fields — 200', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { client_id: clientId, title: 'Patch Me', owner_user_id: 'u1' },
      });
      const dealId = createRes.json().data.deal.deal_id;

      const res = await app.inject({
        method: 'PATCH',
        url: `/v1/arc/licensing/deals/${dealId}`,
        payload: { title: 'Patched', probability: 80 },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.deal.title, 'Patched');
      assert.equal(res.json().data.deal.probability, 80);
    });

    it('advances stage — 200', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { client_id: clientId, title: 'Stage Patch', owner_user_id: 'u1' },
      });
      const dealId = createRes.json().data.deal.deal_id;

      const res = await app.inject({
        method: 'PATCH',
        url: `/v1/arc/licensing/deals/${dealId}`,
        payload: { stage: 'QUALIFIED' },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.deal.stage, 'QUALIFIED');
    });

    it('returns 400 for invalid stage transition', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { client_id: clientId, title: 'Bad Transition', owner_user_id: 'u1' },
      });
      const dealId = createRes.json().data.deal.deal_id;

      const res = await app.inject({
        method: 'PATCH',
        url: `/v1/arc/licensing/deals/${dealId}`,
        payload: { stage: 'ACTIVE' },
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns 404 for nonexistent deal', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v1/arc/licensing/deals/nonexistent',
        payload: { title: 'X' },
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/licensing/deals/:deal_id/assets
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/licensing/deals/:deal_id/assets', () => {
    it('attaches an asset — 200', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { client_id: clientId, title: 'Asset Attach', owner_user_id: 'u1' },
      });
      const dealId = createRes.json().data.deal.deal_id;

      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/assets`,
        payload: { assets: [{ asset_id: masterId }] },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.assets.length >= 1);
    });

    it('returns 400 for empty assets array', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { client_id: clientId, title: 'Empty Assets', owner_user_id: 'u1' },
      });
      const dealId = createRes.json().data.deal.deal_id;

      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/assets`,
        payload: { assets: [] },
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns 404 for nonexistent asset', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { client_id: clientId, title: 'Bad Asset Attach', owner_user_id: 'u1' },
      });
      const dealId = createRes.json().data.deal.deal_id;

      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/assets`,
        payload: { assets: [{ asset_id: 'nonexistent-asset' }] },
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // DELETE /v1/arc/licensing/deals/:deal_id/assets/:asset_id
  // ═══════════════════════════════════════════════════════════════

  describe('DELETE /v1/arc/licensing/deals/:deal_id/assets/:asset_id', () => {
    it('detaches an asset — 200', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { client_id: clientId, title: 'Detach Route', owner_user_id: 'u1' },
      });
      const dealId = createRes.json().data.deal.deal_id;

      // Attach first
      await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/assets`,
        payload: { assets: [{ asset_id: masterId }] },
      });

      const res = await app.inject({
        method: 'DELETE',
        url: `/v1/arc/licensing/deals/${dealId}/assets/${masterId}`,
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.detached, true);
    });

    it('returns 500 for non-attached asset', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { client_id: clientId, title: 'Not Attached', owner_user_id: 'u1' },
      });
      const dealId = createRes.json().data.deal.deal_id;

      const res = await app.inject({
        method: 'DELETE',
        url: `/v1/arc/licensing/deals/${dealId}/assets/nonexistent`,
      });
      assert.equal(res.statusCode, 500);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/licensing/deals/:deal_id/terms
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/licensing/deals/:deal_id/terms', () => {
    it('sets terms — 200', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { client_id: clientId, title: 'Terms Route', owner_user_id: 'u1' },
      });
      const dealId = createRes.json().data.deal.deal_id;

      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/terms`,
        payload: {
          scope: 'PRINT',
          fee_model: 'FLAT',
          fee_cents: 50000,
          territory: 'US',
          edition_cap: 200,
        },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.terms.scope, 'PRINT');
      assert.equal(body.data.terms.fee_model, 'FLAT');
      assert.equal(body.data.terms.fee_cents, 50000);
    });

    it('returns 400 for missing required fields', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { client_id: clientId, title: 'Bad Terms', owner_user_id: 'u1' },
      });
      const dealId = createRes.json().data.deal.deal_id;

      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/terms`,
        payload: { fee_cents: 100 },
      });
      assert.equal(res.statusCode, 400);
    });

    it('upserts terms on second call', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals',
        payload: { client_id: clientId, title: 'Upsert Terms', owner_user_id: 'u1' },
      });
      const dealId = createRes.json().data.deal.deal_id;

      await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/terms`,
        payload: { scope: 'PRINT', fee_model: 'FLAT', fee_cents: 100 },
      });

      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/terms`,
        payload: { scope: 'DISPLAY', fee_model: 'SUBSCRIPTION', fee_cents: 5000 },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.terms.scope, 'DISPLAY');
      assert.equal(res.json().data.terms.fee_model, 'SUBSCRIPTION');
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/licensing/contacts
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/licensing/contacts', () => {
    it('creates a contact — 201', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/contacts',
        payload: {
          client_id: clientId,
          name: 'Jane Doe',
          email: 'jane@test.com',
          role: 'procurement',
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.contact.contact_id);
      assert.equal(body.data.contact.name, 'Jane Doe');
    });

    it('returns 400 for missing name', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/contacts',
        payload: { client_id: clientId },
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/licensing/contacts
  // ═══════════════════════════════════════════════════════════════

  describe('GET /v1/arc/licensing/contacts', () => {
    it('lists contacts for a client — 200', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/contacts?client_id=${clientId}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.contacts));
    });

    it('returns 400 when client_id missing', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/contacts',
      });
      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });
});
