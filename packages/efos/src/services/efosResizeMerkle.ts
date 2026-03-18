/**
 * EFOS Derivative Resize — Versioned Merkle Tree
 *
 * Distinct from MerkleAccumulator (efosMerkleAccumulator.ts) which uses:
 *   - Raw byte concatenation for internal nodes
 *   - Carry rule for odd leaves
 *
 * This module uses:
 *   - String-based versioned leaf:  sha256("EFOS-DERIV-TILE-V1\n" + tileIndex + "\n" + tileSha256)
 *   - String-based versioned node:  sha256("EFOS-MERKLE-V1\n" + leftHex + "\n" + rightHex)
 *   - Duplicate-last rule for odd leaves (standard pragmatic rule)
 *   - Batch computation (all leaves available at finalization)
 *
 * Domain separation via version prefix enables future upgrades.
 */

import { createHash } from 'node:crypto';
import type { MerkleProofStep } from '../types/efosDerivativeResize.js';

// ── Constants ───────────────────────────────────────────────

export const TILE_LEAF_VERSION = 'EFOS-DERIV-TILE-V1';
export const MERKLE_NODE_VERSION = 'EFOS-MERKLE-V1';
export const MERKLE_FORMAT_VERSION = 'resize-merkle.v1';

// ── Helpers ─────────────────────────────────────────────────

function sha256(data: string): string {
  return createHash('sha256').update(data).digest('hex');
}

// ── Leaf Hash ───────────────────────────────────────────────

/**
 * Compute the versioned leaf hash for a resize tile.
 *
 * Format:  sha256("EFOS-DERIV-TILE-V1\n{tileIndex}\n{tileSha256}")
 *
 * tileIndex:   0-based integer (deterministic tile order: ty ASC, tx ASC)
 * tileSha256:  64-char lowercase hex SHA-256 of the raw tile pixel data
 *
 * Returns 64-char lowercase hex.
 */
export function tileLeafHashV1(tileIndex: number, tileSha256: string): string {
  const preimage = `${TILE_LEAF_VERSION}\n${tileIndex}\n${tileSha256}`;
  return sha256(preimage);
}

// ── Internal Node Hash ──────────────────────────────────────

/**
 * Compute the versioned internal node hash.
 *
 * Format:  sha256("EFOS-MERKLE-V1\n{leftHex}\n{rightHex}")
 *
 * Returns 64-char lowercase hex.
 */
export function merkleNodeHashV1(leftHex: string, rightHex: string): string {
  const preimage = `${MERKLE_NODE_VERSION}\n${leftHex}\n${rightHex}`;
  return sha256(preimage);
}

// ── Merkle Root (batch) ─────────────────────────────────────

/**
 * Compute the Merkle root from an ordered array of leaf hashes.
 *
 * Odd-leaf rule: duplicate the LAST leaf to make the count even.
 *
 * Returns null if leafHashes is empty.
 * Returns the single leaf hash if leafHashes has length 1.
 */
export function merkleRootV1(leafHashes: string[]): string | null {
  if (leafHashes.length === 0) return null;
  if (leafHashes.length === 1) return leafHashes[0];

  let level = [...leafHashes];

  while (level.length > 1) {
    // Duplicate last if odd
    if (level.length % 2 !== 0) {
      level.push(level[level.length - 1]);
    }

    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(merkleNodeHashV1(level[i], level[i + 1]));
    }
    level = next;
  }

  return level[0];
}

// ── Merkle Proof Path ───────────────────────────────────────

/**
 * Compute the Merkle proof path for a specific leaf index.
 *
 * Returns the sibling hashes needed to recompute the root from the target leaf.
 * Each step includes the sibling hash and its position ('left' or 'right')
 * relative to the computed hash at that level.
 *
 * Returns null if index is out of range or leafHashes is empty.
 * Returns empty array if leafHashes has length 1 (root is the leaf).
 */
export function merkleProofPathV1(
  leafHashes: string[],
  targetIndex: number,
): MerkleProofStep[] | null {
  if (leafHashes.length === 0) return null;
  if (targetIndex < 0 || targetIndex >= leafHashes.length) return null;
  if (leafHashes.length === 1) return [];

  const proof: MerkleProofStep[] = [];
  let level = [...leafHashes];
  let idx = targetIndex;

  while (level.length > 1) {
    // Duplicate last if odd
    if (level.length % 2 !== 0) {
      level.push(level[level.length - 1]);
    }

    // Sibling index
    const siblingIdx = idx % 2 === 0 ? idx + 1 : idx - 1;
    // Position describes where the sibling sits relative to the current node
    const position: 'left' | 'right' = idx % 2 === 0 ? 'right' : 'left';

    proof.push({ hash: level[siblingIdx], position });

    // Build next level
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(merkleNodeHashV1(level[i], level[i + 1]));
    }
    level = next;
    idx = Math.floor(idx / 2);
  }

  return proof;
}

// ── Proof Verification ──────────────────────────────────────

/**
 * Verify a Merkle proof for a given leaf hash against an expected root.
 *
 * Walks up the proof path, combining the current hash with each sibling
 * according to its position.
 */
export function verifyMerkleProofV1(
  leafHash: string,
  proof: MerkleProofStep[],
  expectedRoot: string,
): boolean {
  let current = leafHash;

  for (const step of proof) {
    if (step.position === 'left') {
      // Sibling is on the left
      current = merkleNodeHashV1(step.hash, current);
    } else {
      // Sibling is on the right
      current = merkleNodeHashV1(current, step.hash);
    }
  }

  return current === expectedRoot;
}
