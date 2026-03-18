/**
 * Admin Products Route Tests
 * Covers: GET /admin/products
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminProductsRoutes from '../../dist-app/src/routes/adminProducts.js';

let app: FastifyInstance;
let db: Database;

describe('Admin Products Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    await app.register(adminProductsRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /admin/products returns 200 with empty list', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/products' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });
});
