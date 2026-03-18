/**
 * EFOS Critical Tail Anchor — Panic-anchor on attestation mismatch.
 *
 * Design: when an attestation verify detects a mismatch, the breach event
 * is already appended to the ops-ledger hash chain by the caller.
 * This function immediately:
 *
 *   1. Reads the current ops-ledger head (post-breach event).
 *   2. Builds a single-leaf Merkle root (leaf = ops-ledger head hash).
 *      For one leaf the root equals the leaf itself (sha256-EFOS-MERKLE-V1).
 *   3. Produces a canonical commitment payload + SHA-256 hash.
 *   4. Creates an efos_anchor_jobs row (kind='critical_mismatch_anchor', status='prepared')
 *      with calldata_hex = '0x' + merkle_root.
 *   5. Creates an efos_recommendation_critical_anchors row linking the
 *      mismatch (recommendation_id, attestation_id, incident_id) to the job.
 *
 * The job can then be submitted by the operator or automated signer via:
 *   GET  /v1/efos/anchor-jobs?kind=critical_mismatch_anchor&status=prepared
 *   POST /v1/efos/anchor-jobs/:id/submit        (EFOS-managed sign+broadcast)
 *   POST /v1/efos/anchor-jobs/:id/verify        (on-chain confirmation check)
 *
 * All writes are inside a single SQLite transaction (no partial state possible).
 *
 * Leaf selection (Option A from design spec):
 *   Leaf = ops_ledger_head_hash  — proves the ENTIRE ledger up to and including
 *   the breach event exists, giving full ledger-grade provenance.
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { sha256Hex, canonicalStringify } from './canonical_json.js';
import { merkleProof } from './merkle_proof.js';

// ── Env-driven chain default (mirrors TAIL_ANCHOR_CHAIN_ID/NETWORK env vars) ─

/** Returns the chain_key for critical anchors (e.g. "polygon:mainnet"). */
export function getCriticalAnchorChainKey(): string {
  const chainId = process.env.TAIL_ANCHOR_CHAIN_ID ?? 'polygon';
  const network = process.env.TAIL_ANCHOR_NETWORK ?? 'mainnet';
  return `${chainId}:${network}`;
}

// ── Types ────────────────────────────────────────────────────────────────────

export interface CriticalTailAnchorArgs {
  /** Chain key to anchor to. Defaults to getCriticalAnchorChainKey(). */
  chain_key?: string;
  /** The recommendation whose attestation failed verification. */
  recommendation_id: string;
  /** The specific attestation that was found to be mismatched. */
  attestation_id: string;
  /** The incident row that was raised for this mismatch. */
  incident_id: string;
  /** Human-readable reason label (stored in commitment payload). */
  reason: string;
}

export interface CriticalTailAnchorResult {
  /** Row id in efos_recommendation_critical_anchors (rca_<uuid>) */
  critical_anchor_id: string;
  /** Row id in efos_anchor_jobs (aj_<uuid>) */
  anchor_job_id: string;
  chain_key: string;
  /** Single-leaf Merkle root (= sha256(leaf:leaf) per EFOS-MERKLE-V1 at depth 1 */
  merkle_root: string;
  /** SHA-256 of the canonical commitment payload */
  commitment_hash: string;
  /** ops-ledger sequence number at breach time */
  ops_ledger_seq: number;
  /** ops-ledger head event hash (used as the leaf) */
  ops_ledger_head_hash: string;
}

// ── Main ─────────────────────────────────────────────────────────────────────

/**
 * Immediately create a prepared anchor job for a recommendation mismatch.
 *
 * Must be called AFTER appendOpsLedgerEvent() so the breach event is
 * already part of the chain and the head pointer has advanced.
 *
 * Throws on:
 *  - Missing / GENESIS ops-ledger head (migration 182 not run)
 *  - Transaction failure (DB write error)
 */
export function createCriticalTailAnchor(
  db: Database,
  args: CriticalTailAnchorArgs,
): CriticalTailAnchorResult {
  const chain_key = args.chain_key ?? getCriticalAnchorChainKey();
  const t = new Date().toISOString();

  // ── 1. Read ops-ledger head (must be post-breach-event) ────────────────────
  const head = db
    .prepare(
      `SELECT head_seq, head_event_hash
       FROM   efos_ops_ledger_head
       WHERE  head_id = 1`,
    )
    .get() as { head_seq: number; head_event_hash: string } | undefined;

  if (!head) throw new Error('efos_ops_ledger_head missing — run migration 182');
  if (head.head_event_hash === 'GENESIS') {
    throw new Error(
      'ops-ledger head is at GENESIS — mismatch event must be appended before createCriticalTailAnchor',
    );
  }

  // ── 2. Single-leaf Merkle root ─────────────────────────────────────────────
  //   merkle_proof([leaf], 0).root → with one leaf, level never splits → root = leaf
  //   (matches EFOS-MERKLE-V1 sha256 contract in merkle_proof.ts)
  const leaf_hash = head.head_event_hash;
  const { root: merkle_root } = merkleProof([leaf_hash], 0);
  if (!merkle_root) throw new Error('merkle_root computation failed (empty leaf set)');

  // ── 3. Canonical commitment payload ────────────────────────────────────────
  //   Schema is frozen: new fields must be appended, never inserted mid-object.
  const commitment_payload = canonicalStringify({
    schema_version: 1,
    chain_key,
    merkle_root,
    leaf_count: 1,
    ops_ledger_head: {
      seq: head.head_seq,
      head_event_hash: leaf_hash,
    },
    reason: args.reason,
    ref: {
      recommendation_id: args.recommendation_id,
      attestation_id:    args.attestation_id,
      incident_id:       args.incident_id,
    },
  });
  const commitment_hash = sha256Hex(commitment_payload);

  // ── 4. Calldata: 0x + merkle_root ─────────────────────────────────────────
  //   Consistent with ops_ledger_tail batches in tailBatchWorker.ts.
  //   Operator-signer encodes per chain contract ABI before broadcasting.
  const calldata_hex = '0x' + merkle_root;

  // ── 5. IDs ─────────────────────────────────────────────────────────────────
  const anchor_job_id = `aj_${randomUUID()}`;
  const critical_anchor_id = `rca_${randomUUID()}`;

  // ── 6. Atomic transaction ───────────────────────────────────────────────────
  const tx = db.transaction((): CriticalTailAnchorResult => {
    // Anchor job — status 'prepared' (signer picks up jobs at this status)
    db.prepare(
      `INSERT INTO efos_anchor_jobs
         (id, kind, chain_key, commitment_sha256, calldata_hex, status, ref_kind, ref_id, created_at)
       VALUES (?, 'critical_mismatch_anchor', ?, ?, ?, 'prepared', 'incident', ?, ?)`,
    ).run(anchor_job_id, chain_key, commitment_hash, calldata_hex, args.incident_id, t);

    // Critical anchor link row (for UI badge lookup + incident drilldown)
    db.prepare(
      `INSERT INTO efos_recommendation_critical_anchors
         (id, recommendation_id, attestation_id, incident_id,
          anchor_job_id, chain_key,
          ops_ledger_seq, ops_ledger_head_hash,
          merkle_root, commitment_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      critical_anchor_id,
      args.recommendation_id,
      args.attestation_id,
      args.incident_id,
      anchor_job_id,
      chain_key,
      head.head_seq,
      leaf_hash,
      merkle_root,
      commitment_hash,
      t,
    );

    return {
      critical_anchor_id,
      anchor_job_id,
      chain_key,
      merkle_root,
      commitment_hash,
      ops_ledger_seq:      Number(head.head_seq),
      ops_ledger_head_hash: leaf_hash,
    };
  });

  return tx();
}
