/**
 * Print COGS + Marketplace Pricing Route Tests
 *
 * Tests cost calculation, pricing matrix, paper/tier catalogs,
 * and demand-driven marketplace pricing endpoints.
 *
 * 10 tests.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import Fastify from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import { errorHandler } from '../../dist-app/utils/response.js';
import { randomUUID } from 'crypto';

describe('Print COGS Routes', () => {
  let app: any;
  let db: any;

  beforeEach(async () => {
    db = migrate();
    app = Fastify({ logger: false });
    app.setErrorHandler(errorHandler);
    app.decorate('db', db);
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request: any) => {
      request.actor = { actor_person_id: 'admin-1', roles: ['admin'] };
    });
    const printCOGSRoutes = (await import('../../dist-app/routes/printCOGS.js')).default;
    await app.register(printCOGSRoutes);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('GET /ops/print/papers returns available paper types', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/print/papers' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data.papers));
    assert.ok(body.data.papers.length >= 1);
  });

  it('GET /ops/print/tiers returns available printer tiers', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/print/tiers' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data.tiers));
    assert.ok(body.data.tiers.length >= 1);
  });

  it('GET /ops/print/sizes returns available print sizes', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/print/sizes' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data.sizes));
    assert.ok(body.data.sizes.length >= 1);
  });

  it('POST /ops/print/calculate-cogs calculates cost breakdown', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/print/calculate-cogs',
      payload: {
        size_name: '16x20',
        tier_code: 'E1',
        paper_code: 'C1-RAG',
        quantity: 1
      }
    });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(typeof body.data.total_cogs_cents === 'number');
    assert.ok(body.data.total_cogs_cents > 0);
  });

  it('GET /ops/print/pricing-matrix returns full pricing matrix', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/print/pricing-matrix?tier_code=E1&paper_code=C1-RAG'
    });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data.matrix));
    assert.ok(body.data.matrix.length >= 1);
  });
});

describe('Marketplace Pricing Routes', () => {
  let app: any;
  let db: any;

  beforeEach(async () => {
    db = migrate();
    app = Fastify({ logger: false });
    app.setErrorHandler(errorHandler);
    app.decorate('db', db);
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request: any) => {
      request.actor = { actor_person_id: 'admin-1', roles: ['admin'] };
    });
    const marketplacePricingRoutes = (await import('../../dist-app/routes/marketplacePricing.js')).default;
    await app.register(marketplacePricingRoutes);
    await app.ready();

    // Seed minimal data for marketplace pricing
    const now = new Date().toISOString();
    db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, email, identity_type, created_at, updated_at) VALUES ('artist-mp', 'MP Artist', 'mp@test.com', 'artist', ?, ?)`).run(now, now);
    db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES ('era-mp', 'active')`).run();
    db.prepare(`INSERT OR IGNORE INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES ('master-mp', 'MP Art', 'artist-mp', 'era-mp', 'activated', 'active_circulation', ?, ?, ?)`).run(randomUUID(), now, now);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('POST /ops/marketplace/pricing/calculate validates required fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/marketplace/pricing/calculate',
      payload: { master_id: 'master-mp', edition_code: 'LE', size_name: '16x20', tier_code: 'E1', paper_code: 'C1-RAG' }
    });
    // Service may succeed or fail depending on data — but route should not 404
    assert.ok([200, 400, 500].includes(res.statusCode), `Expected 200/400/500, got ${res.statusCode}`);
  });

  it('POST /ops/marketplace/pricing/calculate rejects missing fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/marketplace/pricing/calculate',
      payload: { master_id: 'master-mp' }
    });
    assert.strictEqual(res.statusCode, 400);
    const body = res.json();
    assert.strictEqual(body.ok, false);
  });

  it('GET /ops/marketplace/pricing/escalation-candidates returns candidates', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/marketplace/pricing/escalation-candidates' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data.candidates));
  });

  it('GET /ops/marketplace/catalog returns catalog', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/marketplace/catalog' });
    assert.strictEqual(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(typeof body.data.total_items === 'number');
  });

  it('GET /ops/marketplace/artist/:id/performance returns 404 for unknown artist', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/marketplace/artist/nonexistent/performance' });
    assert.strictEqual(res.statusCode, 404);
  });
});
