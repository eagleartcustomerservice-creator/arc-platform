/**
 * Anchor Decision Writer — v1
 *
 * Records every AnchorSupervisorV2 action as an immutable, hash-linked
 * decision in the efos_anchor_decisions table.
 *
 * Each decision is:
 *   1. Canonicalized (deterministic key order via stableStringify)
 *   2. SHA-256 hashed
 *   3. Persisted with a UNIQUE hash constraint (idempotent)
 *   4. Optionally linked to the Ops Ledger as a Merkle leaf
 *
 * Determinism contract:
 *   - All keys are sorted recursively
 *   - Numeric fields are integers (no floats)
 *   - null fields are explicit (never undefined)
 *   - policy_version comes from chain registry (only changes on explicit version bump)
 */

import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import { stableStringify, sha256Hex, newId, nowIso } from '../../../services/efosUtil.js';

// ── Input types ──────────────────────────────────────────────────────────

export interface DecisionInputs {
  submitted_at: string | null;
  pending_age_sec: number;
  status: string;
  current_tx_hash: string | null;
  attempt_count: number;
  bump_count: number;
  rebroadcast_count: number;
  replacement_error_count: number;
}

export interface DecisionObservations {
  any_receipt_found: boolean;
  mempool_present: boolean;
  base_fee_wei: string | null;
  policy_version: string;
  stage: number | null;
  [key: string]: unknown;
}

export type DecisionActionKind =
  | 'wait'
  | 'rebroadcast'
  | 'replace'
  | 'raise_incident'
  | 'confirm'
  | 'fail';

export interface DecisionAction {
  kind: DecisionActionKind;
  reason: string;
  details?: Record<string, unknown>;
}

export interface DecisionResult {
  ok: boolean;
  error_code?: string | null;
  error_detail?: string | null;
}

export interface WriteAnchorDecisionArgs {
  anchor_job_id: string;
  chain_key: string;
  inputs: DecisionInputs;
  observations: DecisionObservations;
  action: DecisionAction;
  result: DecisionResult;
  policy_version: string;
}

export interface WriteAnchorDecisionResult {
  id: string;
  decision_sha256: string;
  ops_ledger_event_id: string | null;
}

// ── SQL ──────────────────────────────────────────────────────────────────

const SQL_INSERT_DECISION = `
  INSERT INTO efos_anchor_decisions
    (id, anchor_job_id, chain_key, decision_kind, decision_reason,
     decision_json, decision_sha256, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`;

const SQL_INSERT_OPS_LEDGER = `
  INSERT INTO efos_ops_ledger_events
    (id, kind, subject_type, subject_id, leaf_sha256, evidence_ref, created_at)
  VALUES (?, 'anchor.decision.v1', 'anchor_job', ?, ?, ?, ?)
`;

const SQL_LINK_OPS_LEDGER = `
  UPDATE efos_anchor_decisions SET ops_ledger_event_id = ? WHERE id = ?
`;

const SQL_UPDATE_JOB_LAST_DECISION = `
  UPDATE efos_anchor_jobs
  SET last_anchor_decision_json = ?,
      last_anchor_decision_at = ?
  WHERE id = ?
`;

// ── Writer ───────────────────────────────────────────────────────────────

/**
 * Persist an anchor decision and optionally link to the Ops Ledger.
 *
 * Returns the decision ID, SHA-256 hash, and Ops Ledger event ID (if created).
 * Duplicate hashes are swallowed (UNIQUE constraint on decision_sha256) and
 * return null — the caller can treat this as idempotent.
 */
export function writeAnchorDecision(
  db: Database,
  args: WriteAnchorDecisionArgs,
  logger?: FastifyBaseLogger,
): WriteAnchorDecisionResult | null {
  const at = nowIso();

  // Build canonical decision object
  const decision = {
    decision_type: 'efos.anchor.decision.v1',
    anchor_job_id: args.anchor_job_id,
    chain_key: args.chain_key,
    at,

    inputs: args.inputs,
    observations: {
      ...args.observations,
      policy_version: args.policy_version,
    },

    action: {
      kind: args.action.kind,
      reason: args.action.reason,
      details: args.action.details ?? {},
    },

    result: {
      ok: !!args.result.ok,
      error_code: args.result.error_code ?? null,
      error_detail: args.result.error_detail ?? null,
    },
  };

  const json = stableStringify(decision);
  const hash = sha256Hex(json);
  const id = `ad_${newId()}`;

  // Attempt insert — UNIQUE on decision_sha256 protects idempotency
  try {
    db.prepare(SQL_INSERT_DECISION).run(
      id,
      args.anchor_job_id,
      args.chain_key,
      args.action.kind,
      args.action.reason,
      json,
      hash,
      at,
    );
  } catch (err: unknown) {
    // UNIQUE constraint violation → duplicate hash → idempotent no-op
    if ((err as any)?.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
        String((err as any)?.message ?? '').includes('UNIQUE constraint failed')) {
      logger?.debug({ anchor_job_id: args.anchor_job_id, hash }, 'Duplicate anchor decision (idempotent skip)');
      return null;
    }
    throw err;
  }

  // Link to Ops Ledger (best-effort — table may not exist in test envs)
  let oleId: string | null = null;
  try {
    oleId = `ole_${newId()}`;
    db.prepare(SQL_INSERT_OPS_LEDGER).run(
      oleId,
      args.anchor_job_id,
      hash,
      id,
      at,
    );
    db.prepare(SQL_LINK_OPS_LEDGER).run(oleId, id);
  } catch {
    oleId = null;
    // Non-fatal — ops ledger linkage is optional
  }

  // Update last_anchor_decision_json on the anchor job (best-effort)
  try {
    db.prepare(SQL_UPDATE_JOB_LAST_DECISION).run(json, at, args.anchor_job_id);
  } catch {
    // Non-fatal — column may not exist in older schemas
  }

  logger?.info(
    { decision_id: id, anchor_job_id: args.anchor_job_id, kind: args.action.kind, reason: args.action.reason },
    'Anchor decision recorded',
  );

  return { id, decision_sha256: hash, ops_ledger_event_id: oleId };
}
