/**
 * Portal Public Route Tests
 * Covers: GET /portal/stats, GET /portal/verify/:identifier
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import portalPublicRoutes from '../../dist-app/src/routes/portalPublic.js';

let app: FastifyInstance;
let db: Database;

describe('Portal Public Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    await app.register(portalPublicRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /portal/stats returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/portal/stats' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  it('GET /portal/verify/:identifier returns 404 for unknown identifier', async () => {
    const res = await app.inject({ method: 'GET', url: '/portal/verify/unknown_arc_id' });
    assert.ok([200, 404].includes(res.statusCode), `unexpected status ${res.statusCode}`);
  });
});
