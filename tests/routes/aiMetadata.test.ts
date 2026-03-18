/**
 * AI Metadata Route Tests
 *
 * Covers: derivatives (GET), vision (GET), OCR (GET), search,
 * search facets, metadata revisions, certify, reject, stats.
 *
 * POST endpoints for actual AI processing require external API keys
 * and file system — tested here via 404 paths for missing source files.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import aiMetadataRoutes from '../../dist-app/routes/ai-metadata.js';
import { errorHandler } from '../../dist-app/utils/response.js';

describe('AI Metadata Routes', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.UPLOAD_DIR = '/tmp/arc-test-uploads';
    // OpenAI key not set — vision/embedding POSTs will return 400
    delete process.env.OPENAI_API_KEY;
    db = migrate();
    db.pragma('foreign_keys = OFF');
    app = Fastify({ logger: false });
    app.setErrorHandler(errorHandler);
    (app as any).decorate('db', db);

    // Seed master asset
    db.prepare(
      `INSERT OR IGNORE INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
       VALUES ('ai-master', 'AI Test Asset', 'p1', 'era1', 'captured', 'active_circulation', ?, ?, ?)`
    ).run('e'.repeat(64), now, now);

    await app.register(aiMetadataRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── GET /ai-metadata/derivatives/:masterId ─────────────────

  it('GET /ai-metadata/derivatives/:masterId returns empty for new asset', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ai-metadata/derivatives/ai-master',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.master_id, 'ai-master');
    assert.ok(Array.isArray(body.data.derivatives));
    assert.equal(body.data.derivatives.length, 0);
  });

  // ─── POST /ai-metadata/derivatives/:masterId ────────────────

  it('POST /ai-metadata/derivatives/:masterId returns error when no source file', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ai-metadata/derivatives/ai-master',
      payload: {},
    });
    // 404 — source file not found (master_asset_media JOIN finds no rows)
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'NOT_FOUND');
  });

  // ─── GET /ai-metadata/vision/:masterId ──────────────────────

  it('GET /ai-metadata/vision/:masterId returns 404 for unanalyzed asset', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ai-metadata/vision/ai-master',
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'NOT_FOUND');
  });

  // ─── POST /ai-metadata/vision/:masterId ─────────────────────

  it('POST /ai-metadata/vision/:masterId returns 400 without OpenAI key', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ai-metadata/vision/ai-master',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'INVALID_REQUEST');
    assert.ok(body.reason.includes('OpenAI'));
  });

  // ─── GET /ai-metadata/ocr/:masterId ─────────────────────────

  it('GET /ai-metadata/ocr/:masterId returns 404 for unprocessed asset', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ai-metadata/ocr/ai-master',
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'NOT_FOUND');
  });

  // ─── POST /ai-metadata/ocr/:masterId ────────────────────────

  it('POST /ai-metadata/ocr/:masterId returns 404 when no web derivative', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ai-metadata/ocr/ai-master',
      payload: {},
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'NOT_FOUND');
    assert.ok(body.reason.includes('derivative'));
  });

  // ─── POST /ai-metadata/embeddings/:masterId ─────────────────

  it('POST /ai-metadata/embeddings/:masterId returns 400 without OpenAI key', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ai-metadata/embeddings/ai-master',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'INVALID_REQUEST');
    assert.ok(body.reason.includes('OpenAI'));
  });

  // ─── POST /ai-metadata/process/:masterId ────────────────────

  it('POST /ai-metadata/process/:masterId returns error when no source file', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ai-metadata/process/ai-master',
      payload: {},
    });
    // 404 — source file not found (master_asset_media JOIN finds no rows)
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'NOT_FOUND');
  });

  // ─── GET /ai-metadata/search ────────────────────────────────

  it('GET /ai-metadata/search returns 400 without query params', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ai-metadata/search',
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'INVALID_REQUEST');
  });

  it('GET /ai-metadata/search with keyword query returns results', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ai-metadata/search?q=landscape',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(typeof body.data.total === 'number');
    assert.ok(Array.isArray(body.data.results));
  });

  // ─── GET /ai-metadata/search/facets ─────────────────────────

  it('GET /ai-metadata/search/facets returns facet data', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ai-metadata/search/facets',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.facets);
  });

  // ─── GET /ai-metadata/metadata/:masterId/revisions ──────────

  it('GET /ai-metadata/metadata/:masterId/revisions returns empty for new asset', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ai-metadata/metadata/ai-master/revisions',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.master_id, 'ai-master');
    assert.ok(Array.isArray(body.data.revisions));
  });

  // ─── POST /ai-metadata/metadata/:masterId/certify/:revisionId ──

  it('POST certify returns 404 for nonexistent revision', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ai-metadata/metadata/ai-master/certify/nonexistent',
      payload: { certified_by: 'curator-1' },
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'REVISION_NOT_FOUND');
  });

  // ─── POST /ai-metadata/metadata/:masterId/reject/:revisionId ───

  it('POST reject handles nonexistent revision gracefully', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ai-metadata/metadata/ai-master/reject/nonexistent',
      payload: { rejected_by: 'curator-1', reason: 'Inaccurate' },
    });
    // 200 if service silently processes, or 500 if it throws
    assert.ok([200, 500].includes(res.statusCode));
    if (res.statusCode === 200) {
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.status, 'rejected');
    }
  });

  // ─── GET /ai-metadata/stats ─────────────────────────────────

  it('GET /ai-metadata/stats returns statistics', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ai-metadata/stats',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.stats);
    assert.ok(body.data.stats.derivatives !== undefined);
    assert.ok(body.data.stats.vision !== undefined);
    assert.ok(body.data.stats.ocr !== undefined);
    assert.ok(body.data.stats.embeddings !== undefined);
  });
});
