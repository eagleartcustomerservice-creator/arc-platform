// StrategicPlanner.ts
// Multi-strategy planning layer that sits between intent classification
// and task execution. Generates candidate strategies, scores each through
// simulation, and selects the optimal execution path.
//
// Three strategy variants per intent:
//   1. Standard  — full recipe from TaskPlanner (all steps)
//   2. Minimal   — only mandatory steps (skip can_skip_on_failure)
//   3. Cautious  — full recipe + approval gates on risky steps
//
// Scoring factors:
//   - Estimated execution cost (step count × avg latency)
//   - Aggregate risk tier
//   - Plan validation warnings/errors
//   - Historical success rate for this intent category (from memory)
//   - Coverage: mandatory vs optional task ratio

import { randomUUID } from 'node:crypto';
import type { RoutedIntent, IntentCategory } from '../brain/intentRouter.js';
import type { TaskPlanner, TaskPlan, Task } from '../brain/taskPlanner.js';
import type { SimulationEngine, SimulationResult } from '../simulation/SimulationEngine.js';
import type { CortexMemoryEngine } from '../core/MemoryEngine.js';
import type { AdaptiveLearningEngine } from '../learning/AdaptiveLearningEngine.js';
import type { CortexMetrics } from '../runtime/cortexMetrics.js';

// ── Types ──

export type StrategyVariant = 'standard' | 'minimal' | 'cautious';

export interface Strategy {
  strategy_id: string;
  variant: StrategyVariant;
  description: string;
  plan: TaskPlan;
  score: number;
  scoring_breakdown: ScoringBreakdown;
  simulation: SimulationResult | null;
}

export interface ScoringBreakdown {
  step_cost: number;        // Lower is better (fewer steps = cheaper)
  risk_penalty: number;     // Higher risk = lower score
  validation_penalty: number; // Plan errors reduce score
  coverage_bonus: number;   // More complete plans get a bonus
  history_bonus: number;    // High historical success for this category
  total: number;
}

export interface StrategicPlanResult {
  intent: RoutedIntent;
  strategies: Strategy[];
  selected: Strategy;
  reasoning: string[];
  selection_time_ms: number;
}

// ── Scoring Constants ──

const BASE_SCORE = 100;
const STEP_COST_PER_TASK = 5;          // Each task costs 5 points
const RISK_PENALTY_PER_TIER = 15;      // Risk tier 1 = -15, tier 2 = -30
const VALIDATION_ERROR_PENALTY = 25;   // Each validation error
const VALIDATION_WARNING_PENALTY = 5;  // Each validation warning
const COVERAGE_BONUS_MAX = 20;         // Full coverage bonus (all steps included)
const HISTORY_BONUS_MAX = 15;          // Strong historical success rate bonus
const APPROVAL_GATE_PENALTY = 8;       // Each approval gate adds latency

// ── Historical Success Rates ──

const DEFAULT_SUCCESS_RATES: Record<string, number> = {
  asset_verification: 0.92,
  licensing_operation: 0.85,
  security_event: 0.78,
  market_analysis: 0.95,
  system_operation: 0.90,
  user_request: 0.88,
};

// ── Planner ──

interface StrategicPlannerDeps {
  taskPlanner: TaskPlanner;
  simulationEngine: SimulationEngine;
  memoryEngine?: CortexMemoryEngine | null;
  learningEngine?: AdaptiveLearningEngine | null;
  logger?: {
    info: (obj: Record<string, unknown>, msg: string) => void;
    warn: (obj: Record<string, unknown>, msg: string) => void;
  };
  metrics?: CortexMetrics | null;
}

export class StrategicPlanner {
  private readonly taskPlanner: TaskPlanner;
  private readonly simulationEngine: SimulationEngine;
  private readonly memoryEngine: CortexMemoryEngine | null;
  private readonly learningEngine: AdaptiveLearningEngine | null;
  private readonly metrics: CortexMetrics | null;
  private readonly logger: { info: (obj: Record<string, unknown>, msg: string) => void; warn: (obj: Record<string, unknown>, msg: string) => void };

  constructor(deps: StrategicPlannerDeps) {
    this.taskPlanner = deps.taskPlanner;
    this.simulationEngine = deps.simulationEngine;
    this.memoryEngine = deps.memoryEngine ?? null;
    this.learningEngine = deps.learningEngine ?? null;
    this.metrics = deps.metrics ?? null;
    this.logger = deps.logger ?? { info() {}, warn() {} };
  }

  /**
   * Generate, simulate, score, and select the best strategy for an intent.
   */
  plan(intent: RoutedIntent): StrategicPlanResult {
    const start = performance.now();
    const reasoning: string[] = [];

    // 1. Generate candidate strategies
    const strategies = this.generateStrategies(intent);
    reasoning.push(`Generated ${strategies.length} candidate strategies`);

    // 2. Simulate each strategy
    for (const strategy of strategies) {
      try {
        strategy.simulation = this.simulationEngine.simulate({
          type: `${intent.category}:${intent.sub_category}`,
          source: intent.source,
          payload: { ...intent.parameters, ...intent.entities },
        });
      } catch {
        strategy.simulation = null;
        reasoning.push(`Simulation failed for ${strategy.variant} strategy`);
      }
    }

    // 3. Score each strategy (with learned adjustments from experience)
    const successRate = this.getHistoricalSuccessRate(intent.category);
    for (const strategy of strategies) {
      strategy.scoring_breakdown = this.scoreStrategy(strategy, successRate);
      strategy.score = strategy.scoring_breakdown.total;

      // Apply learned bonus/penalty from AdaptiveLearningEngine
      if (this.learningEngine) {
        try {
          const variantScore = this.learningEngine.getVariantScore(strategy.variant);
          if (variantScore > 0) {
            // Scale learned score (0-100) into a ±15 bonus range
            const learnedAdjustment = ((variantScore - 50) / 50) * 15;
            strategy.score += learnedAdjustment;
            strategy.scoring_breakdown.history_bonus += Math.round(learnedAdjustment * 100) / 100;
            strategy.scoring_breakdown.total = strategy.score;
          }
        } catch { /* learning query is non-critical */ }
      }
    }

    // 4. Select the best
    strategies.sort((a, b) => b.score - a.score);
    const selected = strategies[0];

    reasoning.push(
      ...strategies.map((s) =>
        `${s.variant}: score=${s.score.toFixed(1)} (steps=${s.plan.tasks.length}, risk=${s.plan.estimated_risk_tier})`,
      ),
    );
    reasoning.push(`Selected: ${selected.variant} (score ${selected.score.toFixed(1)})`);

    const elapsed = performance.now() - start;

    // Record planning duration metric
    if (this.metrics) {
      try { this.metrics.observePlanningDuration(elapsed); } catch { /* non-critical */ }
    }

    this.logger.info(
      {
        category: intent.category,
        selected_variant: selected.variant,
        selected_score: Math.round(selected.score * 10) / 10,
        strategy_count: strategies.length,
        selection_ms: Math.round(elapsed * 100) / 100,
      },
      'Strategic plan selected',
    );

    return {
      intent,
      strategies,
      selected,
      reasoning,
      selection_time_ms: Math.round(elapsed * 100) / 100,
    };
  }

  /**
   * Preview strategies without selecting — useful for API inspection.
   */
  preview(intent: RoutedIntent): Strategy[] {
    const strategies = this.generateStrategies(intent);
    const successRate = this.getHistoricalSuccessRate(intent.category);
    for (const strategy of strategies) {
      strategy.scoring_breakdown = this.scoreStrategy(strategy, successRate);
      strategy.score = strategy.scoring_breakdown.total;
    }
    return strategies.sort((a, b) => b.score - a.score);
  }

  // ── Strategy Generation ──

  private generateStrategies(intent: RoutedIntent): Strategy[] {
    const strategies: Strategy[] = [];

    // Strategy 1: Standard — full recipe from TaskPlanner
    const standardPlan = this.taskPlanner.plan(intent);
    strategies.push({
      strategy_id: randomUUID(),
      variant: 'standard',
      description: `Full ${intent.category} pipeline (${standardPlan.tasks.length} steps)`,
      plan: standardPlan,
      score: 0,
      scoring_breakdown: this.emptyBreakdown(),
      simulation: null,
    });

    // Strategy 2: Minimal — only mandatory steps (filter out can_skip_on_failure)
    if (standardPlan.tasks.length > 1) {
      const mandatoryTasks = standardPlan.tasks.filter((t) => !t.can_skip_on_failure);
      if (mandatoryTasks.length > 0 && mandatoryTasks.length < standardPlan.tasks.length) {
        const minimalPlan: TaskPlan = {
          ...standardPlan,
          plan_id: `plan_${randomUUID()}`,
          tasks: this.relink(mandatoryTasks),
          estimated_steps: mandatoryTasks.length,
          reasoning: [...standardPlan.reasoning, `Minimal variant: ${mandatoryTasks.length}/${standardPlan.tasks.length} mandatory steps`],
        };
        strategies.push({
          strategy_id: randomUUID(),
          variant: 'minimal',
          description: `Essential-only pipeline (${mandatoryTasks.length} steps, skipping optional)`,
          plan: minimalPlan,
          score: 0,
          scoring_breakdown: this.emptyBreakdown(),
          simulation: null,
        });
      }
    }

    // Strategy 3: Cautious — full recipe with added approval gates on risky steps
    const riskyTasks = standardPlan.tasks.filter((t) => t.estimated_risk > 0);
    if (riskyTasks.length > 0) {
      const cautiousTasks = standardPlan.tasks.map((t) => ({
        ...t,
        id: `task_${randomUUID()}`,
        requires_approval: t.estimated_risk > 0 ? true : t.requires_approval,
      }));
      const cautiousPlan: TaskPlan = {
        ...standardPlan,
        plan_id: `plan_${randomUUID()}`,
        tasks: this.relink(cautiousTasks),
        reasoning: [...standardPlan.reasoning, `Cautious variant: ${riskyTasks.length} approval gates added`],
      };
      strategies.push({
        strategy_id: randomUUID(),
        variant: 'cautious',
        description: `Guarded pipeline (${cautiousPlan.tasks.length} steps, ${riskyTasks.length} approval gates)`,
        plan: cautiousPlan,
        score: 0,
        scoring_breakdown: this.emptyBreakdown(),
        simulation: null,
      });
    }

    return strategies;
  }

  // ── Scoring ──

  private scoreStrategy(strategy: Strategy, historyRate: number): ScoringBreakdown {
    const plan = strategy.plan;

    // Step cost: more steps = higher cost
    const stepCost = plan.tasks.length * STEP_COST_PER_TASK;

    // Risk penalty
    const riskPenalty = plan.estimated_risk_tier * RISK_PENALTY_PER_TIER;

    // Validation penalty
    let validationPenalty = 0;
    try {
      const validation = this.taskPlanner.validatePlan(plan);
      validationPenalty = validation.errors.length * VALIDATION_ERROR_PENALTY
        + validation.warnings.length * VALIDATION_WARNING_PENALTY;
    } catch { /* */ }

    // Approval gate penalty (cautious variant pays a latency cost)
    const approvalGates = plan.tasks.filter((t) => t.requires_approval).length;
    validationPenalty += approvalGates * APPROVAL_GATE_PENALTY;

    // Coverage bonus: higher ratio of included steps = better
    const totalPossible = plan.tasks.length + plan.tasks.filter((t) => t.can_skip_on_failure).length;
    const coverageRatio = totalPossible > 0 ? plan.tasks.length / Math.max(totalPossible, plan.tasks.length) : 1;
    const coverageBonus = coverageRatio * COVERAGE_BONUS_MAX;

    // History bonus
    const historyBonus = historyRate * HISTORY_BONUS_MAX;

    // Simulation bonus: low risk from simulation = +5
    let simBonus = 0;
    if (strategy.simulation) {
      if (strategy.simulation.risk.overall_risk === 0) simBonus = 5;
      if (strategy.simulation.warnings.length === 0) simBonus += 3;
    }

    const total = BASE_SCORE - stepCost - riskPenalty - validationPenalty + coverageBonus + historyBonus + simBonus;

    return {
      step_cost: stepCost,
      risk_penalty: riskPenalty,
      validation_penalty: validationPenalty,
      coverage_bonus: Math.round(coverageBonus * 100) / 100,
      history_bonus: Math.round(historyBonus * 100) / 100,
      total: Math.round(total * 100) / 100,
    };
  }

  // ── Historical Rates ──

  private getHistoricalSuccessRate(category: string): number {
    // Try to pull from memory if available
    if (this.memoryEngine) {
      try {
        const memories = this.memoryEngine.recall('system_event', { limit: 20 });
        const relevant = memories.filter((m) => {
          try {
            const data = JSON.parse(m.payload_json || '{}');
            return data.intent_category === category;
          } catch { return false; }
        });
        if (relevant.length >= 5) {
          const successes = relevant.filter((m) => {
            try {
              const data = JSON.parse(m.payload_json || '{}');
              return data.agent_result && !String(data.agent_result).includes('failed');
            } catch { return false; }
          });
          return successes.length / relevant.length;
        }
      } catch { /* fall through */ }
    }
    return DEFAULT_SUCCESS_RATES[category] ?? 0.85;
  }

  // ── Helpers ──

  /** Re-link sequential dependencies after filtering tasks. */
  private relink(tasks: Task[]): Task[] {
    for (let i = 0; i < tasks.length; i++) {
      tasks[i].depends_on = i > 0 ? [tasks[i - 1].id] : [];
    }
    return tasks;
  }

  private emptyBreakdown(): ScoringBreakdown {
    return { step_cost: 0, risk_penalty: 0, validation_penalty: 0, coverage_bonus: 0, history_bonus: 0, total: 0 };
  }
}
