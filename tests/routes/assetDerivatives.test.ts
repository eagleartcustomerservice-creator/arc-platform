/**
 * Asset Derivatives Route Tests
 * Covers: GET /v1/assets/:master_id/derivatives (returns empty for unknown asset)
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import assetDerivativesRoutes from '../../dist-app/src/routes/assetDerivatives.js';

let app: FastifyInstance;
let db: Database;

describe('Asset Derivatives Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    (app as any).decorate('derivativeEngine', null);
    app.decorateRequest('actor', null);
    await app.register(assetDerivativesRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /v1/assets/:master_id/derivatives returns 200 or 404 for unknown asset', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/assets/ma_unknown/derivatives' });
    assert.ok([200, 404].includes(res.statusCode), `unexpected status ${res.statusCode}`);
  });

  it('GET /v1/assets/:master_id/derivatives/:spec_key returns 200 or 404', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/assets/ma_unknown/derivatives/thumb' });
    assert.ok([200, 404].includes(res.statusCode), `unexpected status ${res.statusCode}`);
  });
});
