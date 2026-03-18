/**
 * Admin Tax Rate Route Tests
 *
 * Covers admin tax rate routes (src/routes/adminTaxRates.ts):
 *   POST   /admin/tax-rates                — create tax rate
 *   GET    /admin/tax-rates                — list tax rates
 *   GET    /admin/tax-rates/:tax_rate_id   — get single
 *   PATCH  /admin/tax-rates/:tax_rate_id   — update
 *   DELETE /admin/tax-rates/:tax_rate_id   — deactivate (soft delete)
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import adminTaxRateRoutes from '../../dist-app/routes/adminTaxRates.js';
import { errorHandler } from '../../dist-app/utils/response.js';

const PERSON_ID = `tax-test-person-${randomUUID().slice(0, 8)}`;

function seedPerson(db: any, personId: string, name: string) {
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
     VALUES (?, 'artist', ?, datetime('now'), datetime('now'))`,
  ).run(personId, name);
}

describe('Admin Tax Rate Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    seedPerson(db, PERSON_ID, 'Tax Test Admin');

    app = Fastify({ logger: false });
    app.decorate('db', db);

    // Mock requireCapability (no-op for testing)
    app.decorate('requireCapability', () => async () => {});

    // Decorate request actor
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      if ((request as any).actor) return;
      (request as any).actor = {
        actor_person_id: PERSON_ID,
        roles: ['admin'],
        caps: ['cap:tax_rate.admin.create', 'cap:tax_rate.admin.read', 'cap:tax_rate.admin.update'],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    app.setErrorHandler(errorHandler);
    await app.register(adminTaxRateRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  beforeEach(() => {
    // Clean up tax_rate table between tests for isolation
    db.prepare('DELETE FROM tax_rate').run();
  });

  // ── Helpers ────────────────────────────────────────────────────────────

  function createTaxRateDirectly(
    overrides: Partial<{ name: string; rate_bps: number; country: string; region: string; description: string }> = {},
  ): string {
    const id = randomUUID();
    db.prepare(`
      INSERT INTO tax_rate (tax_rate_id, name, rate_bps, country, region, description)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      id,
      overrides.name ?? 'Test Tax',
      overrides.rate_bps ?? 750,
      overrides.country ?? 'US',
      overrides.region ?? null,
      overrides.description ?? null,
    );
    return id;
  }

  // ── POST /admin/tax-rates ──────────────────────────────────────────────

  describe('POST /admin/tax-rates', () => {
    it('creates a tax rate and returns 201', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/tax-rates',
        payload: {
          name: 'NY Sales Tax',
          rate_bps: 875,
          country: 'US',
          region: 'NY',
          description: 'New York state sales tax',
        },
      });

      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.tax_rate);
      assert.equal(body.data.tax_rate.name, 'NY Sales Tax');
      assert.equal(body.data.tax_rate.rate_bps, 875);
      assert.equal(body.data.tax_rate.country, 'US');
      assert.equal(body.data.tax_rate.region, 'NY');
      assert.equal(body.data.tax_rate.description, 'New York state sales tax');
      assert.equal(body.data.tax_rate.is_active, 1);
      assert.ok(body.data.tax_rate.tax_rate_id);
    });

    it('returns 400 for missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/tax-rates',
        payload: {
          // missing name and rate_bps
        },
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });

    it('stores rate_bps correctly in response', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/tax-rates',
        payload: {
          name: 'VAT 20%',
          rate_bps: 2000,
        },
      });

      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.data.tax_rate.rate_bps, 2000);
    });

    it('defaults country to US when not provided', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/tax-rates',
        payload: {
          name: 'Default Country Tax',
          rate_bps: 500,
        },
      });

      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.data.tax_rate.country, 'US');
    });
  });

  // ── GET /admin/tax-rates ───────────────────────────────────────────────

  describe('GET /admin/tax-rates', () => {
    it('returns list of tax rates', async () => {
      createTaxRateDirectly({ name: 'Alpha Tax', rate_bps: 500 });
      createTaxRateDirectly({ name: 'Beta Tax', rate_bps: 1000 });

      const res = await app.inject({
        method: 'GET',
        url: '/admin/tax-rates',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.tax_rates));
      assert.equal(body.data.tax_rates.length, 2);
      assert.equal(body.data.total, 2);
    });

    it('returns empty list when no tax rates exist', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/tax-rates',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.tax_rates.length, 0);
      assert.equal(body.data.total, 0);
    });

    it('active_only=true filters out inactive rates', async () => {
      const activeId = createTaxRateDirectly({ name: 'Active Tax', rate_bps: 500 });
      const inactiveId = createTaxRateDirectly({ name: 'Inactive Tax', rate_bps: 300 });

      // Deactivate one
      db.prepare('UPDATE tax_rate SET is_active = 0 WHERE tax_rate_id = ?').run(inactiveId);

      const res = await app.inject({
        method: 'GET',
        url: '/admin/tax-rates?active_only=true',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.tax_rates.length, 1);
      assert.equal(body.data.tax_rates[0].name, 'Active Tax');
    });
  });

  // ── GET /admin/tax-rates/:tax_rate_id ──────────────────────────────────

  describe('GET /admin/tax-rates/:tax_rate_id', () => {
    it('returns a specific tax rate', async () => {
      const id = createTaxRateDirectly({ name: 'Specific Tax', rate_bps: 625, country: 'CA', region: 'ON' });

      const res = await app.inject({
        method: 'GET',
        url: `/admin/tax-rates/${id}`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.tax_rate.tax_rate_id, id);
      assert.equal(body.data.tax_rate.name, 'Specific Tax');
      assert.equal(body.data.tax_rate.rate_bps, 625);
      assert.equal(body.data.tax_rate.country, 'CA');
      assert.equal(body.data.tax_rate.region, 'ON');
    });

    it('returns 404 for nonexistent tax rate', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/admin/tax-rates/${randomUUID()}`,
      });

      assert.equal(res.statusCode, 404);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── PATCH /admin/tax-rates/:tax_rate_id ────────────────────────────────

  describe('PATCH /admin/tax-rates/:tax_rate_id', () => {
    it('updates name and returns updated rate', async () => {
      const id = createTaxRateDirectly({ name: 'Old Name', rate_bps: 500 });

      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/tax-rates/${id}`,
        payload: { name: 'New Name' },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.tax_rate.name, 'New Name');
      assert.equal(body.data.tax_rate.rate_bps, 500); // unchanged
    });

    it('updates rate_bps', async () => {
      const id = createTaxRateDirectly({ name: 'Rate Update Test', rate_bps: 500 });

      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/tax-rates/${id}`,
        payload: { rate_bps: 1050 },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.tax_rate.rate_bps, 1050);
    });

    it('returns 404 for nonexistent tax rate', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/tax-rates/${randomUUID()}`,
        payload: { name: 'Ghost' },
      });

      assert.equal(res.statusCode, 404);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── DELETE /admin/tax-rates/:tax_rate_id ───────────────────────────────

  describe('DELETE /admin/tax-rates/:tax_rate_id', () => {
    it('deactivates the tax rate (is_active becomes 0)', async () => {
      const id = createTaxRateDirectly({ name: 'To Deactivate', rate_bps: 800 });

      // Verify it starts active
      const before = db.prepare('SELECT is_active FROM tax_rate WHERE tax_rate_id = ?').get(id);
      assert.equal(before.is_active, 1);

      const res = await app.inject({
        method: 'DELETE',
        url: `/admin/tax-rates/${id}`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.tax_rate.is_active, 0);
    });

    it('returns 404 for nonexistent tax rate', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/admin/tax-rates/${randomUUID()}`,
      });

      assert.equal(res.statusCode, 404);
      const body = res.json();
      assert.equal(body.ok, false);
    });

    it('deactivating an already inactive rate is idempotent', async () => {
      const id = createTaxRateDirectly({ name: 'Already Inactive', rate_bps: 300 });

      // Deactivate first time
      db.prepare('UPDATE tax_rate SET is_active = 0 WHERE tax_rate_id = ?').run(id);

      // Deactivate again via route
      const res = await app.inject({
        method: 'DELETE',
        url: `/admin/tax-rates/${id}`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.tax_rate.is_active, 0);
    });
  });
});
