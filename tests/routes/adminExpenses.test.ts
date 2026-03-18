/**
 * Admin Expenses Route Tests
 * Covers: GET /admin/expenses, GET /admin/expenses/summary
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminExpensesRoutes from '../../dist-app/src/routes/adminExpenses.js';

let app: FastifyInstance;
let db: Database;

describe('Admin Expenses Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    await app.register(adminExpensesRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /admin/expenses returns 200 with empty list', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/expenses' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  it('GET /admin/expenses/summary returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/expenses/summary' });
    assert.equal(res.statusCode, 200);
  });
});
