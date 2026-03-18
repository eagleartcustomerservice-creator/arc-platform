import type {
  PolicyRequest,
  PolicyDecisionV2,
} from './types.js';
import { ToolRegistry } from './ToolRegistry.js';
import { PolicyRulesEngine } from './PolicyRulesEngine.js';

/**
 * Policy Decision Point (PDP) for Cortex Governance.
 *
 * Evaluates: (subject, object, action, context) → (allow/deny + obligations)
 *
 * Decision chain:
 *   1. Tool existence check (action must map to a registered tool)
 *   2. Delegate to PolicyRulesEngine for all remaining gates
 *
 * Public API unchanged from v1 — backward compatible.
 */
export class PolicyDecisionPoint {
  private readonly registry: ToolRegistry;
  private readonly rulesEngine: PolicyRulesEngine;

  constructor(registry?: ToolRegistry, rulesEngine?: PolicyRulesEngine) {
    this.registry = registry ?? new ToolRegistry();
    this.rulesEngine = rulesEngine ?? new PolicyRulesEngine();
  }

  evaluate(request: PolicyRequest): PolicyDecisionV2 {
    const tool = this.registry.getByVerb(request.action);

    // Gate 1: Tool must exist (kept inline — not a policy rule)
    if (!tool) {
      return {
        outcome: 'deny',
        reason: `Unknown action verb: ${request.action}`,
        obligations: [],
        risk_tier: 2,
        requires_human_approval: false,
        policy_id: 'gate.tool_existence',
        reason_codes: ['UNKNOWN_VERB'],
      };
    }

    // Delegate remaining gates to the rules engine
    return this.rulesEngine.evaluate(request, tool);
  }
}
