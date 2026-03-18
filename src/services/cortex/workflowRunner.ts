/**
 * Cortex Workflow Runner — deterministic sequential executor with sanity checks.
 *
 * Executes YAML-defined workflows in strict step order.
 * Each step: validate paths → render template → invoke tool → validate outputs → advance.
 *
 * Template syntax: {{stepId.field}} references prior step outputs.
 * Bracket indexing: {{djob_run.outputs[0].output_id}} for array access.
 *
 * Accepts an optional WorkflowRewriter (e.g. DeliveryGuard) that
 * rewrites the plan BEFORE execution to inject mandatory obligation
 * enforcement steps.
 *
 * Process chain: Plan → Validate Inputs/Paths → Execute Step → Validate Outputs → Continue
 */

import { randomUUID } from 'node:crypto';
import type { CortexRequest, PolicyDecision, WorkflowSpec } from './types.js';
import type { CortexToolInvoker } from './toolInvoker.js';
import { renderTemplate } from './template.js';
import { WorkflowSanityChecker, REQUIRED_OUTPUT_PATHS_BY_TOOL } from './workflowSanity.js';

/**
 * A WorkflowRewriter transforms a workflow spec before execution.
 * Used by DeliveryGuard to inject mandatory obligation enforcement steps.
 */
export type WorkflowRewriter = (
  spec: WorkflowSpec,
  req: CortexRequest,
  decision: PolicyDecision,
) => WorkflowSpec;

// ── Runner ──

export class WorkflowRunner {
  private readonly sanity = new WorkflowSanityChecker();

  constructor(
    private readonly invoker: CortexToolInvoker,
    private readonly rewriter?: WorkflowRewriter,
  ) {}

  /**
   * Execute a workflow spec sequentially with preflight + post-step validation.
   *
   * If a WorkflowRewriter is configured (e.g. DeliveryGuard), the plan
   * is rewritten BEFORE execution to inject mandatory obligation steps.
   *
   * @param spec       - Workflow specification to execute
   * @param req        - Cortex request (trace_id, tuple, etc.)
   * @param decision   - Policy decision (effect, obligations)
   * @param decisionId - Optional decision ID for evidence linking
   * @returns Accumulated context with all step outputs
   */
  run(
    spec: WorkflowSpec,
    req: CortexRequest,
    decision: PolicyDecision,
    decisionId?: string,
  ): Record<string, unknown> {
    // Rewrite plan BEFORE execution (obligation enforcement)
    const effectiveSpec = this.rewriter
      ? this.rewriter(spec, req, decision)
      : spec;

    const ctx: Record<string, unknown> = {
      trace_id: req.trace_id,
      request_id: req.request_id,
      subject: req.tuple.subject,
      tuple: req.tuple,
    };

    for (const step of effectiveSpec.steps) {
      // 1. Preflight sanity: all {{paths}} used by this step must exist now
      const pre = this.sanity.validateStepPayload(step, ctx);
      if (!pre.ok) {
        const msg = pre.errors.map((e) => `${e.step_id}:${e.path}`).join(', ');
        throw new Error(`CORTEX_WORKFLOW_SANITY_PREFAIL:${msg}`);
      }

      // 2. Render payload strictly (missing paths throw)
      const payload = renderTemplate(step.payload, ctx, { strict: true }) as Record<string, unknown>;

      // 3. Execute tool
      const result = this.invoker.invoke(req, decision, step.tool_id, payload, decisionId);

      // 4. Store outputs
      const slot = step.save_as ?? step.id;
      ctx[slot] = result.output ?? result;
      ctx[`${slot}__meta`] = {
        status: result.status,
        output_hash_sha256: result.output_hash_sha256 ?? null,
        invocation_id: result.invocation_id,
      };

      // 5. Post-step sanity: tool-specific output contract
      const required = REQUIRED_OUTPUT_PATHS_BY_TOOL[step.tool_id];
      if (required?.length) {
        const post = this.sanity.validatePostStep(step, ctx, required);
        if (!post.ok) {
          const msg = post.errors.map((e) => `${e.step_id}:${e.path}`).join(', ');
          throw new Error(`CORTEX_WORKFLOW_SANITY_POSTFAIL:${msg}`);
        }
      }
    }

    return ctx;
  }

  static newTraceId(): string {
    return `trc_${randomUUID()}`;
  }

  static newRequestId(): string {
    return `req_${randomUUID()}`;
  }
}
