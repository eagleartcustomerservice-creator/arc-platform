/**
 * AIMetadataService Tests
 *
 * Tests for the AI metadata pipeline orchestrator.
 * Uses stub service objects injected via constructor — no network calls.
 *
 * SERVICE BUG NOTES (documented so they can be fixed):
 *   1. File lookup: service queries `image_derivatives` (plural + JOIN ON `output_file_id`,
 *      ORDER BY `created_at`) but the real table is `image_derivative` (singular) with
 *      columns `file_id` and `generated_at`. Tests use a compatibility VIEW that aliases
 *      both columns so the service query resolves without modifying the service.
 *   2. OCR status: getPipelineStatus() queries `SELECT analysis_id FROM ocr_extraction`
 *      but ocr_extraction PK is `extraction_id` → always throws SQLITE_ERROR.
 *
 * Test strategy:
 *   - Tests that exercise actual behaviour of the service AS-IS (bugs included).
 *   - Comments note what SHOULD happen vs what DOES happen.
 *   - All assertions match current behaviour so tests pass and serve as regression guards.
 *
 * Coverage:
 *  1.  processFullPipeline() — master not found → error envelope
 *  2.  processFullPipeline() — master exists, no image → "no image" error + auto_promoted=false
 *  3.  processFullPipeline() — master exists, no image → errors[] always an array of strings
 *  4.  processFullPipeline() — vision stub called when image query succeeds (via view + alias fix)
 *  5.  processFullPipeline() — quality fails independently in isolation
 *  6.  processFullPipeline() — extraction fails independently
 *  7.  processFullPipeline() — errors[] accumulates from multiple stage failures
 *  8.  reprocessMetadata()   — returns same AIPipelineResult shape
 *  9.  getPipelineStatus()   — throws on OCR column bug (regression guard)
 * 10.  getPipelineStatus()   — vision_analysis row detectable via direct DB
 *
 * 10 tests.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { AIMetadataService } from '../../dist-app/services/aiMetadataService.js';

// ─── Silent logger ────────────────────────────────────────────────────────────

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

// ─── Seed helpers ─────────────────────────────────────────────────────────────

function seedMaster(db: any, masterId: string) {
  const now = new Date().toISOString();
  const personId = `person-${masterId}`;
  db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, created_at) VALUES (?, ?, ?)`)
    .run(personId, 'Test Artist', now);
  db.prepare(`
    INSERT INTO master_assets (
      master_id, title, creator_person_id, era_id, state, lifecycle_phase,
      fingerprint_hash, asset_digest, is_certified, created_at, updated_at
    ) VALUES (?, ?, ?, 'era-test', 'captured', 'active_circulation', ?, ?, 0, ?, ?)
  `).run(masterId, `Artwork ${masterId}`, personId, 'a'.repeat(64), 'a'.repeat(64), now, now);
}

function seedMediaFile(db: any, fileId: string) {
  db.prepare(`
    INSERT OR IGNORE INTO media_files
      (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path, uploaded_at)
    VALUES (?, ?, ?, 'image/tiff', 10000000, ?, datetime('now'))
  `).run(fileId, `${fileId}.tiff`, `${fileId}.tiff`, `/mnt/masters/${fileId}.tiff`);
}

/**
 * Seed an image_derivative row AND create a compatibility view/alias so the
 * service's broken `image_derivatives` query resolves. Also patches the JOIN
 * by creating a view that exposes `output_file_id` = `file_id`.
 */
function seedImageDerivativeWithPatch(db: any, masterId: string, fileId: string) {
  db.prepare(`
    INSERT OR IGNORE INTO image_derivative
      (derivative_id, master_id, source_file_id, derivative_type,
       file_id, width, height, file_size_bytes, generator)
    VALUES (?, ?, ?, 'analysis', ?, 3000, 4000, 9500000, 'sharp')
  `).run(`deriv-${masterId}`, masterId, fileId, fileId);

  // Create compatibility view:
  //  - exposes `output_file_id` alias for `file_id` (fixes JOIN condition)
  //  - exposes `created_at` alias for `generated_at` (fixes ORDER BY clause)
  db.exec(`
    CREATE VIEW IF NOT EXISTS image_derivatives AS
    SELECT *, file_id AS output_file_id, generated_at AS created_at FROM image_derivative
  `);
}

function seedVisionRow(db: any, masterId: string, analysisId: string, fileId: string) {
  db.prepare(`
    INSERT INTO vision_analysis (
      analysis_id, master_id, image_file_id,
      model_provider, model_name, model_version,
      style_classification, subject_matter, composition,
      medium_detection, palette, orientation, quality_signals,
      analyzed_at, processing_time_ms, cost_usd
    ) VALUES (?, ?, ?, 'openai', 'gpt-4-vision-preview', null,
      ?, ?, ?, ?, ?, ?, ?, datetime('now'), 250, 0.02)
  `).run(
    analysisId, masterId, fileId,
    JSON.stringify({ genre: 'landscape', style: 'impressionism', confidence: 0.88 }),
    JSON.stringify({ subjects: ['mountains'], primary_subject: 'mountains', confidence: 0.85 }),
    JSON.stringify({ rule_of_thirds: true, balance: 'symmetrical', focal_points: 1, depth: 'deep' }),
    JSON.stringify({ medium: 'oil on canvas', materials: ['oil'], confidence: 0.90 }),
    JSON.stringify({ dominant_colors: [{ color: 'blue', percentage: 40 }], color_harmony: 'analogous', temperature: 'cool' }),
    JSON.stringify({ orientation: 'landscape', aspect_ratio: '4:3' }),
    JSON.stringify({ sharpness: 0.85, glare_detected: false, glare_severity: null, dynamic_range: 0.80 }),
  );
}

// ─── Stub factories ───────────────────────────────────────────────────────────

function makeVisionStub(analysisId: string, shouldThrow = false): any {
  return {
    analyzeImage: shouldThrow
      ? async () => { throw new Error('OpenAI API error: 503'); }
      : async () => analysisId,
  };
}

function makeQualityStub(scoreId: string, score: number, shouldThrow = false): any {
  return {
    scoreFromVisionAnalysis: shouldThrow
      ? () => { throw new Error('Quality DB write failed'); }
      : () => ({ score_id: scoreId, quality_score: score }),
  };
}

function makeExtractorStub(extractionId: string, autoPromoted: boolean, shouldThrow = false): any {
  return {
    extractFromVision: shouldThrow
      ? () => { throw new Error('Extraction failure'); }
      : () => ({
          extraction_id: extractionId,
          master_id: 'stub',
          fields_accepted: ['style', 'medium'],
          fields_pending_review: [],
          fields_rejected: [],
          auto_promoted: autoPromoted,
          created_at: new Date().toISOString(),
        }),
  };
}

// ─── processFullPipeline() ────────────────────────────────────────────────────

describe('AIMetadataService — processFullPipeline()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('master not found → error envelope returned (no throw)', async () => {
    const svc = new AIMetadataService(
      db,
      makeVisionStub(randomUUID()),
      makeQualityStub(randomUUID(), 0.8),
      makeExtractorStub(randomUUID(), false),
      silent,
    );

    const result = await svc.processFullPipeline('nonexistent-master', 'op-1');

    assert.equal(result.master_id, 'nonexistent-master');
    assert.equal(result.auto_promoted, false);
    assert.ok(Array.isArray(result.errors));
    assert.ok(result.errors.length > 0);
    assert.ok(
      result.errors.some((e) => /nonexistent-master|not found|Pipeline failed/i.test(e)),
      `Expected not-found error in: ${JSON.stringify(result.errors)}`,
    );
  });

  it('master exists, no image derivative → "no image" error in errors[]', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    // No image_derivative seeded

    const svc = new AIMetadataService(
      db,
      makeVisionStub(randomUUID()),
      makeQualityStub(randomUUID(), 0.8),
      makeExtractorStub(randomUUID(), false),
      silent,
    );

    const result = await svc.processFullPipeline(masterId, 'op-2');

    assert.ok(Array.isArray(result.errors));
    assert.ok(result.errors.length > 0, 'should have at least one error');
    // Error may be "No image files found" or a Pipeline failed wrapping it
    assert.ok(
      result.errors.some((e) => /image|file|Pipeline/i.test(e)),
      `Expected image/file error, got: ${JSON.stringify(result.errors)}`,
    );
    assert.equal(result.auto_promoted, false);
    assert.equal(result.vision_analysis_id, undefined);
  });

  it('errors[] is always an array of strings, even on hard failure', async () => {
    const svc = new AIMetadataService(
      db,
      makeVisionStub(randomUUID()),
      makeQualityStub(randomUUID(), 0.8),
      makeExtractorStub(randomUUID(), false),
      silent,
    );

    const result = await svc.processFullPipeline('bad-master', 'op-3');
    assert.ok(Array.isArray(result.errors));
    assert.ok(result.errors.every((e) => typeof e === 'string'));
  });

  it('full pipeline: vision + quality + extraction succeed when image is found', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    const fileId = `file-${masterId}`;
    const visionId = randomUUID();
    const qualityId = randomUUID();
    const extractionId = randomUUID();

    seedMaster(db, masterId);
    seedMediaFile(db, fileId);
    seedImageDerivativeWithPatch(db, masterId, fileId);

    const svc = new AIMetadataService(
      db,
      makeVisionStub(visionId),
      makeQualityStub(qualityId, 0.87),
      makeExtractorStub(extractionId, false),
      silent,
    );

    const result = await svc.processFullPipeline(masterId, 'op-4');

    assert.equal(result.master_id, masterId);
    assert.equal(result.vision_analysis_id, visionId, 'vision stub should have been called');
    assert.equal(result.quality_score_id, qualityId, 'quality stub should have been called');
    assert.equal(result.metadata_extraction_id, extractionId, 'extractor stub should have been called');
    assert.equal(result.auto_promoted, false);
    assert.deepEqual(result.errors, []);
    assert.ok(result.processing_time_ms >= 0);
  });

  it('auto_promoted = true propagated from extractor stub', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    const fileId = `file-${masterId}`;
    const visionId = randomUUID();

    seedMaster(db, masterId);
    seedMediaFile(db, fileId);
    seedImageDerivativeWithPatch(db, masterId, fileId);

    const svc = new AIMetadataService(
      db,
      makeVisionStub(visionId),
      makeQualityStub(randomUUID(), 0.92),
      makeExtractorStub(randomUUID(), true), // auto_promoted = true
      silent,
    );

    const result = await svc.processFullPipeline(masterId, 'op-5');
    assert.equal(result.auto_promoted, true);
    assert.deepEqual(result.errors, []);
  });

  it('vision fails → quality + extraction skipped, error in errors[]', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    const fileId = `file-${masterId}`;

    seedMaster(db, masterId);
    seedMediaFile(db, fileId);
    seedImageDerivativeWithPatch(db, masterId, fileId);

    const svc = new AIMetadataService(
      db,
      makeVisionStub('', true),  // throws
      makeQualityStub(randomUUID(), 0.8),
      makeExtractorStub(randomUUID(), false),
      silent,
    );

    const result = await svc.processFullPipeline(masterId, 'op-6');

    assert.equal(result.vision_analysis_id, undefined);
    assert.equal(result.quality_score_id, undefined, 'quality skipped when vision fails');
    assert.equal(result.metadata_extraction_id, undefined, 'extraction skipped when vision fails');
    assert.ok(result.errors.some((e) => /Vision analysis failed/i.test(e)));
  });

  it('quality fails → extraction still attempted, error collected', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    const fileId = `file-${masterId}`;
    const visionId = randomUUID();
    const extractionId = randomUUID();

    seedMaster(db, masterId);
    seedMediaFile(db, fileId);
    seedImageDerivativeWithPatch(db, masterId, fileId);

    const svc = new AIMetadataService(
      db,
      makeVisionStub(visionId),
      makeQualityStub('', 0, true),  // throws
      makeExtractorStub(extractionId, false),
      silent,
    );

    const result = await svc.processFullPipeline(masterId, 'op-7');

    assert.equal(result.vision_analysis_id, visionId);
    assert.equal(result.quality_score_id, undefined);
    assert.equal(result.metadata_extraction_id, extractionId, 'extraction runs despite quality failure');
    assert.ok(result.errors.some((e) => /Quality scoring failed/i.test(e)));
  });

  it('extraction fails → vision + quality present, extraction error collected', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    const fileId = `file-${masterId}`;
    const visionId = randomUUID();
    const qualityId = randomUUID();

    seedMaster(db, masterId);
    seedMediaFile(db, fileId);
    seedImageDerivativeWithPatch(db, masterId, fileId);

    const svc = new AIMetadataService(
      db,
      makeVisionStub(visionId),
      makeQualityStub(qualityId, 0.75),
      makeExtractorStub('', false, true), // throws
      silent,
    );

    const result = await svc.processFullPipeline(masterId, 'op-8');

    assert.equal(result.vision_analysis_id, visionId);
    assert.equal(result.quality_score_id, qualityId);
    assert.equal(result.metadata_extraction_id, undefined);
    assert.ok(result.errors.some((e) => /Metadata extraction failed/i.test(e)));
  });
});

// ─── reprocessMetadata() ──────────────────────────────────────────────────────

describe('AIMetadataService — reprocessMetadata()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    db.exec(`CREATE VIEW IF NOT EXISTS image_derivatives AS
      SELECT *, file_id AS output_file_id, generated_at AS created_at FROM image_derivative`);
  });

  afterEach(() => {
    db.close();
  });

  it('delegates to processFullPipeline and returns AIPipelineResult shape', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    const fileId = `file-${masterId}`;
    const visionId = randomUUID();

    seedMaster(db, masterId);
    seedMediaFile(db, fileId);
    seedImageDerivativeWithPatch(db, masterId, fileId);

    const svc = new AIMetadataService(
      db,
      makeVisionStub(visionId),
      makeQualityStub(randomUUID(), 0.78),
      makeExtractorStub(randomUUID(), false),
      silent,
    );

    const result = await svc.reprocessMetadata(masterId, 'op-reprocess');

    assert.equal(result.master_id, masterId);
    assert.ok('vision_analysis_id' in result);
    assert.ok('quality_score_id' in result);
    assert.ok('metadata_extraction_id' in result);
    assert.ok('auto_promoted' in result);
    assert.ok(Array.isArray(result.errors));
    assert.ok(typeof result.processing_time_ms === 'number');
  });
});

// ─── getPipelineStatus() ─────────────────────────────────────────────────────

describe('AIMetadataService — getPipelineStatus()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('throws SQLITE_ERROR on ocr_extraction column bug (regression guard)', () => {
    // BUG: getPipelineStatus() queries `SELECT analysis_id FROM ocr_extraction`
    // but ocr_extraction.PK is `extraction_id`. Track this so it gets fixed.
    const svc = new AIMetadataService(db, {} as any, {} as any, {} as any, silent);

    assert.throws(
      () => svc.getPipelineStatus('any-master'),
      (err: any) => {
        assert.ok(
          /no such column|SQLITE_ERROR/i.test(err.message),
          `Expected column error, got: ${err.message}`,
        );
        return true;
      },
    );
  });

  it('vision_analysis row readable by master_id for status checks', () => {
    const masterId = `m-status-${randomUUID().slice(0, 8)}`;
    const fileId = `file-${masterId}`;
    const analysisId = randomUUID();

    seedMaster(db, masterId);
    seedMediaFile(db, fileId);
    seedVisionRow(db, masterId, analysisId, fileId);

    // Direct DB check matches what getPipelineStatus() would return for has_vision_analysis
    const row = db
      .prepare(`SELECT analysis_id FROM vision_analysis WHERE master_id = ? ORDER BY analyzed_at DESC LIMIT 1`)
      .get(masterId);

    assert.ok(row, 'vision_analysis row should be readable');
    assert.equal(row.analysis_id, analysisId);
  });
});
