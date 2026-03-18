import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { HybridSearchService } from '../../dist-app/services/hybridSearch.js';
import { EmbeddingGenerationService } from '../../dist-app/services/embeddingGeneration.js';

describe('HybridSearchService', () => {
  let db: any;
  let service: HybridSearchService;
  let embeddingService: EmbeddingGenerationService;

  before(async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.EMBEDDING_DIM;
    db = migrate();
    embeddingService = new EmbeddingGenerationService(db);
    service = new HybridSearchService(db, embeddingService);

    // Seed test data
    const now = new Date().toISOString();

    // Seed master assets
    const masters = [
      { id: 'hs-master-1', title: 'Mountain Sunset Landscape' },
      { id: 'hs-master-2', title: 'Ocean Wave Photography' },
      { id: 'hs-master-3', title: 'Mountain Peak Abstract' },
    ];

    for (const m of masters) {
      db.prepare(
        `INSERT OR IGNORE INTO master_assets
          (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
           fingerprint_hash, asset_kind, created_at, updated_at)
         VALUES (?, ?, 'artist1', 'era1', 'captured', 'active_circulation', ?, 'master_capture', ?, ?)`
      ).run(m.id, m.title, m.id.padEnd(64, '0'), now, now);
    }

    // Seed media files for embeddings
    for (const m of masters) {
      db.prepare(
        `INSERT OR IGNORE INTO media_files
          (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path, uploaded_at)
         VALUES (?, 'test.png', 'test.png', 'image/png', 1024, '/tmp/test.png', ?)`
      ).run(`hs-file-${m.id}`, now);
    }

    // Generate embeddings for all masters
    for (const m of masters) {
      await embeddingService.generateEmbedding(m.id, `hs-file-${m.id}`, `/tmp/${m.id}.png`);
    }

    // Initialize FTS
    service.initializeFTS();
  });

  it('should return keyword search results matching title', () => {
    const results = service.keywordSearch('Mountain');
    assert.ok(Array.isArray(results), 'keywordSearch should return an array');
    assert.ok(results.length >= 2, `Expected at least 2 results for "Mountain", got ${results.length}`);
    for (const r of results) {
      assert.ok(r.master_id, 'Each result should have a master_id');
      assert.ok(r.title, 'Each result should have a title');
    }
    const ids = results.map((r: any) => r.master_id);
    assert.ok(ids.includes('hs-master-1'), 'Should include Mountain Sunset Landscape');
    assert.ok(ids.includes('hs-master-3'), 'Should include Mountain Peak Abstract');
  });

  it('should return empty array for non-matching keyword', () => {
    const results = service.keywordSearch('XyzNoMatch123');
    assert.ok(Array.isArray(results), 'keywordSearch should return an array');
    assert.equal(results.length, 0, 'Should return no results for unmatched query');
  });

  it('should return similarity search results', () => {
    const results = service.similaritySearch('hs-master-1');
    assert.ok(Array.isArray(results), 'similaritySearch should return an array');
    assert.ok(results.length > 0, 'Should return at least one similar result');
    const ids = results.map((r: any) => r.master_id);
    assert.ok(!ids.includes('hs-master-1'), 'Should not include the query master itself');
    for (const r of results) {
      assert.ok(r.master_id, 'Each result should have a master_id');
      assert.ok(r.title, 'Each result should have a title');
      assert.equal(typeof r.score, 'number', 'Each result should have a numeric score');
      assert.ok(r.score >= -1 && r.score <= 1, `Score ${r.score} should be between -1 and 1`);
    }
  });

  it('should perform hybrid search combining keyword and similarity', () => {
    const results = service.hybridSearch('Mountain', 'hs-master-1', { limit: 10 });
    assert.ok(Array.isArray(results), 'hybridSearch should return an array');
    assert.ok(results.length > 0, 'Hybrid search should return at least one result');
    for (const r of results) {
      assert.equal(typeof r.score, 'number', 'Each result should have a combined score');
      assert.equal(typeof r.lexical_score, 'number', 'Each result should have a lexical_score');
      assert.equal(typeof r.vector_score, 'number', 'Each result should have a vector_score');
    }
  });

  it('should return facets structure with all facet keys', () => {
    const facets = service.getFacets();
    assert.ok(facets && typeof facets === 'object', 'getFacets should return an object');
    assert.ok(Array.isArray(facets.creators), 'facets.creators should be an array');
    assert.ok(Array.isArray(facets.mediums), 'facets.mediums should be an array');
    assert.ok(Array.isArray(facets.styles), 'facets.styles should be an array');
    assert.ok(Array.isArray(facets.states), 'facets.states should be an array');
    assert.ok(Array.isArray(facets.eras), 'facets.eras should be an array');
  });
});
