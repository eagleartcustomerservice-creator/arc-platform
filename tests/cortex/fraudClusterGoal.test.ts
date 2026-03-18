import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/src/db/migrate.js';
import {
  findFraudClusters,
  calculateFraudProgress,
  DEFAULT_FRAUD_CLUSTER_CONFIG,
} from '../../dist-app/src/cortex/goals/FraudClusterGoal.js';

describe('FraudClusterGoal', () => {
  let db: any;

  beforeEach(() => {
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  function seedCreatorWithScans(personId: string, count: number, riskScore: number) {
    const now = new Date().toISOString();
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', ?, ?, ?)`).run(personId, `Creator ${personId}`, now, now);

    for (let i = 0; i < count; i++) {
      const masterId = randomUUID();
      db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, ?, ?, 'era-1', 'captured', 'active_circulation', ?, ?, ?)`).run(masterId, personId, `Asset ${i}`, randomUUID(), now, now);
      db.prepare(`INSERT INTO fraud_detection_scans (scan_id, master_id, scan_type, risk_score, confidence, status, scanned_at) VALUES (?, ?, 'full', ?, 0.9, 'completed', ?)`).run(randomUUID(), masterId, riskScore, now);
    }
  }

  // ── findFraudClusters ──

  it('returns empty when no scans exist', () => {
    const clusters = findFraudClusters(db);
    assert.deepEqual(clusters, []);
  });

  it('finds creator with enough flagged assets', () => {
    seedCreatorWithScans('creator-1', 4, 0.8);
    const clusters = findFraudClusters(db);
    assert.equal(clusters.length, 1);
    assert.equal(clusters[0].creator_person_id, 'creator-1');
    assert.equal(clusters[0].flagged_count, 4);
  });

  it('excludes creators below min_flagged_assets threshold', () => {
    seedCreatorWithScans('creator-1', 2, 0.8); // below default 3
    const clusters = findFraudClusters(db);
    assert.equal(clusters.length, 0);
  });

  it('excludes scans below risk_threshold', () => {
    seedCreatorWithScans('creator-1', 5, 0.3); // below default 0.5
    const clusters = findFraudClusters(db);
    assert.equal(clusters.length, 0);
  });

  it('respects custom config', () => {
    seedCreatorWithScans('creator-1', 2, 0.6);
    const clusters = findFraudClusters(db, {
      min_flagged_assets: 2,
      risk_threshold: 0.5,
      batch_size: 10,
    });
    assert.equal(clusters.length, 1);
  });

  it('respects batch_size', () => {
    seedCreatorWithScans('creator-1', 5, 0.8);
    seedCreatorWithScans('creator-2', 5, 0.9);
    seedCreatorWithScans('creator-3', 5, 0.7);
    const clusters = findFraudClusters(db, { ...DEFAULT_FRAUD_CLUSTER_CONFIG, batch_size: 2 });
    assert.equal(clusters.length, 2);
  });

  it('orders by flagged_count descending', () => {
    seedCreatorWithScans('creator-low', 3, 0.8);
    seedCreatorWithScans('creator-high', 6, 0.8);
    const clusters = findFraudClusters(db);
    assert.equal(clusters[0].creator_person_id, 'creator-high');
  });

  it('calculates avg_risk_score', () => {
    seedCreatorWithScans('creator-1', 3, 0.7);
    const clusters = findFraudClusters(db);
    assert.ok(clusters[0].avg_risk_score >= 0.6);
    assert.ok(clusters[0].avg_risk_score <= 0.8);
  });

  it('includes latest_scan_at', () => {
    seedCreatorWithScans('creator-1', 3, 0.8);
    const clusters = findFraudClusters(db);
    assert.ok(clusters[0].latest_scan_at);
  });

  // ── calculateFraudProgress ──

  it('returns zero progress when no assets', () => {
    const progress = calculateFraudProgress(db);
    assert.equal(progress.total_creators_scanned, 0);
    assert.equal(progress.pct, 0);
  });

  it('calculates progress with scanned creators', () => {
    seedCreatorWithScans('creator-1', 3, 0.8);
    seedCreatorWithScans('creator-2', 1, 0.3);
    const progress = calculateFraudProgress(db);
    assert.ok(progress.total_creators_scanned >= 2);
  });

  // ── Multiple creators ──

  it('detects multiple distinct clusters', () => {
    seedCreatorWithScans('creator-a', 4, 0.9);
    seedCreatorWithScans('creator-b', 3, 0.6);
    const clusters = findFraudClusters(db);
    assert.equal(clusters.length, 2);
    const ids = clusters.map(c => c.creator_person_id).sort();
    assert.deepEqual(ids, ['creator-a', 'creator-b']);
  });

  it('handles mixed risk scores within same creator', () => {
    const now = new Date().toISOString();
    const personId = 'mixed-creator';
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Mixed', ?, ?)`).run(personId, now, now);

    for (let i = 0; i < 5; i++) {
      const masterId = randomUUID();
      const risk = i < 3 ? 0.9 : 0.1; // 3 high, 2 low
      db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, ?, ?, 'era-1', 'captured', 'active_circulation', ?, ?, ?)`).run(masterId, personId, `Asset ${i}`, randomUUID(), now, now);
      db.prepare(`INSERT INTO fraud_detection_scans (scan_id, master_id, scan_type, risk_score, confidence, status, scanned_at) VALUES (?, ?, 'full', ?, 0.9, 'completed', ?)`).run(randomUUID(), masterId, risk, now);
    }

    // Only the 3 high-risk scans should count (>=0.5 threshold)
    const clusters = findFraudClusters(db);
    assert.equal(clusters.length, 1);
    assert.equal(clusters[0].flagged_count, 3);
  });
});
