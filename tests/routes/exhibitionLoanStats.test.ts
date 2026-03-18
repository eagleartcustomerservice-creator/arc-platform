/**
 * Exhibition Loan Stats Route Tests
 * Covers: GET /ops/exhibition-loans/metrics, GET /ops/exhibition-loans/votes/pending
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import exhibitionLoanStatsRoutes from '../../dist-app/src/routes/exhibitionLoanStats.js';

let app: FastifyInstance;
let db: Database;

describe('Exhibition Loan Stats Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    await app.register(exhibitionLoanStatsRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /ops/exhibition-loans/metrics returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/exhibition-loans/metrics' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  it('GET /ops/exhibition-loans/votes/pending returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/exhibition-loans/votes/pending' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });
});
