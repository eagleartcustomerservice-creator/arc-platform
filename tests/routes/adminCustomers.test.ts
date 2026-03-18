/**
 * Admin Customers Route Tests
 * Covers: GET /admin/customers
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminCustomersRoutes from '../../dist-app/src/routes/adminCustomers.js';

let app: FastifyInstance;
let db: Database;

describe('Admin Customers Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    await app.register(adminCustomersRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /admin/customers returns 200 with empty list', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/customers' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });
});
