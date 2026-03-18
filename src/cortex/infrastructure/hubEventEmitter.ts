import { EventEmitter, EventTypes } from '../../services/eventEmitter.js';

/**
 * Cortex Hub Event Emitter
 *
 * Bridges Cortex engine activity into the platform's domain_event spine.
 * Every execution, goal lifecycle event, agent dispatch, tool invocation,
 * workflow run, policy decision, and learning experience flows through here
 * into the hub feed, atlas, and reputation system.
 *
 * Designed for zero-failure-impact — all emit calls are fire-and-forget.
 * If domain_event is unavailable, execution continues unaffected.
 */
export class CortexHubEventEmitter {
  private emitter: EventEmitter | null = null;
  private logger: any;

  constructor(db?: any, logger?: any) {
    this.logger = logger || console;
    if (db) {
      try {
        this.emitter = new EventEmitter(db, logger);
      } catch {
        // domain_event table may not exist — degrade gracefully
      }
    }
  }

  private async safeEmit(
    eventType: string,
    aggregateType: string,
    aggregateId: string,
    eventData: Record<string, any>,
    options?: { actorId?: string; actorType?: 'person' | 'system'; correlationId?: string; causationId?: string },
  ): Promise<string | null> {
    if (!this.emitter) return null;
    try {
      return await this.emitter.emit(eventType, aggregateType, aggregateId, eventData, options);
    } catch {
      return null;
    }
  }

  /* ── Execution Lifecycle ──────────────────────────────── */

  async emitExecutionStarted(data: {
    executionId: string;
    planId: string;
    intentCategory: string;
    intentSub: string;
    taskCount: number;
    goalId: string;
    strategyVariant?: string | null;
    riskTier?: number;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_EXECUTION_STARTED,
      'cortex_execution',
      data.executionId,
      {
        plan_id: data.planId,
        intent_category: data.intentCategory,
        intent_sub: data.intentSub,
        task_count: data.taskCount,
        goal_id: data.goalId,
        strategy_variant: data.strategyVariant ?? null,
        risk_tier: data.riskTier ?? 0,
      },
      { actorType: 'system', correlationId: data.executionId },
    );
  }

  async emitExecutionCompleted(data: {
    executionId: string;
    goalId: string;
    completed: number;
    failed: number;
    skipped: number;
    total: number;
    durationMs?: number;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_EXECUTION_COMPLETED,
      'cortex_execution',
      data.executionId,
      {
        goal_id: data.goalId,
        completed: data.completed,
        failed: data.failed,
        skipped: data.skipped,
        total: data.total,
        duration_ms: data.durationMs,
      },
      { actorType: 'system', correlationId: data.executionId },
    );
  }

  async emitExecutionFailed(data: {
    executionId: string;
    goalId: string;
    reason: string;
    completed: number;
    total: number;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_EXECUTION_FAILED,
      'cortex_execution',
      data.executionId,
      {
        goal_id: data.goalId,
        reason: data.reason,
        completed: data.completed,
        total: data.total,
      },
      { actorType: 'system', correlationId: data.executionId },
    );
  }

  /* ── Goal Lifecycle ───────────────────────────────────── */

  async emitGoalCreated(data: {
    goalId: string;
    title: string;
    category: string;
    priority: string;
    parentGoalId?: string | null;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_GOAL_CREATED,
      'cortex_goal',
      data.goalId,
      {
        title: data.title,
        category: data.category,
        priority: data.priority,
        parent_goal_id: data.parentGoalId ?? null,
      },
      { actorType: 'system' },
    );
  }

  async emitGoalStarted(data: {
    goalId: string;
    agent: string;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_GOAL_STARTED,
      'cortex_goal',
      data.goalId,
      { agent: data.agent },
      { actorType: 'system' },
    );
  }

  async emitGoalProgress(data: {
    goalId: string;
    progressPct: number;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_GOAL_PROGRESS,
      'cortex_goal',
      data.goalId,
      { progress_pct: data.progressPct },
      { actorType: 'system' },
    );
  }

  async emitGoalCompleted(data: {
    goalId: string;
    title: string;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_GOAL_COMPLETED,
      'cortex_goal',
      data.goalId,
      { title: data.title },
      { actorType: 'system' },
    );
  }

  async emitGoalFailed(data: {
    goalId: string;
    error: string;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_GOAL_FAILED,
      'cortex_goal',
      data.goalId,
      { error: data.error },
      { actorType: 'system' },
    );
  }

  /* ── Agent Dispatch ───────────────────────────────────── */

  async emitAgentDispatched(data: {
    executionId: string;
    taskId: string;
    agentType: string;
    description: string;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_AGENT_DISPATCHED,
      'cortex_agent',
      data.taskId,
      {
        execution_id: data.executionId,
        agent_type: data.agentType,
        description: data.description,
      },
      { actorType: 'system', correlationId: data.executionId },
    );
  }

  async emitAgentCompleted(data: {
    executionId: string;
    taskId: string;
    agentType: string;
    success: boolean;
    summary: string;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_AGENT_COMPLETED,
      'cortex_agent',
      data.taskId,
      {
        execution_id: data.executionId,
        agent_type: data.agentType,
        success: data.success,
        summary: data.summary,
      },
      { actorType: 'system', correlationId: data.executionId },
    );
  }

  /* ── Tool Invocation ──────────────────────────────────── */

  async emitToolInvoked(data: {
    toolId: string;
    executionId?: string;
    actorId?: string;
    success: boolean;
    durationMs?: number;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_TOOL_INVOKED,
      'cortex_tool',
      data.toolId,
      {
        execution_id: data.executionId,
        success: data.success,
        duration_ms: data.durationMs,
      },
      { actorId: data.actorId, actorType: data.actorId ? 'person' : 'system', correlationId: data.executionId },
    );
  }

  /* ── Workflow ─────────────────────────────────────────── */

  async emitWorkflowStarted(data: {
    workflowId: string;
    workflowName: string;
    executionId?: string;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_WORKFLOW_STARTED,
      'cortex_workflow',
      data.workflowId,
      { workflow_name: data.workflowName, execution_id: data.executionId },
      { actorType: 'system', correlationId: data.executionId },
    );
  }

  async emitWorkflowCompleted(data: {
    workflowId: string;
    workflowName: string;
    success: boolean;
    stepsCompleted: number;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_WORKFLOW_COMPLETED,
      'cortex_workflow',
      data.workflowId,
      { workflow_name: data.workflowName, success: data.success, steps_completed: data.stepsCompleted },
      { actorType: 'system' },
    );
  }

  /* ── Policy ───────────────────────────────────────────── */

  async emitPolicyDecision(data: {
    decisionId: string;
    effect: 'allow' | 'deny';
    ruleId?: string;
    subject: string;
    action: string;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_POLICY_DECISION,
      'cortex_policy',
      data.decisionId,
      { effect: data.effect, rule_id: data.ruleId, subject: data.subject, action: data.action },
      { actorType: 'system' },
    );
  }

  /* ── Learning ─────────────────────────────────────────── */

  async emitLearningRecorded(data: {
    executionId: string;
    intentCategory: string;
    success: boolean;
    strategyVariant?: string | null;
    durationMs?: number;
  }): Promise<string | null> {
    return this.safeEmit(
      EventTypes.CORTEX_LEARNING_RECORDED,
      'cortex_learning',
      data.executionId,
      {
        intent_category: data.intentCategory,
        success: data.success,
        strategy_variant: data.strategyVariant ?? null,
        duration_ms: data.durationMs,
      },
      { actorType: 'system', correlationId: data.executionId },
    );
  }
}

export default CortexHubEventEmitter;
