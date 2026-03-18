// MultiAgentOrchestrator.ts
// Coordinates parallel agent execution across task plans.
//
// Instead of executing subtasks sequentially, the orchestrator analyzes
// the dependency DAG and dispatches independent tasks concurrently.
// Tasks with unmet dependencies wait until their predecessors complete.
//
// Architecture:
//   1. AgentPool — tracks registered agents and their concurrency capacity
//   2. DAG Scheduler — identifies parallelizable task batches from depends_on
//   3. Parallel Dispatcher — executes batches via Promise.allSettled
//   4. Result Aggregator — collects outcomes, detects failures, updates state
//
// The orchestrator is used by AutonomousTaskEngine as an alternative to
// sequential execution when tasks have parallelizable structure.

import type { Task } from '../brain/taskPlanner.js';
import type { RoutedIntent } from '../brain/intentRouter.js';
import type { AgentResult } from '../agents/index.js';

// ── Types ──

export type AgentDispatcher = (intent: RoutedIntent, traceId?: string) => Promise<AgentResult | null>;

export interface RegisteredAgent {
  name: string;
  categories: string[];         // Intent categories this agent handles
  concurrency: number;          // Max concurrent tasks
  active: number;               // Currently running tasks
}

export interface OrchestratedResult {
  task_id: string;
  description: string;
  agent_result: AgentResult | null;
  status: 'completed' | 'failed' | 'skipped';
  error: string | null;
  batch_index: number;
  started_at: string;
  completed_at: string;
}

export interface OrchestrationOutcome {
  total_tasks: number;
  batches_executed: number;
  parallel_tasks: number;      // Tasks that ran in parallel (vs sequential)
  results: OrchestratedResult[];
  success: boolean;
  summary: string;
  duration_ms: number;
}

export interface OrchestrationStats {
  total_orchestrations: number;
  total_tasks_dispatched: number;
  total_parallel_batches: number;
  avg_parallelism: number;      // Average tasks per batch
  agent_utilization: Record<string, { dispatched: number; active: number; capacity: number }>;
}

// ── Agent Pool ──

export class AgentPool {
  private readonly agents = new Map<string, RegisteredAgent>();

  register(name: string, categories: string[], concurrency = 3): void {
    this.agents.set(name, { name, categories, concurrency, active: 0 });
  }

  /**
   * Find an available agent for a given intent category.
   * Returns null if all agents are at capacity.
   */
  acquire(category: string): RegisteredAgent | null {
    for (const agent of this.agents.values()) {
      if (agent.active < agent.concurrency && agent.categories.includes(category)) {
        agent.active++;
        return agent;
      }
    }
    // Fall back to any agent with capacity (generic dispatch)
    for (const agent of this.agents.values()) {
      if (agent.active < agent.concurrency) {
        agent.active++;
        return agent;
      }
    }
    return null;
  }

  release(name: string): void {
    const agent = this.agents.get(name);
    if (agent && agent.active > 0) {
      agent.active--;
    }
  }

  getUtilization(): Record<string, { dispatched: number; active: number; capacity: number }> {
    const util: Record<string, { dispatched: number; active: number; capacity: number }> = {};
    for (const agent of this.agents.values()) {
      util[agent.name] = { dispatched: 0, active: agent.active, capacity: agent.concurrency };
    }
    return util;
  }

  get size(): number {
    return this.agents.size;
  }

  get totalCapacity(): number {
    let cap = 0;
    for (const a of this.agents.values()) cap += a.concurrency;
    return cap;
  }
}

// ── DAG Scheduler ──

/**
 * Analyze task dependencies and produce execution batches.
 * Tasks in the same batch have no dependencies on each other
 * and can execute in parallel.
 *
 * Algorithm: topological sort by dependency layers.
 */
export function scheduleBatches(tasks: Task[]): Task[][] {
  if (tasks.length === 0) return [];

  const taskMap = new Map<string, Task>();
  for (const t of tasks) taskMap.set(t.id, t);

  // Build in-degree map
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>(); // parent → children

  for (const t of tasks) {
    inDegree.set(t.id, 0);
    dependents.set(t.id, []);
  }

  for (const t of tasks) {
    for (const dep of t.depends_on) {
      if (taskMap.has(dep)) {
        inDegree.set(t.id, (inDegree.get(t.id) ?? 0) + 1);
        dependents.get(dep)!.push(t.id);
      }
    }
  }

  // BFS by layers — each layer is a parallel batch
  const batches: Task[][] = [];
  let ready = tasks.filter((t) => (inDegree.get(t.id) ?? 0) === 0);

  while (ready.length > 0) {
    batches.push(ready);
    const nextReady: Task[] = [];

    for (const t of ready) {
      for (const childId of (dependents.get(t.id) ?? [])) {
        const newDeg = (inDegree.get(childId) ?? 1) - 1;
        inDegree.set(childId, newDeg);
        if (newDeg === 0) {
          const child = taskMap.get(childId);
          if (child) nextReady.push(child);
        }
      }
    }

    ready = nextReady;
  }

  return batches;
}

// ── Multi-Agent Orchestrator ──

interface OrchestratorLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

interface MultiAgentOrchestratorDeps {
  dispatchAgent: AgentDispatcher;
  logger?: OrchestratorLogger;
}

export class MultiAgentOrchestrator {
  private readonly pool: AgentPool;
  private readonly dispatchAgent: AgentDispatcher;
  private readonly logger: OrchestratorLogger;

  // Stats
  private _orchestrations = 0;
  private _tasksDispatched = 0;
  private _parallelBatches = 0;

  constructor(deps: MultiAgentOrchestratorDeps) {
    this.pool = new AgentPool();
    this.dispatchAgent = deps.dispatchAgent;
    this.logger = deps.logger ?? { info() {}, warn() {} };
  }

  /**
   * Register an agent type with the pool.
   */
  registerAgent(name: string, categories: string[], concurrency = 3): void {
    this.pool.register(name, categories, concurrency);
  }

  /**
   * Execute a set of tasks with dependency-aware parallel dispatch.
   *
   * Tasks are batched by dependency layer. Within each batch, all tasks
   * run concurrently via Promise.allSettled. Failed mandatory tasks
   * abort remaining batches.
   */
  async execute(
    tasks: Task[],
    intent: RoutedIntent,
    traceId?: string,
  ): Promise<OrchestrationOutcome> {
    const start = performance.now();
    this._orchestrations++;

    const batches = scheduleBatches(tasks);
    const results: OrchestratedResult[] = [];
    let overallSuccess = true;
    let parallelTasks = 0;

    this.logger.info(
      { task_count: tasks.length, batch_count: batches.length, trace_id: traceId },
      'Multi-agent orchestration started',
    );

    for (let batchIdx = 0; batchIdx < batches.length; batchIdx++) {
      const batch = batches[batchIdx];

      if (batch.length > 1) {
        this._parallelBatches++;
        parallelTasks += batch.length;
      }

      // Dispatch all tasks in this batch concurrently
      const promises = batch.map(async (task): Promise<OrchestratedResult> => {
        const startedAt = new Date().toISOString();
        const agent = this.pool.acquire(intent.category);

        try {
          this._tasksDispatched++;

          // Build scoped intent for this task
          const taskIntent: RoutedIntent = {
            ...intent,
            sub_category: task.verb ?? intent.sub_category,
            suggested_verb: task.verb ?? intent.suggested_verb,
            parameters: { ...intent.parameters, ...task.params },
          };

          const result = await this.dispatchAgent(taskIntent, traceId);
          const completedAt = new Date().toISOString();

          if (agent) this.pool.release(agent.name);

          if (result?.success !== false) {
            return {
              task_id: task.id,
              description: task.description,
              agent_result: result,
              status: 'completed',
              error: null,
              batch_index: batchIdx,
              started_at: startedAt,
              completed_at: completedAt,
            };
          }

          return {
            task_id: task.id,
            description: task.description,
            agent_result: result,
            status: 'failed',
            error: result?.summary ?? 'Agent returned failure',
            batch_index: batchIdx,
            started_at: startedAt,
            completed_at: completedAt,
          };
        } catch (err: unknown) {
          if (agent) this.pool.release(agent.name);
          return {
            task_id: task.id,
            description: task.description,
            agent_result: null,
            status: 'failed',
            error: (err as Error).message,
            batch_index: batchIdx,
            started_at: startedAt,
            completed_at: new Date().toISOString(),
          };
        }
      });

      const settled = await Promise.allSettled(promises);

      for (const outcome of settled) {
        if (outcome.status === 'fulfilled') {
          results.push(outcome.value);
        } else {
          // Promise rejected (shouldn't happen due to try/catch, but handle gracefully)
          results.push({
            task_id: 'unknown',
            description: 'Unknown task',
            agent_result: null,
            status: 'failed',
            error: outcome.reason?.message ?? 'Promise rejected',
            batch_index: batchIdx,
            started_at: new Date().toISOString(),
            completed_at: new Date().toISOString(),
          });
        }
      }

      // Check for mandatory failures in this batch
      const batchTasks = new Map(batch.map((t) => [t.id, t]));
      const mandatoryFailures = results
        .filter((r) => r.batch_index === batchIdx && r.status === 'failed')
        .filter((r) => {
          const task = batchTasks.get(r.task_id);
          return task && !task.can_skip_on_failure;
        });

      if (mandatoryFailures.length > 0) {
        overallSuccess = false;
        // Skip remaining batches — mark as skipped
        for (let skipIdx = batchIdx + 1; skipIdx < batches.length; skipIdx++) {
          for (const skipTask of batches[skipIdx]) {
            results.push({
              task_id: skipTask.id,
              description: skipTask.description,
              agent_result: null,
              status: 'skipped',
              error: 'Skipped due to mandatory failure in earlier batch',
              batch_index: skipIdx,
              started_at: new Date().toISOString(),
              completed_at: new Date().toISOString(),
            });
          }
        }
        break;
      }
    }

    const durationMs = performance.now() - start;
    const completed = results.filter((r) => r.status === 'completed').length;
    const failed = results.filter((r) => r.status === 'failed').length;
    const skipped = results.filter((r) => r.status === 'skipped').length;

    const summary = `Orchestrated ${completed}/${tasks.length} tasks across ${batches.length} batches`
      + (parallelTasks > 0 ? ` (${parallelTasks} parallel)` : '')
      + (failed > 0 ? `, ${failed} failed` : '')
      + (skipped > 0 ? `, ${skipped} skipped` : '');

    this.logger.info(
      {
        tasks: tasks.length,
        batches: batches.length,
        parallel: parallelTasks,
        completed,
        failed,
        skipped,
        duration_ms: Math.round(durationMs * 100) / 100,
      },
      'Multi-agent orchestration completed',
    );

    return {
      total_tasks: tasks.length,
      batches_executed: batches.length,
      parallel_tasks: parallelTasks,
      results,
      success: overallSuccess,
      summary,
      duration_ms: Math.round(durationMs * 100) / 100,
    };
  }

  /**
   * Check if the orchestrator has agents registered and ready.
   */
  get isReady(): boolean {
    return this.pool.size > 0;
  }

  /**
   * Get orchestration performance stats.
   */
  getStats(): OrchestrationStats {
    return {
      total_orchestrations: this._orchestrations,
      total_tasks_dispatched: this._tasksDispatched,
      total_parallel_batches: this._parallelBatches,
      avg_parallelism: this._parallelBatches > 0
        ? Math.round((this._tasksDispatched / this._orchestrations) * 100) / 100
        : 1,
      agent_utilization: this.pool.getUtilization(),
    };
  }

  /**
   * Access the agent pool for external registration.
   */
  get agents(): AgentPool {
    return this.pool;
  }
}
