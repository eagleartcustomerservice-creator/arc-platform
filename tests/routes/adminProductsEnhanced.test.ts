/**
 * Admin Products Enhanced Route Tests — Batch 4
 *
 * Covers: bulk-import, bulk-export, lifecycle, margin, cost-history, sku-check
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminProductRoutes from '../../dist-app/src/routes/adminProducts.js';

let app: FastifyInstance;
let db: Database;
const testProductId = 'prod_enhanced_1';

describe('Admin Products Enhanced Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { actor_person_id: 'admin_1' };
    });

    await app.register(adminProductRoutes);
    await app.ready();

    // Seed a test product using correct table name (product)
    db.prepare(`
      INSERT OR IGNORE INTO product (product_id, name, sku, type, status, unit_price_cents, cost_price_cents, is_trackable, created_by, created_at, updated_at)
      VALUES (?, 'Test Widget', 'SKU-ENH-001', 'product', 'active', 10000, 6000, 1, 'admin_1', datetime('now'), datetime('now'))
    `).run(testProductId);
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ── Bulk Import ──
  it('POST /admin/products/bulk-import imports products', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/products/bulk-import',
      payload: {
        products: [
          { name: 'Import A', sku: 'SKU-IMP-A', type: 'product', unit_price_cents: 5000 },
          { name: 'Import B', sku: 'SKU-IMP-B', type: 'service', unit_price_cents: 2000 },
        ],
      },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data.imported >= 1);
  });

  it('POST /admin/products/bulk-import rejects empty array', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/products/bulk-import',
      payload: { products: [] },
    });
    assert.equal(res.statusCode, 400);
  });

  // ── Bulk Export ──
  it('GET /admin/products/bulk-export exports products', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/products/bulk-export' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.products));
    assert.ok(body.data.total >= 1);
  });

  // ── Lifecycle ──
  it('POST /admin/products/:product_id/lifecycle transitions stage', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/products/${testProductId}/lifecycle`,
      payload: { stage: 'inactive' },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.equal(body.data.stage, 'inactive');
  });

  it('POST /admin/products/:product_id/lifecycle rejects invalid stage', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/products/${testProductId}/lifecycle`,
      payload: { stage: 'invalid_stage' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /admin/products/:product_id/lifecycle returns 404 for unknown', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/products/prod_unknown/lifecycle',
      payload: { stage: 'active' },
    });
    assert.equal(res.statusCode, 404);
  });

  // ── Margin ──
  it('GET /admin/products/:product_id/margin returns margin data', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/products/${testProductId}/margin`,
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.equal(body.data.unit_price_cents, 10000);
    assert.equal(body.data.cost_cents, 6000);
    assert.equal(body.data.margin_cents, 4000);
    assert.ok(body.data.margin_percent > 0);
  });

  it('GET /admin/products/:product_id/margin returns 404 for unknown', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/products/prod_unknown/margin',
    });
    assert.equal(res.statusCode, 404);
  });

  // ── Cost History ──
  it('GET /admin/products/:product_id/cost-history returns 200', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/products/${testProductId}/cost-history`,
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  // ── SKU Check ──
  it('GET /admin/products/sku-check/:sku finds existing', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/products/sku-check/SKU-ENH-001',
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.equal(body.data.exists, true);
  });

  it('GET /admin/products/sku-check/:sku reports non-existing', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/products/sku-check/SKU-NOPE-999',
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.data.exists, false);
  });
});
