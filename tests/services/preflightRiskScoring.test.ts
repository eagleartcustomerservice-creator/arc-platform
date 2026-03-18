import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import PreflightRiskScoringService from '../../dist-app/services/preflightRiskScoring.js';

describe('PreflightRiskScoringService', () => {
  let db: any;
  let service: PreflightRiskScoringService;
  const QUEUE_ID = 'prs-queue-1';
  const ORDER_ID = 'prs-order-1';
  const MASTER_ID = 'prs-master-1';

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    service = new PreflightRiskScoringService(db, console);

    const now = new Date().toISOString();

    // Seed FK dependencies
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
      VALUES ('artist-prs', 'artist', 'PRS Artist', 'prs@test.com', ?, ?)`).run(now, now);

    db.prepare(`INSERT OR IGNORE INTO master_assets
      (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
       fingerprint_hash, asset_kind, created_at, updated_at)
      VALUES (?, 'PRS Test Art', 'artist-prs', 'era1', 'captured', 'active_circulation', ?, 'master_capture', ?, ?)`
    ).run(MASTER_ID, 'b'.repeat(64), now, now);

    db.prepare(`INSERT OR IGNORE INTO media_files
      (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path, uploaded_at)
      VALUES ('prs-file-1', 'test.png', 'test.png', 'image/png', 300000, '/tmp/test.png', ?)`
    ).run(now);

    db.prepare(`INSERT OR IGNORE INTO master_asset_media (master_id, file_id, media_role, created_at)
      VALUES (?, 'prs-file-1', 'primary', ?)`).run(MASTER_ID, now);

    // Seed print order and queue item
    db.prepare(`INSERT OR IGNORE INTO print_orders
      (order_id, master_id, token_id, requester_person_id, print_size, paper_type,
       partner_id, status, created_at, updated_at)
      VALUES (?, ?, NULL, 'artist-prs', '16x20', 'M1', 'partner-1', 'print_job_issued', ?, ?)`
    ).run(ORDER_ID, MASTER_ID, now, now);

    db.prepare(`INSERT OR IGNORE INTO print_queue
      (queue_id, order_id, state, created_at, updated_at)
      VALUES (?, ?, 'print_job_issued', ?, ?)`
    ).run(QUEUE_ID, ORDER_ID, now, now);

    // Seed vision analysis with low sharpness for risk detection
    db.prepare(`INSERT OR IGNORE INTO vision_analysis
      (analysis_id, master_id, image_file_id, model_provider, model_name,
       style_classification, subject_matter, composition, medium_detection,
       palette, orientation, quality_signals, analyzed_at, processing_time_ms, cost_usd)
      VALUES ('prs-va-1', ?, 'prs-file-1', 'openai', 'gpt-4-vision-preview',
       '{}', '{}', '{}', '{}', '{}', '{}', ?, datetime('now'), 100, 0.02)`
    ).run(
      MASTER_ID,
      JSON.stringify({ sharpness: 0.3, glare_detected: true, glare_severity: 'high', dynamic_range: 0.35 })
    );
  });

  it('should score a print job and detect risk factors', () => {
    const result = service.scoreJob(QUEUE_ID);

    assert.ok(result.score_id, 'Should return a score_id');
    assert.equal(result.queue_id, QUEUE_ID);
    assert.equal(result.order_id, ORDER_ID);
    assert.equal(result.master_id, MASTER_ID);
    assert.equal(result.model_version, 'rules-v1');
    assert.ok(result.processing_ms >= 0, 'Should have processing time');

    // With low file size (300KB), low sharpness (0.3), glare, and low dynamic range
    // we expect multiple risk factors
    assert.ok(result.risk_factors.length > 0, 'Should detect risk factors');
    assert.ok(result.risk_score > 0, 'Risk score should be > 0');
    assert.ok(['low', 'medium', 'high', 'critical'].includes(result.risk_level));
    assert.ok(['proceed', 'review', 'reject', 'upscale'].includes(result.recommendation));
  });

  it('should detect LOW_RESOLUTION risk for small files', () => {
    const result = service.scoreJob(QUEUE_ID);
    const lowResFactors = result.risk_factors.filter(f => f.code === 'LOW_RESOLUTION');
    assert.ok(lowResFactors.length > 0, 'Should detect low resolution risk for 300KB file');
  });

  it('should detect LOW_SHARPNESS risk', () => {
    const result = service.scoreJob(QUEUE_ID);
    const sharpnessFactors = result.risk_factors.filter(f => f.code === 'LOW_SHARPNESS');
    assert.ok(sharpnessFactors.length > 0, 'Should detect low sharpness (0.3)');
  });

  it('should detect GLARE_DETECTED risk', () => {
    const result = service.scoreJob(QUEUE_ID);
    const glareFactors = result.risk_factors.filter(f => f.code === 'GLARE_DETECTED');
    assert.ok(glareFactors.length > 0, 'Should detect glare');
  });

  it('should persist score to database', () => {
    service.scoreJob(QUEUE_ID);
    const retrieved = service.getScore(QUEUE_ID);
    assert.notEqual(retrieved, null);
    assert.equal(retrieved!.queue_id, QUEUE_ID);
    assert.ok(Array.isArray(retrieved!.risk_factors));
  });

  it('should return null for non-existent queue item', () => {
    const result = service.getScore('nonexistent');
    assert.equal(result, null);
  });

  it('should throw for non-existent queue item on scoring', () => {
    assert.throws(() => service.scoreJob('nonexistent'), /not found/);
  });

  it('should get scores by order', () => {
    service.scoreJob(QUEUE_ID);
    const results = service.getScoresByOrder(ORDER_ID);
    assert.ok(results.length > 0);
    assert.equal(results[0].order_id, ORDER_ID);
  });

  it('should write to ml_recommendations table', () => {
    service.scoreJob(QUEUE_ID);
    const rec: any = db.prepare(`
      SELECT * FROM ml_recommendations
      WHERE module = 'preflight_risk' AND entity_id = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(QUEUE_ID);

    assert.ok(rec, 'Should write to ml_recommendations');
    assert.equal(rec.module, 'preflight_risk');
    assert.equal(rec.entity_type, 'print_queue');
    assert.ok(JSON.parse(rec.recommendation).risk_level);
  });

  it('should return aggregate statistics', () => {
    service.scoreJob(QUEUE_ID);
    const stats = service.getStats(30);
    assert.ok(stats.total_scored > 0);
    assert.equal(typeof stats.avg_risk_score, 'number');
    assert.equal(typeof stats.high_risk_rate, 'number');
    assert.ok(typeof stats.by_level === 'object');
    assert.ok(typeof stats.by_recommendation === 'object');
  });
});
