// GoalTaskGenerator.ts
// Bridges active goals → concrete CortexTasks. Called during the goal tick,
// after GoalEvaluator.tick(). Separate concern from GoalEvaluator: the
// evaluator judges goal health; this generator discovers new work.

import type { Database } from 'better-sqlite3';
import type { GoalManager, Goal } from './GoalManager.js';
import { type CortexTask, taskFromGoal } from '../brain/taskTypes.js';
import {
  type AssetIntegrityConfig,
  DEFAULT_ASSET_INTEGRITY_CONFIG,
  findUnverifiedAssets,
  calculateProgress,
} from './AssetIntegrityGoal.js';
import {
  type FraudClusterConfig,
  DEFAULT_FRAUD_CLUSTER_CONFIG,
  findFraudClusters,
  calculateFraudProgress,
} from './FraudClusterGoal.js';
import {
  type DatasetPackagingConfig,
  DEFAULT_DATASET_PACKAGING_CONFIG,
  findUnpackagedDatasets,
  calculatePackagingProgress,
} from './DatasetPackagingGoal.js';

interface GoalTaskGeneratorLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

export class GoalTaskGenerator {
  private readonly db: Database;
  private readonly goalManager: GoalManager;
  private readonly log: GoalTaskGeneratorLogger | null;

  constructor(
    db: Database,
    goalManager: GoalManager,
    opts?: { logger?: GoalTaskGeneratorLogger },
  ) {
    this.db = db;
    this.goalManager = goalManager;
    this.log = opts?.logger ?? null;
  }

  /**
   * Generate work tasks for all in_progress goals that produce autonomous work.
   * Each goal type has its own discovery logic; this is the extensible switch.
   */
  generateTasks(activeGoals: Goal[]): CortexTask[] {
    const tasks: CortexTask[] = [];

    for (const goal of activeGoals) {
      if (goal.status !== 'in_progress') continue;

      let ctx: Record<string, unknown>;
      try {
        ctx = JSON.parse(goal.context_json || '{}');
      } catch {
        continue;
      }

      const goalType = ctx.type as string | undefined;
      if (!goalType) continue;

      switch (goalType) {
        case 'verify_new_assets':
          tasks.push(...this.generateVerifyAssetTasks(goal, ctx));
          break;
        case 'detect_fraud_clusters':
          tasks.push(...this.generateFraudClusterTasks(goal, ctx));
          break;
        case 'package_datasets':
          tasks.push(...this.generateDatasetPackagingTasks(goal, ctx));
          break;
        default:
          break;
      }
    }

    return tasks;
  }

  // ── verify_new_assets ──

  private generateVerifyAssetTasks(goal: Goal, ctx: Record<string, unknown>): CortexTask[] {
    const config: AssetIntegrityConfig = {
      batch_size: (ctx.batch_size as number) ?? DEFAULT_ASSET_INTEGRITY_CONFIG.batch_size,
      rescan_after_hours: (ctx.rescan_after_hours as number) ?? DEFAULT_ASSET_INTEGRITY_CONFIG.rescan_after_hours,
      include_stale: (ctx.include_stale as boolean) ?? DEFAULT_ASSET_INTEGRITY_CONFIG.include_stale,
    };

    // Discover unverified assets
    const unverified = findUnverifiedAssets(this.db, config);

    // Update progress from DB truth
    const progress = calculateProgress(this.db);
    try {
      this.goalManager.updateProgress(goal.goal_id, progress.pct);
    } catch {
      // Progress update failure is non-critical
    }

    if (unverified.length === 0) {
      return [];
    }

    this.log?.info(
      {
        goal_id: goal.goal_id,
        unverified_count: unverified.length,
        progress_pct: progress.pct,
        verified: progress.verified,
        total: progress.total,
      },
      'GoalTaskGenerator discovered unverified assets',
    );

    // Create a verify_asset task for each discovered asset
    const priorityScore = goal.priority === 'critical' ? 90
      : goal.priority === 'high' ? 75
      : goal.priority === 'medium' ? 50
      : 25;

    return unverified.map((asset) =>
      taskFromGoal(
        goal.goal_id,
        'verify_asset',
        {
          master_id: asset.master_id,
          title: asset.title,
          creator_person_id: asset.creator_person_id,
          state: asset.state,
          fingerprint_hash: asset.fingerprint_hash,
          fraud_scanned: asset.fraud_scanned,
          fraud_status: asset.fraud_status,
        },
        priorityScore,
      ),
    );
  }

  // ── detect_fraud_clusters ──

  private generateFraudClusterTasks(goal: Goal, ctx: Record<string, unknown>): CortexTask[] {
    const config: FraudClusterConfig = {
      min_flagged_assets: (ctx.min_flagged_assets as number) ?? DEFAULT_FRAUD_CLUSTER_CONFIG.min_flagged_assets,
      risk_threshold: (ctx.risk_threshold as number) ?? DEFAULT_FRAUD_CLUSTER_CONFIG.risk_threshold,
      batch_size: (ctx.batch_size as number) ?? DEFAULT_FRAUD_CLUSTER_CONFIG.batch_size,
    };

    const clusters = findFraudClusters(this.db, config);

    const progress = calculateFraudProgress(this.db);
    try {
      this.goalManager.updateProgress(goal.goal_id, progress.pct);
    } catch { /* non-critical */ }

    if (clusters.length === 0) return [];

    this.log?.info(
      { goal_id: goal.goal_id, cluster_count: clusters.length, progress_pct: progress.pct },
      'GoalTaskGenerator discovered fraud clusters',
    );

    const priorityScore = goal.priority === 'critical' ? 90
      : goal.priority === 'high' ? 75
      : goal.priority === 'medium' ? 50
      : 25;

    return clusters.map((cluster) =>
      taskFromGoal(
        goal.goal_id,
        'investigate_fraud_cluster',
        {
          creator_person_id: cluster.creator_person_id,
          flagged_count: cluster.flagged_count,
          avg_risk_score: cluster.avg_risk_score,
          latest_scan_at: cluster.latest_scan_at,
        },
        priorityScore,
      ),
    );
  }

  // ── package_datasets ──

  private generateDatasetPackagingTasks(goal: Goal, ctx: Record<string, unknown>): CortexTask[] {
    const config: DatasetPackagingConfig = {
      batch_size: (ctx.batch_size as number) ?? DEFAULT_DATASET_PACKAGING_CONFIG.batch_size,
      target_statuses: (ctx.target_statuses as string[]) ?? DEFAULT_DATASET_PACKAGING_CONFIG.target_statuses,
    };

    const unpackaged = findUnpackagedDatasets(this.db, config);

    const progress = calculatePackagingProgress(this.db);
    try {
      this.goalManager.updateProgress(goal.goal_id, progress.pct);
    } catch { /* non-critical */ }

    if (unpackaged.length === 0) return [];

    this.log?.info(
      { goal_id: goal.goal_id, unpackaged_count: unpackaged.length, progress_pct: progress.pct },
      'GoalTaskGenerator discovered unpackaged datasets',
    );

    const priorityScore = goal.priority === 'critical' ? 90
      : goal.priority === 'high' ? 75
      : goal.priority === 'medium' ? 50
      : 25;

    return unpackaged.map((ds) =>
      taskFromGoal(
        goal.goal_id,
        'package_dataset',
        {
          dataset_id: ds.dataset_id,
          name: ds.name,
          status: ds.status,
        },
        priorityScore,
      ),
    );
  }
}
