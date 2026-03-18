import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/src/db/migrate.js';
import { generateDigest } from '../../dist-app/src/cortex/jobs/digestGenerator.js';

describe('digestGenerator', () => {
  let db: any;

  beforeEach(() => {
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  // ── Basic structure ──

  it('returns a valid digest structure', () => {
    const digest = generateDigest(db);
    assert.ok(digest.generated_at);
    assert.ok(digest.period_start);
    assert.ok(digest.period_end);
    assert.ok(digest.goals);
    assert.ok(digest.tasks);
    assert.ok(digest.fraud);
    assert.ok(digest.assets);
    assert.ok(digest.learning);
    assert.ok(Array.isArray(digest.highlights));
  });

  it('period covers 24 hours', () => {
    const digest = generateDigest(db);
    const start = new Date(digest.period_start).getTime();
    const end = new Date(digest.period_end).getTime();
    const diffHours = (end - start) / (1000 * 60 * 60);
    assert.ok(diffHours >= 23.9);
    assert.ok(diffHours <= 24.1);
  });

  // ── Goals ──

  it('counts goal statuses correctly', () => {
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO cortex_goals (goal_id, title, category, priority, status, progress_pct, context_json, created_at, updated_at) VALUES (?, 'G1', 'system_operation', 'high', 'in_progress', 0, '{}', ?, ?)`).run(randomUUID(), now, now);
    db.prepare(`INSERT INTO cortex_goals (goal_id, title, category, priority, status, progress_pct, context_json, created_at, updated_at, completed_at) VALUES (?, 'G2', 'system_operation', 'high', 'completed', 100, '{}', ?, ?, ?)`).run(randomUUID(), now, now, now);

    const digest = generateDigest(db);
    assert.equal(digest.goals.in_progress, 1);
    assert.equal(digest.goals.completed, 1);
  });

  it('counts new goals', () => {
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO cortex_goals (goal_id, title, category, priority, status, progress_pct, context_json, created_at, updated_at) VALUES (?, 'New', 'system_operation', 'high', 'pending', 0, '{}', ?, ?)`).run(randomUUID(), now, now);

    const digest = generateDigest(db);
    assert.equal(digest.goals.new, 1);
  });

  // ── Tasks ──

  it('reports task stats from audit events', () => {
    const now = new Date().toISOString();
    const hash1 = randomUUID();
    const hash2 = randomUUID();
    db.prepare(`INSERT INTO cortex_audit_events (event_id, kind, timestamp, subject_id, object_id, action, outcome, detail_json, evidence_sha256, prev_event_hash, created_at) VALUES (?, 'tool_execution', ?, 'cortex', 'task-1', 'task_completed', 'success', '{}', ?, '0', ?)`).run(randomUUID(), now, hash1, now);
    db.prepare(`INSERT INTO cortex_audit_events (event_id, kind, timestamp, subject_id, object_id, action, outcome, detail_json, evidence_sha256, prev_event_hash, created_at) VALUES (?, 'tool_execution', ?, 'cortex', 'task-2', 'task_failed', 'failed', '{}', ?, ?, ?)`).run(randomUUID(), now, hash2, hash1, now);

    const digest = generateDigest(db);
    assert.equal(digest.tasks.dispatched, 2);
    assert.equal(digest.tasks.completed, 1);
    assert.equal(digest.tasks.failed, 1);
  });

  // ── Fraud ──

  it('counts fraud scans', () => {
    const now = new Date().toISOString();
    const personId = randomUUID();
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Test', ?, ?)`).run(personId, now, now);
    const masterId = randomUUID();
    db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, ?, 'A1', 'era-1', 'captured', 'active_circulation', ?, ?, ?)`).run(masterId, personId, randomUUID(), now, now);
    db.prepare(`INSERT INTO fraud_detection_scans (scan_id, master_id, scan_type, risk_score, confidence, status, scanned_at) VALUES (?, ?, 'full', 0.8, 0.9, 'completed', ?)`).run(randomUUID(), masterId, now);

    const digest = generateDigest(db);
    assert.equal(digest.fraud.scans_completed, 1);
    assert.equal(digest.fraud.high_risk_count, 1);
  });

  // ── Assets ──

  it('calculates asset verification stats', () => {
    const now = new Date().toISOString();
    const personId = randomUUID();
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Test', ?, ?)`).run(personId, now, now);

    db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, fraud_scanned, fraud_status, created_at, updated_at) VALUES (?, ?, 'Verified', 'era-1', 'captured', 'active_circulation', ?, 1, 'clean', ?, ?)`).run(randomUUID(), personId, randomUUID(), now, now);
    db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, ?, 'Unverified', 'era-1', 'captured', 'active_circulation', ?, ?, ?)`).run(randomUUID(), personId, randomUUID(), now, now);

    const digest = generateDigest(db);
    assert.equal(digest.assets.total, 2);
    assert.equal(digest.assets.verified, 1);
    assert.equal(digest.assets.verification_pct, 50);
  });

  // ── Learning ──

  it('reports learning stats', () => {
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO cortex_execution_experiences (experience_id, execution_id, intent_category, task_count, completed_count, failed_count, skipped_count, success, feedback_score, created_at) VALUES (?, ?, 'test', 1, 1, 0, 0, 1, 80, ?)`).run(randomUUID(), randomUUID(), now);

    const digest = generateDigest(db);
    assert.equal(digest.learning.experiences_recorded, 1);
    assert.equal(digest.learning.avg_score, 80);
    assert.equal(digest.learning.trend, 'stable');
  });

  // ── Highlights ──

  it('adds completion highlight', () => {
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO cortex_goals (goal_id, title, category, priority, status, progress_pct, context_json, created_at, updated_at, completed_at) VALUES (?, 'Done', 'system_operation', 'high', 'completed', 100, '{}', ?, ?, ?)`).run(randomUUID(), now, now, now);

    const digest = generateDigest(db);
    assert.ok(digest.highlights.some(h => h.includes('completed')));
  });

  it('default highlight when nothing notable', () => {
    const digest = generateDigest(db);
    assert.ok(digest.highlights.some(h => h.includes('Normal operations')));
  });

  // ── Empty database ──

  it('handles empty database gracefully', () => {
    const digest = generateDigest(db);
    assert.equal(digest.goals.completed, 0);
    assert.equal(digest.tasks.dispatched, 0);
    assert.equal(digest.fraud.scans_completed, 0);
    assert.equal(digest.assets.total, 0);
    assert.equal(digest.learning.experiences_recorded, 0);
  });

  // ── Period boundary ──

  it('excludes data older than 24 hours for fraud scans', () => {
    const old = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const now = new Date().toISOString();
    const personId = randomUUID();
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Test', ?, ?)`).run(personId, now, now);
    const masterId = randomUUID();
    db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, ?, 'Old', 'era-1', 'captured', 'active_circulation', ?, ?, ?)`).run(masterId, personId, randomUUID(), old, old);
    db.prepare(`INSERT INTO fraud_detection_scans (scan_id, master_id, scan_type, risk_score, confidence, status, scanned_at) VALUES (?, ?, 'full', 0.9, 0.9, 'completed', ?)`).run(randomUUID(), masterId, old);

    const digest = generateDigest(db);
    assert.equal(digest.fraud.scans_completed, 0);
  });
});
