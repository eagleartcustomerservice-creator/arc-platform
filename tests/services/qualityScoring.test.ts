/**
 * Quality Scoring Service Tests
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { QualityScoringService } from '../../dist-app/services/qualityScoring.js';

describe('QualityScoringService', () => {
  const db = migrate();
  const mockLogger = { info: () => {}, error: () => {}, warn: () => {} };
  const service = new QualityScoringService(db, mockLogger);

  // Test data IDs
  const testPersonId = randomUUID();
  const testEraId = randomUUID();
  const testMasterId = randomUUID();
  const testDerivativeId = randomUUID();
  const testAnalysisId = randomUUID();

  before(() => {
    // Create test person
    db.prepare(
      'INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at) VALUES (?, ?, ?, datetime(\'now\'), datetime(\'now\'))',
    ).run(testPersonId, 'Test Artist', 'artist');

    // Create test era
    db.prepare('INSERT INTO eras (era_id, status) VALUES (?, ?)').run(testEraId, 'active');

    // Create test master asset
    db.prepare(
      `INSERT INTO master_assets
      (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
    ).run(testMasterId, 'Test Artwork', testPersonId, testEraId, 'activated', 'active_circulation', 'testhash123');

    // Create test derivative
    db.prepare(
      `INSERT INTO image_derivatives
      (derivative_id, master_id, derivative_type, width, height, file_size_bytes, storage_path, state)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(testDerivativeId, testMasterId, 'analysis', 3000, 3000, 1000000, '/test/path.jpg', 'ready');

    // Create test vision analysis with quality signals
    const qualitySignals = {
      sharpness: 0.85,
      glare_detected: true,
      glare_severity: 'low',
      dynamic_range: 0.8,
      color_accuracy: 'good',
    };

    db.prepare(
      `INSERT INTO vision_analysis
      (analysis_id, derivative_id, master_id, model_name, model_version, quality_signals, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(testAnalysisId, testDerivativeId, testMasterId, 'gpt-4-vision', '1.0', JSON.stringify(qualitySignals), 'completed');
  });

  after(() => {
    // Cleanup
    db.prepare('DELETE FROM quality_score_history WHERE master_id = ?').run(testMasterId);
    db.prepare('DELETE FROM quality_alerts WHERE master_id = ?').run(testMasterId);
    db.prepare('DELETE FROM vision_analysis WHERE master_id = ?').run(testMasterId);
    db.prepare('DELETE FROM image_derivatives WHERE master_id = ?').run(testMasterId);
    db.prepare('DELETE FROM master_assets WHERE master_id = ?').run(testMasterId);
    db.prepare('DELETE FROM eras WHERE era_id = ?').run(testEraId);
    db.prepare('DELETE FROM people WHERE person_id = ?').run(testPersonId);

    db.close();
  });

  describe('Score Calculation', () => {
    it('should calculate composite score from components', () => {
      const score = service.calculateScore({
        sharpness: 0.85,
        glare_severity: 0.3,
        dynamic_range: 0.8,
        calibration_delta_e: 0.1,
      });

      // Expected: 0.4*0.85 + 0.3*(1-0.3) + 0.2*0.8 + 0.1*(1-0.1)
      //         = 0.34 + 0.21 + 0.16 + 0.09 = 0.80
      assert.strictEqual(Math.round(score * 100) / 100, 0.8);
    });

    it('should handle perfect quality (all 1.0)', () => {
      const score = service.calculateScore({
        sharpness: 1.0,
        glare_severity: 0.0,
        dynamic_range: 1.0,
        calibration_delta_e: 0.0,
      });

      assert.strictEqual(score, 1.0);
    });

    it('should handle worst quality (all 0.0)', () => {
      const score = service.calculateScore({
        sharpness: 0.0,
        glare_severity: 1.0,
        dynamic_range: 0.0,
        calibration_delta_e: 1.0,
      });

      assert.strictEqual(score, 0.0);
    });

    it('should reject invalid component values', () => {
      assert.throws(() => {
        service.calculateScore({
          sharpness: 1.5,
          glare_severity: 0.3,
          dynamic_range: 0.8,
          calibration_delta_e: 0.1,
        });
      }, /must be between 0.0 and 1.0/);
    });
  });

  describe('Score from Vision Analysis', () => {
    it('should calculate and persist score from vision analysis', () => {
      const result = service.scoreFromVisionAnalysis(testMasterId, testAnalysisId, null, testPersonId);

      assert.ok(result.score_id);
      assert.strictEqual(result.master_id, testMasterId);
      assert.ok(result.quality_score >= 0.0 && result.quality_score <= 1.0);
      assert.strictEqual(result.vision_analysis_id, testAnalysisId);
    });

    it('should update master_assets with latest score', () => {
      const master: any = db.prepare('SELECT quality_score FROM master_assets WHERE master_id = ?').get(testMasterId);

      assert.ok(master.quality_score !== null);
      assert.ok(master.quality_score >= 0.0 && master.quality_score <= 1.0);
    });
  });

  describe('Quality Tiers', () => {
    it('should classify museum tier (0.90+)', () => {
      const tier = service.getTierForScore(0.92);
      assert.strictEqual(tier, 'museum');
    });

    it('should classify gallery tier (0.80-0.89)', () => {
      const tier = service.getTierForScore(0.85);
      assert.strictEqual(tier, 'gallery');
    });

    it('should classify professional tier (0.70-0.79)', () => {
      const tier = service.getTierForScore(0.75);
      assert.strictEqual(tier, 'professional');
    });
  });

  describe('Statistics', () => {
    it('should get quality statistics', () => {
      const stats = service.getStats(30);

      assert.ok(typeof stats.total_scores === 'number');
      assert.ok(typeof stats.avg_quality_score === 'number');
      assert.ok(stats.avg_quality_score >= 0.0 && stats.avg_quality_score <= 1.0);
    });
  });
});
