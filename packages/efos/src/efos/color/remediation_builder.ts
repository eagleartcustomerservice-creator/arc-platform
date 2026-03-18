/**
 * EFOS Remediation Builder — Deterministic Template Builder
 *
 * Pure function: no DB access, no side effects.
 *
 * Maps safety_reason_code → operator checklist steps, builds prefill URL,
 * computes plan_sha256 from the deterministic core (excluding AI block).
 *
 * Template rules:
 *   calibration_invalidated    → inspect PRS event, nozzle check, alignment,
 *                                 re-linearize, create/approve/link cal
 *   calibration_expired        → nozzle check, re-linearize, create/approve/link cal
 *   calibration_warning_blocked → same as expired (quick refresh scope)
 *   calibration_missing        → confirm printer+media, nozzle check,
 *                                 baseline linearize, create/approve/link cal
 *   calibration_not_approved   → review cal status, approve or recreate
 *   calibration_sha_mismatch   → investigate, recreate calibration
 *   validity_unknown           → re-evaluate validity, create cal if needed
 *   deps_not_approved          → re-approve deps OR create new CPC
 *   (fallback)                 → investigate + remediate
 */

import { randomUUID } from 'node:crypto';
import { deepCanonicalStringify, sha256Hex } from '../../lib/canonical_json.js';

import type {
  BuildRemediationPlanArgs,
  RemediationPlanV1,
  RemediationStep,
  RemediationStepVerification,
} from './remediation_types.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

function id(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

// ── Builder ──────────────────────────────────────────────────────────────────

/**
 * Build a deterministic remediation plan from a CPC safety evaluation result.
 *
 * The plan_sha256 is computed from the deterministic core only — the `ai`
 * block is excluded. This ensures AI augmentation (added later) does not
 * break the immutability anchor.
 */
export function buildRemediationPlanV1(args: BuildRemediationPlanArgs): RemediationPlanV1 {
  const steps: RemediationStep[] = [];

  const add = (
    step_id: string,
    title: string,
    required = true,
    verification: RemediationStepVerification[] = [],
  ): void => {
    steps.push({ step_id, title, required, verification });
  };

  // ── Common baseline: nozzle check ──────────────────────────────────────
  if (args.policy.require_nozzle_check !== false) {
    add('nozzle_check', 'Run nozzle check and record result', true, [
      { check: 'nozzle_check_pass', pass_criteria: 'All channels present; no banding/defects' },
    ]);
  }

  // ── Reason-specific steps ──────────────────────────────────────────────
  switch (args.safety_reason_code) {
    case 'calibration_invalidated':
      add('review_invalidator',
        'Review invalidator event and confirm printer state (alignment/head/ink/firmware)', true);
      if (args.policy.require_alignment !== false) {
        add('alignment_verify',
          'Verify/perform head alignment and record outcome', true);
      }
      add('relinearize',
        'Run re-linearization (per-channel) for this printer+media', true);
      add('create_calibration',
        'Create new CalibrationState (staged) with evidence artifacts', true);
      add('approve_calibration',
        'Approve CalibrationState (attested)', true);
      add('link_cpc',
        'Link approved CalibrationState to CPC and re-evaluate safety', true);
      break;

    case 'calibration_expired':
    case 'calibration_warning_blocked':
      add('relinearize',
        'Run refresh linearization + ink limits check for this media', true);
      add('create_calibration',
        'Create new CalibrationState (staged) from refresh results', true);
      add('approve_calibration',
        'Approve CalibrationState (attested)', true);
      add('link_cpc',
        'Link approved CalibrationState to CPC and re-evaluate safety', true);
      break;

    case 'calibration_missing':
      add('confirm_printer_media',
        'Confirm correct printer + media selection for CPC', true);
      add('baseline_linearize',
        'Run baseline linearization + ink limits', true);
      add('create_calibration',
        'Create CalibrationState (staged) with evidence', true);
      add('approve_calibration',
        'Approve CalibrationState (attested)', true);
      add('link_cpc',
        'Link approved CalibrationState to CPC and re-evaluate safety', true);
      break;

    case 'calibration_not_approved':
      add('review_cal_status',
        'Review calibration approval status and identify blocker', true);
      add('approve_or_recreate',
        'Approve existing calibration OR create new CalibrationState', true);
      add('link_cpc',
        'Link approved CalibrationState to CPC and re-evaluate safety', true);
      break;

    case 'calibration_sha_mismatch':
      add('investigate_mismatch',
        'Investigate SHA mismatch — compare expected vs actual calibration hash', true);
      add('recreate_calibration',
        'Create fresh CalibrationState with correct evidence artifacts', true);
      add('approve_calibration',
        'Approve CalibrationState (attested)', true);
      add('link_cpc',
        'Link approved CalibrationState to CPC and re-evaluate safety', true);
      break;

    case 'validity_unknown':
      add('reevaluate_validity',
        'Trigger calibration validity re-evaluation for this printer+media', true);
      add('create_calibration_if_needed',
        'Create new CalibrationState if validity cannot be restored', false);
      add('approve_calibration',
        'Approve CalibrationState (attested)', false);
      add('link_cpc',
        'Link approved CalibrationState to CPC and re-evaluate safety', true);
      break;

    case 'deps_not_approved':
      add('review_deps',
        'Identify which dependency lost approval (profile/channelset/screening)', true);
      add('remediate_deps',
        'Re-approve dependency OR create new approved replacement', true);
      add('revise_cpc',
        'Create CPC vNext referencing approved dependencies and approve it', true);
      break;

    default:
      add('investigate',
        'Investigate safety reason and collect evidence', true);
      add('remediate',
        'Create remediation action (calibration or CPC update)', true);
      break;
  }

  // ── Prefill URL contract ───────────────────────────────────────────────
  const params: Record<string, string> = {
    from: 'cpc_safety',
    cpc_id: args.cpc_id,
    reason_code: args.safety_reason_code,
  };
  if (args.printer_id) params.printer_id = args.printer_id;
  if (args.media_id) params.media_id = args.media_id;
  if (args.cal_id) params.prev_cal_id = args.cal_id;
  if (args.cal_sha256) params.prev_cal_sha256 = args.cal_sha256;

  const href = '/admin/calibrations/new?' + new URLSearchParams(params).toString();

  // ── Assemble deterministic core (AI excluded from hash) ────────────────
  const plan: RemediationPlanV1 = {
    schema_version: 1,
    plan_id: id('rp'),
    plan_sha256: '', // computed below

    trigger: {
      kind: 'cpc_safety',
      cpc_id: args.cpc_id,
      cpc_sha256: args.cpc_sha256,
      safety_reason_code: args.safety_reason_code,
      safety_reason_json: args.safety_reason_json,
    },

    objective: {
      kind: 'restore_cpc_safety',
      target_cpc_id: args.cpc_id,
      target_state: 'safe',
    },

    steps,

    prefill: { href, params },

    evidence: {
      printer_id: args.printer_id ?? null,
      media_id: args.media_id ?? null,
      cal_id: args.cal_id ?? null,
      cal_sha256: args.cal_sha256 ?? null,
      last_prs_event_id: args.last_prs_event_id ?? null,
    },

    ai: { enabled: false },

    created_at: nowIso(),
  };

  // ── Compute plan_sha256 from deterministic core ────────────────────────
  // Exclude `ai` and `plan_sha256` itself from the hash input
  const hashInput = {
    schema_version: plan.schema_version,
    plan_id: plan.plan_id,
    trigger: plan.trigger,
    objective: plan.objective,
    steps: plan.steps,
    prefill: plan.prefill,
    evidence: plan.evidence,
    created_at: plan.created_at,
  };

  plan.plan_sha256 = sha256Hex(deepCanonicalStringify(hashInput));

  return plan;
}
