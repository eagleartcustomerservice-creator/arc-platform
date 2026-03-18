/**
 * EFOS Transport Immutability Gate
 *
 * Enforces deterministic transport configuration across retries.
 * Two locks are checked:
 *   1. transport_plan_hash  — intent: "what we plan to do"
 *   2. transport_options_hash — execution: "what we actually configured"
 *
 * First attempt  → compute hashes, persist + lock on both tables, log governance event
 * Same attempt   → hashes match, continue (no-op)
 * Drift detected → terminal fail via failJob(), log breach event
 *
 * Governance events written to efos_strip_events (free-form event_type).
 *
 * Reuses:
 *   canonicalStringify() — src/services/efosCanonicalJson.ts
 *   sha256Hex() / nowIso() — src/services/efosUtil.ts
 */

import type { Database } from 'better-sqlite3';
import { canonicalStringify } from './efosCanonicalJson.js';
import { sha256Hex, nowIso, newId } from './efosUtil.js';

// ── Input / Output Types ─────────────────────────────────────────

export interface TransportGateArgs {
  job_id: string;
  manifest_id: string;
  /** The transport plan object (profile + policy → what we intend) */
  transport_plan: Record<string, unknown>;
  /** CUPS queue name */
  cups_queue: string;
  /** LP arguments array */
  lp_args: string[];
}

export interface TransportGateOk {
  ok: true;
  transport_plan_hash: string;
  transport_options_hash: string;
  transport_plan_json: string;
  lp_args_json: string;
}

export interface TransportGateFail {
  ok: false;
  error_code: string;
  error_message: string;
}

export type TransportGateResult = TransportGateOk | TransportGateFail;

// ── SQL Statements ───────────────────────────────────────────────

const SQL_READ_JOB_HASHES = `
  SELECT transport_plan_hash, transport_options_hash, lp_args_json
  FROM efos_print_jobs WHERE job_id = ?
`;

const SQL_LOCK_JOB = `
  UPDATE efos_print_jobs
  SET transport_plan_hash = ?, transport_options_hash = ?,
      transport_plan_json = ?, lp_args_json = ?, updated_at = ?
  WHERE job_id = ?
`;

const SQL_LOCK_MANIFEST = `
  UPDATE efos_print_manifests
  SET transport_plan_hash = ?, transport_options_hash = ?,
      transport_plan_json = ?, lp_args_json = ?, updated_at = ?
  WHERE manifest_id = ?
`;

const SQL_FAIL_JOB = `
  UPDATE efos_print_jobs
  SET status = 'failed', error_code = ?, error_message = ?,
      updated_at = ?, finished_at = ?
  WHERE job_id = ?
`;

const SQL_INSERT_EVENT = `
  INSERT INTO efos_strip_events (event_id, job_id, event_type, at, by, details_json)
  VALUES (?, ?, ?, ?, 'governance', ?)
`;

// ── Public API ───────────────────────────────────────────────────

/**
 * Enforce transport immutability for a job.
 *
 * - Computes plan hash + options hash from the provided args
 * - Compares against existing locked hashes
 * - First time: persists and locks
 * - Match: returns ok
 * - Mismatch: terminal fail
 */
export function enforceTransportImmutability(
  db: Database,
  args: TransportGateArgs,
): TransportGateResult {
  const now = nowIso();

  // 1. Compute hashes
  const transportPlanJson = canonicalStringify(args.transport_plan);
  const transportPlanHash = sha256Hex(transportPlanJson);

  const lpArgsJson = canonicalStringify(args.lp_args);
  const optionsPayload = { cups_queue: args.cups_queue, lp_args_json: lpArgsJson };
  const transportOptionsHash = sha256Hex(canonicalStringify(optionsPayload));

  // 2. Read existing locks
  const existing = db.prepare(SQL_READ_JOB_HASHES).get(args.job_id) as {
    transport_plan_hash: string | null;
    transport_options_hash: string | null;
    lp_args_json: string | null;
  } | undefined;

  if (!existing) {
    return {
      ok: false,
      error_code: 'governance.job_not_found',
      error_message: `Job not found: ${args.job_id}`,
    };
  }

  // 3. Check plan hash
  if (existing.transport_plan_hash !== null) {
    if (existing.transport_plan_hash !== transportPlanHash) {
      const details = {
        expected: existing.transport_plan_hash,
        actual: transportPlanHash,
        drift: 'transport_plan',
      };
      db.prepare(SQL_INSERT_EVENT).run(
        newId(), args.job_id, 'governance.transport_plan_breach', now,
        JSON.stringify(details),
      );
      db.prepare(SQL_FAIL_JOB).run(
        'governance.transport_plan_breach',
        `Transport plan hash drift: expected ${existing.transport_plan_hash.slice(0, 12)}, got ${transportPlanHash.slice(0, 12)}`,
        now, now, args.job_id,
      );
      return {
        ok: false,
        error_code: 'governance.transport_plan_breach',
        error_message: `Transport plan hash drift detected`,
      };
    }

    // 4. Check options hash (only if plan passed)
    if (existing.transport_options_hash !== null && existing.transport_options_hash !== transportOptionsHash) {
      const details = {
        expected: existing.transport_options_hash,
        actual: transportOptionsHash,
        drift: 'transport_options',
        old_lp_args_json: existing.lp_args_json,
        new_lp_args_json: lpArgsJson,
      };
      db.prepare(SQL_INSERT_EVENT).run(
        newId(), args.job_id, 'governance.transport_options_breach', now,
        JSON.stringify(details),
      );
      db.prepare(SQL_FAIL_JOB).run(
        'governance.transport_options_breach',
        `Transport options hash drift: expected ${existing.transport_options_hash.slice(0, 12)}, got ${transportOptionsHash.slice(0, 12)}`,
        now, now, args.job_id,
      );
      return {
        ok: false,
        error_code: 'governance.transport_options_breach',
        error_message: `Transport options hash drift detected`,
      };
    }

    // Already locked and matches — no-op
    return {
      ok: true,
      transport_plan_hash: transportPlanHash,
      transport_options_hash: transportOptionsHash,
      transport_plan_json: transportPlanJson,
      lp_args_json: lpArgsJson,
    };
  }

  // 5. First lock — persist on both tables
  db.prepare(SQL_LOCK_JOB).run(
    transportPlanHash, transportOptionsHash,
    transportPlanJson, lpArgsJson,
    now, args.job_id,
  );
  db.prepare(SQL_LOCK_MANIFEST).run(
    transportPlanHash, transportOptionsHash,
    transportPlanJson, lpArgsJson,
    now, args.manifest_id,
  );

  // 6. Log governance event
  const lockDetails = {
    transport_plan_hash: transportPlanHash,
    transport_options_hash: transportOptionsHash,
    action: 'first_lock',
  };
  db.prepare(SQL_INSERT_EVENT).run(
    newId(), args.job_id, 'governance.transport_locked', now,
    JSON.stringify(lockDetails),
  );

  return {
    ok: true,
    transport_plan_hash: transportPlanHash,
    transport_options_hash: transportOptionsHash,
    transport_plan_json: transportPlanJson,
    lp_args_json: lpArgsJson,
  };
}
