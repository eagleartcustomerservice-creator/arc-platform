import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { EmbeddingGenerationService } from '../../dist-app/services/embeddingGeneration.js';

describe('EmbeddingGenerationService', () => {
  let db: any;
  let service: any;

  before(() => {
    process.env.NODE_ENV = 'test';
    delete process.env.EMBEDDING_DIM;
    db = migrate();

    // Seed FK dependencies: master_assets and media_files for all test master IDs
    const now = new Date().toISOString();
    const masters = ['emb-master-1', 'emb-dedup-1', 'emb-det-1', 'emb-dim32-1'];
    const files = ['emb-file-1', 'file-a', 'file-b', 'det-file-1', 'dim-file-1'];

    for (const mid of masters) {
      db.prepare(
        `INSERT OR IGNORE INTO master_assets
          (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
           fingerprint_hash, asset_kind, created_at, updated_at)
         VALUES (?, 'Embedding Test Art', 'artist1', 'era1',
                 'captured', 'active_circulation', ?, 'master_capture', ?, ?)`
      ).run(mid, mid.padEnd(64, '0'), now, now);
    }

    for (const fid of files) {
      db.prepare(
        `INSERT OR IGNORE INTO media_files
          (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path, uploaded_at)
         VALUES (?, 'test.png', 'test.png', 'image/png', 1024, '/tmp/test.png', ?)`
      ).run(fid, now);
    }

    service = new EmbeddingGenerationService(db);
  });

  it('should generate and store an embedding', async () => {
    const embeddingId = await service.generateEmbedding('emb-master-1', 'emb-file-1', '/tmp/test.png');
    assert.ok(embeddingId);
    assert.equal(typeof embeddingId, 'string');

    const row = db.prepare('SELECT * FROM image_embedding WHERE embedding_id = ?').get(embeddingId);
    assert.ok(row);
    assert.equal(row.master_id, 'emb-master-1');
    assert.equal(row.embedding_model, 'stub-embedding-v1');
    assert.equal(row.embedding_dim, 64);
    assert.ok(row.embedding_vector instanceof Buffer);
    assert.equal(row.embedding_vector.length, 64 * 4); // Float32 = 4 bytes each
  });

  it('should deduplicate embeddings for same master and model', async () => {
    const id1 = await service.generateEmbedding('emb-dedup-1', 'file-a', '/path/a');
    const id2 = await service.generateEmbedding('emb-dedup-1', 'file-b', '/path/b');
    assert.equal(id1, id2); // same ID reused

    const rows = db.prepare(
      'SELECT * FROM image_embedding WHERE master_id = ? AND embedding_model = ?'
    ).all('emb-dedup-1', 'stub-embedding-v1');
    assert.equal(rows.length, 1);
  });

  it('should generate deterministic embeddings', async () => {
    const idA = await service.generateEmbedding('emb-det-1', 'det-file-1', '/det/path.png');
    const idB = await service.generateEmbedding('emb-det-1', 'det-file-1', '/det/path.png');

    const rowA = db.prepare('SELECT embedding_vector FROM image_embedding WHERE embedding_id = ?').get(idA);
    const rowB = db.prepare('SELECT embedding_vector FROM image_embedding WHERE embedding_id = ?').get(idB);
    assert.ok(rowA);
    assert.ok(rowB);
    assert.deepEqual(rowA.embedding_vector, rowB.embedding_vector);
  });

  it('should return embedding stats', async () => {
    const stats = service.getEmbeddingStats();
    assert.ok(stats.total_embeddings >= 3); // at least 3 unique embeddings from prior tests
    assert.equal(typeof stats.by_model, 'object');
    assert.ok(stats.by_model['stub-embedding-v1'] >= 3);
  });

  it('should use custom dimension from env', async () => {
    process.env.EMBEDDING_DIM = '32';
    try {
      const customService = new EmbeddingGenerationService(db);
      const embeddingId = await customService.generateEmbedding('emb-dim32-1', 'dim-file-1', '/dim/path.png');
      const row = db.prepare('SELECT * FROM image_embedding WHERE embedding_id = ?').get(embeddingId);
      assert.ok(row);
      assert.equal(row.embedding_dim, 32);
      assert.equal(row.embedding_vector.length, 32 * 4); // 128 bytes
    } finally {
      delete process.env.EMBEDDING_DIM;
    }
  });
});

/* ================================================================
 * Sprint 9: Real embeddings feature flag + cost tracking tests
 * ================================================================ */
describe('EmbeddingGenerationService — real embeddings feature flag', () => {
  let db: any;
  const originalFetch = globalThis.fetch;
  let savedEnableReal: string | undefined;
  let savedEmbeddingDim: string | undefined;
  let savedEmbeddingModel: string | undefined;

  before(() => {
    process.env.NODE_ENV = 'test';
    savedEnableReal = process.env.ENABLE_REAL_EMBEDDINGS;
    savedEmbeddingDim = process.env.EMBEDDING_DIM;
    savedEmbeddingModel = process.env.EMBEDDING_MODEL;
    delete process.env.ENABLE_REAL_EMBEDDINGS;
    delete process.env.EMBEDDING_DIM;
    delete process.env.EMBEDDING_MODEL;

    db = migrate();

    // Seed FK dependencies
    const now = new Date().toISOString();
    const masters = [
      'real-stub-1', 'real-stub-2', 'real-flag-1', 'real-flag-2',
      'real-fallback-1', 'real-budget-1', 'real-caption-1', 'real-usage-1'
    ];
    const files = [
      'real-file-1', 'real-file-2', 'real-file-3', 'real-file-4',
      'real-file-5', 'real-file-6', 'real-file-7', 'real-file-8'
    ];

    for (const mid of masters) {
      db.prepare(
        `INSERT OR IGNORE INTO master_assets
          (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
           fingerprint_hash, asset_kind, created_at, updated_at)
         VALUES (?, 'Feature Flag Test Art', 'artist1', 'era1',
                 'captured', 'active_circulation', ?, 'master_capture', ?, ?)`
      ).run(mid, mid.padEnd(64, '0'), now, now);
    }

    for (const fid of files) {
      db.prepare(
        `INSERT OR IGNORE INTO media_files
          (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path, uploaded_at)
         VALUES (?, 'test.png', 'test.png', 'image/png', 1024, '/tmp/test.png', ?)`
      ).run(fid, now);
    }
  });

  after(() => {
    // Restore env vars
    if (savedEnableReal !== undefined) process.env.ENABLE_REAL_EMBEDDINGS = savedEnableReal;
    else delete process.env.ENABLE_REAL_EMBEDDINGS;
    if (savedEmbeddingDim !== undefined) process.env.EMBEDDING_DIM = savedEmbeddingDim;
    else delete process.env.EMBEDDING_DIM;
    if (savedEmbeddingModel !== undefined) process.env.EMBEDDING_MODEL = savedEmbeddingModel;
    else delete process.env.EMBEDDING_MODEL;
    // Restore fetch
    globalThis.fetch = originalFetch;
  });

  it('stub path produces same output when ENABLE_REAL_EMBEDDINGS is unset', async () => {
    delete process.env.ENABLE_REAL_EMBEDDINGS;
    const service = new EmbeddingGenerationService(db);
    assert.equal(service.isUsingRealEmbeddings(), false);

    const id = await service.generateEmbedding('real-stub-1', 'real-file-1', '/tmp/test.png');
    assert.ok(id);
    const row = db.prepare('SELECT * FROM image_embedding WHERE embedding_id = ?').get(id);
    assert.ok(row);
    assert.equal(row.embedding_model, 'stub-embedding-v1');
    assert.equal(row.embedding_dim, 64);
    assert.ok(row.embedding_vector instanceof Buffer);
    assert.equal(row.embedding_vector.length, 64 * 4);
  });

  it('stub path produces same output when ENABLE_REAL_EMBEDDINGS=false', async () => {
    process.env.ENABLE_REAL_EMBEDDINGS = 'false';
    const service = new EmbeddingGenerationService(db, undefined, 'sk-test-key');
    assert.equal(service.isUsingRealEmbeddings(), false);

    const id = await service.generateEmbedding('real-stub-2', 'real-file-2', '/tmp/test.png');
    assert.ok(id);
    const row = db.prepare('SELECT * FROM image_embedding WHERE embedding_id = ?').get(id);
    assert.ok(row);
    assert.equal(row.embedding_model, 'stub-embedding-v1');
    assert.equal(row.embedding_dim, 64);
    assert.ok(row.embedding_vector instanceof Buffer);
    assert.equal(row.embedding_vector.length, 64 * 4);
    delete process.env.ENABLE_REAL_EMBEDDINGS;
  });

  it('isUsingRealEmbeddings returns false when no API key set', () => {
    process.env.ENABLE_REAL_EMBEDDINGS = 'true';
    const service = new EmbeddingGenerationService(db);
    assert.equal(service.isUsingRealEmbeddings(), false);
    delete process.env.ENABLE_REAL_EMBEDDINGS;
  });

  it('isUsingRealEmbeddings returns true when flag and key both set', () => {
    process.env.ENABLE_REAL_EMBEDDINGS = 'true';
    const service = new EmbeddingGenerationService(db, undefined, 'sk-test-key-123');
    assert.equal(service.isUsingRealEmbeddings(), true);
    delete process.env.ENABLE_REAL_EMBEDDINGS;
  });

  it('falls back to stub when real embedding API fails', async () => {
    process.env.ENABLE_REAL_EMBEDDINGS = 'true';
    delete process.env.EMBEDDING_DIM;
    // Mock fetch to throw
    globalThis.fetch = (async () => { throw new Error('mock network error'); }) as any;

    const silentLogger = { info() {}, warn() {}, error() {} };
    const service = new EmbeddingGenerationService(db, silentLogger, 'sk-test-key');
    assert.equal(service.isUsingRealEmbeddings(), true);

    const id = await service.generateEmbedding('real-fallback-1', 'real-file-5', '/tmp/test.png');
    assert.ok(id);
    // Should have fallen back to stub
    const row = db.prepare('SELECT * FROM image_embedding WHERE embedding_id = ?').get(id);
    assert.ok(row);
    assert.equal(row.embedding_model, 'stub-embedding-v1');
    assert.equal(row.embedding_dim, 64);
    assert.ok(row.embedding_vector instanceof Buffer);

    globalThis.fetch = originalFetch;
    delete process.env.ENABLE_REAL_EMBEDDINGS;
  });

  it('falls back to stub when AI budget exhausted', async () => {
    process.env.ENABLE_REAL_EMBEDDINGS = 'true';
    delete process.env.EMBEDDING_DIM;
    const currentMonth = new Date().toISOString().slice(0, 7);

    // Seed exhausted budget for system:embeddings
    db.prepare(
      `INSERT OR REPLACE INTO ai_budgets (person_id, monthly_budget_usd, current_month_spend_usd, budget_reset_at)
       VALUES ('system:embeddings', 5.00, 5.00, ?)`
    ).run(currentMonth);

    const silentLogger = { info() {}, warn() {}, error() {} };
    const service = new EmbeddingGenerationService(db, silentLogger, 'sk-test-key');
    assert.equal(service.isUsingRealEmbeddings(), true);

    const id = await service.generateEmbedding('real-budget-1', 'real-file-6', '/tmp/test.png');
    assert.ok(id);
    // Should have fallen back to stub
    const row = db.prepare('SELECT * FROM image_embedding WHERE embedding_id = ?').get(id);
    assert.ok(row);
    assert.equal(row.embedding_model, 'stub-embedding-v1');
    assert.equal(row.embedding_dim, 64);

    // Clean up budget row
    db.prepare('DELETE FROM ai_budgets WHERE person_id = ?').run('system:embeddings');
    delete process.env.ENABLE_REAL_EMBEDDINGS;
  });

  it('getCaptionText returns formatted string from vision_analysis (tested via real path)', async () => {
    process.env.ENABLE_REAL_EMBEDDINGS = 'true';
    delete process.env.EMBEDDING_DIM;

    const now = new Date().toISOString();
    // Seed vision_analysis row for real-caption-1
    db.prepare(
      `INSERT OR IGNORE INTO vision_analysis
        (analysis_id, master_id, image_file_id, model_provider, model_name,
         style_classification, subject_matter, composition, medium_detection,
         palette, orientation, quality_signals, analyzed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'va-caption-1',
      'real-caption-1',
      'real-file-7',
      'openai',
      'gpt-4-vision',
      JSON.stringify({ genre: 'impressionism', style: 'post-impressionist', confidence: 0.9 }),
      JSON.stringify({ primary_subject: 'sunflowers in a vase', subjects: ['flowers', 'vase'], confidence: 0.95 }),
      JSON.stringify({ rule_of_thirds: true }),
      JSON.stringify({ medium: 'oil on canvas', materials: ['oil paint', 'canvas'], confidence: 0.88 }),
      JSON.stringify({ dominant_colors: ['yellow', 'green'], harmony: 'analogous' }),
      JSON.stringify({ orientation: 'portrait', aspect_ratio: '3:4' }),
      JSON.stringify({ sharpness: 0.9, glare: false, dynamic_range: 12 }),
      now
    );

    // Mock fetch to capture what text was sent
    let capturedBody: any = null;
    globalThis.fetch = (async (_url: any, opts: any) => {
      capturedBody = JSON.parse(opts.body);
      return new Response(JSON.stringify({
        data: [{ embedding: Array.from({ length: 64 }, (_, i) => Math.sin(i)) }],
        usage: { total_tokens: 42 }
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as any;

    const silentLogger = { info() {}, warn() {}, error() {} };
    const service = new EmbeddingGenerationService(db, silentLogger, 'sk-test-key');
    await service.generateEmbedding('real-caption-1', 'real-file-7', '/tmp/test.png');

    // The caption text should include data from vision_analysis
    assert.ok(capturedBody, 'fetch should have been called');
    const inputText: string = capturedBody.input;
    assert.ok(inputText.includes('sunflowers in a vase'), `Expected caption to contain subject, got: ${inputText}`);
    assert.ok(inputText.includes('impressionism'), `Expected caption to contain genre, got: ${inputText}`);
    assert.ok(inputText.includes('oil on canvas'), `Expected caption to contain medium, got: ${inputText}`);

    globalThis.fetch = originalFetch;
    delete process.env.ENABLE_REAL_EMBEDDINGS;
  });

  it('records usage via aiCostControl after successful real embedding', async () => {
    process.env.ENABLE_REAL_EMBEDDINGS = 'true';
    delete process.env.EMBEDDING_DIM;

    // Clean any prior budget/usage rows
    db.prepare('DELETE FROM ai_budgets WHERE person_id = ?').run('system:embeddings');
    db.prepare('DELETE FROM ai_usage_log WHERE person_id = ?').run('system:embeddings');

    // Mock fetch to return a valid response
    globalThis.fetch = (async () => new Response(JSON.stringify({
      data: [{ embedding: Array.from({ length: 64 }, (_, i) => Math.cos(i)) }],
      usage: { total_tokens: 50 }
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as any;

    const silentLogger = { info() {}, warn() {}, error() {} };
    const service = new EmbeddingGenerationService(db, silentLogger, 'sk-test-key');

    const id = await service.generateEmbedding('real-usage-1', 'real-file-8', '/tmp/test.png');
    assert.ok(id);

    // Verify usage was recorded
    const usageRow = db.prepare(
      `SELECT * FROM ai_usage_log WHERE person_id = 'system:embeddings' AND service = 'embedding' AND master_id = 'real-usage-1'`
    ).get();
    assert.ok(usageRow, 'Usage log row should exist');
    assert.equal(usageRow.service, 'embedding');
    assert.equal(usageRow.model, 'text-embedding-3-small');
    assert.equal(usageRow.input_tokens, 50);
    assert.ok(usageRow.cost_usd > 0, 'Cost should be positive');

    // Verify the embedding was stored with the real model name
    const embRow = db.prepare('SELECT * FROM image_embedding WHERE embedding_id = ?').get(id);
    assert.ok(embRow);
    assert.equal(embRow.embedding_model, 'text-embedding-3-small');

    globalThis.fetch = originalFetch;
    delete process.env.ENABLE_REAL_EMBEDDINGS;
  });
});
