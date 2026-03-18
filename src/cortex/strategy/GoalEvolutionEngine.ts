// GoalEvolutionEngine.ts
// Converts strategic opportunities into pending goals via GoalManager.create().
// Deduplication prevents creating repeat goals for the same opportunity type.

import type { GoalManager, CreateGoalInput } from '../goals/GoalManager.js';
import type { StrategicOpportunity, OpportunityType } from './OpportunityDetector.js';

export interface EvolutionResult {
  proposals: CreateGoalInput[];
  created: string[];
  skipped_duplicates: string[];
}

// ── Goal builders (pure, exported for testing) ──

export function buildFraudSurgeGoal(opp: StrategicOpportunity): CreateGoalInput {
  return {
    title: 'Investigate fraud surge — elevated risk scans detected',
    description: `${opp.evidence.high_risk_scans} high-risk scans detected with avg score ${opp.evidence.avg_risk_score}`,
    category: 'security_event',
    priority: opp.suggested_priority,
    context: { strategy_type: 'fraud_surge', ...opp.evidence },
  };
}

export function buildVerificationBacklogGoal(opp: StrategicOpportunity): CreateGoalInput {
  return {
    title: 'Clear verification backlog — unverified assets exceeding threshold',
    description: `${opp.evidence.unverified_count} of ${opp.evidence.total} assets unverified (${((opp.evidence.ratio as number) * 100).toFixed(0)}%)`,
    category: 'asset_verification',
    priority: opp.suggested_priority,
    context: { strategy_type: 'verification_backlog', ...opp.evidence },
  };
}

export function buildStaleScanGoal(opp: StrategicOpportunity): CreateGoalInput {
  return {
    title: 'Process stale scan backlog — unverified asset count high',
    description: `${opp.evidence.unverified_count} unverified assets awaiting processing`,
    category: 'asset_verification',
    priority: opp.suggested_priority,
    context: { strategy_type: 'stale_scan_backlog', ...opp.evidence },
  };
}

export function buildLicensingExpiryGoal(opp: StrategicOpportunity): CreateGoalInput {
  return {
    title: 'Renew expiring licenses — approaching expiry deadline',
    description: `${opp.evidence.expiring_soon} licenses expiring soon`,
    category: 'licensing_operation',
    priority: opp.suggested_priority,
    context: { strategy_type: 'licensing_expiry', ...opp.evidence },
  };
}

export function buildDatasetBacklogGoal(opp: StrategicOpportunity): CreateGoalInput {
  return {
    title: 'Package unprocessed datasets — backlog accumulating',
    description: `${opp.evidence.unpackaged_count} datasets awaiting packaging`,
    category: 'dataset_packaging',
    priority: opp.suggested_priority,
    context: { strategy_type: 'dataset_backlog', ...opp.evidence },
  };
}

export function buildLearningDegradationGoal(opp: StrategicOpportunity): CreateGoalInput {
  return {
    title: 'Address learning quality degradation — scores below threshold',
    description: `Average execution score ${opp.evidence.avg_score}, weakest: ${opp.evidence.weakest_category ?? 'unknown'}`,
    category: 'workflow_automation',
    priority: opp.suggested_priority,
    context: { strategy_type: 'learning_degradation', ...opp.evidence },
  };
}

export function buildCategoryImbalanceGoal(opp: StrategicOpportunity): CreateGoalInput {
  return {
    title: `Rebalance goal distribution — ${opp.evidence.dominant_category} overrepresented`,
    description: `Category "${opp.evidence.dominant_category}" accounts for ${((opp.evidence.ratio as number) * 100).toFixed(0)}% of active goals`,
    category: 'workflow_automation',
    priority: opp.suggested_priority,
    context: { strategy_type: 'goal_category_imbalance', ...opp.evidence },
  };
}

const BUILDERS: Record<OpportunityType, (opp: StrategicOpportunity) => CreateGoalInput> = {
  fraud_surge: buildFraudSurgeGoal,
  verification_backlog: buildVerificationBacklogGoal,
  stale_scan_backlog: buildStaleScanGoal,
  licensing_expiry: buildLicensingExpiryGoal,
  dataset_backlog: buildDatasetBacklogGoal,
  learning_degradation: buildLearningDegradationGoal,
  goal_category_imbalance: buildCategoryImbalanceGoal,
};

export class GoalEvolutionEngine {
  private readonly goalManager: GoalManager;

  constructor(goalManager: GoalManager) {
    this.goalManager = goalManager;
  }

  evolve(opportunities: StrategicOpportunity[]): EvolutionResult {
    const result: EvolutionResult = { proposals: [], created: [], skipped_duplicates: [] };

    for (const opp of opportunities) {
      const builder = BUILDERS[opp.type];
      if (!builder) continue;

      const proposal = builder(opp);
      result.proposals.push(proposal);

      // Deduplication: check for active goals with same strategy_type
      if (this.hasDuplicate(opp.type)) {
        result.skipped_duplicates.push(opp.type);
        continue;
      }

      const goal = this.goalManager.create(proposal);
      result.created.push(goal.goal_id);
    }

    return result;
  }

  private hasDuplicate(strategyType: string): boolean {
    const activeGoals = this.goalManager.getByStatus('pending', 'scheduled', 'in_progress');
    return activeGoals.some((g) => {
      try {
        const ctx = JSON.parse(g.context_json || '{}');
        return ctx.strategy_type === strategyType;
      } catch {
        return false;
      }
    });
  }
}
