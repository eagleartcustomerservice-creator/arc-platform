// cortexEngine.ts
// Runtime engine that bridges core EventBus → Cortex brain → agent dispatch.
//
// Three execution sources converge on a single processTask() intelligence spine:
//   1. External events  → EventBus → handleEvent() → taskFromEvent() → processTask()
//   2. Goal evaluations → GoalEvaluator.tick() → generateTasks() → processTask()
//   3. User requests    → processUserRequest(text) → taskFromEvent() → processTask()
//
// The reasoning engine never needs to know where work came from.

import { randomUUID } from 'node:crypto';
import type { EventBus } from '../../core/events/eventBus.js';
import type { ArcEvent } from '../../core/types/arcEvent.js';
import type { IntentRouter, RoutedIntent } from '../brain/intentRouter.js';
import type { TaskPlanner } from '../brain/taskPlanner.js';
import type { ReasoningEngine } from '../brain/reasoningEngine.js';
import type { ExecutionController } from '../brain/executionController.js';
import type { CortexMemoryEngine } from '../core/MemoryEngine.js';
import type { DecisionLogger } from '../infrastructure/decisionLogger.js';
import type { FraudAgent } from '../agents/fraudAgent.js';
import type { VerificationAgent } from '../agents/verificationAgent.js';
import type { LicensingAgent } from '../agents/licensingAgent.js';
import type { ConversationAgent } from '../agents/conversationAgent.js';
import type { CommandAgent } from '../agents/commandAgent.js';
import type { AgentResult } from '../agents/index.js';
import type { EventPayload } from '../domain/intent.js';
import { SystemEvents } from '../../core/events/systemEvents.js';
import { MemoryService } from '../memory/memoryService.js';
import { WorkflowEngine } from '../workflows/workflowEngine.js';
import type { GoalManager } from '../goals/GoalManager.js';
import type { GoalScheduler } from '../goals/GoalScheduler.js';
import type { GoalEvaluator } from '../goals/GoalEvaluator.js';
import type { CortexTelemetry } from '../infrastructure/telemetry.js';
import type { CortexKernel } from '../kernel/CortexKernel.js';
import { createTrace, startSpan, finalizeTrace } from '../kernel/tracing.js';
import { type CortexTask, taskFromEvent, taskFromGoal } from '../brain/taskTypes.js';
import type { GoalTaskGenerator } from '../goals/GoalTaskGenerator.js';
import type { GraphMemoryBridge } from '../knowledge/GraphMemoryBridge.js';
import type { AutonomousTaskEngine } from './AutonomousTaskEngine.js';
import { isComplexIntent } from './AutonomousTaskEngine.js';
import type { CortexEventBus } from './CortexEventBus.js';
import type { CortexMetrics } from './cortexMetrics.js';
import type { AdaptiveLearningEngine } from '../learning/AdaptiveLearningEngine.js';

interface CortexEngineLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
  error: (obj: Record<string, unknown>, msg: string) => void;
}

export interface CortexEngineDeps {
  intentRouter: IntentRouter;
  taskPlanner: TaskPlanner;
  reasoningEngine: ReasoningEngine;
  executionController: ExecutionController;
  memoryEngine: CortexMemoryEngine;
  decisionLogger: DecisionLogger;
  agents: {
    fraud: FraudAgent;
    verification: VerificationAgent;
    licensing: LicensingAgent;
    conversation?: ConversationAgent;
    command?: CommandAgent;
  };
  logger: CortexEngineLogger;
  memoryService?: MemoryService;
  workflowEngine?: WorkflowEngine;
  goalManager?: GoalManager;
  goalScheduler?: GoalScheduler;
  goalEvaluator?: GoalEvaluator;
  telemetry?: CortexTelemetry;
  kernel?: CortexKernel;
  goalTaskGenerator?: GoalTaskGenerator;
  graphMemoryBridge?: GraphMemoryBridge;
  autonomousEngine?: AutonomousTaskEngine;
  cortexEventBus?: CortexEventBus;
  cortexMetrics?: CortexMetrics;
  learningEngine?: AdaptiveLearningEngine;
}

export class CortexEngine {
  private readonly intentRouter: IntentRouter;
  private readonly reasoningEngine: ReasoningEngine;
  private readonly memoryEngine: CortexMemoryEngine;
  private readonly decisionLogger: DecisionLogger;
  private readonly agents: CortexEngineDeps['agents'];
  private readonly logger: CortexEngineLogger;
  private readonly memoryService: MemoryService;
  private readonly workflowEngine: WorkflowEngine;
  private readonly goalManager: GoalManager | null;
  private readonly goalScheduler: GoalScheduler | null;
  private readonly goalEvaluator: GoalEvaluator | null;
  private readonly telemetry: CortexTelemetry | null;
  private readonly kernel: CortexKernel | null;
  private readonly goalTaskGenerator: GoalTaskGenerator | null;
  private readonly graphMemoryBridge: GraphMemoryBridge | null;
  private readonly autonomousEngine: AutonomousTaskEngine | null;
  private readonly cortexEventBus: CortexEventBus | null;
  private readonly cortexMetrics: CortexMetrics | null;
  private readonly learningEngine: AdaptiveLearningEngine | null;

  private _taskCount = 0;
  private unsubscribers: (() => void)[] = [];
  private goalTickTimer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(deps: CortexEngineDeps) {
    this.intentRouter = deps.intentRouter;
    this.reasoningEngine = deps.reasoningEngine;
    this.memoryEngine = deps.memoryEngine;
    this.decisionLogger = deps.decisionLogger;
    this.agents = deps.agents;
    this.logger = deps.logger;
    this.memoryService = deps.memoryService ?? new MemoryService();
    this.workflowEngine = deps.workflowEngine ?? new WorkflowEngine();
    this.goalManager = deps.goalManager ?? null;
    this.goalScheduler = deps.goalScheduler ?? null;
    this.goalEvaluator = deps.goalEvaluator ?? null;
    this.telemetry = deps.telemetry ?? null;
    this.kernel = deps.kernel ?? null;
    this.goalTaskGenerator = deps.goalTaskGenerator ?? null;
    this.graphMemoryBridge = deps.graphMemoryBridge ?? null;
    this.autonomousEngine = deps.autonomousEngine ?? null;
    this.cortexEventBus = deps.cortexEventBus ?? null;
    this.cortexMetrics = deps.cortexMetrics ?? null;
    this.learningEngine = deps.learningEngine ?? null;
  }

  /**
   * Late-bind the autonomous task engine to resolve circular construction dependency.
   * Called after CortexEngine is constructed, so ATE can reference engine.dispatchAgentPublic.
   */
  setAutonomousEngine(ate: AutonomousTaskEngine): void {
    (this as any).autonomousEngine = ate;
  }

  /** Subscribe to all system events on the given EventBus. */
  start(eventBus: EventBus): void {
    if (this.running) return;

    const eventTypes = Object.values(SystemEvents);
    for (const eventType of eventTypes) {
      const unsub = eventBus.subscribe(eventType, (event: ArcEvent) => this.handleEvent(event));
      this.unsubscribers.push(unsub);
    }

    // Start periodic goal evaluation tick (every 60s)
    // Goals generate tasks that enter the same processTask() spine as events
    if (this.goalEvaluator && !this.goalTickTimer) {
      this.goalTickTimer = setInterval(() => this.runGoalTick(), 60_000);
    }

    this.running = true;
    this.logger.info(
      { subscribedEvents: eventTypes.length, goalTick: !!this.goalEvaluator },
      'CortexEngine started — subscribed to system events',
    );
  }

  /** Unsubscribe from all events and shut down. */
  stop(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];
    if (this.goalTickTimer) {
      clearInterval(this.goalTickTimer);
      this.goalTickTimer = null;
    }
    this.running = false;
    this.logger.info({}, 'CortexEngine stopped');
  }

  get isRunning(): boolean {
    return this.running;
  }

  get memory(): MemoryService {
    return this.memoryService;
  }

  get goals(): GoalManager | null {
    return this.goalManager;
  }

  get scheduler(): GoalScheduler | null {
    return this.goalScheduler;
  }

  get evaluator(): GoalEvaluator | null {
    return this.goalEvaluator;
  }

  get metrics(): CortexTelemetry | null {
    return this.telemetry;
  }

  get autonomous(): AutonomousTaskEngine | null {
    return this.autonomousEngine;
  }

  /**
   * Public agent dispatch — allows AutonomousTaskEngine to invoke agents
   * through the same routing logic as the intelligence spine.
   */
  dispatchAgentPublic(intent: RoutedIntent, traceId?: string): Promise<AgentResult | null> {
    return this.dispatchToAgent(intent, traceId);
  }

  // ══════════════════════════════════════════════════════════════════
  //  User Request Entry Point — front door for user-facing prompts
  // ══════════════════════════════════════════════════════════════════

  /**
   * Public entry point for user text input.
   * Converts a user prompt into an EventPayload and routes it through the
   * full intelligence spine: intent → risk → agent → workflow → memory.
   *
   * Returns the agent result so the caller can render a response.
   */
  async processUserRequest(text: string, opts?: {
    person_id?: string;
    session_id?: string;
    force_autonomous?: boolean;
    conversation_history?: Array<{ role: string; content: string }>;
    confirmed?: boolean;
    pendingAction?: unknown;
  }): Promise<AgentResult> {
    const payload: Record<string, unknown> = {
      text,
      message: text,
      person_id: opts?.person_id,
      session_id: opts?.session_id,
      conversation_history: opts?.conversation_history,
      ...(opts?.confirmed !== undefined ? { confirmed: opts.confirmed } : {}),
      ...(opts?.pendingAction !== undefined ? { pendingAction: opts.pendingAction } : {}),
    };

    // Pre-classify to check if this is a complex multi-step request
    if (this.autonomousEngine) {
      try {
        const eventPayload = {
          source: 'user' as const,
          type: 'user_request',
          data: payload,
          timestamp: new Date().toISOString(),
        };
        const intent = this.intentRouter.route(eventPayload);

        if (opts?.force_autonomous || isComplexIntent(intent)) {
          this.logger.info(
            { category: intent.category, sub_category: intent.sub_category },
            'Routing to autonomous task engine for multi-step execution',
          );
          return this.autonomousEngine.execute(intent, randomUUID());
        }
      } catch {
        // Classification failure — fall through to standard processing
      }
    }

    const task = taskFromEvent('user_request', payload, 'user');

    // Process through the intelligence spine (same as events and goals)
    await this.processTask(task);

    // Retrieve the latest recorded result from memory for the caller
    const recentEvents = this.memoryService.getRecentEvents(1);
    const latest = recentEvents[0];
    const latestPayload = latest?.payload as Record<string, unknown> | undefined;
    const agentSummary = latestPayload
      ? String(latestPayload.agent_result ?? 'Request processed')
      : 'Request processed';
    const agentData = latestPayload?.agent_data as Record<string, unknown> | undefined;

    return {
      agent: 'cortex',
      success: true,
      actions: ['processed_user_request'],
      summary: agentSummary,
      data: { trace: latest?.id, ...agentData },
    };
  }

  // ══════════════════════════════════════════════════════════════════
  //  Event Entry Point — converts ArcEvent → CortexTask → processTask
  // ══════════════════════════════════════════════════════════════════

  /** Thin adapter: convert external event to unified task and process. */
  private async handleEvent(event: ArcEvent): Promise<void> {
    // Record asset memory for asset-related events (pre-processing)
    this.recordAssetMemory(event);

    // Convert to unified task
    const payload = (typeof event.payload === 'object' && event.payload !== null
      ? event.payload
      : { raw: event.payload }) as Record<string, unknown>;

    const task = taskFromEvent(event.type, payload, event.source);

    // Process through the intelligence spine
    await this.processTask(task);
  }

  // ══════════════════════════════════════════════════════════════════
  //  Goal Tick — evaluates goals, generates tasks, processes them
  // ══════════════════════════════════════════════════════════════════

  private async runGoalTick(): Promise<void> {
    if (!this.goalEvaluator) return;

    try {
      const result = this.goalEvaluator.tick();
      const tasks = this.generateGoalTasks(result);

      // Update goal status metrics
      if (this.cortexMetrics && this.goalManager) {
        try {
          const active = this.goalManager.getActive();
          const counts: Record<string, number> = {};
          for (const g of active) {
            counts[g.status] = (counts[g.status] ?? 0) + 1;
          }
          this.cortexMetrics.updateGoalCounts(counts);
        } catch { /* non-critical */ }
      }

      // Phase 2: Generate work tasks from active goals (e.g. verify_new_assets)
      if (this.goalTaskGenerator && this.goalManager) {
        const activeGoals = this.goalManager.getActive();
        const workTasks = this.goalTaskGenerator.generateTasks(activeGoals);
        tasks.push(...workTasks);
      }

      // Process each goal-generated task through the same intelligence spine
      for (const task of tasks) {
        try {
          await this.processTask(task);
        } catch (err: unknown) {
          this.logger.error(
            { task_id: task.id, goal_id: task.goal_id, error: (err as Error).message },
            'Goal task processing failed',
          );
        }
      }

      if (result.stalled > 0 || result.at_risk > 0 || result.promoted > 0 || tasks.length > 0) {
        this.logger.info(
          {
            cycle: result.cycle_id,
            evaluated: result.evaluated,
            stalled: result.stalled,
            at_risk: result.at_risk,
            promoted: result.promoted,
            tasks_generated: tasks.length,
          },
          'Goal evaluation cycle completed',
        );
      }
    } catch (err: unknown) {
      this.logger.error(
        { error: (err as Error).message },
        'Goal evaluation tick failed',
      );
    }
  }

  /**
   * Convert goal evaluation results into CortexTasks.
   * Each actionable evaluation becomes a task that enters the brain pipeline.
   */
  private generateGoalTasks(
    evalResult: { evaluations: Array<{ goal_id: string; verdict: string; title: string; score: number; recommended_action: { action: string; target: string; params?: Record<string, unknown> } | null }> },
  ): CortexTask[] {
    const tasks: CortexTask[] = [];

    for (const evaluation of evalResult.evaluations) {
      if (!evaluation.recommended_action) continue;

      if (evaluation.verdict === 'ready') {
        tasks.push(taskFromGoal(
          evaluation.goal_id,
          'goal_task_ready',
          {
            title: evaluation.title,
            recommended_action: evaluation.recommended_action,
          },
          evaluation.score,
        ));
      }

      if (evaluation.verdict === 'stalled' && evaluation.recommended_action.action === 'trigger_workflow') {
        tasks.push(taskFromGoal(
          evaluation.goal_id,
          'goal_stalled_recovery',
          {
            title: evaluation.title,
            workflow: evaluation.recommended_action.target,
            workflow_params: evaluation.recommended_action.params ?? {},
          },
          evaluation.score,
        ));
      }
    }

    return tasks;
  }

  // ══════════════════════════════════════════════════════════════════
  //  Intelligence Spine — unified processing for all task sources
  // ══════════════════════════════════════════════════════════════════

  /**
   * Central intelligence pipeline. Both events and goals converge here.
   *
   * Pipeline: memory → classify → assess risk → dispatch agent → trigger workflow
   *           → update goal → record memory → log decision → finalize trace
   */
  private async processTask(task: CortexTask): Promise<void> {
    const pipelineStart = performance.now();
    let pipelineSuccess = true;

    // Create trace — one ID that ties the entire pipeline together
    const trace = createTrace('engine');

    try {
      // 1. Record task in persistent memory (pre-classification)
      this.memoryService.recordEvent(
        { event_type: task.type, raw: task.payload },
        task.source,
      );

      // 2. Build EventPayload for IntentRouter (works for both sources)
      const payload = this.toEventPayload(task);

      // 3. Retrieve memory context for decision enrichment
      const recentEvents = this.memoryService.getRecentEvents(10);
      const goalContext = this.goalEvaluator?.getGoalContext() ?? null;

      // 4. Route through IntentRouter
      const finishRouting = startSpan(trace, 'intent_routing', { task_type: task.type, source: task.source });
      this.telemetry?.startStage('intent_routing', task.type);
      const intent = this.intentRouter.route(payload);
      finishRouting('ok', { category: intent.category, confidence: intent.confidence });

      // 5a. Query graph risk context if bridge available
      let graphContext: {
        neighbor_count: number;
        flagged_neighbors: number;
        relationship_types: string[];
        fraud_memories: number;
        verification_memories: number;
      } | null = null;
      if (this.graphMemoryBridge) {
        try {
          const entityId = this.extractEntityId(intent);
          if (entityId) {
            graphContext = this.graphMemoryBridge.getEntityRiskContext(entityId);
          }
        } catch { /* graph context is non-critical */ }
      }

      // 5b. Assess risk — enriched with memory, goal, and graph context
      const finishRisk = startSpan(trace, 'risk_assessment', { task_type: task.type });
      this.telemetry?.startStage('risk_assessment', task.type);
      const risk = this.reasoningEngine.assessRisk(intent, {
        recent_event_count: recentEvents.length,
        recent_event_types: recentEvents.slice(0, 5).map(
          (r) => String((r.payload as Record<string, unknown>)?.event_type ?? 'unknown'),
        ),
        goal_context: goalContext,
        graph_context: graphContext,
      });
      finishRisk('ok', { risk_level: risk.overall_risk });

      // 6. Dispatch to appropriate agent
      const finishAgent = startSpan(trace, 'agent_dispatch', { task_type: task.type });
      const agentDispatchStart = performance.now();
      const agentResult = await this.dispatchToAgent(intent, trace.trace_id);
      const agentDuration = performance.now() - agentDispatchStart;
      finishAgent(
        agentResult?.success !== false ? 'ok' : 'error',
        { agent: agentResult?.agent ?? 'none' },
      );
      if (agentResult && this.telemetry) {
        this.telemetry.recordAgentCall(
          agentResult.agent, Math.round(agentDuration * 100) / 100,
          agentResult.success, task.type,
        );
      }

      // 6a-metrics. Record task dispatch in Prometheus metrics
      if (this.cortexMetrics) {
        try { this.cortexMetrics.incTasksDispatched(intent.category); } catch { /* non-critical */ }
      }

      // 6a-emit. Broadcast agent dispatch event to SSE subscribers
      if (agentResult && this.cortexEventBus) {
        try {
          this.cortexEventBus.publish('agent:dispatched', {
            agent: agentResult.agent,
            success: agentResult.success,
            task_type: task.type,
            trace_id: trace.trace_id,
          });
        } catch { /* SSE emission is non-critical */ }
      }

      // 6b. Ingest agent result into graph/memory bridge
      if (agentResult && this.graphMemoryBridge) {
        try {
          this.graphMemoryBridge.ingestAgentResult(intent, agentResult, trace.trace_id);
        } catch { /* bridge ingestion is non-critical */ }
      }

      // 7. Create persistent goal from classified intent (event-sourced only)
      if (task.source === 'event' && this.goalManager) {
        try {
          this.goalManager.createFromIntent(intent, task.type);
        } catch {
          // Goal creation failure is non-critical
        }
      }

      // 8. Trigger workflows for recognized task types
      const workflowResult = await this.triggerWorkflow(task, intent, trace);

      // 8b. Ingest workflow result into graph/memory bridge
      if (workflowResult && this.graphMemoryBridge) {
        try {
          this.graphMemoryBridge.ingestWorkflowResult(task, workflowResult, intent);
        } catch { /* bridge ingestion is non-critical */ }
      }

      // 9. Close the goal loop — update progress when goal-originated work completes
      if (task.goal_id && this.goalManager) {
        this.closeGoalLoop(task, workflowResult);
      }

      // 10. Record enriched result in memory (post-classification)
      this.memoryService.recordEvent({
        event_type: task.type,
        intent_category: intent.category,
        intent_sub: intent.sub_category,
        confidence: intent.confidence,
        risk_level: risk.overall_risk,
        agent_result: agentResult?.summary ?? null,
        agent_data: agentResult?.data ?? null,   // ADD THIS LINE
      }, 'cortex_engine');

      // 11. Record in DB-backed short-term memory
      try {
        this.memoryEngine.remember(
          `event:${task.type}`,
          'system_event',
          {
            task_id: task.id,
            task_source: task.source,
            event_type: task.type,
            trace_id: trace.trace_id,
            intent_category: intent.category,
            intent_sub: intent.sub_category,
            confidence: intent.confidence,
            risk_level: risk.overall_risk,
            agent_result: agentResult?.summary ?? null,
            memory_context_size: recentEvents.length,
            goal_id: task.goal_id ?? null,
            goal_pressure: goalContext ? {
              active: goalContext.active_count,
              overdue: goalContext.overdue_count,
              stalled: goalContext.stalled_count,
            } : null,
          },
          3600, // 1 hour TTL
        );
      } catch {
        // Memory failures are non-critical
      }

      // 12. Log decision — with trace_id and task source
      try {
        this.decisionLogger.log({
          decisionId: `${trace.trace_id}:${task.type}`,
          action: agentResult?.summary ?? `classified:${intent.category}/${intent.sub_category}`,
          confidence: intent.confidence,
          reasoningTrace: {
            trace_id: trace.trace_id,
            task_id: task.id,
            task_source: task.source,
            goal_id: task.goal_id ?? null,
            event_type: task.type,
            intent,
            risk,
            agent: agentResult?.agent ?? null,
          },
          timestamp: new Date().toISOString(),
        });
      } catch {
        // Decision logging failures are non-critical
      }

      // 13. Periodic memory consolidation (every 100 tasks)
      this._taskCount++;
      if (this._taskCount % 100 === 0 && this.graphMemoryBridge) {
        try {
          this.graphMemoryBridge.consolidateMemories();
        } catch { /* consolidation is non-critical */ }
      }

      // 14. Finalize trace and log summary
      const traceSummary = finalizeTrace(trace);
      this.logger.info(
        {
          trace_id: trace.trace_id,
          task_id: task.id,
          task_source: task.source,
          task_type: task.type,
          goal_id: task.goal_id ?? null,
          intent_category: intent.category,
          confidence: intent.confidence,
          risk: risk.overall_risk,
          agent: agentResult?.agent ?? 'none',
          agent_success: agentResult?.success ?? null,
          span_count: traceSummary.span_count,
          total_ms: traceSummary.total_ms,
        },
        'CortexEngine processed task',
      );

      // 15. Record learning experience
      if (this.learningEngine && agentResult) {
        try {
          const durationMs = Math.round(performance.now() - pipelineStart);
          this.learningEngine.recordExperience({
            execution_id: trace.trace_id,
            intent_category: intent.category,
            strategy_variant: 'default',
            strategy_score: null,
            success: agentResult.success,
            duration_ms: durationMs,
            task_count: 1,
            completed_count: agentResult.success ? 1 : 0,
            failed_count: agentResult.success ? 0 : 1,
            skipped_count: 0,
          });
          if (this.cortexEventBus) {
            try {
              this.cortexEventBus.publish('learning:experience', {
                execution_id: trace.trace_id,
                category: intent.category,
                success: agentResult.success,
              });
            } catch { /* non-critical */ }
          }
        } catch { /* learning is non-critical */ }
      }

      // 16. Emit task completion event to SSE subscribers
      if (this.cortexEventBus) {
        try {
          this.cortexEventBus.publish('task:completed', {
            task_id: task.id, task_type: task.type,
            intent_category: intent.category, trace_id: trace.trace_id,
            agent: agentResult?.agent ?? null,
          });
        } catch { /* non-critical */ }
      }
    } catch (err: unknown) {
      pipelineSuccess = false;
      this.logger.error(
        { trace_id: trace.trace_id, task_id: task.id, task_source: task.source, task_type: task.type, error: (err as Error).message },
        'CortexEngine task processing failed',
      );
      // Emit task failure event
      if (this.cortexEventBus) {
        try {
          this.cortexEventBus.publish('task:failed', {
            task_id: task.id, task_type: task.type,
            error: (err as Error).message, trace_id: trace.trace_id,
          });
        } catch { /* non-critical */ }
      }
    } finally {
      const totalMs = Math.round((performance.now() - pipelineStart) * 100) / 100;
      this.telemetry?.recordPipeline(totalMs, pipelineSuccess, task.type);
    }
  }

  // ══════════════════════════════════════════════════════════════════
  //  Workflow Triggering
  // ══════════════════════════════════════════════════════════════════

  private async triggerWorkflow(
    task: CortexTask,
    _intent: RoutedIntent,
    trace: { trace_id: string },
  ): Promise<{ success: boolean; workflow?: string; stepsCompleted?: number } | null> {
    // Goal-originated workflow recovery
    if (task.type === 'goal_stalled_recovery') {
      const workflowName = task.payload.workflow as string;
      const workflowParams = (task.payload.workflow_params ?? {}) as Record<string, unknown>;
      return this.executeWorkflow(workflowName, { ...workflowParams, goalId: task.goal_id }, trace);
    }

    // Goal-originated asset verification
    if (task.type === 'verify_asset') {
      const masterId = task.payload.master_id as string;
      if (masterId) {
        return this.executeWorkflow('asset_verification', { assetId: masterId, goalId: task.goal_id }, trace);
      }
    }

    // Event-triggered workflows
    const assetId = this.extractAssetId(task);
    if (task.type === SystemEvents.ASSET_UPLOADED && assetId) {
      return this.executeWorkflow('asset_processing', { assetId }, trace);
    }

    if (task.type === SystemEvents.DATASET_REQUESTED) {
      const datasetId = task.payload.datasetId as string | undefined;
      if (datasetId) {
        return this.executeWorkflow('dataset_packaging', { datasetId }, trace);
      }
    }

    return null;
  }

  private async executeWorkflow(
    workflowName: string,
    params: Record<string, unknown>,
    trace: { trace_id: string },
  ): Promise<{ success: boolean; workflow: string; stepsCompleted: number }> {
    const finishWf = startSpan(
      { trace_id: trace.trace_id, parent_span: 'engine', started_at: performance.now(), spans: [] },
      `workflow:${workflowName}`,
      params,
    );

    try {
      if (this.kernel) {
        const wfResp = await this.kernel.invoke('workflow.execute', {
          workflow_name: workflowName,
          params,
        }, 'engine');
        finishWf(wfResp.ok ? 'ok' : 'error', { via: 'kernel' });
        this.logger.info(
          { trace_id: trace.trace_id, workflow: workflowName, ok: wfResp.ok, via: 'kernel' },
          'Workflow completed',
        );
        return { success: wfResp.ok, workflow: workflowName, stepsCompleted: 0 };
      }

      const wfResult = await this.workflowEngine.run(workflowName, params);
      finishWf('ok', { steps: wfResult.stepsCompleted });
      this.logger.info(
        { trace_id: trace.trace_id, workflow: workflowName, success: wfResult.success, steps: wfResult.stepsCompleted },
        'Workflow completed',
      );
      return { success: wfResult.success, workflow: workflowName, stepsCompleted: wfResult.stepsCompleted };
    } catch {
      finishWf('error');
      return { success: false, workflow: workflowName, stepsCompleted: 0 };
    }
  }

  // ══════════════════════════════════════════════════════════════════
  //  Goal Loop Closure
  // ══════════════════════════════════════════════════════════════════

  /**
   * Close the Goal → Task → Brain → Workflow → GoalManager loop.
   * Updates goal progress based on task processing outcome.
   */
  private closeGoalLoop(
    task: CortexTask,
    workflowResult: { success: boolean; workflow?: string; stepsCompleted?: number } | null,
  ): void {
    if (!this.goalManager || !task.goal_id) return;

    try {
      if (task.type === 'goal_task_ready') {
        // Goal was evaluated as ready — promote to in_progress
        this.goalManager.start(task.goal_id);
        this.goalManager.updateProgress(task.goal_id, 25);
        this.logger.info(
          { goal_id: task.goal_id },
          'Goal promoted to in_progress via task pipeline',
        );
        if (this.cortexEventBus) {
          try { this.cortexEventBus.publish('goal:progress', { goal_id: task.goal_id, progress_pct: 25 }); } catch { /* */ }
        }
      } else if (task.type === 'verify_asset') {
        // Progress already updated by GoalTaskGenerator during discovery phase.
        // Individual asset verification completion is tracked via workflow memory
        // records — no additional goal progress update needed here.
      } else if (task.type === 'goal_stalled_recovery' && workflowResult) {
        // Stalled goal triggered a recovery workflow
        if (workflowResult.success) {
          this.goalManager.updateProgress(task.goal_id, 75);
          this.logger.info(
            { goal_id: task.goal_id, workflow: workflowResult.workflow },
            'Goal recovery workflow succeeded — progress updated',
          );
          if (this.cortexEventBus) {
            try { this.cortexEventBus.publish('goal:progress', { goal_id: task.goal_id, progress_pct: 75 }); } catch { /* */ }
          }
        } else {
          this.goalManager.block(task.goal_id, `Recovery workflow ${workflowResult.workflow} failed`);
          this.logger.warn(
            { goal_id: task.goal_id, workflow: workflowResult.workflow },
            'Goal recovery workflow failed — goal blocked',
          );
        }
      }

      // Check if goal has reached completion
      if (task.goal_id) {
        try {
          const goal = this.goalManager.get(task.goal_id);
          if (goal && goal.status === 'completed') {
            if (this.cortexEventBus) {
              this.cortexEventBus.publish('goal:completed', {
                goal_id: task.goal_id,
                title: goal.title,
              });
            }
          }
        } catch { /* non-critical */ }
      }
    } catch {
      // Goal updates are non-critical to the task pipeline
    }
  }

  // ══════════════════════════════════════════════════════════════════
  //  Agent Dispatch
  // ══════════════════════════════════════════════════════════════════

  private async dispatchToAgent(intent: RoutedIntent, traceId?: string): Promise<AgentResult | null> {
    const verb = this.resolveAgentVerb(intent.category);

    // Route through kernel if available — full governance pipeline
    if (this.kernel && verb) {
      const result = await this.kernel.request({
        capability: verb,
        input: {
          entities: intent.entities,
          parameters: intent.parameters,
          confidence: intent.confidence,
        },
        trace_id: traceId,
      });
      if (result.ok) {
        return {
          agent: (result.output.agent as string) ?? intent.category,
          success: true,
          actions: (result.output.actions as string[]) ?? [],
          summary: (result.output.summary as string) ?? `Kernel-routed ${verb}`,
          data: result.output,
        };
      }
      // If kernel denied or errored, log and fall through to direct dispatch
      this.logger.warn(
        { verb, status: result.status, error: result.error },
        'Kernel dispatch failed — falling back to direct agent',
      );
    }

    // Direct dispatch (backward compat / fallback)
    switch (intent.category) {
      case 'security_event':
        return this.agents.fraud.handle(intent);
      case 'asset_verification':
        return this.agents.verification.handle(intent);
      case 'licensing_operation':
        return this.agents.licensing.handle(intent);
      case 'system_operation':
        return this.agents.command?.handle(intent) ?? null;
      case 'user_request':
      case 'market_analysis':
        return this.agents.conversation?.handle(intent) ?? null;
      default:
        return this.agents.conversation?.handle(intent) ?? null;
    }
  }

  private resolveAgentVerb(category: string): string | null {
    switch (category) {
      case 'security_event': return 'analytics.fraud.assess';
      case 'asset_verification': return 'analytics.verification.assess';
      case 'licensing_operation': return 'analytics.licensing.assess';
      default: return null;
    }
  }

  // ══════════════════════════════════════════════════════════════════
  //  Helpers
  // ══════════════════════════════════════════════════════════════════

  private extractEntityId(intent: RoutedIntent): string | undefined {
    return intent.entities.master_id ?? intent.entities.person_id ?? intent.entities.asset_id;
  }

  private extractAssetId(task: CortexTask): string | undefined {
    const p = task.payload;
    return (p?.assetId ?? p?.masterId ?? p?.master_id ?? p?.asset_id) as string | undefined;
  }

  /** Extract assetId from asset-related events and store in asset memory. */
  private recordAssetMemory(event: ArcEvent): void {
    const assetEvents: Record<string, string> = {
      [SystemEvents.ASSET_UPLOADED]: 'uploaded',
      [SystemEvents.ASSET_CERTIFIED]: 'certified',
      [SystemEvents.ASSET_METADATA_EXTRACTED]: 'metadata_extracted',
      [SystemEvents.DERIVATIVE_CREATED]: 'derivative_created',
      [SystemEvents.DERIVATIVE_RENDERED]: 'derivative_rendered',
      [SystemEvents.VERIFICATION_COMPLETED]: 'verification_completed',
      [SystemEvents.FRAUD_SCAN_COMPLETED]: 'fraud_scan_completed',
      [SystemEvents.FRAUD_FLAG_RAISED]: 'fraud_flag_raised',
    };

    const action = assetEvents[event.type];
    if (!action) return;

    const p = event.payload as Record<string, unknown> | null;
    const assetId = (p?.assetId ?? p?.masterId ?? p?.master_id ?? p?.asset_id) as string | undefined;
    if (!assetId) return;

    this.memoryService.recordAsset(assetId, action, {
      state: p?.state as string | undefined,
      fingerprint: p?.fingerprint_hash as string | undefined,
      derivativeOf: p?.parent_master_id as string | undefined,
    });
  }

  private toEventPayload(task: CortexTask): EventPayload {
    const sourceMap: Record<string, EventPayload['source']> = {
      api: 'api',
      user: 'user',
      webhook: 'webhook',
      schedule: 'schedule',
    };

    return {
      source: sourceMap[task.event_source ?? ''] ?? 'system',
      type: task.type,
      data: task.payload,
      timestamp: task.timestamp,
    };
  }
}
