/**
 * FraudDetectionService Tests
 *
 * Tests for AI-powered fraud detection: duplicate detection, manipulation
 * analysis, risk scoring, review queue management, and config loading.
 *
 * SERVICE NOTES:
 *   - `detectDuplicates()` queries `image_files` table (not `image_derivative`).
 *     This table is referenced but may not exist in migrations; FK checks are OFF
 *     in tests so queries return empty arrays → no duplicate flags.
 *   - `detectGANGenerated()`, `reverseImageSearch()`, `detectStatisticalAnomalies()`
 *     are placeholder no-ops that always return [].
 *   - `detectManipulation()` flags when vision_analysis.quality_signals has
 *     sharpness > 0.98 AND glare_detected = false.
 *   - Config defaults are seeded by migration 079.
 *
 * Coverage:
 *  1.  Constructor loads config from DB (default thresholds)
 *  2.  detectFraud() — master with no image files → risk 0, action 'approve'
 *  3.  detectFraud() — creates scan record with status 'completed'
 *  4.  detectFraud() — updates master_assets fraud columns
 *  5.  detectFraud() — manipulation flag raised for high-sharpness vision analysis
 *  6.  detectFraud() — manipulation flag creates fraud_flags row
 *  7.  detectFraud() — manual_review action → review queue entry created
 *  8.  detectFraud() — auto_promoted result includes scanId, masterId, flags[]
 *  9.  calculateRiskScore() — empty flags → risk score 0
 * 10.  calculateRiskScore() — weighted by severity and confidence
 * 11.  calculateConfidence() — empty flags → confidence 1.0
 * 12.  calculateConfidence() — averages flag confidences
 * 13.  determineAction() — below autoApproveMaxRisk → 'approve'
 * 14.  determineAction() — above autoRejectMinRisk → 'reject'
 * 15.  determineAction() — between thresholds → 'manual_review'
 * 16.  getScanResults() — returns null when no completed scan
 * 17.  getScanResults() — returns hydrated result for completed scan
 * 18.  getPendingReviews() — returns pending/in_review queue entries
 * 19.  Config overrides take precedence over DB values
 *
 * 19 tests.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { FraudDetectionService } from '../../dist-app/src/services/fraudDetection.js';

// ─── Silent logger ─────────────────────────────────────────────────────────────

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

// ─── Schema compatibility ──────────────────────────────────────────────────────

/**
 * The service queries `image_files` (file_id, file_path, master_id, derivative_type,
 * created_at) but this table is not created by any migration (it's a dependency
 * listed in the migration comment but not actually created). Create a stub table
 * so the service query returns empty results rather than throwing.
 */
function createImageFilesStub(db: any) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS image_files (
      file_id TEXT PRIMARY KEY,
      master_id TEXT NOT NULL,
      file_path TEXT NOT NULL,
      derivative_type TEXT NOT NULL DEFAULT 'master',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
}

// ─── Seed helpers ──────────────────────────────────────────────────────────────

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

function seedVisionHighSharpness(db: any, masterId: string) {
  // sharpness > 0.98 + glare_detected=false → triggers manipulation flag
  const analysisId = randomUUID();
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
    analysisId, masterId, `file-${masterId}`,
    JSON.stringify({ genre: 'abstract', style: 'modern', confidence: 0.75 }),
    JSON.stringify({ subjects: ['geometric shapes'], primary_subject: 'shapes', confidence: 0.70 }),
    JSON.stringify({ rule_of_thirds: false, balance: 'asymmetrical', focal_points: 1, depth: 'flat' }),
    JSON.stringify({ medium: 'digital', materials: [], confidence: 0.65 }),
    JSON.stringify({ dominant_colors: [{ color: 'black', percentage: 80 }], color_harmony: 'monochromatic', temperature: 'neutral' }),
    JSON.stringify({ orientation: 'square', aspect_ratio: '1:1' }),
    // sharpness=0.99 > 0.98 threshold; glare_detected=false → triggers manipulation flag
    JSON.stringify({ sharpness: 0.99, glare_detected: false, glare_severity: null, dynamic_range: 0.95 }),
  );
  return analysisId;
}

function seedVisionNormalSharpness(db: any, masterId: string) {
  // sharpness <= 0.98 → no manipulation flag
  const analysisId = randomUUID();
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
    analysisId, masterId, `file-${masterId}`,
    JSON.stringify({ genre: 'landscape', style: 'impressionism', confidence: 0.88 }),
    JSON.stringify({ subjects: ['mountains'], primary_subject: 'mountains', confidence: 0.85 }),
    JSON.stringify({ rule_of_thirds: true, balance: 'symmetrical', focal_points: 1, depth: 'deep' }),
    JSON.stringify({ medium: 'oil on canvas', materials: ['oil'], confidence: 0.90 }),
    JSON.stringify({ dominant_colors: [{ color: 'blue', percentage: 40 }], color_harmony: 'analogous', temperature: 'cool' }),
    JSON.stringify({ orientation: 'landscape', aspect_ratio: '4:3' }),
    JSON.stringify({ sharpness: 0.85, glare_detected: false, glare_severity: null, dynamic_range: 0.80 }),
  );
  return analysisId;
}

// ─── Helper: expose private methods via any cast ───────────────────────────────

function getPrivate(svc: FraudDetectionService, method: string) {
  return (svc as any)[method].bind(svc);
}

// ─── Config loading ────────────────────────────────────────────────────────────

describe('FraudDetectionService — config loading', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    createImageFilesStub(db);
  });

  afterEach(() => {
    db.close();
  });

  it('loads default thresholds from DB (seeded by migration)', () => {
    const svc = new FraudDetectionService(db, silent);

    // Access private config via any cast
    const config = (svc as any).config;
    assert.equal(config.duplicateThreshold, 0.90, 'duplicate threshold from DB');
    assert.equal(config.autoApproveMaxRisk, 0.30, 'auto-approve max risk from DB');
    assert.equal(config.autoRejectMinRisk, 0.85, 'auto-reject min risk from DB');
    assert.equal(config.enableReverseSearch, true, 'enableReverseSearch feature flag');
    assert.equal(config.enableGanDetection, true, 'enableGanDetection feature flag');
  });

  it('constructor overrides take precedence over DB values', () => {
    const svc = new FraudDetectionService(db, silent, {
      duplicateThreshold: 0.50,
      autoApproveMaxRisk: 0.10,
      autoRejectMinRisk: 0.95,
    });

    const config = (svc as any).config;
    assert.equal(config.duplicateThreshold, 0.50);
    assert.equal(config.autoApproveMaxRisk, 0.10);
    assert.equal(config.autoRejectMinRisk, 0.95);
    // Non-overridden values still come from DB defaults
    assert.equal(config.ganThreshold, 0.80);
  });
});

// ─── detectFraud() ────────────────────────────────────────────────────────────

describe('FraudDetectionService — detectFraud()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    createImageFilesStub(db);
  });

  afterEach(() => {
    db.close();
  });

  it('master with no image files returns risk 0 and action "approve"', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const svc = new FraudDetectionService(db, silent);
    const result = await svc.detectFraud(masterId);

    assert.equal(result.masterId, masterId);
    assert.equal(result.riskScore, 0, 'no flags → risk score 0');
    assert.equal(result.confidence, 1.0, 'no flags → confidence 1.0');
    assert.equal(result.recommendedAction, 'approve');
    assert.deepEqual(result.flags, []);
    assert.equal(result.scanType, 'full');
    assert.ok(typeof result.scanId === 'string' && result.scanId.length > 0);
    assert.ok(result.scanDurationMs >= 0);
  });

  it('creates a completed scan record in fraud_detection_scans', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const svc = new FraudDetectionService(db, silent);
    const result = await svc.detectFraud(masterId);

    const scan = db.prepare(`SELECT * FROM fraud_detection_scans WHERE scan_id = ?`).get(result.scanId);
    assert.ok(scan, 'scan record should exist');
    assert.equal(scan.master_id, masterId);
    assert.equal(scan.status, 'completed');
    assert.equal(scan.scan_type, 'full');
    assert.ok(scan.completed_at !== null, 'completed_at should be set');
  });

  it('updates master_assets fraud columns after scan', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const svc = new FraudDetectionService(db, silent);
    await svc.detectFraud(masterId);

    const master = db.prepare(`SELECT fraud_scanned, fraud_risk_score, fraud_status, fraud_last_scan_at FROM master_assets WHERE master_id = ?`).get(masterId);
    assert.equal(master.fraud_scanned, 1);
    assert.equal(master.fraud_risk_score, 0);
    assert.equal(master.fraud_status, 'clean');
    assert.ok(master.fraud_last_scan_at !== null);
  });

  it('manipulation flag raised when vision_analysis has sharpness > 0.98 + no glare', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionHighSharpness(db, masterId);

    const svc = new FraudDetectionService(db, silent);
    const result = await svc.detectFraud(masterId);

    assert.equal(result.flags.length, 1, 'should have one manipulation flag');
    assert.equal(result.flags[0].flagType, 'manipulation_detected');
    assert.equal(result.flags[0].severity, 'low');
    assert.ok(result.flags[0].confidence > 0.5);
    assert.equal(result.flags[0].recommendedAction, 'manual_review');
  });

  it('manipulation flag is persisted to fraud_flags table', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionHighSharpness(db, masterId);

    const svc = new FraudDetectionService(db, silent);
    const result = await svc.detectFraud(masterId);

    const flags = db.prepare(`SELECT * FROM fraud_flags WHERE scan_id = ?`).all(result.scanId);
    assert.equal(flags.length, 1, 'one flag row should be persisted');
    assert.equal(flags[0].flag_type, 'manipulation_detected');
    assert.ok(flags[0].evidence_data, 'evidence_data should be stored');
    const evidence = JSON.parse(flags[0].evidence_data);
    assert.ok(evidence.sharpness > 0.98);
  });

  it('manual_review action creates a fraud_review_queue entry', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionHighSharpness(db, masterId);

    const svc = new FraudDetectionService(db, silent);
    const result = await svc.detectFraud(masterId);

    // manipulation flag causes manual_review action
    assert.equal(result.recommendedAction, 'manual_review');

    const queueRow = db.prepare(`SELECT * FROM fraud_review_queue WHERE master_id = ?`).get(masterId);
    assert.ok(queueRow, 'review queue entry should be created');
    assert.equal(queueRow.status, 'pending');
    assert.equal(queueRow.scan_id, result.scanId);
  });

  it('reuses an existing open review queue entry for repeat manual_review scans', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionHighSharpness(db, masterId);

    const svc = new FraudDetectionService(db, silent);
    const first = await svc.detectFraud(masterId);
    const second = await svc.detectFraud(masterId);
    assert.equal(first.recommendedAction, 'manual_review');
    assert.equal(second.recommendedAction, 'manual_review');

    const rows = db
      .prepare(`SELECT review_id, scan_id, status FROM fraud_review_queue WHERE master_id = ? ORDER BY created_at ASC`)
      .all(masterId) as Array<{ review_id: string; scan_id: string; status: string }>;

    assert.equal(rows.length, 1, 'only one open review row should exist');
    assert.equal(rows[0].status, 'pending');
    assert.equal(rows[0].scan_id, second.scanId, 'open review should point to latest scan');
  });

  it('no manipulation flag when vision_analysis sharpness is normal', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionNormalSharpness(db, masterId);

    const svc = new FraudDetectionService(db, silent);
    const result = await svc.detectFraud(masterId);

    const manipFlags = result.flags.filter((f) => f.flagType === 'manipulation_detected');
    assert.equal(manipFlags.length, 0, 'no manipulation flag for normal sharpness');
    assert.equal(result.recommendedAction, 'approve');
  });

  it('result shape always includes required fields', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const svc = new FraudDetectionService(db, silent);
    const result = await svc.detectFraud(masterId);

    assert.ok('scanId' in result);
    assert.ok('masterId' in result);
    assert.ok('riskScore' in result);
    assert.ok('confidence' in result);
    assert.ok(Array.isArray(result.flags));
    assert.ok('recommendedAction' in result);
    assert.ok('scanType' in result);
    assert.ok('scannedAt' in result);
    assert.ok('scanDurationMs' in result);
  });
});

// ─── calculateRiskScore() (private, tested via any cast) ──────────────────────

describe('FraudDetectionService — calculateRiskScore() / calculateConfidence()', () => {
  let db: any;
  let svc: FraudDetectionService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new FraudDetectionService(db, silent);
  });

  afterEach(() => {
    db.close();
  });

  it('empty flags → risk score 0', () => {
    const score = getPrivate(svc, 'calculateRiskScore')([]);
    assert.equal(score, 0);
  });

  it('single critical flag at confidence 1.0 → risk score 1.0', () => {
    const flags = [{
      flagId: randomUUID(),
      flagType: 'duplicate_confirmed',
      severity: 'critical',
      confidence: 1.0,
      evidenceData: {},
      recommendedAction: 'reject' as const,
    }];
    const score = getPrivate(svc, 'calculateRiskScore')(flags);
    // weight=1.0, confidence=1.0 → score = (1.0*1.0)/1.0 = 1.0
    assert.ok(Math.abs(score - 1.0) < 0.001, `expected ~1.0, got ${score}`);
  });

  it('low severity flags produce lower risk score than high severity', () => {
    const lowFlags = [{
      flagId: randomUUID(),
      flagType: 'manipulation_detected',
      severity: 'low' as const,
      confidence: 0.80,
      evidenceData: {},
      recommendedAction: 'manual_review' as const,
    }];
    const highFlags = [{
      flagId: randomUUID(),
      flagType: 'duplicate_suspected',
      severity: 'high' as const,
      confidence: 0.80,
      evidenceData: {},
      recommendedAction: 'manual_review' as const,
    }];

    const lowScore = getPrivate(svc, 'calculateRiskScore')(lowFlags);
    const highScore = getPrivate(svc, 'calculateRiskScore')(highFlags);
    assert.ok(lowScore < highScore, `low (${lowScore}) should be < high (${highScore})`);
  });

  it('empty flags → confidence 1.0', () => {
    const confidence = getPrivate(svc, 'calculateConfidence')([]);
    assert.equal(confidence, 1.0);
  });

  it('confidence is average of flag confidences', () => {
    const flags = [
      { flagId: randomUUID(), flagType: 'manipulation_detected', severity: 'low' as const, confidence: 0.60, evidenceData: {}, recommendedAction: 'manual_review' as const },
      { flagId: randomUUID(), flagType: 'duplicate_suspected', severity: 'medium' as const, confidence: 0.80, evidenceData: {}, recommendedAction: 'manual_review' as const },
    ];
    const confidence = getPrivate(svc, 'calculateConfidence')(flags);
    assert.ok(Math.abs(confidence - 0.70) < 0.001, `expected ~0.70, got ${confidence}`);
  });
});

// ─── determineAction() (private) ──────────────────────────────────────────────

describe('FraudDetectionService — determineAction()', () => {
  let db: any;
  let svc: FraudDetectionService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new FraudDetectionService(db, silent);
  });

  afterEach(() => {
    db.close();
  });

  it('score <= autoApproveMaxRisk (0.30) → "approve"', () => {
    assert.equal(getPrivate(svc, 'determineAction')(0.00), 'approve');
    assert.equal(getPrivate(svc, 'determineAction')(0.15), 'approve');
    assert.equal(getPrivate(svc, 'determineAction')(0.30), 'approve');
  });

  it('score >= autoRejectMinRisk (0.85) → "reject"', () => {
    assert.equal(getPrivate(svc, 'determineAction')(0.85), 'reject');
    assert.equal(getPrivate(svc, 'determineAction')(1.00), 'reject');
  });

  it('score between 0.31 and 0.84 → "manual_review"', () => {
    assert.equal(getPrivate(svc, 'determineAction')(0.31), 'manual_review');
    assert.equal(getPrivate(svc, 'determineAction')(0.50), 'manual_review');
    assert.equal(getPrivate(svc, 'determineAction')(0.84), 'manual_review');
  });
});

// ─── getScanResults() / getPendingReviews() ────────────────────────────────────

describe('FraudDetectionService — getScanResults() / getPendingReviews()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    createImageFilesStub(db);
  });

  afterEach(() => {
    db.close();
  });

  it('getScanResults() returns null when no completed scan exists', () => {
    const svc = new FraudDetectionService(db, silent);
    const result = svc.getScanResults('nonexistent-master');
    assert.equal(result, null);
  });

  it('getScanResults() returns hydrated result after detectFraud()', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const svc = new FraudDetectionService(db, silent);
    const scan = await svc.detectFraud(masterId);

    const retrieved = svc.getScanResults(masterId);
    assert.ok(retrieved !== null, 'should find result');
    assert.equal(retrieved!.masterId, masterId);
    assert.equal(retrieved!.scanId, scan.scanId);
    assert.equal(retrieved!.riskScore, 0);
    assert.deepEqual(retrieved!.flags, []);
  });

  it('getScanResults() includes flags when manipulation was detected', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionHighSharpness(db, masterId);

    const svc = new FraudDetectionService(db, silent);
    await svc.detectFraud(masterId);

    const retrieved = svc.getScanResults(masterId);
    assert.ok(retrieved !== null);
    assert.equal(retrieved!.flags.length, 1);
    assert.equal(retrieved!.flags[0].flagType, 'manipulation_detected');
    assert.ok(typeof retrieved!.flags[0].evidenceData === 'object');
  });

  it('getPendingReviews() returns empty array when no review entries', () => {
    const svc = new FraudDetectionService(db, silent);
    const reviews = svc.getPendingReviews();
    assert.ok(Array.isArray(reviews));
    assert.equal(reviews.length, 0);
  });

  it('getPendingReviews() returns pending entries after manual_review scan', async () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionHighSharpness(db, masterId);

    const svc = new FraudDetectionService(db, silent);
    await svc.detectFraud(masterId);

    const reviews = svc.getPendingReviews();
    assert.ok(reviews.length > 0, 'should have at least one pending review');
    assert.equal(reviews[0].status, 'pending');
    assert.equal(reviews[0].master_id, masterId);
  });
});
