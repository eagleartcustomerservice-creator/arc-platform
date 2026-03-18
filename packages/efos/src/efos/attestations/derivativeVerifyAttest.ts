/**
 * EFOS Derivative Verify Attestation Writer
 *
 * Creates a tamper-evident, Ed25519-signed attestation over a completed
 * readback verify run.  Idempotent — calling twice for the same verify_run_id
 * returns the existing attestation.
 *
 * Steps:
 *   1. Load job + verify run + failure rows
 *   2. Compute failures_sha256 = sha256(canonical failures JSON)
 *   3. Build canonical attestation payload (stable key order via canonicalStringify)
 *   4. attestation_sha256 = sha256(canonical JSON without signature)
 *   5. signature_b64 = Ed25519(sha256_bytes, EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM)
 *   6. Persist to efos_derivative_verify_attestations
 *   7. Append leaf to efos_ops_ledger_events (leaf = attestation_sha256)
 *   8. Back-fill ops_ledger_event_id onto attestation row
 */

import crypto from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { canonicalStringify } from '../../services/efosCanonicalJson.js';
import { sha256Hex, nowIso } from '../../services/efosUtil.js';
import { signManifestHash, getSigningConfig } from '../../services/efosManifestSigning.js';

// ── Types ────────────────────────────────────────────────────────

export interface VerifyAttestationRow {
  id: string;
  derivative_job_id: string;
  verify_run_id: string;
  attestation_sha256: string;
  attestation_json: string;
  signature_b64: string;
  key_id: string;
  failures_sha256: string;
  evidence_json: string;
  created_at: string;
  ops_ledger_event_id: string | null;
  tail_batch_id: string | null;
  anchor_job_id: string | null;
  tx_hash: string | null;
}

// ── Main ─────────────────────────────────────────────────────────

/**
 * Create (or return existing) attestation for a verify run.
 *
 * Idempotent: subsequent calls for the same verify_run_id return the row.
 */
export async function createDerivativeVerifyAttestation(
  db: Database,
  params: { derivative_job_id: string; verify_run_id: string },
): Promise<VerifyAttestationRow> {
  // Idempotency gate
  const existing = db
    .prepare('SELECT * FROM efos_derivative_verify_attestations WHERE verify_run_id = ?')
    .get(params.verify_run_id) as VerifyAttestationRow | undefined;
  if (existing) return existing;

  // ── 1. Load job ─────────────────────────────────────────────────
  const job = db
    .prepare('SELECT job_id, out_sha256, merkle_root FROM efos_derivative_jobs WHERE job_id = ?')
    .get(params.derivative_job_id) as any;
  if (!job) {
    throw Object.assign(new Error(`Derivative job not found: ${params.derivative_job_id}`), {
      code: 'efos.derivative.not_found',
    });
  }

  // ── 2. Load verify run ──────────────────────────────────────────
  const run = db
    .prepare(
      'SELECT * FROM efos_derivative_verify_runs WHERE id = ? AND job_id = ?',
    )
    .get(params.verify_run_id, params.derivative_job_id) as any;
  if (!run) {
    throw Object.assign(new Error(`Verify run not found: ${params.verify_run_id}`), {
      code: 'efos.verify_run.not_found',
    });
  }

  // ── 3. Load failure rows (deterministic sort order) ─────────────
  const failures = db
    .prepare(
      `SELECT tx, ty, file_offset, byte_length, expected_tile_sha256, actual_tile_sha256
       FROM efos_derivative_verify_failures
       WHERE verify_run_id = ? AND job_id = ?
       ORDER BY ty ASC, tx ASC`,
    )
    .all(params.verify_run_id, params.derivative_job_id) as any[];

  // ── 4. Canonical failures JSON → failures_sha256 ────────────────
  const failuresJson = canonicalStringify(failures);
  const failures_sha256 = sha256Hex(failuresJson);

  // ── 5. Signing config ────────────────────────────────────────────
  const sigConfig = getSigningConfig();
  const created_at = nowIso();

  // ── 6. Build canonical attestation payload ──────────────────────
  // NOTE: canonicalStringify sorts keys recursively, so explicit key
  // order here is just for readability — the output is deterministic regardless.
  const attPayload = {
    attestation_type: 'efos.derivative.verify.attestation.v1',
    created_at,
    derivative_job_id: params.derivative_job_id,
    failures_sha256,
    key_id: sigConfig.pubkeyId,
    out_sha256: String(job.out_sha256 ?? ''),
    signature: '',
    tile_merkle_root_sha256: String(job.merkle_root ?? ''),
    verify_run: {
      completed_at: String(run.completed_at ?? ''),
      mode: String(run.mode),
      seed_sha256: String(run.seed_sha256),
      started_at: String(run.started_at),
      tiles_checked: Number(run.tiles_checked),
      tiles_failed: Number(run.tiles_failed),
      tiles_total: Number(run.tiles_total),
      verify_run_id: String(run.id),
    },
  };

  // attestation_sha256 = sha256(canonical JSON with empty signature field)
  const attJsonNoSig = canonicalStringify(attPayload);
  const attestation_sha256 = sha256Hex(attJsonNoSig);

  // ── 7. Ed25519 sign ──────────────────────────────────────────────
  const { signature_b64 } = signManifestHash(attestation_sha256, sigConfig.privateKeyPem);

  // ── 8. Final canonical JSON ──────────────────────────────────────
  const attestation_json = canonicalStringify({ ...attPayload, signature: signature_b64 });

  // ── 9. Persist attestation ──────────────────────────────────────
  const id = `dva_${crypto.randomUUID()}`;
  const evidence_json = canonicalStringify({ failures_count: failures.length, failures });

  db.prepare(
    `INSERT INTO efos_derivative_verify_attestations
       (id, derivative_job_id, verify_run_id, attestation_sha256, attestation_json,
        signature_b64, key_id, failures_sha256, evidence_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    params.derivative_job_id,
    params.verify_run_id,
    attestation_sha256,
    attestation_json,
    signature_b64,
    sigConfig.pubkeyId,
    failures_sha256,
    evidence_json,
    created_at,
  );

  // ── 10. Append Ops Ledger event (leaf = attestation_sha256) ─────
  const oleId = `ole_${crypto.randomUUID()}`;
  db.prepare(
    `INSERT INTO efos_ops_ledger_events
       (id, kind, subject_type, subject_id, leaf_sha256, evidence_ref, created_at)
     VALUES (?, 'derivative.verify.attestation.v1', 'derivative_job', ?, ?, ?, ?)`,
  ).run(oleId, params.derivative_job_id, attestation_sha256, id, created_at);

  // ── 11. Back-fill ledger event id onto attestation ───────────────
  db.prepare(
    'UPDATE efos_derivative_verify_attestations SET ops_ledger_event_id = ? WHERE id = ?',
  ).run(oleId, id);

  return db
    .prepare('SELECT * FROM efos_derivative_verify_attestations WHERE id = ?')
    .get(id) as VerifyAttestationRow;
}
