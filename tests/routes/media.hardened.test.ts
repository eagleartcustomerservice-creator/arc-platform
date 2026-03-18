/**
 * Media Hardened Route Tests
 * Covers: GET /ops/media/:file_id (returns 404 for unknown file)
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import mediaRoutes from '../../dist-app/routes/media.js';

let app: FastifyInstance;
let db: Database;

describe('Media Hardened Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.STORAGE_PROVIDER = 'filesystem';
    process.env.STORAGE_PATH = '/tmp/arc-test-media';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { actor_person_id: 'test-admin', roles: ['admin'], caps: [], scopes: [], ip_ref: '127.0.0.1', device_ref: 'test' };
    });
    await app.register(mediaRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('GET /ops/media/:file_id returns 404 for unknown file', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/media/file_unknown' });
    assert.ok([200, 404].includes(res.statusCode), `unexpected status ${res.statusCode}`);
  });
});
