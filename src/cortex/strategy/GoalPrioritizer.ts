// GoalPrioritizer.ts
// Multi-factor scoring to rank goals by urgency, impact, feasibility, and alignment.

import type { Goal } from '../goals/GoalManager.js';

export interface PrioritizedGoal {
  goal: Goal;
  rank: number;
  final_score: number;
  factors: {
    urgency: number;
    impact: number;
    feasibility: number;
    alignment: number;
  };
}

export interface PrioritizerWeights {
  urgency: number;
  impact: number;
  feasibility: number;
  alignment: number;
}

const DEFAULT_WEIGHTS: PrioritizerWeights = {
  urgency: 0.35,
  impact: 0.30,
  feasibility: 0.20,
  alignment: 0.15,
};

// ── Factor scoring (pure, exported) ──

export function scoreUrgency(goal: Goal): number {
  const ctx = JSON.parse(goal.context_json || '{}');
  const type = ctx.strategy_type as string | undefined;
  if (type === 'fraud_surge' || type === 'licensing_expiry') return 1.0;
  if (goal.priority === 'critical') return 1.0;
  if (goal.priority === 'high') return 0.75;
  if (type === 'verification_backlog' || type === 'learning_degradation') return 0.6;
  if (goal.priority === 'medium') return 0.4;
  return 0.2;
}

export function scoreImpact(goal: Goal): number {
  const ctx = JSON.parse(goal.context_json || '{}');
  const counts = [
    ctx.high_risk_scans, ctx.unverified_count, ctx.expiring_soon,
    ctx.unpackaged_count,
  ].filter((v): v is number => typeof v === 'number');

  if (counts.length === 0) return 0.3;
  const max = Math.max(...counts);
  return Math.min(1, max / 50);
}

export function scoreFeasibility(goal: Goal, activeGoals: Goal[]): number {
  const sameCat = activeGoals.filter((g) => g.category === goal.category).length;
  if (sameCat === 0) return 1.0;
  return Math.max(0.1, 1 - sameCat * 0.2);
}

export function scoreAlignment(goal: Goal, categoryDistribution: Record<string, number>): number {
  const total = Object.values(categoryDistribution).reduce((a, b) => a + b, 0);
  if (total === 0) return 0.5;
  const catCount = categoryDistribution[goal.category] ?? 0;
  const ratio = catCount / total;
  // Underserved categories score higher
  return Math.min(1, Math.max(0, 1 - ratio * 2));
}

// ── Main prioritizer ──

export class GoalPrioritizer {
  private readonly weights: PrioritizerWeights;

  constructor(weights?: Partial<PrioritizerWeights>) {
    this.weights = { ...DEFAULT_WEIGHTS, ...weights };
  }

  prioritize(goals: Goal[], activeGoals: Goal[], categoryDistribution: Record<string, number>): PrioritizedGoal[] {
    if (goals.length === 0) return [];

    const scored = goals.map((goal) => {
      const factors = {
        urgency: scoreUrgency(goal),
        impact: scoreImpact(goal),
        feasibility: scoreFeasibility(goal, activeGoals),
        alignment: scoreAlignment(goal, categoryDistribution),
      };

      const raw =
        factors.urgency * this.weights.urgency +
        factors.impact * this.weights.impact +
        factors.feasibility * this.weights.feasibility +
        factors.alignment * this.weights.alignment;

      const final_score = Math.min(100, Math.max(0, Math.round(raw * 100)));

      return { goal, final_score, factors, rank: 0 };
    });

    scored.sort((a, b) => b.final_score - a.final_score);
    scored.forEach((s, i) => { s.rank = i + 1; });

    return scored;
  }
}
