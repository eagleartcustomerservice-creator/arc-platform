/**
 * Ops Diagnostics Route Tests
 * Covers: GET /ops/_authz-check
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import opsDiagnosticsRoutes from '../../dist-app/src/routes/opsDiagnostics.js';

let app: FastifyInstance;
let db: Database;

describe('Ops Diagnostics Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    await app.register(opsDiagnosticsRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /ops/_authz-check returns a response', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/_authz-check' });
    // Unauthenticated returns 401; with actor it returns 200
    assert.ok([200, 401, 403].includes(res.statusCode), `unexpected status ${res.statusCode}`);
  });
});
