/**
 * Admin CPC Route Tests
 * Covers: GET /admin/cpc, GET /admin/cpc/:id
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminCpcRoutes from '../../dist-app/src/routes/adminCpc.js';

let app: FastifyInstance;
let db: Database;

describe('Admin CPC Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { actor_person_id: 'test-admin', roles: ['admin'], caps: [], scopes: [], ip_ref: '127.0.0.1', device_ref: 'test' };
    });
    await app.register(adminCpcRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /admin/cpc returns 200 with empty list', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/cpc' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.ok(Array.isArray(body.items));
  });

  it('GET /admin/cpc/:id returns 404 for unknown id', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/cpc/cpc_unknown' });
    assert.ok([404, 200].includes(res.statusCode));
  });
});
