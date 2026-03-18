import type { PolicyRule, PolicyRequest, PolicyDecisionV2, ToolDefinition } from './types.js';
import { getBuiltInRules } from './rules/index.js';

/**
 * Cortex Policy Rules Engine — priority-ordered rules evaluator.
 *
 * Rules are sorted by priority (lower = first). The first rule where
 * match() returns true AND evaluate() returns non-null wins.
 * If no rule produces a decision, returns a default deny.
 */
export class PolicyRulesEngine {
  private rules: PolicyRule[];

  constructor(rules?: PolicyRule[]) {
    this.rules = (rules ?? getBuiltInRules()).sort((a, b) => a.priority - b.priority);
  }

  evaluate(request: PolicyRequest, tool: ToolDefinition): PolicyDecisionV2 {
    for (const rule of this.rules) {
      if (rule.match(request, tool)) {
        const decision = rule.evaluate(request, tool);
        if (decision) {
          decision.policy_id = rule.rule_id;
          return decision;
        }
      }
    }

    // Fallback — should not be reached with built-in rules (obligation_assembly always matches)
    return {
      outcome: 'deny',
      reason: 'No policy rule produced a decision',
      obligations: [],
      risk_tier: 2,
      requires_human_approval: false,
      policy_id: 'rule.fallback',
      reason_codes: ['NO_RULE_MATCH'],
    };
  }

  getRules(): PolicyRule[] {
    return [...this.rules];
  }

  addRule(rule: PolicyRule): void {
    this.rules.push(rule);
    this.rules.sort((a, b) => a.priority - b.priority);
  }

  removeRule(ruleId: string): void {
    this.rules = this.rules.filter((r) => r.rule_id !== ruleId);
  }
}
