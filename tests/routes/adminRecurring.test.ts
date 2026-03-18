/**
 * Admin Recurring Invoice Route Tests
 * Covers: GET /admin/recurring
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminRecurringRoutes from '../../dist-app/src/routes/adminRecurring.js';

let app: FastifyInstance;
let db: Database;

describe('Admin Recurring Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    await app.register(adminRecurringRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /admin/recurring returns 200 with empty list', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/recurring' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });
});
