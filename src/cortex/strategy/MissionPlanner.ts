// MissionPlanner.ts
// Decomposes top-N prioritized goals into sub-goal hierarchies.

import type { GoalManager, Goal } from '../goals/GoalManager.js';
import type { PrioritizedGoal } from './GoalPrioritizer.js';

export interface MissionPlanResult {
  parent_goal_id: string;
  sub_goals_created: string[];
  dependencies_wired: number;
}

interface SubGoalTemplate {
  title: string;
  category: string;
  description?: string;
}

// ── Decomposition templates per strategy type ──

function getDecompositionTemplate(strategyType: string): SubGoalTemplate[] {
  switch (strategyType) {
    case 'fraud_surge':
      return [
        { title: 'Audit recent high-risk scans', category: 'security_event', description: 'Review all scans above risk threshold' },
        { title: 'Escalate flagged creators', category: 'security_event', description: 'Notify compliance of flagged persons' },
        { title: 'Update fraud detection thresholds', category: 'security_event', description: 'Adjust scoring parameters based on findings' },
      ];
    case 'verification_backlog':
      return [
        { title: 'Batch-verify unprocessed assets', category: 'asset_verification', description: 'Run verification pipeline on backlog' },
        { title: 'Notify creators of pending verifications', category: 'asset_verification', description: 'Send status updates to asset creators' },
      ];
    case 'stale_scan_backlog':
      return [
        { title: 'Re-scan stale assets', category: 'asset_verification', description: 'Queue stale assets for re-processing' },
        { title: 'Archive irrelevant assets', category: 'asset_verification', description: 'Move assets with no activity to archive' },
      ];
    case 'licensing_expiry':
      return [
        { title: 'Identify expiring licenses', category: 'licensing_operation', description: 'Generate list of licenses nearing expiry' },
        { title: 'Send renewal notifications', category: 'licensing_operation', description: 'Notify licensees of upcoming expiry' },
        { title: 'Process renewal requests', category: 'licensing_operation', description: 'Handle incoming renewal submissions' },
      ];
    case 'dataset_backlog':
      return [
        { title: 'Package draft datasets', category: 'dataset_packaging', description: 'Run packaging pipeline on draft datasets' },
        { title: 'Validate packaged datasets', category: 'dataset_packaging', description: 'Quality-check newly packaged datasets' },
      ];
    case 'learning_degradation':
      return [
        { title: 'Analyze weakest execution categories', category: 'workflow_automation', description: 'Identify root causes of score decline' },
        { title: 'Retrain or adjust workflow parameters', category: 'workflow_automation', description: 'Update automation parameters based on analysis' },
      ];
    case 'goal_category_imbalance':
      return [
        { title: 'Review overrepresented goal category', category: 'workflow_automation', description: 'Assess if concentration is warranted' },
        { title: 'Generate goals for underserved categories', category: 'workflow_automation', description: 'Propose new goals in neglected areas' },
      ];
    default:
      return [
        { title: 'Investigate opportunity', category: 'workflow_automation', description: 'Analyze and respond to detected signal' },
      ];
  }
}

export class MissionPlanner {
  private readonly goalManager: GoalManager;

  constructor(goalManager: GoalManager) {
    this.goalManager = goalManager;
  }

  plan(prioritized: PrioritizedGoal[], limit = 3): MissionPlanResult[] {
    const results: MissionPlanResult[] = [];
    const topGoals = prioritized.slice(0, limit);

    for (const pg of topGoals) {
      const ctx = JSON.parse(pg.goal.context_json || '{}');
      const strategyType = ctx.strategy_type as string | undefined;
      if (!strategyType) continue;

      // Skip goals that already have sub-goals
      const existing = this.goalManager.getSubGoals(pg.goal.goal_id);
      if (existing.length > 0) continue;

      const templates = getDecompositionTemplate(strategyType);
      const subGoalIds: string[] = [];

      for (const tmpl of templates) {
        const sub = this.goalManager.create({
          title: tmpl.title,
          category: tmpl.category,
          description: tmpl.description,
          priority: pg.goal.priority,
          parent_goal_id: pg.goal.goal_id,
          context: { parent_strategy_type: strategyType },
        });
        subGoalIds.push(sub.goal_id);
      }

      // Wire sequential dependencies
      let depsWired = 0;
      for (let i = 1; i < subGoalIds.length; i++) {
        this.goalManager.addDependency(subGoalIds[i], subGoalIds[i - 1]);
        depsWired++;
      }

      results.push({
        parent_goal_id: pg.goal.goal_id,
        sub_goals_created: subGoalIds,
        dependencies_wired: depsWired,
      });
    }

    return results;
  }
}
