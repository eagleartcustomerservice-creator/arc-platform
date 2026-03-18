/**
 * EFOS Tail Anchor — Merkle Proof Utility
 *
 * Self-contained, copy-pastable implementation for building and verifying
 * Merkle inclusion proofs against an anchored batch root.
 *
 * ─── Merkle contract (frozen, explicit) ───────────────────────────────────
 *
 *   leaf_hash   = sha256(attestation_id + ":" + tail_event_hash + ":" + event_count)
 *   parent_hash = sha256(left_hash + ":" + right_hash)
 *   odd rule    = duplicate_last  (last node duplicated at each odd level)
 *   encoding    = utf8
 *   hash        = sha256_hex
 *
 * ─── Third-party verifier workflow ────────────────────────────────────────
 *
 *   1. GET /v1/efos/anchors/tail/proof?batch_id=tab_...&attestation_id=att_...
 *   2. Optionally recompute leaf_hash: computeLeafHash(attestation_id, tail_event_hash, event_count)
 *   3. Run: const { computed_root, ok } = verifyInclusion(leaf_hash, siblings, merkle_root)
 *   4. Compare computed_root to the on-chain merkle_root from the confirmed tx_hash
 *
 * ─── Copy-paste CLI example ───────────────────────────────────────────────
 *
 *   const proof = await fetch("…/v1/efos/anchors/tail/proof?batch_id=…&attestation_id=…").then(r => r.json());
 *   const { computed_root, ok } = verifyInclusion(proof.leaf_hash, proof.siblings, proof.merkle_root);
 *   console.log({ ok, computed_root, expected: proof.merkle_root });
 */

import { createHash } from 'crypto';

// ── Core ─────────────────────────────────────────────────────────

export function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

export interface Sibling {
  /** Where the sibling sits relative to the running hash during re-computation:
   *   side="left"  → parent = sha256(sibling + ":" + current)
   *   side="right" → parent = sha256(current + ":" + sibling)  */
  side: 'left' | 'right';
  hash: string;
}

// ── Proof builder ────────────────────────────────────────────────

/**
 * Build a Merkle inclusion proof for the leaf at `leafIndex`.
 *
 * Returns:
 *   root      — recomputed Merkle root (must equal batch.merkle_root)
 *   siblings  — ordered sibling steps from leaf up to root
 *
 * Throws if `leafIndex` is out of range.
 * Returns `{ root: null, siblings: [] }` if `hashes` is empty.
 */
export function merkleProof(
  hashes: string[],
  leafIndex: number,
): { root: string | null; siblings: Sibling[] } {
  if (hashes.length === 0) return { root: null, siblings: [] };
  if (leafIndex < 0 || leafIndex >= hashes.length) {
    throw new Error(`leafIndex ${leafIndex} out of range (0..${hashes.length - 1})`);
  }

  let idx = leafIndex;
  let level = hashes.slice();
  const siblings: Sibling[] = [];

  while (level.length > 1) {
    const isRight = idx % 2 === 1;
    const pairIndex = isRight ? idx - 1 : idx + 1;

    // If pairIndex is out of bounds, the current node is the lone last node — duplicate it
    const sibling = pairIndex < level.length ? level[pairIndex] : level[idx];

    siblings.push({ side: isRight ? 'left' : 'right', hash: sibling });

    // Build next level (odd last node is duplicated for hashing)
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const l = level[i];
      const r = i + 1 < level.length ? level[i + 1] : level[i];
      next.push(sha256(l + ':' + r));
    }
    level = next;
    idx = Math.floor(idx / 2);
  }

  return { root: level[0] ?? null, siblings };
}

// ── Verifier ─────────────────────────────────────────────────────

/**
 * Recompute the Merkle root by walking the sibling path from a leaf hash.
 *
 * Use this to independently verify inclusion:
 *
 *   const { computed_root, ok } = verifyInclusion(leaf_hash, siblings, merkle_root);
 *   // ok === true  →  leaf is provably included in this batch root
 */
export function verifyInclusion(
  leafHash: string,
  siblings: Sibling[],
  expectedRoot: string,
): { computed_root: string; ok: boolean } {
  let cur = leafHash;
  for (const s of siblings) {
    cur = s.side === 'left'
      ? sha256(s.hash + ':' + cur)
      : sha256(cur + ':' + s.hash);
  }
  return { computed_root: cur, ok: cur === expectedRoot };
}

// ── Leaf hash recompute ───────────────────────────────────────────

/**
 * Recompute the leaf hash from its raw fields.
 *
 * Useful for third-party verification without trusting the returned leaf_hash
 * — compute it independently from the raw attestation data and compare.
 */
export function computeLeafHash(
  attestationId: string,
  tailEventHash: string,
  eventCount: number,
): string {
  return sha256(`${attestationId}:${tailEventHash}:${eventCount}`);
}
