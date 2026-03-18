// taskPlanner.ts
// Converts a recognized intent into an ordered execution plan consisting of
// discrete tasks with governance awareness: policy preflight, risk tiers, and dependencies.

import { randomUUID } from 'node:crypto';
import type { RoutedIntent, IntentCategory } from './intentRouter.js';
import type { PolicyDecisionPoint } from '../governance/PolicyDecisionPoint.js';
import type { ToolRegistry } from '../governance/ToolRegistry.js';
import type { PolicySubject } from '../governance/types.js';

export interface Task {
  id: string;
  description: string;
  tool_id: string | null;
  verb: string | null;
  params: Record<string, unknown>;
  depends_on: string[];
  priority: 'high' | 'medium' | 'low';
  estimated_risk: 0 | 1 | 2;
  requires_approval: boolean;
  can_skip_on_failure: boolean;
}

export interface TaskPlan {
  plan_id: string;
  intent: RoutedIntent;
  tasks: Task[];
  workflow_id: string | null;
  reasoning: string[];
  policy_preflight: { effect: string; reason_codes: string[] } | null;
  estimated_steps: number;
  estimated_risk_tier: 0 | 1 | 2;
}

export interface TaskPlanValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

// ── Task decomposition recipes ──

interface TaskTemplate {
  description: string;
  tool_id: string | null;
  verb: string | null;
  priority: 'high' | 'medium' | 'low';
  estimated_risk: 0 | 1 | 2;
  requires_approval: boolean;
  can_skip_on_failure: boolean;
}

const RECIPES: Record<IntentCategory, TaskTemplate[]> = {
  asset_verification: [
    { description: 'Look up asset metadata', tool_id: 'arccore.asset.view', verb: 'asset.view', priority: 'high', estimated_risk: 0, requires_approval: false, can_skip_on_failure: false },
    { description: 'Compute asset fingerprint', tool_id: 'arccore.asset.metadata.read', verb: 'asset.metadata.read', priority: 'high', estimated_risk: 0, requires_approval: false, can_skip_on_failure: false },
    { description: 'Run verification checks', tool_id: 'arccore.compliance.hash.verify', verb: 'compliance.hash.verify', priority: 'high', estimated_risk: 0, requires_approval: false, can_skip_on_failure: false },
    { description: 'Check provenance chain', tool_id: 'arccore.asset.provenance.read', verb: 'asset.provenance.read', priority: 'medium', estimated_risk: 0, requires_approval: false, can_skip_on_failure: true },
    { description: 'Generate verification report', tool_id: null, verb: null, priority: 'medium', estimated_risk: 0, requires_approval: false, can_skip_on_failure: true },
  ],

  licensing_operation: [
    { description: 'Validate existing rights', tool_id: 'arccore.compliance.rights.check', verb: 'compliance.rights.check', priority: 'high', estimated_risk: 0, requires_approval: false, can_skip_on_failure: false },
    { description: 'Check governance policy', tool_id: null, verb: null, priority: 'high', estimated_risk: 0, requires_approval: false, can_skip_on_failure: false },
    { description: 'Generate license contract', tool_id: 'arccore.license.contract.generate', verb: 'license.contract.generate', priority: 'high', estimated_risk: 1, requires_approval: true, can_skip_on_failure: false },
    { description: 'Issue license grant', tool_id: 'arccore.license.grant.issue', verb: 'license.grant.issue', priority: 'high', estimated_risk: 1, requires_approval: true, can_skip_on_failure: false },
    { description: 'Create delivery package', tool_id: 'arccore.license.delivery.package', verb: 'license.delivery.package', priority: 'medium', estimated_risk: 1, requires_approval: false, can_skip_on_failure: true },
  ],

  security_event: [
    { description: 'Log security incident', tool_id: 'arccore.ops.incident.create', verb: 'ops.incident.create', priority: 'high', estimated_risk: 0, requires_approval: false, can_skip_on_failure: false },
    { description: 'Freeze affected operations', tool_id: null, verb: null, priority: 'high', estimated_risk: 1, requires_approval: false, can_skip_on_failure: true },
    { description: 'Gather evidence artifacts', tool_id: null, verb: 'audit.evidence.attach', priority: 'high', estimated_risk: 0, requires_approval: false, can_skip_on_failure: false },
    { description: 'Assess risk severity', tool_id: null, verb: null, priority: 'high', estimated_risk: 0, requires_approval: false, can_skip_on_failure: false },
    { description: 'Escalate to human operator', tool_id: null, verb: null, priority: 'high', estimated_risk: 0, requires_approval: false, can_skip_on_failure: true },
  ],

  market_analysis: [
    { description: 'Collect market metrics', tool_id: 'arccore.analytics.market.compute', verb: 'analytics.market.compute', priority: 'medium', estimated_risk: 0, requires_approval: false, can_skip_on_failure: false },
    { description: 'Compute trend analysis', tool_id: 'arccore.analytics.market.read', verb: 'analytics.market.read', priority: 'medium', estimated_risk: 0, requires_approval: false, can_skip_on_failure: true },
    { description: 'Generate analysis report', tool_id: null, verb: null, priority: 'low', estimated_risk: 0, requires_approval: false, can_skip_on_failure: true },
  ],

  system_operation: [
    { description: 'Run health check', tool_id: 'arccore.ops.health.check', verb: 'ops.health.check', priority: 'medium', estimated_risk: 0, requires_approval: false, can_skip_on_failure: false },
    { description: 'Execute system operation', tool_id: null, verb: null, priority: 'medium', estimated_risk: 1, requires_approval: false, can_skip_on_failure: false },
    { description: 'Verify operation result', tool_id: null, verb: null, priority: 'medium', estimated_risk: 0, requires_approval: false, can_skip_on_failure: true },
  ],

  user_request: [
    { description: 'Execute user request', tool_id: null, verb: null, priority: 'medium', estimated_risk: 0, requires_approval: false, can_skip_on_failure: false },
  ],
};

export class TaskPlanner {
  private readonly pdp: PolicyDecisionPoint | null;
  private readonly registry: ToolRegistry | null;

  constructor(pdp?: PolicyDecisionPoint, registry?: ToolRegistry) {
    this.pdp = pdp ?? null;
    this.registry = registry ?? null;
  }

  /**
   * Generate a governance-aware execution plan for a routed intent.
   */
  public plan(intent: RoutedIntent, subject?: PolicySubject): TaskPlan {
    const planId = `plan_${randomUUID()}`;
    const reasoning: string[] = [];

    // Step 1: Decompose intent into tasks
    const tasks = this.decompose(intent.category, intent.entities, intent.parameters);
    reasoning.push(`Decomposed ${intent.category}/${intent.sub_category} into ${tasks.length} tasks`);

    // Step 2: Enrich with dependencies
    this.enrichWithDependencies(tasks);
    reasoning.push('Added sequential dependencies');

    // Step 3: Policy preflight
    let policyPreflight: { effect: string; reason_codes: string[] } | null = null;
    if (this.pdp && subject && intent.suggested_verb) {
      try {
        const decision = this.pdp.evaluate({
          subject,
          object: { kind: 'system', id: intent.entities.master_id ?? 'unknown' },
          action: intent.suggested_verb as any,
          context: { channel: intent.source, timestamp: new Date().toISOString() },
        });
        policyPreflight = {
          effect: decision.outcome,
          reason_codes: decision.reason_codes ?? [],
        };
        reasoning.push(`Policy preflight: ${decision.outcome}`);

        if (decision.outcome === 'deny') {
          reasoning.push(`Policy denied: ${decision.reason}`);
        }
      } catch {
        reasoning.push('Policy preflight skipped (evaluation error)');
      }
    }

    // Step 4: Compute aggregate risk
    const maxRisk = tasks.reduce((max, t) => Math.max(max, t.estimated_risk) as 0 | 1 | 2, 0 as 0 | 1 | 2);
    reasoning.push(`Aggregate risk tier: ${maxRisk}`);

    return {
      plan_id: planId,
      intent,
      tasks,
      workflow_id: intent.suggested_workflow,
      reasoning,
      policy_preflight: policyPreflight,
      estimated_steps: tasks.length,
      estimated_risk_tier: maxRisk,
    };
  }

  /**
   * Decompose category into tasks from recipe templates.
   */
  public decompose(
    category: IntentCategory,
    entities: Record<string, string>,
    params: Record<string, any>,
  ): Task[] {
    const templates = RECIPES[category] ?? RECIPES.user_request;

    return templates.map((tmpl) => ({
      id: `task_${randomUUID()}`,
      description: tmpl.description,
      tool_id: tmpl.tool_id,
      verb: tmpl.verb,
      params: { ...params, ...entities },
      depends_on: [],
      priority: tmpl.priority,
      estimated_risk: tmpl.estimated_risk,
      requires_approval: tmpl.requires_approval,
      can_skip_on_failure: tmpl.can_skip_on_failure,
    }));
  }

  /**
   * Validate that all tasks in a plan are executable.
   */
  public validatePlan(plan: TaskPlan): TaskPlanValidation {
    const errors: string[] = [];
    const warnings: string[] = [];

    for (const task of plan.tasks) {
      if (task.tool_id && this.registry) {
        const tool = this.registry.get(task.tool_id);
        if (!tool) {
          warnings.push(`Task "${task.description}": tool ${task.tool_id} not found in registry`);
        }
      }

      if (task.requires_approval && plan.policy_preflight?.effect === 'deny') {
        errors.push(`Task "${task.description}" requires approval but policy denied`);
      }
    }

    if (plan.tasks.length === 0) {
      errors.push('Plan has no tasks');
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Add sequential dependencies between tasks.
   */
  public enrichWithDependencies(tasks: Task[]): Task[] {
    for (let i = 1; i < tasks.length; i++) {
      tasks[i].depends_on = [tasks[i - 1].id];
    }
    return tasks;
  }
}
