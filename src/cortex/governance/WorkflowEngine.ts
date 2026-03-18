import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type {
  WorkflowDefinition,
  WorkflowExecution,
  WorkflowExecutionStatus,
  WorkflowStepResult,
  WorkflowStepDef,
  WorkflowGateDef,
  PolicySubject,
  PolicyRequest,
} from './types.js';
import type { ToolRegistry } from './ToolRegistry.js';
import type { PolicyRulesEngine } from './PolicyRulesEngine.js';
import type { AuditSpine } from './AuditSpine.js';
import { getAllWorkflowDefinitions } from './workflows/index.js';

/**
 * Cortex Workflow Engine — sequential executor with policy gates.
 *
 * Flow per step:
 *   1. Resolve input_map from execution context
 *   2. Check gates_before (policy_check → rules engine, approval → flag, evidence → refs)
 *   3. Gate blocks → status 'awaiting_gate', persist, return
 *   4. Build PolicyRequest, evaluate through rules engine
 *   5. Record in audit spine
 *   6. Merge output into context, advance step index
 */
export class WorkflowEngine {
  private readonly definitions: Map<string, WorkflowDefinition>;

  constructor(
    private readonly registry: ToolRegistry,
    private readonly rulesEngine: PolicyRulesEngine,
    private readonly audit: AuditSpine,
    private readonly db: Database,
  ) {
    this.definitions = new Map();
    for (const def of getAllWorkflowDefinitions()) {
      this.definitions.set(def.id, def);
    }
  }

  getDefinitions(): WorkflowDefinition[] {
    return [...this.definitions.values()];
  }

  getDefinition(id: string): WorkflowDefinition | undefined {
    return this.definitions.get(id);
  }

  startExecution(
    workflowId: string,
    subject: PolicySubject,
    initialContext: Record<string, unknown>,
  ): WorkflowExecution {
    const def = this.definitions.get(workflowId);
    if (!def) throw new Error(`Unknown workflow: ${workflowId}`);

    const execution: WorkflowExecution = {
      execution_id: `wfx_${randomUUID()}`,
      workflow_id: workflowId,
      status: 'running',
      current_step_index: 0,
      context: { ...initialContext, _subject: subject },
      step_results: [],
      started_at: new Date().toISOString(),
    };

    this.persistExecution(execution);
    return this.runSteps(execution, def, subject);
  }

  resumeExecution(
    executionId: string,
    gateResolution: { gate_id: string; approved: boolean; evidence_refs?: string[] },
  ): WorkflowExecution {
    const execution = this.getExecution(executionId);
    if (!execution) throw new Error(`Execution not found: ${executionId}`);
    if (execution.status !== 'awaiting_gate') {
      throw new Error(`Execution ${executionId} is not awaiting a gate (status: ${execution.status})`);
    }

    const def = this.definitions.get(execution.workflow_id);
    if (!def) throw new Error(`Workflow definition not found: ${execution.workflow_id}`);

    if (!gateResolution.approved) {
      execution.status = 'aborted';
      execution.completed_at = new Date().toISOString();
      this.persistExecution(execution);
      return execution;
    }

    // Store evidence refs if provided
    if (gateResolution.evidence_refs) {
      execution.context[`_evidence_${gateResolution.gate_id}`] = gateResolution.evidence_refs;
    }

    execution.status = 'running';
    const subject = execution.context._subject as PolicySubject;
    this.persistExecution(execution);
    return this.runSteps(execution, def, subject);
  }

  getExecution(executionId: string): WorkflowExecution | null {
    try {
      const row = this.db.prepare(
        'SELECT * FROM cortex_workflow_executions WHERE execution_id = ?',
      ).get(executionId) as {
        execution_id: string;
        workflow_id: string;
        status: WorkflowExecutionStatus;
        subject_id: string;
        current_step_index: number;
        context_json: string;
        step_results_json: string;
        started_at: string;
        completed_at: string | null;
      } | undefined;

      if (!row) return null;

      return {
        execution_id: row.execution_id,
        workflow_id: row.workflow_id,
        status: row.status,
        current_step_index: row.current_step_index,
        context: JSON.parse(row.context_json),
        step_results: JSON.parse(row.step_results_json),
        started_at: row.started_at,
        completed_at: row.completed_at ?? undefined,
      };
    } catch {
      return null;
    }
  }

  listExecutions(opts?: {
    workflow_id?: string;
    status?: WorkflowExecutionStatus;
    limit?: number;
  }): WorkflowExecution[] {
    try {
      const conditions: string[] = [];
      const params: unknown[] = [];

      if (opts?.workflow_id) {
        conditions.push('workflow_id = ?');
        params.push(opts.workflow_id);
      }
      if (opts?.status) {
        conditions.push('status = ?');
        params.push(opts.status);
      }

      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const limit = opts?.limit ?? 50;

      const rows = this.db.prepare(
        `SELECT * FROM cortex_workflow_executions ${where} ORDER BY started_at DESC LIMIT ?`,
      ).all(...params, limit) as Array<{
        execution_id: string;
        workflow_id: string;
        status: WorkflowExecutionStatus;
        subject_id: string;
        current_step_index: number;
        context_json: string;
        step_results_json: string;
        started_at: string;
        completed_at: string | null;
      }>;

      return rows.map((row) => ({
        execution_id: row.execution_id,
        workflow_id: row.workflow_id,
        status: row.status,
        current_step_index: row.current_step_index,
        context: JSON.parse(row.context_json),
        step_results: JSON.parse(row.step_results_json),
        started_at: row.started_at,
        completed_at: row.completed_at ?? undefined,
      }));
    } catch {
      return [];
    }
  }

  // ── Internal step executor ──

  private runSteps(
    execution: WorkflowExecution,
    def: WorkflowDefinition,
    subject: PolicySubject,
  ): WorkflowExecution {
    while (execution.current_step_index < def.steps.length) {
      const stepDef = def.steps[execution.current_step_index];
      const stepStart = Date.now();

      // Check gates_before
      const gateBlock = this.checkGates(stepDef.gates_before, def.gates, execution, subject);
      if (gateBlock) {
        execution.status = 'awaiting_gate';
        this.persistExecution(execution);
        return execution;
      }

      // Build policy request and evaluate
      const tool = this.registry.getByVerb(stepDef.verb);
      if (!tool) {
        return this.handleStepFailure(execution, stepDef, stepStart, 'Tool not found');
      }

      const policyRequest = this.buildPolicyRequest(stepDef, execution, subject);
      const decision = this.rulesEngine.evaluate(policyRequest, tool);

      if (decision.outcome === 'deny') {
        return this.handleStepFailure(execution, stepDef, stepStart, decision.reason);
      }

      // Record in audit
      const auditRef = this.audit.recordWorkflowStep({
        execution_id: execution.execution_id,
        step_id: stepDef.step_id,
        tool_id: stepDef.tool_id,
        subject_id: subject.id,
        object_id: (execution.context.master_id as string) ?? execution.execution_id,
        status: 'success',
        duration_ms: Date.now() - stepStart,
      });

      // Record step result
      const resolvedInput = this.resolveInputMap(stepDef.input_map, execution.context);
      const stepResult: WorkflowStepResult = {
        step_id: stepDef.step_id,
        status: 'success',
        output: resolvedInput,
        duration_ms: Date.now() - stepStart,
        audit_ref: auditRef,
      };

      execution.step_results.push(stepResult);

      // Advance
      if (stepDef.on_success === 'complete') {
        execution.current_step_index++;
        execution.status = 'completed';
        execution.completed_at = new Date().toISOString();
        this.persistExecution(execution);
        return execution;
      }

      execution.current_step_index++;
    }

    // All steps done
    execution.status = 'completed';
    execution.completed_at = new Date().toISOString();
    this.persistExecution(execution);
    return execution;
  }

  private handleStepFailure(
    execution: WorkflowExecution,
    stepDef: WorkflowStepDef,
    stepStart: number,
    reason: string,
  ): WorkflowExecution {
    const stepResult: WorkflowStepResult = {
      step_id: stepDef.step_id,
      status: 'failed',
      output: { error: reason },
      duration_ms: Date.now() - stepStart,
    };
    execution.step_results.push(stepResult);

    if (stepDef.on_failure === 'skip') {
      execution.current_step_index++;
      // Continue to next step — only if there are more steps
      if (execution.current_step_index < (this.definitions.get(execution.workflow_id)?.steps.length ?? 0)) {
        this.persistExecution(execution);
        const def = this.definitions.get(execution.workflow_id)!;
        const subject = execution.context._subject as PolicySubject;
        return this.runSteps(execution, def, subject);
      }
      execution.status = 'completed';
      execution.completed_at = new Date().toISOString();
    } else {
      execution.status = 'failed';
      execution.completed_at = new Date().toISOString();
    }

    this.persistExecution(execution);
    return execution;
  }

  private checkGates(
    gateIds: string[],
    allGates: WorkflowGateDef[],
    execution: WorkflowExecution,
    subject: PolicySubject,
  ): string | null {
    for (const gateId of gateIds) {
      const gate = allGates.find((g) => g.gate_id === gateId);
      if (!gate) continue;

      switch (gate.kind) {
        case 'policy_check': {
          const verb = gate.config.verb as string;
          const tool = this.registry.getByVerb(verb as any);
          if (tool) {
            const req = this.buildPolicyRequest(
              { verb: verb as any, input_map: {} } as any,
              execution,
              subject,
            );
            const decision = this.rulesEngine.evaluate(req, tool);
            if (decision.outcome === 'deny') return gateId;
          }
          break;
        }
        case 'approval': {
          // If approval not yet granted, block
          const approvalKey = `_approval_${gateId}`;
          if (!execution.context[approvalKey]) return gateId;
          break;
        }
        case 'evidence_required': {
          const evidenceKey = `_evidence_${gateId}`;
          if (!execution.context[evidenceKey]) return gateId;
          break;
        }
      }
    }
    return null;
  }

  private buildPolicyRequest(
    stepDef: Pick<WorkflowStepDef, 'verb' | 'input_map'>,
    execution: WorkflowExecution,
    subject: PolicySubject,
  ): PolicyRequest {
    return {
      subject,
      object: {
        kind: 'asset',
        id: (execution.context.master_id as string) ?? execution.execution_id,
        classification: (execution.context.classification as any) ?? 'user_uploaded',
      },
      action: stepDef.verb,
      context: {
        channel: 'workflow',
        timestamp: new Date().toISOString(),
        session_id: execution.execution_id,
      },
    };
  }

  private resolveInputMap(
    inputMap: Record<string, string>,
    context: Record<string, unknown>,
  ): Record<string, unknown> {
    const resolved: Record<string, unknown> = {};
    for (const [paramName, contextKey] of Object.entries(inputMap)) {
      resolved[paramName] = context[contextKey] ?? null;
    }
    return resolved;
  }

  private persistExecution(execution: WorkflowExecution): void {
    try {
      const subject = execution.context._subject as PolicySubject | undefined;
      this.db.prepare(`
        INSERT OR REPLACE INTO cortex_workflow_executions
          (execution_id, workflow_id, workflow_version, status, subject_id,
           current_step_index, context_json, step_results_json, started_at, completed_at)
        VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        execution.execution_id,
        execution.workflow_id,
        execution.status,
        subject?.id ?? 'unknown',
        execution.current_step_index,
        JSON.stringify(execution.context),
        JSON.stringify(execution.step_results),
        execution.started_at,
        execution.completed_at ?? null,
      );
    } catch {
      // Table may not exist yet
    }
  }
}
