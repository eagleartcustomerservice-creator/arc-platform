import type { Database } from 'better-sqlite3';
import { ToolRegistry } from './ToolRegistry.js';
import { PolicyDecisionPoint } from './PolicyDecisionPoint.js';
import { PolicyRulesEngine } from './PolicyRulesEngine.js';
import { AuditSpine } from './AuditSpine.js';
import { WorkflowEngine } from './WorkflowEngine.js';
import { CortexPolicyService } from './CortexPolicyService.js';
import { CortexToolInvoker, type ToolExecutor, type InvocationRequest } from './CortexToolInvoker.js';
import type {
  PolicyRequest,
  PolicyDecisionV2,
  PolicySubject,
  ToolDefinition,
  GovernanceVerb,
  WorkflowExecution,
  WorkflowExecutionStatus,
} from './types.js';

/**
 * Cortex Governance Service — wires Tool Registry + PDP + Rules Engine + Audit Spine + Workflow Engine.
 *
 * Process chain:
 *   Request → PDP.evaluate() → AuditSpine.record() → Return decision
 *
 * This is the single entry point for all governance operations.
 */
export class GovernanceService {
  readonly registry: ToolRegistry;
  readonly pdp: PolicyDecisionPoint;
  readonly audit: AuditSpine;
  readonly rules: PolicyRulesEngine;
  readonly workflows: WorkflowEngine;
  readonly policyService: CortexPolicyService;
  readonly toolInvoker: CortexToolInvoker;

  constructor(db: Database) {
    this.registry = new ToolRegistry();
    this.rules = new PolicyRulesEngine();
    this.pdp = new PolicyDecisionPoint(this.registry, this.rules);
    this.audit = new AuditSpine(db);
    this.workflows = new WorkflowEngine(this.registry, this.rules, this.audit, db);
    this.policyService = new CortexPolicyService(this.pdp, db);
    this.toolInvoker = new CortexToolInvoker(this.registry, this.policyService, db);
  }

  /**
   * Evaluate a policy request and record the decision in the audit spine.
   */
  evaluateAndRecord(request: PolicyRequest): PolicyDecisionV2 {
    const decision = this.pdp.evaluate(request);

    const auditRef = this.audit.recordPolicyDecision({
      subject_id: request.subject.id,
      object_id: request.object.id,
      action: request.action,
      decision,
    });

    decision.audit_ref = auditRef;
    return decision;
  }

  /**
   * Quick evaluate without audit trail (for dry-run / preview).
   */
  evaluate(request: PolicyRequest): PolicyDecisionV2 {
    return this.pdp.evaluate(request);
  }

  /**
   * Look up a tool definition by verb or tool_id.
   */
  getTool(verbOrId: string): ToolDefinition | undefined {
    return this.registry.get(verbOrId) ?? this.registry.getByVerb(verbOrId as GovernanceVerb);
  }

  /**
   * Get governance summary: tool count, verb count, risk distribution.
   */
  getSummary(): {
    tool_count: number;
    risk_distribution: Record<string, number>;
    providers: string[];
    chain_head: string;
    chain_valid: boolean;
    rule_count: number;
    workflow_count: number;
  } {
    const tools = this.registry.getAll();
    const risk: Record<string, number> = { tier_0: 0, tier_1: 0, tier_2: 0 };
    const providers = new Set<string>();

    for (const t of tools) {
      risk[`tier_${t.risk_tier}`]++;
      providers.add(t.provider);
    }

    const integrity = this.audit.verifyChainIntegrity(100);

    return {
      tool_count: tools.length,
      risk_distribution: risk,
      providers: Array.from(providers).sort(),
      chain_head: this.audit.getChainHead(),
      chain_valid: integrity.valid,
      rule_count: this.rules.getRules().length,
      workflow_count: this.workflows.getDefinitions().length,
    };
  }

  // ── Workflow Facade ──

  startWorkflow(
    workflowId: string,
    subject: PolicySubject,
    context: Record<string, unknown>,
  ): WorkflowExecution {
    return this.workflows.startExecution(workflowId, subject, context);
  }

  resumeWorkflow(
    executionId: string,
    resolution: { gate_id: string; approved: boolean; evidence_refs?: string[] },
  ): WorkflowExecution {
    return this.workflows.resumeExecution(executionId, resolution);
  }

  getWorkflowExecution(executionId: string): WorkflowExecution | null {
    return this.workflows.getExecution(executionId);
  }

  listWorkflowExecutions(opts?: {
    workflow_id?: string;
    status?: WorkflowExecutionStatus;
    limit?: number;
  }): WorkflowExecution[] {
    return this.workflows.listExecutions(opts);
  }
  // ── Policy Service Facade ──

  evaluatePolicy(request: PolicyRequest) {
    return this.policyService.evaluate(request);
  }

  evaluatePolicyDryRun(request: PolicyRequest): PolicyDecisionV2 {
    return this.policyService.evaluateDryRun(request);
  }

  // ── Tool Invoker Facade ──

  async invokeTool(request: InvocationRequest, executor: ToolExecutor) {
    return this.toolInvoker.invoke(request, executor);
  }

  // ── Trace Queries ──

  getTracesByPrincipal(principalId: string, limit?: number) {
    return this.policyService.getTracesByPrincipal(principalId, limit);
  }

  getTraceDetail(traceId: string) {
    return this.policyService.getTraceDetail(traceId);
  }

  getInvocationsByTrace(traceId: string) {
    return this.toolInvoker.getInvocationsByTrace(traceId);
  }
}

export { ToolRegistry } from './ToolRegistry.js';
export { PolicyDecisionPoint } from './PolicyDecisionPoint.js';
export { PolicyRulesEngine } from './PolicyRulesEngine.js';
export { AuditSpine } from './AuditSpine.js';
export { WorkflowEngine } from './WorkflowEngine.js';
export { CortexPolicyService } from './CortexPolicyService.js';
export type { PolicyEvaluationResult } from './CortexPolicyService.js';
export { CortexToolInvoker } from './CortexToolInvoker.js';
export type { InvocationRequest, InvocationResult, ToolExecutor } from './CortexToolInvoker.js';
export type {
  GovernanceVerb,
  GovernanceDomain,
  PolicySubject,
  PolicyObject,
  PolicyContext,
  PolicyRequest,
  PolicyDecisionV2,
  PolicyRule,
  Obligation,
  ObligationType,
  ToolDefinition,
  ToolExecutionEnvelope,
  ToolExecutionReceipt,
  AuditEvent,
  AuditEventKind,
  WorkflowDefinition,
  WorkflowStepDef,
  WorkflowGateDef,
  WorkflowExecution,
  WorkflowExecutionStatus,
  WorkflowStepResult,
} from './types.js';
