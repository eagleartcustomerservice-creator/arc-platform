import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import VisionAnalysisService from '../../dist-app/services/visionAnalysis.js';

describe('VisionAnalysisService', () => {
  let db: any;
  let service: VisionAnalysisService;
  const ANALYSIS_ID = 'test-analysis-1';
  const MASTER_ID = 'vision-master-1';

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    service = new VisionAnalysisService(db, 'test-api-key', console, 'gpt-4-vision-preview');

    // Seed FK dependencies: master_assets and media_files
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES ('vision-master-1', 'Vision Test Art', 'artist1', 'era1',
               'captured', 'active_circulation', ?, 'master_capture', ?, ?)`
    ).run('a'.repeat(64), now, now);

    db.prepare(
      `INSERT OR IGNORE INTO media_files
        (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path, uploaded_at)
       VALUES ('file-1', 'test.png', 'test.png', 'image/png', 1024, '/tmp/test.png', ?)`
    ).run(now);

    // Seed mock vision analysis data
    db.prepare(`
      INSERT INTO vision_analysis (
        analysis_id, master_id, image_file_id,
        model_provider, model_name, model_version,
        style_classification, subject_matter, composition,
        medium_detection, palette, orientation, quality_signals,
        analyzed_at, processing_time_ms, cost_usd
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?)
    `).run(
      ANALYSIS_ID,
      MASTER_ID,
      'file-1',
      'openai',
      'gpt-4-vision-preview',
      null,
      JSON.stringify({ genre: 'abstract', style: 'expressionism', period: 'contemporary', confidence: 0.92 }),
      JSON.stringify({ subjects: ['landscape', 'mountains'], primary_subject: 'landscape', confidence: 0.85 }),
      JSON.stringify({ rule_of_thirds: true, balance: 'asymmetric', focal_points: 2, depth: 'deep' }),
      JSON.stringify({ medium: 'oil painting', materials: ['canvas', 'oil'], surface: 'textured', confidence: 0.88 }),
      JSON.stringify({ dominant_colors: [{ color: '#2B4F81', percentage: 35 }, { color: '#8B4513', percentage: 25 }], color_harmony: 'complementary', temperature: 'cool' }),
      JSON.stringify({ orientation: 'landscape', aspect_ratio: '3:2' }),
      JSON.stringify({ sharpness: 0.95, glare_detected: false, dynamic_range: 0.88 }),
      1500,
      0.02
    );
  });

  it('should return analysis for a master ID via getAnalysis', () => {
    const result = service.getAnalysis(MASTER_ID);
    assert.notEqual(result, null);
    assert.equal(result.style_classification.genre, 'abstract');
    assert.equal(result.style_classification.style, 'expressionism');
    assert.equal(result.style_classification.confidence, 0.92);
    assert.equal(result.subject_matter.primary_subject, 'landscape');
    assert.deepEqual(result.subject_matter.subjects, ['landscape', 'mountains']);
    assert.equal(result.medium_detection.medium, 'oil painting');
    assert.equal(result.composition.rule_of_thirds, true);
    assert.equal(result.composition.balance, 'asymmetric');
  });

  it('should return null for non-existent master ID', () => {
    const result = service.getAnalysis('nonexistent');
    assert.equal(result, null);
  });

  it('should return confidence scores', () => {
    const scores = service.getConfidenceScores(ANALYSIS_ID);
    assert.equal(typeof scores, 'object');
    assert.equal(typeof scores.style, 'number');
    assert.equal(typeof scores.subject_matter, 'number');
    assert.equal(typeof scores.medium, 'number');
    assert.equal(typeof scores.sharpness, 'number');
    assert.equal(scores.style, 0.92);
    assert.equal(scores.subject_matter, 0.85);
    assert.equal(scores.medium, 0.88);
    assert.equal(scores.sharpness, 0.95);
  });

  it('should convert vision analysis to metadata', () => {
    const metadata = service.visionToMetadata(ANALYSIS_ID);
    assert.equal(typeof metadata, 'object');
    assert.equal(metadata.genre, 'abstract');
    assert.equal(metadata.style, 'expressionism');
    assert.equal(metadata.primary_subject, 'landscape');
    assert.equal(metadata.medium, 'oil painting');
    assert.ok(Array.isArray(metadata.materials));
    assert.deepEqual(metadata.materials, ['canvas', 'oil']);
    assert.ok(Array.isArray(metadata.dominant_colors));
    assert.ok(metadata.dominant_colors.includes('#2B4F81'));
    assert.ok(metadata.dominant_colors.includes('#8B4513'));
    assert.equal(metadata.orientation, 'landscape');
    assert.equal(metadata.aspect_ratio, '3:2');
  });

  it('should return analysis stats', () => {
    const stats = service.getAnalysisStats();
    assert.equal(stats.total_analyses, 1);
    assert.equal(stats.total_cost_usd, 0.02);
    assert.equal(stats.avg_processing_time_ms, 1500);
    assert.deepEqual(stats.by_model, { 'gpt-4-vision-preview': 1 });
  });
});
