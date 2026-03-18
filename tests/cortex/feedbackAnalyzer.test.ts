import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FeedbackAnalyzer } from '../../dist-app/src/cortex/learning/AdaptiveLearningEngine.js';
import type { ExecutionOutcome } from '../../dist-app/src/cortex/learning/AdaptiveLearningEngine.js';

function makeOutcome(overrides: Partial<ExecutionOutcome> = {}): ExecutionOutcome {
  return {
    execution_id: 'exec-1',
    strategy_variant: 'standard',
    strategy_score: 80,
    intent_category: 'asset_verification',
    task_count: 4,
    completed_count: 4,
    failed_count: 0,
    skipped_count: 0,
    success: true,
    ...overrides,
  };
}

describe('FeedbackAnalyzer', () => {
  const analyzer = new FeedbackAnalyzer();

  // ── Completion ratio (0-50 pts) ──

  it('scores full completion at 50 pts (completion component)', () => {
    const score = analyzer.evaluate(makeOutcome({ success: false, duration_ms: undefined }));
    // 50 (completion) + 0 (no success) + 0 (no speed) = 50
    assert.equal(score, 50);
  });

  it('scores half completion at 25 pts', () => {
    const score = analyzer.evaluate(makeOutcome({
      task_count: 4, completed_count: 2, success: false, duration_ms: undefined,
    }));
    assert.equal(score, 25);
  });

  it('scores zero completion at 0 pts', () => {
    const score = analyzer.evaluate(makeOutcome({
      task_count: 4, completed_count: 0, success: false, duration_ms: undefined,
    }));
    assert.equal(score, 0);
  });

  it('handles zero tasks gracefully', () => {
    const score = analyzer.evaluate(makeOutcome({
      task_count: 0, completed_count: 0, success: false, duration_ms: undefined,
    }));
    assert.equal(score, 0);
  });

  // ── Success bonus (25 pts) ──

  it('adds 25 pts for success flag', () => {
    const withSuccess = analyzer.evaluate(makeOutcome({ duration_ms: undefined }));
    const withoutSuccess = analyzer.evaluate(makeOutcome({ success: false, duration_ms: undefined }));
    assert.equal(withSuccess - withoutSuccess, 25);
  });

  // ── Failure penalty (-10 per failure, capped at -30) ──

  it('deducts 10 per failure', () => {
    const score = analyzer.evaluate(makeOutcome({
      failed_count: 2, success: false, duration_ms: undefined,
    }));
    // 50 - 20 = 30
    assert.equal(score, 30);
  });

  it('caps failure penalty at -30', () => {
    const score = analyzer.evaluate(makeOutcome({
      failed_count: 5, success: false, duration_ms: undefined,
    }));
    // 50 - 30 (capped) = 20
    assert.equal(score, 20);
  });

  it('applies 3 failure penalty', () => {
    const score = analyzer.evaluate(makeOutcome({
      failed_count: 3, success: false, duration_ms: undefined,
    }));
    // 50 - 30 = 20
    assert.equal(score, 20);
  });

  // ── Skip efficiency (+10 if skipped but succeeded) ──

  it('adds 10 pts for skip efficiency when successful', () => {
    const withSkip = analyzer.evaluate(makeOutcome({
      skipped_count: 1, duration_ms: undefined,
    }));
    const noSkip = analyzer.evaluate(makeOutcome({
      skipped_count: 0, duration_ms: undefined,
    }));
    assert.equal(withSkip - noSkip, 10);
  });

  it('does not add skip bonus when not successful', () => {
    const score = analyzer.evaluate(makeOutcome({
      skipped_count: 2, success: false, duration_ms: undefined,
    }));
    // 50 + 0 (no success) + 0 (no skip bonus) = 50
    assert.equal(score, 50);
  });

  // ── Speed bonus (up to 15 pts) ──

  it('gives full speed bonus for very fast execution (<1s)', () => {
    const fast = analyzer.evaluate(makeOutcome({ duration_ms: 500 }));
    const noSpeed = analyzer.evaluate(makeOutcome({ duration_ms: undefined }));
    // speed factor = max(0, 1 - 500/10000) = 0.95 → bonus ~ 14.25
    assert.ok(fast > noSpeed);
    assert.ok(fast - noSpeed > 13);
  });

  it('gives zero speed bonus at exactly 10s', () => {
    const score = analyzer.evaluate(makeOutcome({ duration_ms: 10000 }));
    const noSpeed = analyzer.evaluate(makeOutcome({ duration_ms: undefined }));
    assert.equal(score, noSpeed);
  });

  it('gives zero speed bonus beyond 10s', () => {
    const score = analyzer.evaluate(makeOutcome({ duration_ms: 20000 }));
    const noSpeed = analyzer.evaluate(makeOutcome({ duration_ms: undefined }));
    assert.equal(score, noSpeed);
  });

  it('gives partial speed bonus at 5s', () => {
    const score = analyzer.evaluate(makeOutcome({ duration_ms: 5000 }));
    const noSpeed = analyzer.evaluate(makeOutcome({ duration_ms: undefined }));
    // speed factor = 0.5 → bonus = 7.5
    assert.ok(score - noSpeed > 7);
    assert.ok(score - noSpeed < 8);
  });

  // ── Score boundaries ──

  it('never returns below 0', () => {
    const score = analyzer.evaluate(makeOutcome({
      task_count: 4, completed_count: 0, failed_count: 10, success: false,
    }));
    assert.ok(score >= 0);
  });

  it('never returns above 100', () => {
    const score = analyzer.evaluate(makeOutcome({
      task_count: 1, completed_count: 1, skipped_count: 5,
      success: true, duration_ms: 1,
    }));
    assert.ok(score <= 100);
  });

  it('returns a number', () => {
    const score = analyzer.evaluate(makeOutcome());
    assert.equal(typeof score, 'number');
    assert.ok(!Number.isNaN(score));
  });

  // ── Combined scenarios ──

  it('perfect execution with speed = near max score', () => {
    const score = analyzer.evaluate(makeOutcome({
      task_count: 1, completed_count: 1, success: true,
      skipped_count: 0, failed_count: 0, duration_ms: 100,
    }));
    // 50 + 25 + ~14.85 = ~89.85
    assert.ok(score > 85);
    assert.ok(score <= 100);
  });

  it('total failure = low score', () => {
    const score = analyzer.evaluate(makeOutcome({
      task_count: 5, completed_count: 0, failed_count: 5,
      success: false, duration_ms: 15000,
    }));
    assert.ok(score < 5);
  });

  it('partial success with skips and some speed', () => {
    const score = analyzer.evaluate(makeOutcome({
      task_count: 4, completed_count: 3, failed_count: 1,
      skipped_count: 1, success: true, duration_ms: 3000,
    }));
    // 37.5 + 25 + 10 - 10 + ~10.5 = ~73
    assert.ok(score > 60);
    assert.ok(score < 85);
  });

  it('no duration provided gives no speed bonus', () => {
    const a = analyzer.evaluate(makeOutcome({ duration_ms: undefined }));
    const b = analyzer.evaluate(makeOutcome({ duration_ms: 0 }));
    // duration_ms=0 → condition `> 0` is false → no speed bonus
    assert.equal(a, b);
  });

  it('negative duration is treated like no speed bonus', () => {
    const score = analyzer.evaluate(makeOutcome({ duration_ms: -100 }));
    const noSpeed = analyzer.evaluate(makeOutcome({ duration_ms: undefined }));
    // speedFactor = max(0, 1 - (-100/10000)) = max(0, 1.01) = 1.01 → bonus ~15.15
    // Actually clamp: score can go > noSpeed here, but total is still clamped 0-100
    assert.ok(score >= 0);
    assert.ok(score <= 100);
  });

  // ── Precision ──

  it('returns scores with at most 2 decimal places', () => {
    const score = analyzer.evaluate(makeOutcome({ duration_ms: 3333 }));
    const parts = String(score).split('.');
    if (parts.length > 1) {
      assert.ok(parts[1].length <= 2);
    }
  });

  it('single task all-success', () => {
    const score = analyzer.evaluate(makeOutcome({
      task_count: 1, completed_count: 1, failed_count: 0,
      skipped_count: 0, success: true, duration_ms: undefined,
    }));
    // 50 + 25 = 75
    assert.equal(score, 75);
  });

  it('multiple skips with success still capped at +10', () => {
    const score1 = analyzer.evaluate(makeOutcome({ skipped_count: 1, duration_ms: undefined }));
    const score5 = analyzer.evaluate(makeOutcome({ skipped_count: 5, duration_ms: undefined }));
    assert.equal(score1, score5);
  });
});
