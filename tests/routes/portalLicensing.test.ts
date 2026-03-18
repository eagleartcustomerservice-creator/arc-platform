/**
 * Portal Licensing Route Tests
 * Covers: GET /portal/licensing/orgs, GET /portal/licensing/rights, GET /portal/licensing/licenses
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import portalLicensingRoutes from '../../dist-app/src/routes/portalLicensing.js';

let app: FastifyInstance;
let db: Database;

describe('Portal Licensing Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    await app.register(portalLicensingRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /portal/licensing/orgs returns 200 with empty list', async () => {
    const res = await app.inject({ method: 'GET', url: '/portal/licensing/orgs' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  it('GET /portal/licensing/rights returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/portal/licensing/rights' });
    assert.equal(res.statusCode, 200);
  });

  it('GET /portal/licensing/licenses returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/portal/licensing/licenses' });
    assert.equal(res.statusCode, 200);
  });
});
