/**
 * AI Metadata (Chroma Master Studio) Route Tests
 * Covers: GET /ai-metadata/stats
 *
 * Note: Service constructors are lightweight; stats queries on empty/absent
 * tables return empty result sets (no error). initializeFTS() is try/catch safe.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import aiMetadataRoutes from '../../dist-app/src/routes/ai-metadata.js';

let app: FastifyInstance;
let db: Database;

describe('AI Metadata Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    // Provide a no-op key so the OpenAI service constructs without error
    process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY ?? 'test_key_placeholder';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    await app.register(aiMetadataRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /ai-metadata/stats returns 200 with stats object', async () => {
    const res = await app.inject({ method: 'GET', url: '/ai-metadata/stats' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(typeof body.data?.stats === 'object', 'stats should be an object');
  });
});
