// GoalEvaluator.ts
// Periodic goal intelligence — evaluates active goals against system state,
// detects stalled progress, recommends corrective actions, and triggers
// proactive workflows. This is the component that gives Cortex autonomy:
// instead of only reacting to events, the system evaluates whether its
// objectives are progressing and takes corrective action when they are not.

import type { GoalManager, Goal, GoalPriority } from './GoalManager.js';
import type { GoalScheduler } from './GoalScheduler.js';
import type { MemoryService } from '../memory/memoryService.js';
import type { CortexMemoryEngine } from '../core/MemoryEngine.js';

// ── Types ──

export interface GoalEvaluation {
  goal_id: string;
  title: string;
  status: string;
  progress_pct: number;
  verdict: 'progressing' | 'stalled' | 'at_risk' | 'blocked' | 'ready';
  reasons: string[];
  recommended_action: RecommendedAction | null;
  score: number;
}

export interface RecommendedAction {
  action: 'start' | 'escalate' | 'unblock' | 'trigger_workflow' | 'reassign' | 'cancel';
  target: string;
  reason: string;
  auto_execute: boolean;
  params?: Record<string, unknown>;
}

export interface EvaluationCycleResult {
  cycle_id: string;
  timestamp: string;
  evaluated: number;
  stalled: number;
  at_risk: number;
  actions_taken: number;
  actions_skipped: number;
  evaluations: GoalEvaluation[];
  promoted: number;
}

export interface GoalEvaluatorConfig {
  /** Minutes without progress before a goal is considered stalled */
  stall_threshold_minutes: number;
  /** Hours before deadline that triggers at_risk */
  deadline_warning_hours: number;
  /** Maximum number of goals to auto-promote per cycle */
  max_auto_promote: number;
  /** Whether to auto-execute recommended actions */
  auto_execute: boolean;
}

interface GoalEvaluatorLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
  error: (obj: Record<string, unknown>, msg: string) => void;
}

// ── Default Config ──

const DEFAULT_CONFIG: GoalEvaluatorConfig = {
  stall_threshold_minutes: 30,
  deadline_warning_hours: 2,
  max_auto_promote: 3,
  auto_execute: true,
};

// ── Evaluator ──

export class GoalEvaluator {
  private readonly goalManager: GoalManager;
  private readonly goalScheduler: GoalScheduler;
  private readonly memoryService: MemoryService | null;
  private readonly memoryEngine: CortexMemoryEngine | null;
  private readonly config: GoalEvaluatorConfig;
  private readonly logger: GoalEvaluatorLogger;

  private cycleCount = 0;

  constructor(
    goalManager: GoalManager,
    goalScheduler: GoalScheduler,
    opts?: {
      memoryService?: MemoryService;
      memoryEngine?: CortexMemoryEngine;
      config?: Partial<GoalEvaluatorConfig>;
      logger?: GoalEvaluatorLogger;
    },
  ) {
    this.goalManager = goalManager;
    this.goalScheduler = goalScheduler;
    this.memoryService = opts?.memoryService ?? null;
    this.memoryEngine = opts?.memoryEngine ?? null;
    this.config = { ...DEFAULT_CONFIG, ...opts?.config };
    this.logger = opts?.logger ?? { info() {}, warn() {}, error() {} };
  }

  /**
   * Run a full evaluation cycle. Returns a summary of all evaluations
   * and any actions taken.
   */
  tick(): EvaluationCycleResult {
    this.cycleCount++;
    const cycleId = `eval-${this.cycleCount}-${Date.now()}`;
    const now = Date.now();

    // 1. Check deadlines (delegate to scheduler)
    const overdueBlocked = this.goalScheduler.checkDeadlines();

    // 2. Evaluate all active goals (in_progress, scheduled, blocked)
    const activeGoals = this.goalManager.getActive();
    const evaluations: GoalEvaluation[] = [];

    for (const goal of activeGoals) {
      evaluations.push(this.evaluateGoal(goal, now));
    }

    // 3. Evaluate pending goals that are ready to start
    const executable = this.goalManager.getExecutable(this.config.max_auto_promote * 2);
    for (const goal of executable) {
      evaluations.push(this.evaluateGoal(goal, now));
    }

    // 4. Execute recommended actions
    let actionsTaken = 0;
    let actionsSkipped = 0;
    let promoted = 0;

    if (this.config.auto_execute) {
      // Promote top-scored ready goals
      const readyGoals = evaluations
        .filter((e) => e.verdict === 'ready')
        .sort((a, b) => b.score - a.score)
        .slice(0, this.config.max_auto_promote);

      for (const evaluation of readyGoals) {
        try {
          this.goalManager.start(evaluation.goal_id);
          promoted++;
          actionsTaken++;
          this.logger.info(
            { goal_id: evaluation.goal_id, title: evaluation.title, score: evaluation.score },
            'GoalEvaluator auto-promoted goal to in_progress',
          );
        } catch {
          actionsSkipped++;
        }
      }

      // Execute other recommended actions
      for (const evaluation of evaluations) {
        if (!evaluation.recommended_action) continue;
        if (evaluation.verdict === 'ready') continue; // Already handled above
        if (!evaluation.recommended_action.auto_execute) {
          actionsSkipped++;
          continue;
        }

        try {
          this.executeAction(evaluation.goal_id, evaluation.recommended_action);
          actionsTaken++;
        } catch {
          actionsSkipped++;
        }
      }
    }

    // 5. Record cycle in memory
    //    Note: Goal re-entry into the brain pipeline is handled by the CortexEngine's
    //    generateGoalTasks() method, which converts evaluations into CortexTasks that
    //    flow through processTask() — the unified intelligence spine.
    const stalledCount = evaluations.filter((e) => e.verdict === 'stalled').length;
    const atRiskCount = evaluations.filter((e) => e.verdict === 'at_risk').length;

    if (this.memoryService) {
      this.memoryService.recordEvent({
        event_type: 'goal_evaluation_cycle',
        raw: {
          cycle_id: cycleId,
          evaluated: evaluations.length,
          stalled: stalledCount,
          at_risk: atRiskCount,
          actions_taken: actionsTaken,
          promoted,
          overdue_blocked: overdueBlocked,
        },
      }, 'goal_evaluator');
    }

    if (stalledCount > 0 || atRiskCount > 0) {
      this.logger.warn(
        { cycle_id: cycleId, stalled: stalledCount, at_risk: atRiskCount, promoted },
        'GoalEvaluator detected goals needing attention',
      );
    } else {
      this.logger.info(
        { cycle_id: cycleId, evaluated: evaluations.length, promoted },
        'GoalEvaluator cycle completed',
      );
    }

    return {
      cycle_id: cycleId,
      timestamp: new Date().toISOString(),
      evaluated: evaluations.length,
      stalled: stalledCount,
      at_risk: atRiskCount,
      actions_taken: actionsTaken,
      actions_skipped: actionsSkipped,
      evaluations,
      promoted,
    };
  }

  /**
   * Evaluate a single goal against current system state.
   */
  evaluateGoal(goal: Goal, now = Date.now()): GoalEvaluation {
    const reasons: string[] = [];
    let score = 0;
    let verdict: GoalEvaluation['verdict'] = 'progressing';
    let action: RecommendedAction | null = null;

    // ── Pending + dependencies met → ready to start ──
    if (goal.status === 'pending') {
      const depsMet = this.goalManager.areDependenciesMet(goal.goal_id);
      if (depsMet) {
        verdict = 'ready';
        score = this.priorityScore(goal.priority);
        reasons.push('Dependencies met, ready to start');

        // Deadline urgency boost
        if (goal.deadline_at) {
          const hoursUntil = (new Date(goal.deadline_at).getTime() - now) / (1000 * 60 * 60);
          if (hoursUntil < this.config.deadline_warning_hours) {
            score += 200;
            reasons.push(`Deadline in ${Math.round(hoursUntil * 10) / 10}h — urgent`);
          }
        }

        action = {
          action: 'start',
          target: goal.goal_id,
          reason: 'All dependencies met, goal ready for execution',
          auto_execute: true,
        };
      } else {
        reasons.push('Waiting on dependencies');
        verdict = 'blocked';
      }

      return { goal_id: goal.goal_id, title: goal.title, status: goal.status, progress_pct: goal.progress_pct, verdict, reasons, recommended_action: action, score };
    }

    // ── Blocked goals ──
    if (goal.status === 'blocked') {
      verdict = 'blocked';
      const depsMet = this.goalManager.areDependenciesMet(goal.goal_id);
      if (depsMet) {
        reasons.push('Dependencies now met — can be unblocked');
        action = {
          action: 'unblock',
          target: goal.goal_id,
          reason: 'Blocking dependencies resolved',
          auto_execute: true,
        };
      } else {
        reasons.push('Still blocked on dependencies');
      }

      // Check if blocked too long
      const updatedAt = new Date(goal.updated_at).getTime();
      const blockedMinutes = (now - updatedAt) / (1000 * 60);
      if (blockedMinutes > this.config.stall_threshold_minutes * 2) {
        reasons.push(`Blocked for ${Math.round(blockedMinutes)}min — consider escalation`);
        if (!action) {
          action = {
            action: 'escalate',
            target: goal.goal_id,
            reason: `Blocked for ${Math.round(blockedMinutes)} minutes`,
            auto_execute: false,
          };
        }
      }

      return { goal_id: goal.goal_id, title: goal.title, status: goal.status, progress_pct: goal.progress_pct, verdict, reasons, recommended_action: action, score };
    }

    // ── Active goals (in_progress, scheduled) ──

    // Check for stall: no progress update within threshold
    const updatedAt = new Date(goal.updated_at).getTime();
    const minutesSinceUpdate = (now - updatedAt) / (1000 * 60);

    if (minutesSinceUpdate > this.config.stall_threshold_minutes && goal.progress_pct < 100) {
      verdict = 'stalled';
      reasons.push(`No update for ${Math.round(minutesSinceUpdate)}min (threshold: ${this.config.stall_threshold_minutes}min)`);

      // Check memory for recent activity related to this goal
      const hasRecentActivity = this.checkGoalActivity(goal);
      if (hasRecentActivity) {
        reasons.push('Memory shows related system activity — may be progressing silently');
        verdict = 'progressing'; // Downgrade from stalled
      } else {
        // Recommend based on category
        action = this.recommendForStalledGoal(goal);
      }
    } else {
      reasons.push(`Last update ${Math.round(minutesSinceUpdate)}min ago, progress ${goal.progress_pct}%`);
    }

    // Check deadline proximity
    if (goal.deadline_at) {
      const deadlineMs = new Date(goal.deadline_at).getTime();
      const hoursUntil = (deadlineMs - now) / (1000 * 60 * 60);

      if (hoursUntil < 0) {
        verdict = 'at_risk';
        reasons.push(`Overdue by ${Math.round(-hoursUntil * 10) / 10}h`);
        if (!action) {
          action = {
            action: 'escalate',
            target: goal.goal_id,
            reason: 'Goal is overdue',
            auto_execute: false,
          };
        }
      } else if (hoursUntil < this.config.deadline_warning_hours) {
        if (verdict !== 'stalled') verdict = 'at_risk';
        reasons.push(`Deadline in ${Math.round(hoursUntil * 10) / 10}h`);
      }
    }

    // Check sub-goal completion ratio
    const subGoals = this.goalManager.getSubGoals(goal.goal_id);
    if (subGoals.length > 0) {
      const completed = subGoals.filter((g) => g.status === 'completed').length;
      const failed = subGoals.filter((g) => g.status === 'failed').length;
      reasons.push(`Sub-goals: ${completed}/${subGoals.length} done, ${failed} failed`);

      if (failed > 0 && completed + failed === subGoals.length) {
        // All sub-goals resolved but some failed
        verdict = 'at_risk';
        reasons.push('Some sub-goals failed — goal may not complete fully');
      }
    }

    score = this.priorityScore(goal.priority);
    if (verdict === 'stalled') score += 100;
    if (verdict === 'at_risk') score += 200;

    return {
      goal_id: goal.goal_id,
      title: goal.title,
      status: goal.status,
      progress_pct: goal.progress_pct,
      verdict,
      reasons,
      recommended_action: action,
      score,
    };
  }

  /**
   * Get a snapshot of goal health for use in reasoning decisions.
   * This is the Memory Leverage integration point — reasoning components
   * can call this to incorporate goal state into their assessments.
   */
  getGoalContext(): GoalContextSnapshot {
    const summary = this.goalManager.getSummary();
    const overdue = this.goalManager.getOverdue();
    const active = this.goalManager.getActive();

    const stalledGoals: string[] = [];
    const now = Date.now();
    for (const g of active) {
      const minutesSinceUpdate = (now - new Date(g.updated_at).getTime()) / (1000 * 60);
      if (minutesSinceUpdate > this.config.stall_threshold_minutes) {
        stalledGoals.push(g.goal_id);
      }
    }

    return {
      total: summary.total,
      active_count: active.length,
      overdue_count: overdue.length,
      stalled_count: stalledGoals.length,
      by_priority: summary.by_priority,
      has_critical: summary.by_priority.critical > 0,
      has_overdue: overdue.length > 0,
      stalled_goal_ids: stalledGoals,
      overdue_goal_ids: overdue.map((g) => g.goal_id),
    };
  }

  // ── Internal ──

  private checkGoalActivity(goal: Goal): boolean {
    if (!this.memoryEngine) return false;

    try {
      // Check if there are recent memory entries related to this goal's category
      const memories = this.memoryEngine.recall(`event:${goal.origin_event ?? goal.category}`, {
        limit: 5,
      });
      if (!memories || memories.length === 0) return false;

      // Check if any memory is recent (within stall threshold)
      const threshold = Date.now() - this.config.stall_threshold_minutes * 60 * 1000;
      return memories.some((m: { created_at?: string }) => {
        if (!m.created_at) return false;
        return new Date(m.created_at).getTime() > threshold;
      });
    } catch {
      return false;
    }
  }

  private recommendForStalledGoal(goal: Goal): RecommendedAction {
    // Category-specific recommendations
    switch (goal.category) {
      case 'asset_verification':
        return {
          action: 'trigger_workflow',
          target: 'asset_processing',
          reason: `Verification goal ${goal.goal_id} stalled — re-triggering asset processing`,
          auto_execute: true,
          params: { goalId: goal.goal_id, assetId: this.extractAssetId(goal) },
        };

      case 'security_event':
        return {
          action: 'escalate',
          target: goal.goal_id,
          reason: 'Security goal stalled — requires human attention',
          auto_execute: false,
        };

      case 'licensing_operation':
        return {
          action: 'trigger_workflow',
          target: 'license_issuance',
          reason: `Licensing goal ${goal.goal_id} stalled — re-triggering workflow`,
          auto_execute: true,
          params: { goalId: goal.goal_id },
        };

      case 'dataset_packaging':
        return {
          action: 'trigger_workflow',
          target: 'dataset_packaging',
          reason: `Dataset packaging goal ${goal.goal_id} stalled — re-triggering`,
          auto_execute: true,
          params: { goalId: goal.goal_id },
        };

      default:
        return {
          action: 'escalate',
          target: goal.goal_id,
          reason: `Goal stalled with no specific recovery workflow for category: ${goal.category}`,
          auto_execute: false,
        };
    }
  }

  private executeAction(goalId: string, action: RecommendedAction): void {
    switch (action.action) {
      case 'start':
        this.goalManager.start(goalId);
        break;

      case 'unblock':
        this.goalManager.schedule(goalId);
        break;

      case 'escalate':
        this.goalManager.block(goalId, action.reason);
        break;

      case 'trigger_workflow':
        // Record that a workflow should be triggered — the engine will pick this up
        // via memory service on its next event cycle
        if (this.memoryService) {
          this.memoryService.recordEvent({
            event_type: 'goal_workflow_trigger',
            raw: {
              goal_id: goalId,
              workflow: action.target,
              reason: action.reason,
              params: action.params,
            },
          }, 'goal_evaluator');
        }
        break;

      case 'cancel':
        this.goalManager.cancel(goalId);
        break;

      case 'reassign':
        // Mark as needing reassignment in context
        this.goalManager.block(goalId, `Reassignment needed: ${action.reason}`);
        break;
    }

    this.logger.info(
      { goal_id: goalId, action: action.action, target: action.target },
      'GoalEvaluator executed recommended action',
    );
  }

  private extractAssetId(goal: Goal): string | undefined {
    try {
      const ctx = JSON.parse(goal.context_json || '{}');
      return ctx.entities?.master_id ?? ctx.entities?.asset_id ?? ctx.assetId;
    } catch {
      return undefined;
    }
  }

  private priorityScore(priority: GoalPriority): number {
    switch (priority) {
      case 'critical': return 1000;
      case 'high': return 100;
      case 'medium': return 50;
      case 'low': return 10;
    }
  }
}

// ── Goal Context for Reasoning Integration ──

export interface GoalContextSnapshot {
  total: number;
  active_count: number;
  overdue_count: number;
  stalled_count: number;
  by_priority: Record<GoalPriority, number>;
  has_critical: boolean;
  has_overdue: boolean;
  stalled_goal_ids: string[];
  overdue_goal_ids: string[];
}
