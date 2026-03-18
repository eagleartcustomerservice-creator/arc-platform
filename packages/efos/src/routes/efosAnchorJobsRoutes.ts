import type { FastifyInstance } from 'fastify';
import { sendOk, sendBadRequest, sendNotFound } from '@arc/shared/utils/response';
import { nowIso } from '../services/efosUtil.js';
import { verifyAnchorJobOnchain } from '../efos/anchors/verifyAnchorJobOnchain.js';
import { verifyAnchorJobByKind } from '../efos/anchors/verifyAnchorJobByKind.js';
import { submitAnchorJob } from '../efos/anchors/submit/submitAnchorJob.js';
import { bumpFeeForAnchorJob } from '../efos/anchors/submit/bumpFeeForAnchorJob.js';
import { rebroadcastLatestAttempt } from '../efos/anchors/rebroadcast/rebroadcastLatest.js';
import { appendOpsLedgerEvent } from '../lib/opsLedger.js';
import { payloadHash } from '../lib/payload_hash.js';
import {
  createActionChallenge,
  consumeChallengeOrThrow,
  writeActionSignature,
  CONFIRM_PHRASES,
} from '../lib/action_challenge.js';
import { requireCapability } from '@arc/shared/auth/guard';
import { CAPABILITIES } from '@arc/shared/auth/capabilities';

const TX_HASH_RE = /^0x[0-9a-fA-F]{64}$/;

export default async function efosAnchorJobsRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // GET /efos/anchor-jobs — filtered list
  fastify.get('/efos/anchor-jobs', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_READ)] }, async (request, reply) => {
    const q = request.query as Record<string, string>;
    const status = q.status ?? null;
    const chainKey = q.chain_key ?? null;
    const kind = q.kind ?? null;
    const limit = Math.min(parseInt(q.limit ?? '50', 10) || 50, 200);

    const clauses: string[] = [];
    const params: unknown[] = [];

    if (status) {
      clauses.push('status = ?');
      params.push(status);
    }
    if (chainKey) {
      clauses.push('chain_key = ?');
      params.push(chainKey);
    }
    if (kind) {
      clauses.push('kind = ?');
      params.push(kind);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    params.push(limit);

    const rows = db
      .prepare(
        `SELECT id, kind, chain_key, commitment_sha256, calldata_hex, status,
                tx_hash, first_tx_hash, current_tx_hash, bump_count, last_fee_bump_at,
                failure_code, failure_detail,
                verified_commitment_sha256, verify_checked_at,
                created_at, submitted_at, confirmed_at
         FROM efos_anchor_jobs
         ${where}
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(...params);

    return sendOk(reply, { anchor_jobs: rows });
  });

  // GET /efos/anchor-jobs/:id — single job detail
  fastify.get('/efos/anchor-jobs/:id', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_READ)] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const job = db.prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`).get(id);
    if (!job) return sendNotFound(reply, 'anchor job not found');
    return sendOk(reply, { anchor_job: job });
  });

  // POST /efos/anchor-jobs/:id/mark-submitted
  fastify.post('/efos/anchor-jobs/:id/mark-submitted', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_ADMIN)] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { tx_hash } = request.body as { tx_hash?: string };

    if (!tx_hash || !TX_HASH_RE.test(tx_hash)) {
      return sendBadRequest(
        reply,
        'tx_hash must be a 0x-prefixed 32-byte hex string (0x + 64 hex chars)'
      );
    }

    const job = db
      .prepare(
        `SELECT id, status, tx_hash FROM efos_anchor_jobs WHERE id = ?`
      )
      .get(id);

    if (!job) return sendNotFound(reply, 'anchor job not found');

    // Immutability gate: confirmed and failed jobs are terminal
    if (job.status === 'confirmed' || job.status === 'failed') {
      return sendBadRequest(
        reply,
        `anchor job is already in terminal state: ${job.status}`
      );
    }

    // Idempotent: same tx_hash + already submitted → return current state
    const existingFirstHash = job.first_tx_hash ?? job.tx_hash;
    if (job.status === 'submitted' && existingFirstHash === tx_hash) {
      const current = db
        .prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`)
        .get(id);
      return sendOk(reply, { anchor_job: current });
    }

    // first_tx_hash is immutable once set — cannot change via this endpoint
    if (job.status === 'submitted' && existingFirstHash) {
      return sendBadRequest(
        reply,
        'anchor job already has a tx_hash; use bump-fee endpoint to replace'
      );
    }

    const now = nowIso();
    db.prepare(
      `UPDATE efos_anchor_jobs
       SET status          = 'submitted',
           tx_hash         = ?,
           first_tx_hash   = COALESCE(first_tx_hash, ?),
           current_tx_hash = ?,
           submitted_at    = ?
       WHERE id = ?`
    ).run(tx_hash, tx_hash, tx_hash, now, id);

    // Back-fill tx_hash onto linked attestations
    db.prepare(
      `UPDATE efos_derivative_verify_attestations
       SET tx_hash = ?
       WHERE anchor_job_id = ?`
    ).run(tx_hash, id);

    const updated = db
      .prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`)
      .get(id);

    return sendOk(reply, { anchor_job: updated });
  });

    // POST /efos/anchor-jobs/:id/verify — trigger on-chain commitment check
  fastify.post('/efos/anchor-jobs/:id/verify', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_OPERATE)] }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const job = db
      .prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`)
      .get(id);

    if (!job) return sendNotFound(reply, 'anchor job not found');

    if (!job.tx_hash) {
      return sendBadRequest(
        reply,
        'anchor job has no tx_hash; mark as submitted first'
      );
    }

    if (job.status === 'confirmed') {
      return sendOk(reply, {
        ok: true,
        already_confirmed: true,
        anchor_job: job,
      });
    }

    const res = await verifyAnchorJobOnchain(db, {
      chain_key: job.chain_key,
      tx_hash: job.tx_hash,
      expected_commitment_sha256: job.commitment_sha256,
    });

    const now = nowIso();

    // Always record the last check time + observed commitment
    db.prepare(
      `UPDATE efos_anchor_jobs
       SET verified_commitment_sha256 = ?,
           verify_checked_at = ?
       WHERE id = ?`
    ).run(res.observed_commitment_sha256 ?? null, now, id);

    if (res.ok) {
      db.prepare(
        `UPDATE efos_anchor_jobs
         SET status = 'confirmed', confirmed_at = ?
         WHERE id = ? AND status = 'submitted'`
      ).run(now, id);

      // Back-fill tx_hash onto linked attestations (idempotent)
      db.prepare(
        `UPDATE efos_derivative_verify_attestations
         SET tx_hash = ?
         WHERE anchor_job_id = ? AND (tx_hash IS NULL OR tx_hash != ?)`
      ).run(job.tx_hash, id, job.tx_hash);
    } else if (res.reason === 'tx_failed' || res.reason === 'commitment_mismatch') {
      // Permanent failures — mark job failed
      db.prepare(
        `UPDATE efos_anchor_jobs
         SET status = 'failed',
             failure_code = ?,
             failure_detail = ?
         WHERE id = ? AND status = 'submitted'`
      ).run(`anchor.${res.reason}`, JSON.stringify(res), id);
    }
    // Other reasons (receipt_not_found, rpc_not_configured, etc.) are transient — leave as submitted

    const updated = db
      .prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`)
      .get(id);

    return sendOk(reply, {
      ok: res.ok,
      reason: res.reason,
      verified_commitment_sha256: res.observed_commitment_sha256 ?? null,
      chain_key: job.chain_key,
      tx_hash: job.tx_hash,
      explorer_href: res.explorer_href ?? null,
      verify_checked_at: now,
      anchor_job: updated,
    });
  });

  // POST /efos/anchor-jobs/:id/submit — EFOS-managed sign + broadcast pipeline
  fastify.post('/efos/anchor-jobs/:id/submit', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_ADMIN)] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { dry_run = false } = (request.body ?? {}) as { dry_run?: boolean };

    try {
      const result = await submitAnchorJob(db, id, Boolean(dry_run));
      return sendOk(reply, result);
    } catch (err: any) {
      const status: number = err.status ?? 500;
      if (status === 404) return sendNotFound(reply, err.message);
      if (status === 400) return sendBadRequest(reply, err.message);
      throw err; // let Fastify handle 500s with its default error handler
    }
  });

  // GET /efos/anchor-jobs/:id/attempts — tx broadcast history (newest first)
  fastify.get('/efos/anchor-jobs/:id/attempts', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_READ)] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const rows = db
      .prepare(
        `SELECT id, tx_hash, nonce, gas_limit,
                max_fee_per_gas_wei, max_priority_fee_per_gas_wei,
                from_address, to_address, created_at
         FROM efos_tx_attempts
         WHERE anchor_job_id = ?
         ORDER BY created_at DESC
         LIMIT 20`
      )
      .all(id);
    return sendOk(reply, { attempts: rows });
  });

  // POST /efos/anchor-jobs/:id/bump-fee — manual EIP-1559 fee replacement
  fastify.post('/efos/anchor-jobs/:id/bump-fee', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_ADMIN)] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const result = await bumpFeeForAnchorJob(db, id);
      return sendOk(reply, result);
    } catch (err: any) {
      const status: number = err.status ?? 500;
      if (status === 404) return sendNotFound(reply, err.message);
      if (status === 400) return sendBadRequest(reply, err.message);
      throw err;
    }
  });

  // POST /efos/anchor-jobs/:id/rebroadcast — re-send latest signed bytes to RPC
  // (mempool-drop recovery; does not re-sign or change fees)
  fastify.post('/efos/anchor-jobs/:id/rebroadcast', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_ADMIN)] }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const job = db.prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`).get(id);
    if (!job) return sendNotFound(reply, 'anchor job not found');
    if (job.status !== 'submitted') {
      return sendBadRequest(reply, `anchor job status is '${job.status}'; must be 'submitted' to rebroadcast`);
    }

    const [chain, network] = (job.chain_key as string).split(':');
    const chainRow = db
      .prepare(
        `SELECT rpc_url FROM efos_chain_network_registry
         WHERE chain = ? AND network = ? AND is_enabled = 1`,
      )
      .get(chain, network) as { rpc_url: string | null } | undefined;

    if (!chainRow?.rpc_url) {
      return sendBadRequest(reply, `chain '${job.chain_key}' not configured or rpc_url missing`);
    }

    try {
      const result = await rebroadcastLatestAttempt(db, chainRow.rpc_url, id);
      const updatedJob = db.prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`).get(id);
      return sendOk(reply, { ...result, anchor_job: updatedJob });
    } catch (err: any) {
      const status: number = err.status ?? 500;
      if (status === 400) return sendBadRequest(reply, err.message);
      throw err;
    }
  });

  // POST /efos/anchors/jobs/:id/submit — operator manually records a tx_hash
  //   after submitting the signed transaction externally (signer workflow).
  //
  //   Body: { tx_hash: "0x...64 hex" }
  //
  //   - Validates tx_hash format
  //   - Idempotent: same hash + already submitted → returns current state
  //   - Flips anchor_job status: prepared → submitted
  //   - Appends ops-ledger event: tail_anchor.submitted
  //
  //   Distinct from POST /efos/anchor-jobs/:id/submit which runs the EFOS-managed
  //   sign + broadcast pipeline. This endpoint is for external signers.
  fastify.post('/efos/anchors/jobs/:id/submit', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_ADMIN)] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { tx_hash } = (request.body ?? {}) as { tx_hash?: string };

    if (!tx_hash || !TX_HASH_RE.test(tx_hash)) {
      return sendBadRequest(
        reply,
        'tx_hash must be a 0x-prefixed 32-byte hex string (0x + 64 hex chars)',
      );
    }

    const job = db
      .prepare(`SELECT id, status, ref_kind, ref_id FROM efos_anchor_jobs WHERE id = ?`)
      .get(id) as { id: string; status: string; ref_kind: string | null; ref_id: string | null } | undefined;

    if (!job) return sendNotFound(reply, 'anchor job not found');

    // Idempotent: same tx_hash, already submitted → return current state
    const current = db.prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`).get(id) as any;
    if (job.status === 'submitted' && current?.tx_hash === tx_hash) {
      return sendOk(reply, { anchor_job: current });
    }

    // Terminal or already-submitted (different hash) guard
    if (job.status !== 'prepared') {
      return reply.code(409).send({
        ok: false,
        error: {
          code: 'conflict.anchor_job_state',
          message: `Anchor job is not in prepared state (current: ${job.status}).`,
        },
      });
    }

    const t = nowIso();

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE efos_anchor_jobs
         SET status = 'submitted', tx_hash = ?,
             first_tx_hash   = COALESCE(first_tx_hash, ?),
             current_tx_hash = ?,
             submitted_at    = ?, updated_at = ?
         WHERE id = ?`,
      ).run(tx_hash, tx_hash, tx_hash, t, t, id);
    });

    tx();

    // Ops-ledger event (non-fatal: submission is already committed above)
    try {
      const actor = (request as any).actor;
      appendOpsLedgerEvent(db, {
        kind: 'tail_anchor.submitted',
        ref_type: job.ref_kind ?? 'anchor_job',
        ref_id:   job.ref_id  ?? id,
        source: {
          endpoint: `/v1/efos/anchors/jobs/${id}/submit`,
          actor: actor?.email ?? actor?.actor_person_id ?? 'operator',
        },
      });
    } catch (e) {
      fastify.log.warn(
        { anchor_job_id: id, error: e instanceof Error ? e.message : String(e) },
        '[anchors/submit] ops-ledger event failed (non-fatal)',
      );
    }

    const updated = db.prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`).get(id);
    return sendOk(reply, { anchor_job: updated, submitted_at: t });
  });

  // GET /efos/anchors/jobs/:id/verify-onchain
  //
  // Fetch the transaction receipt for a submitted critical_mismatch_anchor job
  // and verify that it contains a matching Anchored(bytes32,bytes32,bytes32)
  // event.  For other job kinds the existing Commitment(bytes32) verifier is
  // used (same dispatch logic as the auto-confirm worker).
  //
  // Results:
  //   · confirmed        — receipt found, event matched → job flipped to confirmed
  //   · tx_failed        — tx reverted on-chain        → job flipped to failed
  //   · commitment_mismatch — wrong values in event    → job flipped to failed
  //   · receipt_not_found  — tx not yet mined          → status unchanged
  //   · event_not_found    — tx mined, no Anchored log → status unchanged (retry)
  //   · rpc_not_configured — chain registry missing    → 400
  //   · already_confirmed  — idempotent fast-path      → 200
  fastify.get('/efos/anchors/jobs/:id/verify-onchain', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_OPERATE)] }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const job = db.prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`).get(id) as any;
    if (!job) return sendNotFound(reply, 'anchor job not found');

    if (!job.tx_hash) {
      return sendBadRequest(
        reply,
        'anchor job has no tx_hash; mark as submitted first',
      );
    }

    // Fast-path: already terminal
    if (job.status === 'confirmed') {
      return sendOk(reply, {
        ok: true,
        reason: 'already_confirmed',
        anchor_job: job,
      });
    }
    if (job.status === 'failed') {
      return sendOk(reply, {
        ok: false,
        reason: 'already_failed',
        failure_code: job.failure_code ?? null,
        anchor_job: job,
      });
    }

    // Use the most recent tx hash (mirrors anchorConfirmWorker primary-hash logic).
    const txHash = (job.current_tx_hash ?? job.tx_hash) as string;

    const res = await verifyAnchorJobByKind(db, { ...job, tx_hash: txHash });

    const now = nowIso();

    // Always record the last check time + observed commitment (idempotent).
    db.prepare(
      `UPDATE efos_anchor_jobs
       SET verified_commitment_sha256 = ?,
           verify_checked_at          = ?,
           last_observed_json         = ?
       WHERE id = ?`,
    ).run(
      res.observed_commitment_sha256 ?? null,
      now,
      JSON.stringify({ ...res, checked_at: now }),
      id,
    );

    if (res.ok) {
      db.prepare(
        `UPDATE efos_anchor_jobs
         SET status       = 'confirmed',
             confirmed_at = ?
         WHERE id = ? AND status = 'submitted'`,
      ).run(now, id);

      // Back-fill tx_hash onto linked attestations (idempotent).
      db.prepare(
        `UPDATE efos_derivative_verify_attestations
         SET tx_hash = ?
         WHERE anchor_job_id = ? AND (tx_hash IS NULL OR tx_hash != ?)`,
      ).run(txHash, id, txHash);
    } else if (res.reason === 'tx_failed' || res.reason === 'commitment_mismatch') {
      // Permanent failures: flip to failed so the operator is alerted.
      db.prepare(
        `UPDATE efos_anchor_jobs
         SET status         = 'failed',
             failure_code   = ?,
             failure_detail = ?
         WHERE id = ? AND status = 'submitted'`,
      ).run(`anchor.${res.reason}`, JSON.stringify(res), id);
    }
    // Transient reasons (receipt_not_found, rpc_fetch_error, event_not_found)
    // leave the job as submitted so the operator can retry or the worker picks it up.

    const updated = db.prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`).get(id);

    return sendOk(reply, {
      ok:                           res.ok,
      reason:                       res.reason,
      verified_commitment_sha256:   res.observed_commitment_sha256 ?? null,
      chain_key:                    job.chain_key,
      tx_hash:                      txHash,
      explorer_href:                res.explorer_href ?? null,
      verify_checked_at:            now,
      anchor_job:                   updated,
    });
  });

  // GET /efos/anchors/jobs/:id — operator-grade detail view
  //
  // Returns the full job row plus:
  //   expected  — merkle_root / commitment_hash / config_hash / leaf_count
  //               resolved from efos_recommendation_critical_anchors (for
  //               critical_mismatch_anchor jobs) or efos_ops_ledger_tail_batches
  //               (for ops_ledger_tail jobs).
  //   context   — incident / recommendation links for critical jobs; batch
  //               metadata for ops_ledger_tail jobs.
  //   explorer_tx_href — deep-link built from chain registry template.
  fastify.get('/efos/anchors/jobs/:id', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_READ)] }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const job = db
      .prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;

    if (!job) return sendNotFound(reply, 'anchor job not found');

    // ── Chain registry: explorer template + RPC ───────────────────────────
    const [chain, network] = (job.chain_key as string).split(':');
    const chainRow = db
      .prepare(
        `SELECT explorer_tx_url_template, anchor_contract_address, rpc_url
         FROM   efos_chain_network_registry
         WHERE  chain = ? AND network = ? AND is_enabled = 1`,
      )
      .get(chain, network) as
      | { explorer_tx_url_template: string | null; anchor_contract_address: string | null; rpc_url: string | null }
      | undefined;

    const explorer_tx_href =
      job.tx_hash && chainRow?.explorer_tx_url_template
        ? chainRow.explorer_tx_url_template
            .replace('{tx_hash}', job.tx_hash as string)
            .replace('{tx}', job.tx_hash as string)
        : null;

    // ── expected + context: depends on kind ──────────────────────────────
    let expected: Record<string, unknown> | null = null;
    let context: Record<string, unknown> | null = null;

    if (job.kind === 'critical_mismatch_anchor') {
      const rca = db
        .prepare(
          `SELECT merkle_root, commitment_hash,
                  ops_ledger_seq, ops_ledger_head_hash,
                  recommendation_id, attestation_id, incident_id, created_at
           FROM   efos_recommendation_critical_anchors
           WHERE  anchor_job_id = ?
           LIMIT  1`,
        )
        .get(id) as Record<string, unknown> | undefined;

      if (rca) {
        expected = {
          merkle_root:      rca.merkle_root,
          commitment_hash:  rca.commitment_hash,
          config_hash:      null,
          leaf_count:       1,
        };
        context = {
          kind:              'critical_mismatch_anchor',
          recommendation_id: rca.recommendation_id,
          attestation_id:    rca.attestation_id,
          incident_id:       rca.incident_id,
          ops_ledger_seq:    rca.ops_ledger_seq,
          ops_ledger_head_hash: rca.ops_ledger_head_hash,
          incident_href:     rca.incident_id
            ? `/admin/efos/incidents?highlight=${encodeURIComponent(rca.incident_id as string)}`
            : null,
        };
      }
    } else if (job.kind === 'ops_ledger_tail') {
      const olb = db
        .prepare(
          `SELECT id AS batch_id, merkle_root_sha256, event_count, created_at
           FROM   efos_ops_ledger_tail_batches
           WHERE  anchor_job_id = ?
           LIMIT  1`,
        )
        .get(id) as Record<string, unknown> | undefined;

      if (olb) {
        expected = {
          merkle_root:      olb.merkle_root_sha256,
          commitment_hash:  job.commitment_sha256,
          config_hash:      null,
          leaf_count:       olb.event_count,
        };
        context = {
          kind:             'ops_ledger_tail',
          batch_id:         olb.batch_id,
          event_count:      olb.event_count,
          batch_created_at: olb.created_at,
        };
      }
    }

    // Fallback: if no related row found, build expected from job columns alone.
    if (!expected) {
      expected = {
        merkle_root:      (job.calldata_hex as string | null)?.replace(/^0x/, '') ?? null,
        commitment_hash:  job.commitment_sha256,
        config_hash:      null,
        leaf_count:       null,
      };
    }

    // ── Build response (alias columns to UI-friendly names) ───────────────
    return sendOk(reply, {
      job: {
        anchor_job_id:    job.id,
        kind:             job.kind,
        chain_id:         job.chain_key,       // alias: chain_key → chain_id for UI
        status:           job.status,
        commitment_hash:  job.commitment_sha256, // alias
        calldata_json:    job.calldata_hex,      // alias: calldata_hex → calldata_json for UI
        tx_hash:          job.tx_hash ?? null,
        explorer_tx_href,
        confirmed_at:     job.confirmed_at ?? null,
        fail_reason:      (job.failure_detail ?? job.failure_code ?? null) as string | null,
        failure_code:     job.failure_code ?? null,
        ref_kind:         job.ref_kind ?? null,
        ref_id:           job.ref_id ?? null,
        bump_count:       job.bump_count ?? 0,
        submitted_at:     job.submitted_at ?? null,
        verify_checked_at: job.verify_checked_at ?? null,
        last_observed_json: job.last_observed_json
          ? (() => { try { return JSON.parse(job.last_observed_json as string); } catch { return null; } })()
          : null,
        created_at:       job.created_at,
        updated_at:       (job as any).updated_at ?? null,
      },
      expected,
      context,
    });
  });

  // POST /efos/anchors/jobs/:id/fail — manual ops override to failed
  //
  // Use when a tx will never confirm (e.g. operator lost the private key,
  // chain congestion, wrong contract) and the job must be closed out.
  //
  // - Blocked on already-confirmed jobs (irreversible).
  // - Writes failure_code='anchor.manual_fail', failure_detail=reason.
  // - Appends ops-ledger event: tail_anchor.failed_manual
  //
  // Body: { reason: string (≥3 chars) }
  fastify.post('/efos/anchors/jobs/:id/fail', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_ADMIN)] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body ?? {}) as { reason?: string };
    const reason = (body.reason ?? '').trim();

    if (!reason || reason.length < 3) {
      return reply.code(422).send({
        ok: false,
        error: { code: 'validation.reason', message: 'reason must be at least 3 characters.' },
      });
    }

    const job = db
      .prepare(`SELECT id, status, tx_hash, ref_kind, ref_id FROM efos_anchor_jobs WHERE id = ?`)
      .get(id) as { id: string; status: string; tx_hash: string | null; ref_kind: string | null; ref_id: string | null } | undefined;

    if (!job) return sendNotFound(reply, 'anchor job not found');

    if (job.status === 'confirmed') {
      return reply.code(409).send({
        ok: false,
        error: { code: 'conflict.confirmed', message: 'Cannot fail a confirmed anchor job.' },
      });
    }

    const t = nowIso();

    db.prepare(
      `UPDATE efos_anchor_jobs
       SET status         = 'failed',
           failure_code   = 'anchor.manual_fail',
           failure_detail = ?,
           updated_at     = ?
       WHERE id = ?`,
    ).run(reason, t, id);

    // Ops-ledger event (idempotent — same (ref_type, ref_id, kind) deduped)
    try {
      const actor = (request as any).actor;
      appendOpsLedgerEvent(db, {
        kind:     'tail_anchor.failed_manual',
        ref_type: 'anchor_job',
        ref_id:   id,
        source: {
          endpoint: `/v1/efos/anchors/jobs/${id}/fail`,
          actor:    actor?.email ?? actor?.actor_person_id ?? 'operator',
        },
      });
    } catch (e) {
      fastify.log.warn(
        { anchor_job_id: id, error: e instanceof Error ? e.message : String(e) },
        '[anchors/fail] ops-ledger event failed (non-fatal)',
      );
    }

    const updated = db.prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`).get(id);
    return sendOk(reply, {
      anchor_job_id: id,
      status:        'failed',
      fail_reason:   reason,
      anchor_job:    updated,
    });
  });

  // ── Signed Admin Actions ──────────────────────────────────────────
  //
  // Two-step commit for dangerous actions:
  //   1. POST /efos/actions/challenge → creates nonce-bound, payload-bound challenge
  //   2. POST /efos/anchors/jobs/:id/submit-signed → consumes challenge + executes
  //   3. POST /efos/anchors/jobs/:id/fail-signed → consumes challenge + executes

  // POST /efos/actions/challenge — create a short-lived action challenge
  //
  // Body: { scope, ref_kind, ref_id, payload }
  // Returns: { challenge_id, nonce, payload_hash, expires_at, confirm_phrase }
  fastify.post('/efos/actions/challenge', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_ADMIN)] }, async (request, reply) => {
    const body = (request.body ?? {}) as {
      scope?: string;
      ref_kind?: string;
      ref_id?: string;
      payload?: unknown;
    };

    const scope = String(body.scope ?? '');
    const ref_kind = String(body.ref_kind ?? '');
    const ref_id = String(body.ref_id ?? '');

    if (!scope || !ref_kind || !ref_id) {
      return reply.code(422).send({
        ok: false,
        error: { code: 'validation.required', message: 'scope, ref_kind, and ref_id are required.' },
      });
    }

    const actor = (request as any).actor as { email?: string; actor_person_id?: string; roles?: string[] } | undefined;
    const actor_user_id = actor?.email ?? actor?.actor_person_id ?? 'unknown';

    try {
      const challenge = createActionChallenge(db, {
        scope,
        ref_kind,
        ref_id,
        payload: body.payload,
        actor_user_id,
        actor_roles: actor?.roles,
      });

      return reply.send({
        ok: true,
        challenge: {
          challenge_id: challenge.challenge_id,
          nonce: challenge.nonce,
          payload_hash: challenge.payload_hash,
          expires_at: challenge.expires_at,
        },
        confirm_phrase: challenge.confirm_phrase,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'challenge creation failed';
      return reply.code(422).send({
        ok: false,
        error: { code: 'challenge.create_failed', message: msg },
      });
    }
  });

  // POST /efos/anchors/jobs/:id/submit-signed — two-step signed submit
  //
  // Requires a valid, unexpired, unconsumed challenge with scope=anchor.submit,
  // matching ref, matching payload_hash, and the correct typed confirm phrase.
  //
  // Executes atomically: consume challenge + update job + write signature audit + ops ledger.
  fastify.post('/efos/anchors/jobs/:id/submit-signed', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_ADMIN)] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body ?? {}) as {
      tx_hash?: string;
      challenge_id?: string;
      nonce?: string;
      payload_hash?: string;
      confirm_phrase?: string;
      confirm_typed?: string;
    };

    const tx_hash = String(body.tx_hash ?? '').trim();
    const challenge_id = String(body.challenge_id ?? '');
    const nonce = String(body.nonce ?? '');
    const body_payload_hash = String(body.payload_hash ?? '');
    const confirm_phrase = String(body.confirm_phrase ?? '');
    const confirm_typed = String(body.confirm_typed ?? '');

    // ── Validate tx_hash ──
    if (!TX_HASH_RE.test(tx_hash)) {
      return reply.code(422).send({
        ok: false,
        error: { code: 'validation.tx_hash', message: 'tx_hash must be 0x + 64 hex chars.' },
      });
    }

    // ── Validate typed confirmation ──
    const expectedPhrase = CONFIRM_PHRASES['anchor.submit'] ?? 'SUBMIT ANCHOR';
    if (confirm_phrase !== expectedPhrase || confirm_typed !== confirm_phrase) {
      return reply.code(422).send({
        ok: false,
        error: { code: 'validation.confirm', message: 'Confirmation phrase mismatch.' },
      });
    }

    // ── Validate payload_hash ──
    const expected_payload_hash = payloadHash({ tx_hash });
    if (body_payload_hash !== expected_payload_hash) {
      return reply.code(422).send({
        ok: false,
        error: { code: 'validation.payload_hash', message: 'payload_hash does not match hash(tx_hash).' },
      });
    }

    // ── Fetch job ──
    const job = db
      .prepare(`SELECT id, status, ref_kind, ref_id FROM efos_anchor_jobs WHERE id = ?`)
      .get(id) as { id: string; status: string; ref_kind: string | null; ref_id: string | null } | undefined;

    if (!job) return sendNotFound(reply, 'anchor job not found');

    if (job.status !== 'prepared') {
      return reply.code(409).send({
        ok: false,
        error: { code: 'conflict.anchor_job_state', message: `Not in prepared state (current: ${job.status}).` },
      });
    }

    const actor = (request as any).actor as { email?: string; actor_person_id?: string; roles?: string[] } | undefined;
    const actor_user_id = actor?.email ?? actor?.actor_person_id ?? 'unknown';
    const t = nowIso();

    try {
      db.transaction(() => {
        // 1) Consume challenge (burns nonce — no replay)
        consumeChallengeOrThrow(db, {
          challenge_id,
          nonce,
          scope: 'anchor.submit',
          ref_kind: 'anchor_job',
          ref_id: id,
          payload_hash: body_payload_hash,
        });

        // 2) Execute action: flip to submitted
        db.prepare(
          `UPDATE efos_anchor_jobs
           SET status          = 'submitted',
               tx_hash         = ?,
               first_tx_hash   = COALESCE(first_tx_hash, ?),
               current_tx_hash = ?,
               submitted_at    = ?,
               updated_at      = ?
           WHERE id = ?`,
        ).run(tx_hash, tx_hash, tx_hash, t, t, id);

        // 3) Write signature audit record
        writeActionSignature(db, {
          challenge_id,
          scope: 'anchor.submit',
          ref_kind: 'anchor_job',
          ref_id: id,
          payload_hash: body_payload_hash,
          nonce,
          signature_type: 'typed',
          signature_json: JSON.stringify({ confirm_phrase, confirm_typed }),
          verified: true,
          actor_user_id,
        });
      })();

      // 4) Ops-ledger event (non-fatal: action already committed)
      try {
        appendOpsLedgerEvent(db, {
          kind: 'tail_anchor.submitted_signed',
          ref_type: job.ref_kind ?? 'anchor_job',
          ref_id: job.ref_id ?? id,
          source: {
            endpoint: `/v1/efos/anchors/jobs/${id}/submit-signed`,
            actor: actor_user_id,
          },
        });
      } catch (e) {
        fastify.log.warn(
          { anchor_job_id: id, error: e instanceof Error ? e.message : String(e) },
          '[anchors/submit-signed] ops-ledger event failed (non-fatal)',
        );
      }

      const updated = db.prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`).get(id);
      return sendOk(reply, { anchor_job_id: id, status: 'submitted', tx_hash, submitted_at: t, anchor_job: updated });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'submit failed';
      const code = msg.startsWith('challenge_') ? 'challenge.invalid' : 'submit.failed';
      return reply.code(409).send({
        ok: false,
        error: { code, message: msg },
      });
    }
  });

  // POST /efos/anchors/jobs/:id/fail-signed — two-step signed fail
  //
  // Same challenge pattern as submit-signed but for the "fail" action.
  // Requires scope=anchor.fail and confirm phrase "FAIL ANCHOR".
  fastify.post('/efos/anchors/jobs/:id/fail-signed', { preHandler: [requireCapability(CAPABILITIES.EFOS_ANCHOR_ADMIN)] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body ?? {}) as {
      reason?: string;
      challenge_id?: string;
      nonce?: string;
      payload_hash?: string;
      confirm_phrase?: string;
      confirm_typed?: string;
    };

    const reason = String(body.reason ?? '').trim();
    const challenge_id = String(body.challenge_id ?? '');
    const nonce = String(body.nonce ?? '');
    const body_payload_hash = String(body.payload_hash ?? '');
    const confirm_phrase = String(body.confirm_phrase ?? '');
    const confirm_typed = String(body.confirm_typed ?? '');

    // ── Validate reason ──
    if (!reason || reason.length < 3) {
      return reply.code(422).send({
        ok: false,
        error: { code: 'validation.reason', message: 'reason must be at least 3 characters.' },
      });
    }

    // ── Validate typed confirmation ──
    const expectedPhrase = CONFIRM_PHRASES['anchor.fail'] ?? 'FAIL ANCHOR';
    if (confirm_phrase !== expectedPhrase || confirm_typed !== confirm_phrase) {
      return reply.code(422).send({
        ok: false,
        error: { code: 'validation.confirm', message: 'Confirmation phrase mismatch.' },
      });
    }

    // ── Validate payload_hash ──
    const expected_payload_hash = payloadHash({ reason });
    if (body_payload_hash !== expected_payload_hash) {
      return reply.code(422).send({
        ok: false,
        error: { code: 'validation.payload_hash', message: 'payload_hash does not match hash(reason).' },
      });
    }

    // ── Fetch job ──
    const job = db
      .prepare(`SELECT id, status, tx_hash, ref_kind, ref_id FROM efos_anchor_jobs WHERE id = ?`)
      .get(id) as { id: string; status: string; tx_hash: string | null; ref_kind: string | null; ref_id: string | null } | undefined;

    if (!job) return sendNotFound(reply, 'anchor job not found');

    if (job.status === 'confirmed') {
      return reply.code(409).send({
        ok: false,
        error: { code: 'conflict.confirmed', message: 'Cannot fail a confirmed anchor job.' },
      });
    }

    const actor = (request as any).actor as { email?: string; actor_person_id?: string; roles?: string[] } | undefined;
    const actor_user_id = actor?.email ?? actor?.actor_person_id ?? 'unknown';
    const t = nowIso();

    try {
      db.transaction(() => {
        // 1) Consume challenge (burns nonce)
        consumeChallengeOrThrow(db, {
          challenge_id,
          nonce,
          scope: 'anchor.fail',
          ref_kind: 'anchor_job',
          ref_id: id,
          payload_hash: body_payload_hash,
        });

        // 2) Execute action: flip to failed
        db.prepare(
          `UPDATE efos_anchor_jobs
           SET status         = 'failed',
               failure_code   = 'anchor.manual_fail_signed',
               failure_detail = ?,
               updated_at     = ?
           WHERE id = ?`,
        ).run(reason, t, id);

        // 3) Write signature audit record
        writeActionSignature(db, {
          challenge_id,
          scope: 'anchor.fail',
          ref_kind: 'anchor_job',
          ref_id: id,
          payload_hash: body_payload_hash,
          nonce,
          signature_type: 'typed',
          signature_json: JSON.stringify({ confirm_phrase, confirm_typed, reason }),
          verified: true,
          actor_user_id,
        });
      })();

      // 4) Ops-ledger event (non-fatal)
      try {
        appendOpsLedgerEvent(db, {
          kind: 'tail_anchor.failed_manual_signed',
          ref_type: 'anchor_job',
          ref_id: id,
          source: {
            endpoint: `/v1/efos/anchors/jobs/${id}/fail-signed`,
            actor: actor_user_id,
          },
        });
      } catch (e) {
        fastify.log.warn(
          { anchor_job_id: id, error: e instanceof Error ? e.message : String(e) },
          '[anchors/fail-signed] ops-ledger event failed (non-fatal)',
        );
      }

      const updated = db.prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`).get(id);
      return sendOk(reply, { anchor_job_id: id, status: 'failed', fail_reason: reason, anchor_job: updated });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'fail action failed';
      const code = msg.startsWith('challenge_') ? 'challenge.invalid' : 'fail.failed';
      return reply.code(409).send({
        ok: false,
        error: { code, message: msg },
      });
    }
  });
}
