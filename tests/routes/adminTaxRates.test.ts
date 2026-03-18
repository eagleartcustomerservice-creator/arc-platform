/**
 * Admin Tax Rates Route Tests
 * Covers: GET /admin/tax-rates
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminTaxRatesRoutes from '../../dist-app/src/routes/adminTaxRates.js';

let app: FastifyInstance;
let db: Database;

describe('Admin Tax Rates Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    await app.register(adminTaxRatesRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /admin/tax-rates returns 200 with empty list', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/tax-rates' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });
});
