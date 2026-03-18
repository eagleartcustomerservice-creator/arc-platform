/**
 * PolicyGate — middleware that enforces governance policy on capability invocations.
 *
 * For capabilities with a governance_verb, the gate:
 *   1. Evaluates the policy via GovernanceService
 *   2. Denies execution if policy outcome is 'deny'
 *   3. Records the decision in the AuditSpine
 *   4. Allows execution with obligations if 'allow_with_obligations'
 *
 * Capabilities without governance_verb pass through unimpeded.
 */

import type { GovernanceService } from '../governance/index.js';
import type { PolicySubject } from '../governance/types.js';
import type { Middleware } from './ExecutionBus.js';

// ── Default Subject ──

const KERNEL_SUBJECT: PolicySubject = {
  kind: 'agent',
  id: 'cortex:kernel',
  roles: ['cortex_agent'],
  capabilities: ['cap:ops.admin_api.write', 'cap:ops.admin_api.read'],
};

// ── Gate ──

export function createPolicyGate(governance: GovernanceService): Middleware {
  return async (req, cap, context, next) => {
    // Skip governance for capabilities without a verb
    if (!cap.governance_verb) {
      return next();
    }

    // Evaluate policy
    const decision = governance.evaluateAndRecord({
      subject: KERNEL_SUBJECT,
      object: {
        kind: 'system',
        id: (req.input.master_id as string)
          ?? (req.input.entity_id as string)
          ?? 'system',
      },
      action: cap.governance_verb,
      context: {
        channel: 'kernel',
        timestamp: context.timestamp,
        purpose: `capability:${cap.name}`,
        session_id: context.request_id,
      },
    });

    if (decision.outcome === 'deny') {
      throw new Error(
        `PolicyGate denied ${cap.name}: ${decision.reason}`,
      );
    }

    // Execute with governance context
    const output = await next();

    return {
      ...output,
      _governance: {
        outcome: decision.outcome,
        obligations: decision.obligations.map((o) => o.type),
        audit_ref: decision.audit_ref,
      },
    };
  };
}

/**
 * Audit middleware — records every capability execution in AuditSpine
 * via recordPolicyDecision (lighter than full tool execution receipt).
 */
export function createAuditMiddleware(governance: GovernanceService): Middleware {
  return async (req, cap, context, next) => {
    const output = await next();

    try {
      governance.audit.recordPolicyDecision({
        subject_id: 'cortex:kernel',
        object_id: (req.input.master_id as string)
          ?? (req.input.entity_id as string)
          ?? 'system',
        action: `capability:${cap.name}`,
        decision: {
          outcome: 'allow',
          reason: 'Kernel capability executed',
          obligations: [],
          risk_tier: cap.risk_tier,
          requires_human_approval: false,
        },
      });
    } catch {
      // Audit recording is non-critical
    }

    return output;
  };
}
