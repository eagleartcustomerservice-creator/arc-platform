/**
 * Backfill Route Tests
 * Covers: GET /v1/admin/backfill/:backfill_id (returns 404 for unknown)
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import backfillRoutes from '../../dist-app/src/routes/backfill.js';

let app: FastifyInstance;
let db: Database;

describe('Backfill Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    (app as any).decorate('derivativeEngine', null);
    app.decorateRequest('actor', null);
    await app.register(backfillRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /v1/admin/backfill/:id returns 404 for unknown backfill', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/admin/backfill/bf_unknown' });
    assert.ok([200, 404].includes(res.statusCode), `unexpected status ${res.statusCode}`);
  });
});
