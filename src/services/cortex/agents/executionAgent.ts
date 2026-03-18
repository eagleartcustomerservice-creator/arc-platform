/**
 * Cortex ExecutionAgent — workflow execution + evidence + memory recording.
 *
 * Composes over WorkflowRunner, CortexToolInvoker, CortexEvidenceLinker,
 * and MemoryService to execute planned workflows with full observability.
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { BaseAgent } from './baseAgent.js';
import type { EventBus } from './eventBus.js';
import type { WorkflowRunner } from '../workflowRunner.js';
import type { CortexToolInvoker } from '../toolInvoker.js';
import type { CortexEvidenceLinker } from '../evidenceLinker.js';
import type { MemoryService } from '../memoryService.js';
import type { PolicyDecision, CortexRequest, WorkflowSpec, PolicyTuple } from '../types.js';

// ── Types ──

export interface ExecutionRequest {
  spec: WorkflowSpec;
  tuple: PolicyTuple;
  decision: PolicyDecision;
  decision_id: string;
  trace_id: string;
  intent_text?: string;
  payload?: Record<string, unknown>;
}

export interface ExecutionResponse {
  ok: boolean;
  outputs?: Record<string, unknown>;
  steps_completed: number;
  steps_total: number;
  trace_id: string;
  error?: string;
  error_code?: string;
}

// ── ExecutionAgent ──

export class ExecutionAgent extends BaseAgent {
  private readonly workflowRunner: WorkflowRunner;
  private readonly invoker: CortexToolInvoker;
  private readonly evidence: CortexEvidenceLinker;
  private readonly memory: MemoryService;

  constructor(
    bus: EventBus,
    db: Database,
    workflowRunner: WorkflowRunner,
    invoker: CortexToolInvoker,
    evidence: CortexEvidenceLinker,
    memory: MemoryService,
  ) {
    super('agent_execution', 'execution', 'Workflow execution with evidence and memory recording', bus, db);
    this.workflowRunner = workflowRunner;
    this.invoker = invoker;
    this.evidence = evidence;
    this.memory = memory;
  }

  initialize(): void {
    this.subscribe('plan.created', (event) => {
      // Log plan arrival — actual execution is driven by the coordinator
      this.lastActivity = new Date().toISOString();
    });
    this.setStatus('ready');
  }

  /**
   * Execute a planned workflow through the governed pipeline.
   */
  execute(request: ExecutionRequest): ExecutionResponse {
    this.setStatus('busy');
    const stepsTotal = request.spec.steps.length;

    try {
      // Declare evidence requirements
      if (request.decision.obligations.length > 0) {
        this.evidence.declareRequiredEvidence({
          trace_id: request.trace_id,
          decision_id: request.decision_id,
          obligations: request.decision.obligations,
        });
      }

      // Build CortexRequest
      const req: CortexRequest = {
        trace_id: request.trace_id,
        request_id: `req_${randomUUID()}`,
        intent_text: request.intent_text,
        tuple: request.tuple,
      };

      // Execute workflow
      const outputs = this.workflowRunner.run(
        request.spec,
        req,
        request.decision,
        request.decision_id,
      );

      // Record operation in memory for each step
      for (const step of request.spec.steps) {
        try {
          this.memory.recordOperation({
            tool_id: step.tool_id,
            trace_id: request.trace_id,
            execution_status: 'success',
            execution_time_ms: 0,
          });
        } catch {
          // Best-effort memory recording
        }

        this.emit('execution.step_complete', {
          step_id: step.id,
          tool_id: step.tool_id,
          trace_id: request.trace_id,
        }, request.trace_id);
      }

      this.emit('execution.workflow_complete', {
        workflow_id: request.spec.workflow_id,
        trace_id: request.trace_id,
        steps_completed: stepsTotal,
        output_keys: Object.keys(outputs),
      }, request.trace_id);

      this.setStatus('ready');
      return {
        ok: true,
        outputs,
        steps_completed: stepsTotal,
        steps_total: stepsTotal,
        trace_id: request.trace_id,
      };
    } catch (err: unknown) {
      this.recordError();
      const msg = err instanceof Error ? err.message : String(err);

      // Record failed operation in memory
      try {
        this.memory.recordOperation({
          tool_id: request.spec.workflow_id,
          trace_id: request.trace_id,
          execution_status: 'error',
          error_message: msg,
        });
      } catch {
        // Best-effort
      }

      this.emit('execution.workflow_failed', {
        workflow_id: request.spec.workflow_id,
        trace_id: request.trace_id,
        error: msg,
      }, request.trace_id);

      this.setStatus('ready');
      return {
        ok: false,
        steps_completed: 0,
        steps_total: stepsTotal,
        trace_id: request.trace_id,
        error: msg,
        error_code: 'EXECUTION_FAILED',
      };
    }
  }

  /**
   * Get tool usage insights from operational memory.
   */
  getToolInsights(windowHours?: number) {
    return this.memory.getToolInsights(windowHours);
  }

  /**
   * Get recent operations from memory.
   */
  getRecentOperations(limit?: number) {
    return this.memory.queryOperations({ limit });
  }
}
