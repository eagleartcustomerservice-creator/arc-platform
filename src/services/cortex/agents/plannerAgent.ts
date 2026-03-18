/**
 * Cortex PlannerAgent — intent detection + policy guard + workflow planning.
 *
 * Composes over IntentEngine, PolicyGuard, and CortexPlanner to convert
 * natural language or structured requests into validated WorkflowSpecs.
 */

import type { Database } from 'better-sqlite3';
import { BaseAgent } from './baseAgent.js';
import type { EventBus } from './eventBus.js';
import { IntentEngine, type ArcIntent, type IntentResult } from '../intentEngine.js';
import { PolicyGuard, type PolicyGuardSubject, type PolicyGuardContext, type PolicyGuardResult } from '../policyGuard.js';
import type { CortexPlanner, PlanResult } from '../planner.js';
import type { PolicyTuple, WorkflowSpec } from '../types.js';

// ── Types ──

export interface PlanRequest {
  intent: string;
  recipe?: string;
  desired_outputs?: string[];
  tuple: PolicyTuple;
  guard_subject: PolicyGuardSubject;
  guard_context?: PolicyGuardContext;
  trace_id?: string;
}

export interface PlanResponse {
  ok: boolean;
  spec?: WorkflowSpec;
  intent_result?: IntentResult;
  guard_result?: PolicyGuardResult;
  plan_result?: PlanResult;
  reasoning: string[];
  tool_sequence: string[];
  error?: string;
  error_code?: string;
}

// ── PlannerAgent ──

export class PlannerAgent extends BaseAgent {
  private readonly intentEngine: IntentEngine;
  private readonly policyGuard: PolicyGuard;
  private readonly planner: CortexPlanner;

  constructor(
    bus: EventBus,
    db: Database,
    planner: CortexPlanner,
  ) {
    super('agent_planner', 'planner', 'Intent detection, policy guard, and workflow planning', bus, db);
    this.intentEngine = new IntentEngine();
    this.policyGuard = new PolicyGuard();
    this.planner = planner;
  }

  initialize(): void {
    this.subscribe('command.received', (event) => {
      // Auto-plan on command received (fire-and-forget, result captured by coordinator)
      const { intent, tuple, guard_subject, guard_context, trace_id } = event.payload as {
        intent: string;
        tuple: PolicyTuple;
        guard_subject: PolicyGuardSubject;
        guard_context?: PolicyGuardContext;
        trace_id?: string;
      };
      if (intent && tuple && guard_subject) {
        try {
          this.plan({ intent, tuple, guard_subject, guard_context, trace_id });
        } catch {
          this.recordError();
        }
      }
    });
    this.setStatus('ready');
  }

  /**
   * Full planning pipeline: intent detection → policy guard → plan generation.
   */
  plan(request: PlanRequest): PlanResponse {
    this.setStatus('busy');
    const reasoning: string[] = [];

    try {
      // 1. Detect intent
      const intentResult = this.intentEngine.detectIntent(request.intent);
      reasoning.push(`Detected intent: ${intentResult.intent} (confidence: ${intentResult.confidence})`);

      // 2. Policy guard evaluation
      const guardResult = this.policyGuard.evaluate(
        intentResult.intent,
        request.guard_subject,
        request.guard_context,
      );

      if (!guardResult.allowed) {
        reasoning.push(`Policy guard denied: ${guardResult.reason_code ?? guardResult.reason}`);
        this.emit('plan.rejected', {
          intent: intentResult.intent,
          reason: guardResult.reason,
          reason_code: guardResult.reason_code,
        }, request.trace_id);

        this.setStatus('ready');
        return {
          ok: false,
          intent_result: intentResult,
          guard_result: guardResult,
          reasoning,
          tool_sequence: [],
          error: guardResult.reason,
          error_code: guardResult.reason_code,
        };
      }

      reasoning.push('Policy guard: allowed');

      // 3. Plan the workflow
      let planResult: PlanResult;

      if (request.recipe) {
        planResult = this.planner.planFromRecipe(request.recipe, request.tuple);
      } else if (request.desired_outputs?.length) {
        planResult = this.planner.planFromGoals(request.desired_outputs, request.tuple);
      } else {
        planResult = this.planner.plan(request.intent, request.tuple);
      }

      reasoning.push(...planResult.reasoning);

      if (!planResult.ok || !planResult.spec) {
        this.emit('plan.rejected', {
          intent: intentResult.intent,
          plan_error: planResult.error,
        }, request.trace_id);

        this.setStatus('ready');
        return {
          ok: false,
          intent_result: intentResult,
          guard_result: guardResult,
          plan_result: planResult,
          reasoning,
          tool_sequence: [],
          error: planResult.error ?? 'Planning failed',
          error_code: 'PLANNING_FAILED',
        };
      }

      this.emit('plan.created', {
        intent: intentResult.intent,
        workflow_id: planResult.spec.workflow_id,
        tool_sequence: planResult.tool_sequence,
        step_count: planResult.spec.steps.length,
      }, request.trace_id);

      this.setStatus('ready');
      return {
        ok: true,
        spec: planResult.spec,
        intent_result: intentResult,
        guard_result: guardResult,
        plan_result: planResult,
        reasoning,
        tool_sequence: planResult.tool_sequence,
      };
    } catch (err: unknown) {
      this.recordError();
      const msg = err instanceof Error ? err.message : String(err);
      reasoning.push(`Planning error: ${msg}`);

      this.setStatus('ready');
      return {
        ok: false,
        reasoning,
        tool_sequence: [],
        error: msg,
        error_code: 'PLANNER_ERROR',
      };
    }
  }

  /**
   * Detect intent from natural language text.
   */
  detectIntent(text: string): IntentResult {
    return this.intentEngine.detectIntent(text);
  }

  /**
   * Detect compound intents from natural language text.
   */
  detectCompound(text: string): ArcIntent[] {
    return this.intentEngine.detectCompound(text);
  }
}
