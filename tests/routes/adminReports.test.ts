/**
 * Admin Reports Route Tests
 * Covers: GET /admin/reports/profit-loss, GET /admin/reports/revenue
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminReportsRoutes from '../../dist-app/src/routes/adminReports.js';

let app: FastifyInstance;
let db: Database;

describe('Admin Reports Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    await app.register(adminReportsRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /admin/reports/profit-loss returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/reports/profit-loss' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  it('GET /admin/reports/revenue returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/reports/revenue' });
    assert.equal(res.statusCode, 200);
  });

  it('GET /admin/reports/ar-aging returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/reports/ar-aging' });
    assert.equal(res.statusCode, 200);
  });
});
