/**
 * EFOS Streaming Merkle Accumulator
 *
 * Builds a SHA-256 Merkle tree incrementally via addLeafHex().
 * Designed for the print manifest pipeline where per-tile hashes
 * arrive one at a time during streaming RIP.
 *
 * Odd-node rule: **carry** — last unpaired node at each level
 * carries up unchanged (no synthetic leaf duplication).
 *
 * Internal nodes: sha256(left_32_bytes || right_32_bytes)
 * using raw byte concatenation (not hex strings).
 *
 * Usage:
 *   const m = new MerkleAccumulator();
 *   m.addLeafHex(tile0_sha256);
 *   m.addLeafHex(tile1_sha256);
 *   // ... per tile
 *   const root = m.rootHex();  // finalize
 */

import { createHash } from 'node:crypto';

/** SHA-256 of two concatenated 32-byte buffers. */
function sha256Pair(left: Uint8Array, right: Uint8Array): Uint8Array {
  const h = createHash('sha256');
  h.update(left);
  h.update(right);
  return new Uint8Array(h.digest());
}

export class MerkleAccumulator {
  /**
   * levels[i] holds an unpaired node at tree level i, or null.
   * Level 0 = leaves, level 1 = first internal, etc.
   */
  private levels: (Uint8Array | null)[] = [];
  private _leafCount = 0;

  /** Feed a leaf hash (64-char lowercase hex SHA-256). */
  addLeafHex(hex: string): void {
    let node: Uint8Array = new Uint8Array(Buffer.from(hex, 'hex'));
    let level = 0;
    this._leafCount++;

    // Walk up: if there's an unpaired node at this level, pair them
    // and promote the result to the next level.
    while (level < this.levels.length && this.levels[level] !== null) {
      const left = this.levels[level]!;
      node = sha256Pair(left, node);
      this.levels[level] = null;
      level++;
    }

    // Store the (unpaired) node at this level
    if (level >= this.levels.length) {
      this.levels.push(node);
    } else {
      this.levels[level] = node;
    }
  }

  /**
   * Finalize the tree and return the Merkle root as 64-char lowercase hex.
   *
   * Folds remaining unpaired nodes bottom-to-top (carry rule):
   * - Walk levels from 0 upward
   * - First non-null node becomes the accumulator
   * - Each subsequent non-null node is paired: sha256(node, acc)
   *
   * Returns null if no leaves have been added.
   */
  rootHex(): string | null {
    if (this._leafCount === 0) return null;

    let acc: Uint8Array | null = null;

    for (let i = 0; i < this.levels.length; i++) {
      const node = this.levels[i];
      if (!node) continue;

      if (!acc) {
        acc = node;
      } else {
        // Carry: pair node (lower level) with acc (from higher level)
        acc = sha256Pair(node, acc);
      }
    }

    return acc ? Buffer.from(acc).toString('hex') : null;
  }

  /** Number of leaves added so far. */
  get leafCount(): number {
    return this._leafCount;
  }
}
