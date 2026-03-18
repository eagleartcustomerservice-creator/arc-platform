/**
 * Data Lake Analytics Route Tests
 *
 * Covers all endpoints in src/routes/dataLakeAnalytics.ts:
 *   GET  /v1/analytics/lake/user-growth    - user growth metrics
 *   GET  /v1/analytics/lake/revenue        - revenue metrics
 *   GET  /v1/analytics/lake/artworks       - artwork metrics
 *   GET  /v1/analytics/lake/nfts           - NFT minting metrics
 *   GET  /v1/analytics/lake/top-artists    - top artists by revenue
 *   GET  /v1/analytics/lake/top-buyers     - top buyers by spend
 *   GET  /v1/analytics/lake/stats          - data lake statistics
 *   GET  /v1/analytics/lake/writer-stats   - writer statistics
 *
 * Note: Routes use DuckDB (dataLakeQuery) and DataLakeWriter decorated services.
 *       Both are mocked for tests since DuckDB requires JSONL files on disk.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import dataLakeAnalyticsRoutes from '../../dist-app/routes/dataLakeAnalytics.js';

// ── Mock DataLakeQuery service ──────────────────────────────────────────────

const mockDataLakeQuery = {
  getUserGrowthMetrics: async (_opts: any) => ({
    data: [{ date: '2026-02-01', new_users: 5, cumulative_users: 100 }],
    total: 1,
  }),
  getRevenueMetrics: async (_opts: any) => ({
    data: [{ date: '2026-02-01', total_revenue_usd: 5000, transaction_count: 20 }],
    total: 1,
  }),
  getArtworkMetrics: async (_opts: any) => ({
    data: [{ date: '2026-02-01', artworks_uploaded: 3, artworks_approved: 2 }],
    total: 1,
  }),
  getNftMetrics: async (_opts: any) => ({
    data: [{ date: '2026-02-01', nfts_minted: 1, mint_revenue_usd: 500 }],
    total: 1,
  }),
  getTopArtists: async (_opts: any) => ([
    { artist_id: 'artist-1', display_name: 'Test Artist', total_revenue_usd: 10000 },
  ]),
  getTopBuyers: async (_opts: any) => ([
    { buyer_id: 'buyer-1', display_name: 'Top Buyer', total_spend_usd: 5000 },
  ]),
  getDataLakeStats: async () => ({
    file_count: 42,
    total_size_bytes: 1024000,
    categories: ['artworks', 'users', 'transactions'],
    last_updated: '2026-02-17T12:00:00.000Z',
  }),
};

// ── Mock DataLakeWriter service ─────────────────────────────────────────────

const mockDataLakeWriter = {
  getStats: () => ({
    events_written: 150,
    events_pending: 3,
    buffer_size: 3,
    last_flush: '2026-02-17T12:00:00.000Z',
    errors: 0,
  }),
};

describe('Data Lake Analytics Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    // Decorate with mock services (replaces DuckDB/FileWriter in test env)
    (app as any).decorate('dataLakeQuery', mockDataLakeQuery);
    (app as any).decorate('dataLakeWriter', mockDataLakeWriter);

    // Mock requireCapability for admin preHandlers
    (app as any).decorate('requireCapability', () => async () => {});

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: 'lake-admin-1',
        roles: ['admin'],
        caps: ['cap:analytics.read', 'cap:ops.admin'],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    await app.register(dataLakeAnalyticsRoutes, { prefix: '/v1' });
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── GET /v1/analytics/lake/user-growth ──────────────────────────────────

  it('GET /v1/analytics/lake/user-growth — returns user growth metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/analytics/lake/user-growth' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    // Data comes from mock — should have data and total
    assert.ok(body.data !== null && body.data !== undefined);
  });

  it('GET /v1/analytics/lake/user-growth — accepts date range params', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/analytics/lake/user-growth?startDate=2026-01-01&endDate=2026-02-17&limit=7',
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
  });

  // ─── GET /v1/analytics/lake/revenue ──────────────────────────────────────

  it('GET /v1/analytics/lake/revenue — returns revenue metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/analytics/lake/revenue' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data !== null);
  });

  it('GET /v1/analytics/lake/revenue — accepts date filters', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/analytics/lake/revenue?startDate=2026-01-01&limit=30',
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
  });

  // ─── GET /v1/analytics/lake/artworks ─────────────────────────────────────

  it('GET /v1/analytics/lake/artworks — returns artwork metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/analytics/lake/artworks' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data !== null);
  });

  // ─── GET /v1/analytics/lake/nfts ─────────────────────────────────────────

  it('GET /v1/analytics/lake/nfts — returns NFT minting metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/analytics/lake/nfts' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data !== null);
  });

  // ─── GET /v1/analytics/lake/top-artists ──────────────────────────────────

  it('GET /v1/analytics/lake/top-artists — returns top artists by revenue', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/analytics/lake/top-artists' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data !== null);
  });

  it('GET /v1/analytics/lake/top-artists — accepts custom limit', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/analytics/lake/top-artists?limit=5',
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
  });

  // ─── GET /v1/analytics/lake/top-buyers ───────────────────────────────────

  it('GET /v1/analytics/lake/top-buyers — returns top buyers by spend', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/analytics/lake/top-buyers' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data !== null);
  });

  // ─── GET /v1/analytics/lake/stats ────────────────────────────────────────

  it('GET /v1/analytics/lake/stats — returns data lake statistics', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/analytics/lake/stats' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    // Mock returns file_count, total_size_bytes, categories
    assert.ok(body.data !== null);
  });

  // ─── GET /v1/analytics/lake/writer-stats ─────────────────────────────────

  it('GET /v1/analytics/lake/writer-stats — returns writer statistics', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/analytics/lake/writer-stats' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    // Mock returns events_written, events_pending, buffer_size, etc.
    assert.ok(body.data !== null);
  });
});
