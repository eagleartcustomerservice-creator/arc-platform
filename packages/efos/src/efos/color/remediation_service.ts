/**
 * EFOS Remediation Service — DB Persistence for DRP
 *
 * Orchestrates the remediation plan lifecycle:
 *
 *   1. generatePlan()  — load CPC safety row → build DRP → persist → return
 *   2. getPlan()       — load a previously generated plan by plan_id
 *   3. updateAi()      — write AI augmentation back into a plan
 *
 * The service layer owns all DB access. The builder is pure.
 */

import type { Database } from 'better-sqlite3';
import { deepCanonicalStringify } from '../../lib/canonical_json.js';

import { buildRemediationPlanV1 } from './remediation_builder.js';
import type {
  RemediationBuilderPolicy,
  RemediationPlanV1,
  RemediationAiBlock,
} from './remediation_types.js';
import {
  RemediationError,
  DEFAULT_REMEDIATION_BUILDER_POLICY,
} from './remediation_types.js';
import type { CpcSafetyReasonCode } from './cpc_safety_types.js';

// ── Row Shapes ───────────────────────────────────────────────────────────────

interface SafetyRow {
  cpc_id: string;
  cpc_sha256: string;
  safety_status: string;
  reason_code: string;
  reason_json: string;
  printer_id: string | null;
  media_id: string | null;
  cal_id: string | null;
  cal_sha256: string | null;
}

interface PlanRow {
  plan_id: string;
  plan_sha256: string;
  plan_json: string;
  ai_status: string;
  ai_error: string | null;
}

// ── Generate Plan ────────────────────────────────────────────────────────────

export interface GeneratePlanArgs {
  db: Database;
  cpc_id: string;
  ai_enabled?: boolean;
  policy?: RemediationBuilderPolicy;
}

/**
 * Generate a deterministic remediation plan for an unsafe CPC.
 *
 * 1. Loads the CPC safety row (must exist + be unsafe)
 * 2. Builds DRP via pure deterministic builder
 * 3. Persists to efos_remediation_plans
 * 4. Returns the complete plan
 */
export function generatePlan(args: GeneratePlanArgs): RemediationPlanV1 {
  const { db, cpc_id } = args;
  const policy = args.policy ?? DEFAULT_REMEDIATION_BUILDER_POLICY;

  // ── 1. Load CPC safety row ─────────────────────────────────────────────
  const safety = db.prepare(`
    SELECT cpc_id, cpc_sha256, safety_status, reason_code, reason_json,
           printer_id, media_id, cal_id, cal_sha256
    FROM efos_cpc_safety
    WHERE cpc_id = ?
    LIMIT 1
  `).get(cpc_id) as SafetyRow | undefined;

  if (!safety) {
    throw new RemediationError(
      'remediation.safety_row_not_found',
      `No safety evaluation found for CPC ${cpc_id}`,
    );
  }

  if (safety.safety_status !== 'unsafe') {
    throw new RemediationError(
      'remediation.cpc_not_unsafe',
      `CPC ${cpc_id} is currently safe — no remediation needed`,
    );
  }

  // ── 2. Parse safety reason JSON ────────────────────────────────────────
  let reason_json: Record<string, unknown>;
  try {
    reason_json = JSON.parse(safety.reason_json) as Record<string, unknown>;
  } catch {
    reason_json = {};
  }

  // ── 3. Build deterministic plan ────────────────────────────────────────
  const plan = buildRemediationPlanV1({
    cpc_id: safety.cpc_id,
    cpc_sha256: safety.cpc_sha256,
    safety_reason_code: safety.reason_code as CpcSafetyReasonCode,
    safety_reason_json: reason_json,
    printer_id: safety.printer_id,
    media_id: safety.media_id,
    cal_id: safety.cal_id,
    cal_sha256: safety.cal_sha256,
    policy,
  });

  // ── 4. Set AI block if requested ───────────────────────────────────────
  if (args.ai_enabled) {
    plan.ai = { enabled: true };
  }

  // ── 5. Persist ─────────────────────────────────────────────────────────
  const plan_json = deepCanonicalStringify(plan);

  db.prepare(`
    INSERT INTO efos_remediation_plans
      (plan_id, plan_sha256, plan_json, trigger_kind, cpc_id, cpc_sha256,
       reason_code, printer_id, media_id, cal_id,
       ai_enabled, ai_status, ai_error, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    plan.plan_id,
    plan.plan_sha256,
    plan_json,
    plan.trigger.kind,
    plan.trigger.cpc_id,
    plan.trigger.cpc_sha256,
    plan.trigger.safety_reason_code,
    plan.evidence.printer_id,
    plan.evidence.media_id,
    plan.evidence.cal_id,
    args.ai_enabled ? 1 : 0,
    args.ai_enabled ? 'pending' : 'none',
    null,
    plan.created_at,
  );

  return plan;
}

// ── Get Plan ─────────────────────────────────────────────────────────────────

/**
 * Load a previously generated remediation plan by plan_id.
 */
export function getPlan(db: Database, plan_id: string): RemediationPlanV1 {
  const row = db.prepare(`
    SELECT plan_id, plan_sha256, plan_json, ai_status, ai_error
    FROM efos_remediation_plans
    WHERE plan_id = ?
    LIMIT 1
  `).get(plan_id) as PlanRow | undefined;

  if (!row) {
    throw new RemediationError(
      'remediation.plan_not_found',
      `Remediation plan ${plan_id} not found`,
    );
  }

  const plan = JSON.parse(row.plan_json) as RemediationPlanV1;
  return plan;
}

// ── List Plans for CPC ───────────────────────────────────────────────────────

/**
 * List remediation plans for a given CPC, most recent first.
 */
export function listPlansForCpc(
  db: Database,
  cpc_id: string,
  limit = 20,
): RemediationPlanV1[] {
  const rows = db.prepare(`
    SELECT plan_json
    FROM efos_remediation_plans
    WHERE cpc_id = ?
    ORDER BY created_at DESC
    LIMIT ?
  `).all(cpc_id, limit) as { plan_json: string }[];

  return rows.map(r => JSON.parse(r.plan_json) as RemediationPlanV1);
}

// ── Update AI Augmentation ───────────────────────────────────────────────────

export interface UpdateAiArgs {
  db: Database;
  plan_id: string;
  ai: RemediationAiBlock;
}

/**
 * Write AI augmentation back into a plan.
 *
 * Updates plan_json with the AI block and sets ai_status to 'ready'.
 * Does NOT recompute plan_sha256 — AI is a non-functional annotation.
 */
export function updatePlanAi(args: UpdateAiArgs): RemediationPlanV1 {
  const { db, plan_id, ai } = args;

  const row = db.prepare(`
    SELECT plan_json FROM efos_remediation_plans WHERE plan_id = ? LIMIT 1
  `).get(plan_id) as { plan_json: string } | undefined;

  if (!row) {
    throw new RemediationError(
      'remediation.plan_not_found',
      `Remediation plan ${plan_id} not found`,
    );
  }

  const plan = JSON.parse(row.plan_json) as RemediationPlanV1;
  plan.ai = ai;

  const updated_json = deepCanonicalStringify(plan);

  db.prepare(`
    UPDATE efos_remediation_plans
    SET plan_json = ?, ai_status = ?, ai_error = ?
    WHERE plan_id = ?
  `).run(
    updated_json,
    ai.generated_at ? 'ready' : 'failed',
    null,
    plan_id,
  );

  return plan;
}

/**
 * Mark AI augmentation as failed for a plan.
 */
export function markPlanAiFailed(
  db: Database,
  plan_id: string,
  error_message: string,
): void {
  db.prepare(`
    UPDATE efos_remediation_plans
    SET ai_status = 'failed', ai_error = ?
    WHERE plan_id = ?
  `).run(error_message, plan_id);
}
