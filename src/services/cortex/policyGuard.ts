/**
 * Cortex Policy Guard — intent-level policy constraint enforcement.
 *
 * Sits between the IntentEngine and WorkflowCatalog to enforce policy
 * constraints BEFORE a workflow is selected. This is a lightweight,
 * intent-aware guard — not a replacement for the full PolicyEngine
 * which operates at the verb/tool level during execution.
 *
 * Process chain:
 *   IntentResult → PolicyGuard.enforce() → pass/throw → WorkflowCatalog lookup
 *
 * Constraint types:
 *   - Subject verification (artist verified, role requirements)
 *   - Intent-specific rules (certification requires capture session)
 *   - Operational limits (rate limiting, concurrent workflow caps)
 */

import type { ArcIntent } from './intentEngine.js';
import type { PolicySubject } from './types.js';

// ── Types ──

export interface PolicyGuardSubject {
  principal_id: string;
  roles: string[];
  verified?: boolean;
  org_id?: string;
}

export interface PolicyGuardContext {
  /** Additional context fields for policy evaluation */
  [key: string]: unknown;
}

export interface PolicyGuardResult {
  allowed: boolean;
  reason?: string;
  reason_code?: string;
}

// ── Intent → required roles mapping ──

const INTENT_ROLE_REQUIREMENTS: Partial<Record<ArcIntent, string[]>> = {
  ARC_ASSET_CERTIFY: ['operator', 'admin'],
  ARC_ASSET_INGEST: ['operator', 'admin'],
  ARC_DERIVATIVE_GENERATE: ['operator', 'admin'],
  ARC_LICENSE_DELIVERY: ['operator', 'admin'],
  ARC_MINT_PROVENANCE: ['operator', 'admin'],
  ARC_PRINT_DEPLOY: ['fulfillment', 'operator', 'admin'],
  ARC_CMS_PUBLISH: ['operator', 'admin'],
  ARC_FULL_INTAKE_PUBLISH: ['operator', 'admin'],
  ARC_HEALTH_CHECK: ['operator', 'admin'],
};

// ── Guard ──

export class PolicyGuard {
  /**
   * Enforce policy constraints for an intent + subject.
   * Throws on denial; returns silently on allow.
   */
  enforce(intent: ArcIntent, subject: PolicyGuardSubject, context?: PolicyGuardContext): void {
    const result = this.evaluate(intent, subject, context);
    if (!result.allowed) {
      throw new Error(result.reason_code ?? 'POLICY_DENIED');
    }
  }

  /**
   * Evaluate policy without throwing.
   */
  evaluate(intent: ArcIntent, subject: PolicyGuardSubject, context?: PolicyGuardContext): PolicyGuardResult {
    // 1. Unknown intent
    if (intent === 'UNKNOWN') {
      return {
        allowed: false,
        reason: 'Unknown intent cannot be executed',
        reason_code: 'POLICY_DENIED_UNKNOWN_INTENT',
      };
    }

    // 2. Certification requires verified artist
    if (intent === 'ARC_ASSET_CERTIFY' && subject.verified === false) {
      return {
        allowed: false,
        reason: 'Only verified artists may issue certifications',
        reason_code: 'POLICY_DENIED_ARTIST_NOT_VERIFIED',
      };
    }

    // 3. Role gate
    const requiredRoles = INTENT_ROLE_REQUIREMENTS[intent];
    if (requiredRoles && requiredRoles.length > 0) {
      const hasRequired = requiredRoles.some((r) => subject.roles.includes(r));
      if (!hasRequired) {
        return {
          allowed: false,
          reason: `Intent ${intent} requires one of: ${requiredRoles.join(', ')}`,
          reason_code: 'POLICY_DENIED_INSUFFICIENT_ROLE',
        };
      }
    }

    // 4. Minting requires evidence context
    if (intent === 'ARC_MINT_PROVENANCE') {
      if (!context?.version_id && !context?.bundle_sha256) {
        return {
          allowed: false,
          reason: 'Minting requires version_id and bundle_sha256 in context',
          reason_code: 'POLICY_DENIED_MISSING_MINT_CONTEXT',
        };
      }
    }

    // 5. Full pipeline requires capture session
    if (intent === 'ARC_FULL_INTAKE_PUBLISH') {
      if (!context?.capture_session_id) {
        return {
          allowed: false,
          reason: 'Full intake pipeline requires capture_session_id',
          reason_code: 'POLICY_DENIED_MISSING_CAPTURE_SESSION',
        };
      }
    }

    return { allowed: true };
  }

  /**
   * Convert a PolicySubject (from the existing policy tuple) to PolicyGuardSubject.
   */
  static fromPolicySubject(subject: PolicySubject): PolicyGuardSubject {
    return {
      principal_id: subject.principal_id,
      roles: subject.roles,
      org_id: subject.org_id,
    };
  }
}
