/**
 * EFOS Build Identity Immutability Gate
 *
 * Locks engine build identity on first attempt per job.
 * Subsequent attempts must present the same build identity;
 * mismatch = terminal fail (governance breach).
 *
 * Uses engine_git_sha IS NOT NULL as the "locked" indicator,
 * since engine_build_id already exists as NOT NULL from migration 117.
 *
 * Governance events written to efos_strip_events (free-form event_type).
 *
 * Reuses:
 *   nowIso() / newId() — src/services/efosUtil.ts
 */

import type { Database } from 'better-sqlite3';
import type { EfosBuildIdentity } from '../types/efosRip.js';
import { nowIso, newId } from './efosUtil.js';

// ── Input / Output Types ─────────────────────────────────────────

export interface BuildIdentityGateArgs {
  job_id: string;
  manifest_id: string;
  build_info: EfosBuildIdentity;
}

export interface BuildIdentityGateOk {
  ok: true;
  locked: EfosBuildIdentity;
}

export interface BuildIdentityGateFail {
  ok: false;
  error_code: string;
  error_message: string;
}

export type BuildIdentityGateResult = BuildIdentityGateOk | BuildIdentityGateFail;

// ── SQL Statements ───────────────────────────────────────────────

const SQL_READ_BUILD = `
  SELECT engine_build_id, engine_git_sha, engine_build_time,
         rip_version, color_pipeline_version, transport_pipeline_version
  FROM efos_print_jobs WHERE job_id = ?
`;

const SQL_LOCK_JOB = `
  UPDATE efos_print_jobs
  SET engine_git_sha = ?, engine_build_time = ?,
      rip_version = ?, color_pipeline_version = ?, transport_pipeline_version = ?,
      updated_at = ?
  WHERE job_id = ?
`;

const SQL_LOCK_MANIFEST = `
  UPDATE efos_print_manifests
  SET engine_build_id = ?, engine_git_sha = ?, engine_build_time = ?,
      rip_version = ?, color_pipeline_version = ?, transport_pipeline_version = ?,
      updated_at = ?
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

// ── Comparison Helper ─────────────────────────────────────────────

const BUILD_FIELDS: (keyof EfosBuildIdentity)[] = [
  'engine_build_id',
  'engine_git_sha',
  'engine_build_time',
  'rip_version',
  'color_pipeline_version',
  'transport_pipeline_version',
];

// ── Public API ───────────────────────────────────────────────────

/**
 * Enforce build identity immutability for a job.
 *
 * - Reads existing build identity from efos_print_jobs
 * - If engine_git_sha is null → first time → lock both tables
 * - If engine_git_sha is set → compare all fields
 *   - Match → ok (no-op)
 *   - Mismatch → terminal fail
 */
export function enforceBuildIdentity(
  db: Database,
  args: BuildIdentityGateArgs,
): BuildIdentityGateResult {
  const now = nowIso();
  const { build_info } = args;

  // 1. Read existing build identity
  const existing = db.prepare(SQL_READ_BUILD).get(args.job_id) as {
    engine_build_id: string;
    engine_git_sha: string | null;
    engine_build_time: string | null;
    rip_version: string | null;
    color_pipeline_version: string | null;
    transport_pipeline_version: string | null;
  } | undefined;

  if (!existing) {
    return {
      ok: false,
      error_code: 'governance.job_not_found',
      error_message: `Job not found: ${args.job_id}`,
    };
  }

  // 2. Check if already locked (engine_git_sha IS NOT NULL = locked)
  if (existing.engine_git_sha !== null) {
    // Compare all fields
    const mismatches: string[] = [];
    for (const field of BUILD_FIELDS) {
      const existingVal = existing[field];
      const newVal = build_info[field];
      if (existingVal !== newVal) {
        mismatches.push(`${field}: ${existingVal} → ${newVal}`);
      }
    }

    if (mismatches.length > 0) {
      const details = {
        mismatches,
        expected: {
          engine_build_id: existing.engine_build_id,
          engine_git_sha: existing.engine_git_sha,
          engine_build_time: existing.engine_build_time,
          rip_version: existing.rip_version,
          color_pipeline_version: existing.color_pipeline_version,
          transport_pipeline_version: existing.transport_pipeline_version,
        },
        actual: build_info,
      };
      db.prepare(SQL_INSERT_EVENT).run(
        newId(), args.job_id, 'governance.engine_build_breach', now,
        JSON.stringify(details),
      );
      db.prepare(SQL_FAIL_JOB).run(
        'governance.engine_build_breach',
        `Build identity mismatch: ${mismatches[0]}`,
        now, now, args.job_id,
      );
      return {
        ok: false,
        error_code: 'governance.engine_build_breach',
        error_message: `Build identity mismatch: ${mismatches.join('; ')}`,
      };
    }

    // All fields match — no-op
    return { ok: true, locked: build_info };
  }

  // 3. First lock — persist on both tables
  db.prepare(SQL_LOCK_JOB).run(
    build_info.engine_git_sha,
    build_info.engine_build_time,
    build_info.rip_version,
    build_info.color_pipeline_version,
    build_info.transport_pipeline_version,
    now,
    args.job_id,
  );
  db.prepare(SQL_LOCK_MANIFEST).run(
    build_info.engine_build_id,
    build_info.engine_git_sha,
    build_info.engine_build_time,
    build_info.rip_version,
    build_info.color_pipeline_version,
    build_info.transport_pipeline_version,
    now,
    args.manifest_id,
  );

  // 4. Log governance event
  const lockDetails = {
    action: 'first_lock',
    build_info,
  };
  db.prepare(SQL_INSERT_EVENT).run(
    newId(), args.job_id, 'governance.engine_build_locked', now,
    JSON.stringify(lockDetails),
  );

  return { ok: true, locked: build_info };
}
