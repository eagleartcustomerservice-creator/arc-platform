/**
 * Ops Ledger Anchor — Leaf Hash + Batch ID Utilities
 *
 * The ops ledger anchor system commits the current ops ledger head
 * as a single-leaf Merkle tree on-chain.
 *
 * Leaf hash contract (frozen):
 *   leaf_input = "ops_ledger_head:<seq>:<head_event_hash>"
 *   leaf_hash  = sha256(leaf_input)
 *   merkle_root = leaf_hash   (single-leaf tree)
 *
 * Payload contract (canonical JSON, frozen key order):
 *   { kind, schema_version, batch_id, head_seq, head_event_hash,
 *     leaf_hash, merkle_root, created_at }
 *   payload_sha256 = sha256(payload_json)
 */

import { createHash, randomUUID } from 'node:crypto';

// ── Helpers ─────────────────────────────────────────────────────

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

// ── Leaf hash ───────────────────────────────────────────────────

/**
 * Construct the pre-image input for the ops ledger anchor leaf.
 */
export function opsLedgerLeafInput(
  headSeq: number,
  headEventHash: string,
): string {
  return `ops_ledger_head:${headSeq}:${headEventHash}`;
}

/**
 * Compute the leaf hash for the ops ledger anchor.
 * sha256("ops_ledger_head:<seq>:<head_event_hash>")
 */
export function opsLedgerLeafHash(
  headSeq: number,
  headEventHash: string,
): string {
  return sha256(opsLedgerLeafInput(headSeq, headEventHash));
}

// ── Batch ID ────────────────────────────────────────────────────

/**
 * Generate a new ops ledger anchor batch ID.
 * Format: "olab_<uuid>"
 */
export function newOpsAnchorBatchId(): string {
  return `olab_${randomUUID()}`;
}

// ── Canonical payload ───────────────────────────────────────────

export interface OpsAnchorPayload {
  kind: 'efos.ops_ledger_anchor_batch';
  schema_version: 1;
  batch_id: string;
  head_seq: number;
  head_event_hash: string;
  leaf_hash: string;
  merkle_root: string;
  created_at: string;
}

/**
 * Build the canonical payload JSON for an ops ledger anchor batch.
 * Key order is frozen — do not change without bumping schema_version.
 */
export function canonicalOpsAnchorPayload(p: OpsAnchorPayload): string {
  const o: OpsAnchorPayload = {
    kind: 'efos.ops_ledger_anchor_batch',
    schema_version: 1,
    batch_id: p.batch_id,
    head_seq: p.head_seq,
    head_event_hash: p.head_event_hash,
    leaf_hash: p.leaf_hash,
    merkle_root: p.merkle_root,
    created_at: p.created_at,
  };
  return JSON.stringify(o);
}

/**
 * Compute the SHA-256 of a payload JSON string.
 */
export function payloadSha256(payloadJson: string): string {
  return sha256(payloadJson);
}
