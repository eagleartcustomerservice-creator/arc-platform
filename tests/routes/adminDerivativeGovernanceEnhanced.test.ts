/**
 * Admin Derivative Governance Enhanced Route Tests — Batch 6
 *
 * Covers: bulk-retry, bulk-skip, config/history
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminDerivativeGovernanceRoutes from '../../dist-app/src/routes/adminDerivativeGovernance.js';

let app: FastifyInstance;
let db: Database;

describe('Admin Derivative Governance Enhanced Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    // Mock DLQ service — route accesses (fastify as any).derivativeDlq
    (app as any).decorate('derivativeDlq', {
      retryJob: (id: string) => {},
      skipJob: (id: string, reason: string) => {},
    });
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { actor_person_id: 'admin_1' };
    });

    await app.register(adminDerivativeGovernanceRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ── Bulk Retry ──
  it('POST /admin/derivatives/dlq/bulk-retry retries jobs', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/derivatives/dlq/bulk-retry',
      payload: { job_ids: ['djob_0', 'djob_1'] },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  it('POST /admin/derivatives/dlq/bulk-retry rejects empty array', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/derivatives/dlq/bulk-retry',
      payload: { job_ids: [] },
    });
    assert.equal(res.statusCode, 400);
  });

  // ── Bulk Skip ──
  it('POST /admin/derivatives/dlq/bulk-skip skips jobs', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/derivatives/dlq/bulk-skip',
      payload: { job_ids: ['djob_2'], reason: 'known issue' },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  // ── Config History ──
  it('GET /admin/derivatives/config/history returns 200', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/derivatives/config/history',
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
  });
});
