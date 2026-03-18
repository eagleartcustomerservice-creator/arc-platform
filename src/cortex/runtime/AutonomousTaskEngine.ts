// AutonomousTaskEngine.ts
// Orchestrates complex multi-step requests through the full Cortex pipeline.
//
// Bridges the gap between single-shot processTask() calls and multi-step
// plans that require decomposition, supervised execution, progress tracking,
// and result aggregation.
//
// Flow:
//   1. User request → IntentRouter classifies intent
//   2. TaskPlanner decomposes intent into ordered subtasks
//   3. GoalManager creates parent goal + sub-goals for tracking
//   4. ExecutionController supervises the execution
//   5. Each subtask runs through dispatchToAgent()
//   6. Results aggregate into a coherent response
//   7. Goal progress updates on each subtask completion

import { randomUUID } from 'node:crypto';
import type { RoutedIntent } from '../brain/intentRouter.js';
import type { TaskPlanner, TaskPlan, Task } from '../brain/taskPlanner.js';
import type { ExecutionController } from '../brain/executionController.js';
import type { GoalManager, Goal } from '../goals/GoalManager.js';
import type { AgentResult } from '../agents/index.js';
import type { StrategicPlanner, StrategicPlanResult } from '../planning/StrategicPlanner.js';
import type { AdaptiveLearningEngine } from '../learning/AdaptiveLearningEngine.js';
import type { MultiAgentOrchestrator } from '../orchestration/MultiAgentOrchestrator.js';
import { scheduleBatches } from '../orchestration/MultiAgentOrchestrator.js';

// ── Types ──

export interface AutonomousExecution {
  execution_id: string;
  plan: TaskPlan;
  strategy_variant: string | null;
  strategy_score: number | null;
  goal_id: string;
  supervision_id: string | null;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  subtask_results: SubtaskResult[];
  started_at: string;
  completed_at: string | null;
  summary: string;
}

export interface SubtaskResult {
  task_id: string;
  description: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  agent_result: AgentResult | null;
  started_at: string | null;
  completed_at: string | null;
  error: string | null;
}

export interface ExecutionProgress {
  execution_id: string;
  goal_id: string;
  total_subtasks: number;
  completed: number;
  failed: number;
  skipped: number;
  progress_pct: number;
  status: string;
  current_step: string | null;
}

type AgentDispatcher = (intent: RoutedIntent, traceId?: string) => Promise<AgentResult | null>;

interface ATELogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
  error: (obj: Record<string, unknown>, msg: string) => void;
}

interface AutonomousTaskEngineDeps {
  taskPlanner: TaskPlanner;
  executionController: ExecutionController;
  goalManager: GoalManager;
  dispatchAgent: AgentDispatcher;
  logger: ATELogger;
  strategicPlanner?: StrategicPlanner;
  learningEngine?: AdaptiveLearningEngine;
  orchestrator?: MultiAgentOrchestrator;
}

// ── Complexity Heuristics ──

/**
 * Determine whether an intent is complex enough to warrant multi-step
 * autonomous execution vs. single-shot processing.
 */
export function isComplexIntent(intent: RoutedIntent): boolean {
  const text = intent.parameters?.text as string ?? intent.parameters?.message as string ?? '';

  // Informational queries should NOT be routed to autonomous execution
  // These patterns indicate the user is asking for information, not performing operations
  const informationalKeywords = /\b(describe|explain|what\s|tell\s+me|how\s+(?:does|do|is)|define|give|show|list|get|fetch|retrieve|read|view|display|summary|overview)\b/i;
  if (informationalKeywords.test(text)) {
    return false; // Conversational response, not autonomous execution
  }

  // Multi-entity operations are always complex
  const entityCount = Object.keys(intent.entities).filter((k) => intent.entities[k]).length;
  if (entityCount >= 2) return true;

  // Certain categories are complex ONLY if they involve actions, not descriptions
  const operationalKeywords = /\b(grant|revoke|create|issue|generate|execute|submit|process|approve|deploy|migrate|configure)\b/i;
  const complexCategories = ['asset_verification', 'licensing_operation', 'security_event'];
  if (complexCategories.includes(intent.category) && operationalKeywords.test(text)) {
    return true;
  }

  // Keywords that indicate multi-step intent (excluding "analyze" which could be informational)
  const complexKeywords = /\b(all|batch|every|scan|verify|investigate|report|process|automate|batch.?process)\b/i;
  if (complexKeywords.test(text)) return true;

  return false;
}

// ── Engine ──

export class AutonomousTaskEngine {
  private readonly taskPlanner: TaskPlanner;
  private readonly executionController: ExecutionController;
  private readonly goalManager: GoalManager;
  private readonly dispatchAgent: AgentDispatcher;
  private readonly logger: ATELogger;
  private readonly strategicPlanner: StrategicPlanner | null;
  private readonly learningEngine: AdaptiveLearningEngine | null;
  private readonly orchestrator: MultiAgentOrchestrator | null;

  /** Active executions indexed by execution_id */
  private readonly executions = new Map<string, AutonomousExecution>();

  constructor(deps: AutonomousTaskEngineDeps) {
    this.taskPlanner = deps.taskPlanner;
    this.executionController = deps.executionController;
    this.goalManager = deps.goalManager;
    this.dispatchAgent = deps.dispatchAgent;
    this.logger = deps.logger;
    this.strategicPlanner = deps.strategicPlanner ?? null;
    this.learningEngine = deps.learningEngine ?? null;
    this.orchestrator = deps.orchestrator ?? null;
  }

  /**
   * Execute a complex intent as a supervised, multi-step autonomous plan.
   *
   * Returns an aggregated AgentResult with combined summary and actions from
   * all subtasks. The caller doesn't need to know about the internal decomposition.
   */
  async execute(intent: RoutedIntent, traceId?: string): Promise<AgentResult> {
    const executionId = randomUUID();
    const trace = traceId ?? executionId;

    // 1. Generate execution plan — use strategic planner if available
    let plan: TaskPlan;
    let strategyVariant: string | null = null;
    let strategyScore: number | null = null;
    let strategicResult: StrategicPlanResult | null = null;

    if (this.strategicPlanner) {
      try {
        strategicResult = this.strategicPlanner.plan(intent);
        plan = strategicResult.selected.plan;
        strategyVariant = strategicResult.selected.variant;
        strategyScore = strategicResult.selected.score;
        this.logger.info(
          {
            variant: strategyVariant,
            score: strategyScore,
            candidates: strategicResult.strategies.length,
          },
          'Strategic planner selected execution strategy',
        );
      } catch {
        // Fall back to direct TaskPlanner
        plan = this.taskPlanner.plan(intent);
      }
    } else {
      plan = this.taskPlanner.plan(intent);
    }

    if (plan.tasks.length === 0) {
      return {
        agent: 'autonomous',
        success: false,
        actions: ['empty_plan'],
        summary: 'No executable tasks generated for this request',
      };
    }

    // 2. Check policy preflight
    if (plan.policy_preflight?.effect === 'deny') {
      return {
        agent: 'autonomous',
        success: false,
        actions: ['policy_denied'],
        summary: `Request denied by policy: ${plan.policy_preflight.reason_codes.join(', ')}`,
        data: { plan_id: plan.plan_id, policy: plan.policy_preflight },
      };
    }

    // 3. Create tracking goal
    const goal = this.goalManager.create({
      title: `Autonomous: ${intent.category}/${intent.sub_category}`,
      description: `Multi-step execution plan with ${plan.tasks.length} subtasks`,
      category: intent.category,
      priority: plan.estimated_risk_tier >= 1 ? 'high' : 'medium',
      origin_intent: `${intent.category}/${intent.sub_category}`,
      context: {
        type: 'autonomous_execution',
        execution_id: executionId,
        plan_id: plan.plan_id,
        entities: intent.entities,
        task_count: plan.tasks.length,
      },
    });
    this.goalManager.updatePlan(goal.goal_id, plan.plan_id);
    this.goalManager.start(goal.goal_id, 'autonomous_task_engine');

    // 4. Start supervision
    let supervisionId: string | null = null;
    try {
      const supervised = this.executionController.supervise(
        executionId, plan.plan_id, trace,
      );
      supervisionId = supervised.supervision_id;
    } catch {
      // Supervision is non-critical
    }

    // 5. Initialize execution record
    const execution: AutonomousExecution = {
      execution_id: executionId,
      plan,
      strategy_variant: strategyVariant,
      strategy_score: strategyScore,
      goal_id: goal.goal_id,
      supervision_id: supervisionId,
      status: 'running',
      subtask_results: plan.tasks.map((t) => ({
        task_id: t.id,
        description: t.description,
        status: 'pending',
        agent_result: null,
        started_at: null,
        completed_at: null,
        error: null,
      })),
      started_at: new Date().toISOString(),
      completed_at: null,
      summary: '',
    };
    this.executions.set(executionId, execution);

    this.logger.info(
      {
        execution_id: executionId,
        goal_id: goal.goal_id,
        plan_id: plan.plan_id,
        task_count: plan.tasks.length,
        risk_tier: plan.estimated_risk_tier,
      },
      'Autonomous execution started',
    );

    // 6. Execute subtasks — parallel via orchestrator or sequential fallback
    const allActions: string[] = ['autonomous_plan_created'];
    if (strategyVariant) allActions.push(`strategy:${strategyVariant}`);
    const allData: Record<string, unknown> = {
      execution_id: executionId,
      plan_id: plan.plan_id,
      strategy_variant: strategyVariant,
      strategy_score: strategyScore,
      strategies_evaluated: strategicResult?.strategies.length ?? 1,
    };
    let overallSuccess = true;

    // Check if parallel execution is possible (orchestrator ready + parallelizable DAG)
    const batches = scheduleBatches(plan.tasks);
    const isParallelizable = this.orchestrator?.isReady && batches.some((b) => b.length > 1);

    if (isParallelizable && this.orchestrator) {
      // ── Parallel execution via MultiAgentOrchestrator ──
      allActions.push('execution_mode:parallel');
      allData.execution_mode = 'parallel';

      const orchResult = await this.orchestrator.execute(plan.tasks, intent, trace);

      // Map orchestrated results back to subtask tracking
      const taskIdxMap = new Map(plan.tasks.map((t, i) => [t.id, i]));
      for (const orchItem of orchResult.results) {
        const idx = taskIdxMap.get(orchItem.task_id);
        if (idx == null) continue;
        const sub = execution.subtask_results[idx];
        sub.status = orchItem.status === 'completed' ? 'completed'
          : orchItem.status === 'skipped' ? 'skipped' : 'failed';
        sub.agent_result = orchItem.agent_result;
        sub.error = orchItem.error;
        sub.started_at = orchItem.started_at;
        sub.completed_at = orchItem.completed_at;
        if (orchItem.agent_result?.actions) {
          allActions.push(...orchItem.agent_result.actions);
        }
      }

      overallSuccess = orchResult.success;
      allData.parallel_tasks = orchResult.parallel_tasks;
      allData.batches = orchResult.batches_executed;

      // Notify supervision
      if (supervisionId) {
        for (const orchItem of orchResult.results) {
          try {
            if (orchItem.status === 'completed') {
              this.executionController.onStepComplete(supervisionId, orchItem.task_id, orchItem.agent_result);
            } else if (orchItem.status === 'failed') {
              this.executionController.onStepFailure(supervisionId, orchItem.task_id, orchItem.error ?? 'failed');
            }
          } catch { /* non-critical */ }
        }
      }

      // Update goal progress
      try {
        this.goalManager.updateProgress(goal.goal_id, overallSuccess ? 100 : 50);
      } catch { /* non-critical */ }
    } else {
      // ── Sequential execution (original path) ──
      allActions.push('execution_mode:sequential');
      allData.execution_mode = 'sequential';

      for (let i = 0; i < plan.tasks.length; i++) {
        const task = plan.tasks[i];
        const subtaskResult = execution.subtask_results[i];

        // Check if execution was cancelled
        if (execution.status === 'cancelled') {
          subtaskResult.status = 'skipped';
          continue;
        }

        subtaskResult.status = 'running';
        subtaskResult.started_at = new Date().toISOString();

        try {
          // Build a scoped intent for this subtask
          const subtaskIntent: RoutedIntent = {
            ...intent,
            sub_category: task.verb ?? intent.sub_category,
            suggested_verb: task.verb ?? intent.suggested_verb,
            parameters: { ...intent.parameters, ...task.params },
          };

          // Dispatch to agent
          const result = await this.dispatchAgent(subtaskIntent, trace);

          subtaskResult.agent_result = result;
          subtaskResult.completed_at = new Date().toISOString();

          if (result?.success !== false) {
            subtaskResult.status = 'completed';
            allActions.push(...(result?.actions ?? []));

            // Notify supervision of step success
            if (supervisionId) {
              try {
                this.executionController.onStepComplete(supervisionId, task.id, result);
              } catch { /* non-critical */ }
            }
          } else {
            subtaskResult.status = 'failed';
            subtaskResult.error = result?.summary ?? 'Agent returned failure';

            // Notify supervision of step failure — may trigger escalation
            if (supervisionId) {
              try {
                const decision = this.executionController.onStepFailure(
                  supervisionId, task.id, subtaskResult.error,
                );
                if (decision.action === 'abort') {
                  execution.status = 'cancelled';
                  overallSuccess = false;
                  allActions.push('execution_aborted');
                  break;
                }
              } catch { /* non-critical */ }
            }

            if (!task.can_skip_on_failure) {
              overallSuccess = false;
              allActions.push(`subtask_failed:${task.description}`);
              break;
            }
            allActions.push(`subtask_skipped:${task.description}`);
          }
        } catch (err: unknown) {
          subtaskResult.status = 'failed';
          subtaskResult.error = (err as Error).message;
          subtaskResult.completed_at = new Date().toISOString();

          if (supervisionId) {
            try {
              this.executionController.onStepFailure(
                supervisionId, task.id, (err as Error).message,
              );
            } catch { /* non-critical */ }
          }

          if (!task.can_skip_on_failure) {
            overallSuccess = false;
            allActions.push(`subtask_error:${task.description}`);
            break;
          }
        }

        // Update goal progress
        const completedCount = execution.subtask_results.filter(
          (r) => r.status === 'completed' || r.status === 'failed' || r.status === 'skipped',
        ).length;
        const progressPct = Math.round((completedCount / plan.tasks.length) * 100);
        try {
          this.goalManager.updateProgress(goal.goal_id, progressPct);
        } catch { /* non-critical */ }
      }
    }

    // 7. Finalize
    execution.completed_at = new Date().toISOString();
    execution.status = overallSuccess ? 'completed' : 'failed';

    const completed = execution.subtask_results.filter((r) => r.status === 'completed').length;
    const failed = execution.subtask_results.filter((r) => r.status === 'failed').length;
    const skipped = execution.subtask_results.filter((r) => r.status === 'skipped').length;

    execution.summary = `Executed ${completed}/${plan.tasks.length} subtasks`
      + (failed > 0 ? `, ${failed} failed` : '')
      + (skipped > 0 ? `, ${skipped} skipped` : '');

    // Close goal
    try {
      if (overallSuccess) {
        this.goalManager.complete(goal.goal_id, { execution_id: executionId, subtask_results: execution.subtask_results });
      } else {
        this.goalManager.fail(goal.goal_id, execution.summary);
      }
    } catch { /* non-critical */ }

    // Close supervision
    if (supervisionId) {
      try {
        if (overallSuccess) {
          this.executionController.complete(supervisionId);
        } else {
          this.executionController.abort(supervisionId, execution.summary);
        }
      } catch { /* non-critical */ }
    }

    // Collect subtask data
    allData.subtask_results = execution.subtask_results.map((r) => ({
      task_id: r.task_id,
      description: r.description,
      status: r.status,
      summary: r.agent_result?.summary ?? null,
      error: r.error,
    }));
    allData.goal_id = goal.goal_id;
    allData.completed = completed;
    allData.failed = failed;
    allData.skipped = skipped;

    this.logger.info(
      {
        execution_id: executionId,
        goal_id: goal.goal_id,
        success: overallSuccess,
        completed,
        failed,
        skipped,
        total: plan.tasks.length,
      },
      'Autonomous execution finished',
    );

    // 8. Record learning experience
    if (this.learningEngine) {
      try {
        const durationMs = execution.completed_at && execution.started_at
          ? new Date(execution.completed_at).getTime() - new Date(execution.started_at).getTime()
          : undefined;
        this.learningEngine.recordExperience({
          execution_id: executionId,
          strategy_variant: strategyVariant,
          strategy_score: strategyScore,
          intent_category: intent.category,
          intent_sub: intent.sub_category,
          task_count: plan.tasks.length,
          completed_count: completed,
          failed_count: failed,
          skipped_count: skipped,
          success: overallSuccess,
          duration_ms: durationMs,
          error_summary: overallSuccess ? undefined : execution.summary,
        });
      } catch { /* learning is non-critical */ }
    }

    return {
      agent: 'autonomous',
      success: overallSuccess,
      actions: allActions,
      summary: execution.summary,
      data: allData,
    };
  }

  /**
   * Get progress of an active execution.
   */
  getProgress(executionId: string): ExecutionProgress | null {
    const execution = this.executions.get(executionId);
    if (!execution) return null;

    const completed = execution.subtask_results.filter((r) => r.status === 'completed').length;
    const failed = execution.subtask_results.filter((r) => r.status === 'failed').length;
    const skipped = execution.subtask_results.filter((r) => r.status === 'skipped').length;
    const running = execution.subtask_results.find((r) => r.status === 'running');

    return {
      execution_id: executionId,
      goal_id: execution.goal_id,
      total_subtasks: execution.subtask_results.length,
      completed,
      failed,
      skipped,
      progress_pct: Math.round(((completed + failed + skipped) / execution.subtask_results.length) * 100),
      status: execution.status,
      current_step: running?.description ?? null,
    };
  }

  /**
   * Cancel a running execution.
   */
  cancel(executionId: string): boolean {
    const execution = this.executions.get(executionId);
    if (!execution || execution.status !== 'running') return false;

    execution.status = 'cancelled';

    try {
      this.goalManager.cancel(execution.goal_id);
    } catch { /* non-critical */ }

    if (execution.supervision_id) {
      try {
        this.executionController.abort(execution.supervision_id, 'User cancelled');
      } catch { /* non-critical */ }
    }

    this.logger.info({ execution_id: executionId }, 'Autonomous execution cancelled');
    return true;
  }

  /**
   * List all active (running) executions.
   */
  getActive(): AutonomousExecution[] {
    return Array.from(this.executions.values()).filter((e) => e.status === 'running');
  }

  /**
   * Get a specific execution by ID.
   */
  getExecution(executionId: string): AutonomousExecution | null {
    return this.executions.get(executionId) ?? null;
  }

  /**
   * Get recent executions (completed + failed + cancelled).
   */
  getRecent(limit = 20): AutonomousExecution[] {
    return Array.from(this.executions.values())
      .filter((e) => e.status !== 'running')
      .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
      .slice(0, limit);
  }

  /**
   * Cleanup old execution records from memory.
   * Keeps the most recent N completed executions.
   */
  cleanup(keepRecent = 50): number {
    const all = Array.from(this.executions.entries())
      .filter(([, e]) => e.status !== 'running')
      .sort(([, a], [, b]) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));

    let removed = 0;
    for (let i = keepRecent; i < all.length; i++) {
      this.executions.delete(all[i][0]);
      removed++;
    }
    return removed;
  }
}
