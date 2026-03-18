/**
 * EFOS Tail Anchor Merkle — Deterministic Merkle Tree for Batch Commitment
 *
 * Computes a binary SHA-256 Merkle tree from an ordered set of leaf hashes.
 * Uses string-delimited concatenation for determinism and auditability:
 *
 *   leaf_hash = sha256(attestation_id + ":" + tail_event_hash + ":" + event_count)
 *   parent    = sha256(left_hash + ":" + right_hash)
 *
 * Odd-node rule: duplicate the last leaf at that level (standard Merkle padding).
 * This keeps the tree balanced and deterministic regardless of leaf count.
 *
 * The resulting merkle_root commits to the full ordered leaf set, allowing
 * any auditor to recompute the tree from the same inputs.
 */

import { createHash, randomUUID } from 'crypto';

// ── Core hashing ────────────────────────────────────────────────

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

// ── Leaf hash ───────────────────────────────────────────────────

/**
 * Compute the leaf hash for a single attestation's tail state.
 *
 * leaf_hash = sha256("attestation_id:tail_event_hash:event_count")
 *
 * The deterministic format ensures any auditor can recompute.
 */
export function makeLeafHash(
  attestationId: string,
  tailEventHash: string,
  eventCount: number,
): string {
  return sha256(`${attestationId}:${tailEventHash}:${eventCount}`);
}

// ── Merkle root ─────────────────────────────────────────────────

/**
 * Compute the Merkle root of an ordered array of hex leaf hashes.
 *
 * Binary tree construction:
 *   - If odd leaves at a level, duplicate the last (standard padding)
 *   - parent = sha256(left + ":" + right)
 *
 * Returns null if the input is empty.
 */
export function merkleRoot(hashes: string[]): string | null {
  if (hashes.length === 0) return null;

  let level = hashes.slice();

  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : level[i]; // duplicate last if odd
      next.push(sha256(left + ':' + right));
    }
    level = next;
  }

  return level[0];
}

// ── Merkle proof (inclusion proof for a single leaf) ────────────

export interface MerkleProofStep {
  position: 'left' | 'right';
  hash: string;
}

/**
 * Generate an inclusion proof for leaf at `leafIndex`.
 *
 * Returns an array of sibling hashes with their position relative to
 * the node being promoted. The proof can verify that a specific leaf
 * is included in the Merkle root.
 */
export function merkleProof(hashes: string[], leafIndex: number): MerkleProofStep[] | null {
  if (hashes.length === 0 || leafIndex < 0 || leafIndex >= hashes.length) return null;

  const proof: MerkleProofStep[] = [];
  let level = hashes.slice();
  let idx = leafIndex;

  while (level.length > 1) {
    // Pad if odd
    if (level.length % 2 !== 0) {
      level.push(level[level.length - 1]);
    }

    const siblingIdx = idx % 2 === 0 ? idx + 1 : idx - 1;
    proof.push({
      position: idx % 2 === 0 ? 'right' : 'left',
      hash: level[siblingIdx],
    });

    // Promote
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(sha256(level[i] + ':' + level[i + 1]));
    }
    level = next;
    idx = Math.floor(idx / 2);
  }

  return proof;
}

/**
 * Verify an inclusion proof for a leaf hash against a known root.
 */
export function verifyMerkleProof(
  leafHash: string,
  proof: MerkleProofStep[],
  expectedRoot: string,
): boolean {
  let current = leafHash;

  for (const step of proof) {
    if (step.position === 'right') {
      current = sha256(current + ':' + step.hash);
    } else {
      current = sha256(step.hash + ':' + current);
    }
  }

  return current === expectedRoot;
}

// ── ID generation ───────────────────────────────────────────────

export function newBatchId(): string {
  return `tab_${randomUUID().replace(/-/g, '').slice(0, 24)}`;
}

// Re-export sha256 for payload hashing
export { sha256 as sha256Hex };
