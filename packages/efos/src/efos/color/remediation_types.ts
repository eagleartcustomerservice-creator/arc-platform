/**
 * EFOS Deterministic Remediation Plans (DRP) — Type Definitions
 *
 * A DRP is generated when a CPC is marked unsafe. It provides a deterministic
 * operator checklist mapping the safety reason_code to actionable steps,
 * with optional AI augmentation (advisory only, never auto-exec).
 *
 * Immutability invariant:
 *   plan_sha256 = sha256(deepCanonical(deterministic core))
 *   AI augmentation is a non-functional annotation — excluded from hash.
 */

import type { CpcSafetyReasonCode } from './cpc_safety_types.js';

// ── Plan Step ────────────────────────────────────────────────────────────────

export interface RemediationStepVerification {
  check: string;
  pass_criteria: string;
}

export interface RemediationStep {
  step_id: string;
  title: string;
  required: boolean;
  inputs?: Record<string, unknown>;
  expected_output?: Record<string, unknown>;
  verification?: RemediationStepVerification[];
}

// ── AI Augmentation (advisory only) ──────────────────────────────────────────

export type AiConfidence = 'low' | 'medium' | 'high';

export type AiStatus = 'none' | 'pending' | 'ready' | 'failed';

export interface RemediationAiBlock {
  enabled: boolean;
  model?: string | null;
  generated_at?: string | null;
  summary?: string | null;
  runbook_notes?: string | null;
  risk_flags?: string[] | null;
  confidence?: AiConfidence | null;
}

// ── Plan Trigger ─────────────────────────────────────────────────────────────

export interface RemediationTrigger {
  kind: 'cpc_safety';
  cpc_id: string;
  cpc_sha256: string;
  safety_reason_code: CpcSafetyReasonCode;
  safety_reason_json: Record<string, unknown>;
}

// ── Plan Objective ───────────────────────────────────────────────────────────

export interface RemediationObjective {
  kind: 'restore_cpc_safety';
  target_cpc_id: string;
  target_state: 'safe';
}

// ── Plan Prefill ─────────────────────────────────────────────────────────────

export interface RemediationPrefill {
  href: string;
  params: Record<string, string>;
}

// ── Plan Evidence ────────────────────────────────────────────────────────────

export interface RemediationEvidence {
  printer_id: string | null;
  media_id: string | null;
  cal_id: string | null;
  cal_sha256: string | null;
  last_prs_event_id: string | null;
}

// ── Full Plan Object ─────────────────────────────────────────────────────────

/**
 * Complete Remediation Plan v1.
 *
 * plan_sha256 is computed from the deterministic core only (everything except
 * the `ai` block). AI augmentation is a non-functional annotation.
 */
export interface RemediationPlanV1 {
  schema_version: 1;

  plan_id: string;
  plan_sha256: string;

  trigger: RemediationTrigger;
  objective: RemediationObjective;

  steps: RemediationStep[];

  prefill: RemediationPrefill;
  evidence: RemediationEvidence;

  ai: RemediationAiBlock;

  created_at: string;
}

// ── Builder Policy ───────────────────────────────────────────────────────────

/**
 * Policy knobs for the deterministic template builder.
 *
 * Controls which optional steps are included in the generated checklist.
 */
export interface RemediationBuilderPolicy {
  require_nozzle_check?: boolean;
  require_alignment?: boolean;
}

export const DEFAULT_REMEDIATION_BUILDER_POLICY: RemediationBuilderPolicy = {
  require_nozzle_check: true,
  require_alignment: true,
};

// ── Builder Input ────────────────────────────────────────────────────────────

export interface BuildRemediationPlanArgs {
  cpc_id: string;
  cpc_sha256: string;
  safety_reason_code: CpcSafetyReasonCode;
  safety_reason_json: Record<string, unknown>;
  printer_id?: string | null;
  media_id?: string | null;
  cal_id?: string | null;
  cal_sha256?: string | null;
  last_prs_event_id?: string | null;
  policy: RemediationBuilderPolicy;
}

// ── Error Codes ──────────────────────────────────────────────────────────────

export type RemediationErrorCode =
  | 'remediation.plan_not_found'
  | 'remediation.cpc_not_unsafe'
  | 'remediation.safety_row_not_found';

export class RemediationError extends Error {
  readonly code: RemediationErrorCode;

  constructor(code: RemediationErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'RemediationError';
    this.code = code;
  }
}
