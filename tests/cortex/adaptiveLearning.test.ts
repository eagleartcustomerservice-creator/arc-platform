import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveLearningEngine, FeedbackAnalyzer } from '../../dist-app/src/cortex/learning/AdaptiveLearningEngine.js';
import type { ExecutionOutcome } from '../../dist-app/src/cortex/learning/AdaptiveLearningEngine.js';
import { migrate } from '../../dist-app/src/db/migrate.js';

const mockLogger = { info() {}, warn() {}, error() {}, debug() {}, child: () => mockLogger } as any;

function makeOutcome(overrides: Partial<ExecutionOutcome> = {}): ExecutionOutcome {
  return {
    execution_id: `exec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    strategy_variant: 'standard',
    strategy_score: 80,
    intent_category: 'asset_verification',
    task_count: 4,
    completed_count: 4,
    failed_count: 0,
    skipped_count: 0,
    success: true,
    duration_ms: 500,
    ...overrides,
  };
}

describe('AdaptiveLearningEngine', () => {
  let db: any;
  let engine: AdaptiveLearningEngine;

  beforeEach(() => {
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    engine = new AdaptiveLearningEngine(db, mockLogger);
  });

  afterEach(() => {
    db.close();
  });

  // ── recordExperience ──

  it('records an experience and returns it', () => {
    const exp = engine.recordExperience(makeOutcome());
    assert.ok(exp.experience_id);
    assert.ok(exp.feedback_score >= 0);
    assert.ok(exp.feedback_score <= 100);
    assert.equal(exp.intent_category, 'asset_verification');
    assert.equal(exp.success, true);
  });

  it('returns different experience IDs for different outcomes', () => {
    const a = engine.recordExperience(makeOutcome());
    const b = engine.recordExperience(makeOutcome());
    assert.notEqual(a.experience_id, b.experience_id);
  });

  it('uses FeedbackAnalyzer for scoring', () => {
    const analyzer = new FeedbackAnalyzer();
    const outcome = makeOutcome({ duration_ms: 1000 });
    const expected = analyzer.evaluate(outcome);
    const exp = engine.recordExperience(outcome);
    assert.equal(exp.feedback_score, expected);
  });

  it('stores experience in the database', () => {
    const exp = engine.recordExperience(makeOutcome());
    const row = db.prepare('SELECT * FROM cortex_execution_experiences WHERE experience_id = ?').get(exp.experience_id);
    assert.ok(row);
    assert.equal(row.intent_category, 'asset_verification');
  });

  it('records null strategy_variant when not provided', () => {
    const exp = engine.recordExperience(makeOutcome({ strategy_variant: null }));
    assert.equal(exp.strategy_variant, null);
  });

  it('records error_summary when provided', () => {
    const exp = engine.recordExperience(makeOutcome({ error_summary: 'timeout' }));
    assert.equal(exp.error_summary, 'timeout');
  });

  // ── Aggregate updates ──

  it('creates aggregate for new variant', () => {
    engine.recordExperience(makeOutcome({ strategy_variant: 'minimal' }));
    const score = engine.getVariantScore('minimal');
    assert.ok(score > 0);
  });

  it('creates aggregate for intent category', () => {
    engine.recordExperience(makeOutcome({ intent_category: 'security_event' }));
    const score = engine.getCategoryScore('security_event');
    assert.ok(score > 0);
  });

  it('updates aggregate with EMA on subsequent recordings', () => {
    engine.recordExperience(makeOutcome({ strategy_variant: 'standard', success: true }));
    const score1 = engine.getVariantScore('standard');
    engine.recordExperience(makeOutcome({ strategy_variant: 'standard', success: false, failed_count: 3 }));
    const score2 = engine.getVariantScore('standard');
    // EMA should bring score down
    assert.ok(score2 < score1);
  });

  it('returns 0 for unknown variant', () => {
    assert.equal(engine.getVariantScore('nonexistent'), 0);
  });

  it('returns 0 for unknown category', () => {
    assert.equal(engine.getCategoryScore('nonexistent'), 0);
  });

  // ── getPerformance ──

  it('returns null for unknown key', () => {
    assert.equal(engine.getPerformance('variant:unknown'), null);
  });

  it('returns performance snapshot for known key', () => {
    engine.recordExperience(makeOutcome({ strategy_variant: 'standard' }));
    const perf = engine.getPerformance('variant:standard');
    assert.ok(perf);
    assert.equal(perf!.total_executions, 1);
    assert.equal(perf!.success_count, 1);
    assert.equal(perf!.success_rate, 1);
    assert.ok(perf!.avg_score > 0);
  });

  it('success rate computed correctly after mixed results', () => {
    engine.recordExperience(makeOutcome({ strategy_variant: 'standard', success: true }));
    engine.recordExperience(makeOutcome({ strategy_variant: 'standard', success: false }));
    const perf = engine.getPerformance('variant:standard');
    assert.ok(perf);
    assert.equal(perf!.total_executions, 2);
    assert.equal(perf!.success_count, 1);
    assert.equal(perf!.success_rate, 0.5);
  });

  // ── getStats ──

  it('returns empty stats when no experiences recorded', () => {
    const stats = engine.getStats();
    assert.equal(stats.total_experiences, 0);
    assert.deepEqual(stats.by_variant, {});
    assert.deepEqual(stats.by_category, {});
    assert.equal(stats.recent_trend, 'stable');
    assert.equal(stats.recent_avg_score, 0);
  });

  it('returns populated stats after recording', () => {
    engine.recordExperience(makeOutcome({ strategy_variant: 'standard' }));
    engine.recordExperience(makeOutcome({ strategy_variant: 'minimal' }));
    const stats = engine.getStats();
    assert.equal(stats.total_experiences, 2);
    assert.ok('standard' in stats.by_variant);
    assert.ok('minimal' in stats.by_variant);
    assert.ok('asset_verification' in stats.by_category);
  });

  it('calculates recent_avg_score for 5+ experiences', () => {
    for (let i = 0; i < 6; i++) {
      engine.recordExperience(makeOutcome());
    }
    const stats = engine.getStats();
    assert.ok(stats.recent_avg_score > 0);
  });

  it('trend is stable with fewer than 20 experiences', () => {
    for (let i = 0; i < 10; i++) {
      engine.recordExperience(makeOutcome());
    }
    const stats = engine.getStats();
    assert.equal(stats.recent_trend, 'stable');
  });

  // ── getRecent ──

  it('returns empty array when no experiences', () => {
    assert.deepEqual(engine.getRecent(), []);
  });

  it('returns recent experiences in desc order', () => {
    engine.recordExperience(makeOutcome({ intent_category: 'first' }));
    engine.recordExperience(makeOutcome({ intent_category: 'second' }));
    const recent = engine.getRecent(5);
    assert.equal(recent.length, 2);
    assert.equal(recent[0].intent_category, 'second');
  });

  it('respects limit parameter', () => {
    for (let i = 0; i < 5; i++) {
      engine.recordExperience(makeOutcome());
    }
    assert.equal(engine.getRecent(3).length, 3);
  });

  // ── prune ──

  it('prune returns 0 when nothing to prune', () => {
    engine.recordExperience(makeOutcome());
    assert.equal(engine.prune(30), 0);
  });

  it('prune with 0 days removes backdated records', () => {
    // Insert an experience, then backdate it to 2 days ago
    const exp = engine.recordExperience(makeOutcome());
    db.prepare(
      `UPDATE cortex_execution_experiences SET created_at = datetime('now', '-2 days') WHERE experience_id = ?`,
    ).run(exp.experience_id);
    const pruned = engine.prune(1);
    assert.equal(pruned, 1);
    assert.deepEqual(engine.getRecent(), []);
  });

  // ── Duration tracking ──

  it('tracks avg_duration_ms in aggregates', () => {
    engine.recordExperience(makeOutcome({ strategy_variant: 'standard', duration_ms: 1000 }));
    const perf = engine.getPerformance('variant:standard');
    assert.ok(perf);
    assert.equal(perf!.avg_duration_ms, 1000);
  });

  it('EMA updates avg_duration_ms on second recording', () => {
    engine.recordExperience(makeOutcome({ strategy_variant: 'standard', duration_ms: 1000 }));
    engine.recordExperience(makeOutcome({ strategy_variant: 'standard', duration_ms: 2000 }));
    const perf = engine.getPerformance('variant:standard');
    assert.ok(perf);
    // EMA: 1000 * 0.8 + 2000 * 0.2 = 1200
    assert.ok(perf!.avg_duration_ms! >= 1100);
    assert.ok(perf!.avg_duration_ms! <= 1300);
  });

  it('handles null duration in aggregates', () => {
    engine.recordExperience(makeOutcome({ strategy_variant: 'standard', duration_ms: undefined }));
    const perf = engine.getPerformance('variant:standard');
    assert.ok(perf);
    assert.equal(perf!.avg_duration_ms, null);
  });
});
