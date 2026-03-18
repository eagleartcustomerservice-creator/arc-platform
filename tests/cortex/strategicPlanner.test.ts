import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { StrategicPlanner } from '../../dist-app/src/cortex/planning/StrategicPlanner.js';
import type { RoutedIntent } from '../../dist-app/src/cortex/brain/intentRouter.js';

const mockLogger = { info() {}, warn() {} };

function makeIntent(overrides: Partial<RoutedIntent> = {}): RoutedIntent {
  return {
    category: 'asset_verification' as any,
    sub_category: 'verify',
    suggested_verb: 'verify',
    confidence: 0.9,
    source: 'system',
    entities: { master_id: 'asset-1' },
    parameters: {},
    ...overrides,
  };
}

function makeMockTaskPlanner(taskCount = 3, risk = 0) {
  return {
    plan: (intent: RoutedIntent) => ({
      plan_id: 'plan-1',
      intent_category: intent.category,
      tasks: Array.from({ length: taskCount }, (_, i) => ({
        id: `task-${i}`,
        description: `Step ${i}`,
        verb: 'test',
        depends_on: i > 0 ? [`task-${i - 1}`] : [],
        estimated_risk: i === 0 ? risk : 0,
        can_skip_on_failure: i > 0,
        requires_approval: false,
        params: {},
      })),
      estimated_steps: taskCount,
      estimated_risk_tier: risk > 0 ? 1 : 0,
      reasoning: ['mock plan'],
    }),
    validatePlan: () => ({ valid: true, errors: [], warnings: [] }),
  };
}

function makeMockSimEngine() {
  return {
    simulate: () => ({
      risk: { overall_risk: 0, factors: [] },
      warnings: [],
      recommendations: [],
    }),
  };
}

describe('StrategicPlanner', () => {
  let planner: StrategicPlanner;

  beforeEach(() => {
    planner = new StrategicPlanner({
      taskPlanner: makeMockTaskPlanner() as any,
      simulationEngine: makeMockSimEngine() as any,
      logger: mockLogger,
    });
  });

  // ── plan() basics ──

  it('returns a StrategicPlanResult', () => {
    const result = planner.plan(makeIntent());
    assert.ok(result.intent);
    assert.ok(result.strategies);
    assert.ok(result.selected);
    assert.ok(result.reasoning);
    assert.ok(result.selection_time_ms >= 0);
  });

  it('generates standard strategy', () => {
    const result = planner.plan(makeIntent());
    const standard = result.strategies.find(s => s.variant === 'standard');
    assert.ok(standard);
    assert.equal(standard!.plan.tasks.length, 3);
  });

  it('generates minimal strategy when skippable tasks exist', () => {
    const result = planner.plan(makeIntent());
    const minimal = result.strategies.find(s => s.variant === 'minimal');
    assert.ok(minimal);
    assert.ok(minimal!.plan.tasks.length < 3);
  });

  it('generates cautious strategy when risky tasks exist', () => {
    const riskyPlanner = new StrategicPlanner({
      taskPlanner: makeMockTaskPlanner(3, 1) as any,
      simulationEngine: makeMockSimEngine() as any,
      logger: mockLogger,
    });
    const result = riskyPlanner.plan(makeIntent());
    const cautious = result.strategies.find(s => s.variant === 'cautious');
    assert.ok(cautious);
  });

  it('does not generate cautious when no risky tasks', () => {
    const result = planner.plan(makeIntent());
    const cautious = result.strategies.find(s => s.variant === 'cautious');
    assert.equal(cautious, undefined);
  });

  // ── Scoring ──

  it('selected strategy has highest score', () => {
    const result = planner.plan(makeIntent());
    for (const s of result.strategies) {
      assert.ok(result.selected.score >= s.score);
    }
  });

  it('scoring breakdown has expected fields', () => {
    const result = planner.plan(makeIntent());
    const breakdown = result.selected.scoring_breakdown;
    assert.ok('step_cost' in breakdown);
    assert.ok('risk_penalty' in breakdown);
    assert.ok('validation_penalty' in breakdown);
    assert.ok('coverage_bonus' in breakdown);
    assert.ok('history_bonus' in breakdown);
    assert.ok('total' in breakdown);
  });

  it('step cost increases with more tasks', () => {
    const smallPlanner = new StrategicPlanner({
      taskPlanner: makeMockTaskPlanner(1) as any,
      simulationEngine: makeMockSimEngine() as any,
      logger: mockLogger,
    });
    const largePlanner = new StrategicPlanner({
      taskPlanner: makeMockTaskPlanner(5) as any,
      simulationEngine: makeMockSimEngine() as any,
      logger: mockLogger,
    });
    const small = smallPlanner.plan(makeIntent());
    const large = largePlanner.plan(makeIntent());
    const smallStd = small.strategies.find(s => s.variant === 'standard')!;
    const largeStd = large.strategies.find(s => s.variant === 'standard')!;
    assert.ok(smallStd.scoring_breakdown.step_cost < largeStd.scoring_breakdown.step_cost);
  });

  it('risk penalty increases with risk tier', () => {
    const safeP = new StrategicPlanner({
      taskPlanner: makeMockTaskPlanner(2, 0) as any,
      simulationEngine: makeMockSimEngine() as any,
      logger: mockLogger,
    });
    const riskyP = new StrategicPlanner({
      taskPlanner: makeMockTaskPlanner(2, 1) as any,
      simulationEngine: makeMockSimEngine() as any,
      logger: mockLogger,
    });
    const safe = safeP.plan(makeIntent());
    const risky = riskyP.plan(makeIntent());
    const safeStd = safe.strategies.find(s => s.variant === 'standard')!;
    const riskyStd = risky.strategies.find(s => s.variant === 'standard')!;
    assert.ok(safeStd.scoring_breakdown.risk_penalty < riskyStd.scoring_breakdown.risk_penalty);
  });

  // ── Simulation integration ──

  it('simulation result affects scoring (sim bonus)', () => {
    const result = planner.plan(makeIntent());
    // With zero risk simulation, should get +5 sim bonus + +3 for no warnings = +8
    // This is baked into total
    assert.ok(result.selected.score > 0);
  });

  it('handles simulation failure gracefully', () => {
    const failSimPlanner = new StrategicPlanner({
      taskPlanner: makeMockTaskPlanner() as any,
      simulationEngine: { simulate: () => { throw new Error('boom'); } } as any,
      logger: mockLogger,
    });
    const result = failSimPlanner.plan(makeIntent());
    assert.ok(result.selected);
  });

  // ── preview() ──

  it('preview returns strategies sorted by score', () => {
    const strategies = planner.preview(makeIntent());
    assert.ok(strategies.length >= 1);
    for (let i = 1; i < strategies.length; i++) {
      assert.ok(strategies[i - 1].score >= strategies[i].score);
    }
  });

  // ── Learning integration ──

  it('applies learned adjustment from AdaptiveLearningEngine', () => {
    const withLearning = new StrategicPlanner({
      taskPlanner: makeMockTaskPlanner() as any,
      simulationEngine: makeMockSimEngine() as any,
      learningEngine: {
        getVariantScore: (variant: string) => variant === 'standard' ? 90 : 0,
      } as any,
      logger: mockLogger,
    });
    const result = withLearning.plan(makeIntent());
    const standard = result.strategies.find(s => s.variant === 'standard')!;
    // 90 → ((90-50)/50)*15 = +12
    assert.ok(standard.scoring_breakdown.history_bonus > 10);
  });

  it('negative learning adjustment for low scores', () => {
    const withLearning = new StrategicPlanner({
      taskPlanner: makeMockTaskPlanner() as any,
      simulationEngine: makeMockSimEngine() as any,
      learningEngine: {
        getVariantScore: () => 10, // low score → negative adjustment
      } as any,
      logger: mockLogger,
    });
    const result = withLearning.plan(makeIntent());
    const standard = result.strategies.find(s => s.variant === 'standard')!;
    // 10 → ((10-50)/50)*15 = -12
    // history_bonus started at some base, then -12 applied
    assert.ok(standard.scoring_breakdown.history_bonus < 5);
  });

  it('handles learning engine failure gracefully', () => {
    const withLearning = new StrategicPlanner({
      taskPlanner: makeMockTaskPlanner() as any,
      simulationEngine: makeMockSimEngine() as any,
      learningEngine: {
        getVariantScore: () => { throw new Error('DB error'); },
      } as any,
      logger: mockLogger,
    });
    const result = withLearning.plan(makeIntent());
    assert.ok(result.selected);
  });

  // ── Memory integration ──

  it('uses default success rate when no memory', () => {
    const result = planner.plan(makeIntent({ category: 'asset_verification' as any }));
    // Default asset_verification success rate = 0.92
    const standard = result.strategies.find(s => s.variant === 'standard')!;
    assert.ok(standard.scoring_breakdown.history_bonus > 10);
  });

  // ── Edge cases ──

  it('single-task plan produces only standard strategy', () => {
    const singlePlanner = new StrategicPlanner({
      taskPlanner: {
        plan: () => ({
          plan_id: 'plan-1',
          intent_category: 'test',
          tasks: [{
            id: 'task-0', description: 'only', verb: 'do',
            depends_on: [], estimated_risk: 0,
            can_skip_on_failure: false, requires_approval: false, params: {},
          }],
          estimated_steps: 1,
          estimated_risk_tier: 0,
          reasoning: ['single step'],
        }),
        validatePlan: () => ({ valid: true, errors: [], warnings: [] }),
      } as any,
      simulationEngine: makeMockSimEngine() as any,
      logger: mockLogger,
    });
    const result = singlePlanner.plan(makeIntent());
    // Only standard (minimal requires > 1 task, cautious requires risk > 0)
    assert.equal(result.strategies.length, 1);
    assert.equal(result.strategies[0].variant, 'standard');
  });

  it('all strategies get unique IDs', () => {
    const riskyPlanner = new StrategicPlanner({
      taskPlanner: makeMockTaskPlanner(3, 1) as any,
      simulationEngine: makeMockSimEngine() as any,
      logger: mockLogger,
    });
    const result = riskyPlanner.plan(makeIntent());
    const ids = result.strategies.map(s => s.strategy_id);
    assert.equal(new Set(ids).size, ids.length);
  });

  it('reasoning array has selection message', () => {
    const result = planner.plan(makeIntent());
    const hasSelection = result.reasoning.some(r => r.includes('Selected:'));
    assert.ok(hasSelection);
  });
});
