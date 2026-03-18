/**
 * MerkleAccumulator — test suite
 *
 * Covers:
 *   - Empty tree → null
 *   - Single leaf → leaf hash itself
 *   - Two leaves → sha256(left || right) hand-computed
 *   - Three leaves → carry rule hand-computed
 *   - Power-of-2 (4, 8 leaves)
 *   - Odd counts (5, 7 leaves)
 *   - Large tree (64, 100 leaves)
 *   - Determinism: same input → same root
 *   - Order sensitivity: different order → different root
 *   - rootHex format: 64-char lowercase hex
 *   - leafCount tracking
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { MerkleAccumulator } from '../../src/services/efosMerkleAccumulator.js';

// ── Helpers ─────────────────────────────────────────────────────────

/** SHA-256 hex of a string (utility for hand-computing expected values). */
function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

/** SHA-256 of two concatenated 32-byte buffers (internal node computation). */
function sha256Pair(leftHex: string, rightHex: string): string {
  const left = Buffer.from(leftHex, 'hex');
  const right = Buffer.from(rightHex, 'hex');
  const h = createHash('sha256');
  h.update(left);
  h.update(right);
  return h.digest('hex');
}

/** Generate a deterministic leaf hash for index i. */
function leafHash(i: number): string {
  return sha256Hex(`leaf-${i}`);
}

// ── Tests ───────────────────────────────────────────────────────────

describe('MerkleAccumulator', () => {
  it('empty tree returns null root', () => {
    const m = new MerkleAccumulator();
    assert.equal(m.rootHex(), null);
    assert.equal(m.leafCount, 0);
  });

  it('single leaf returns the leaf hash itself', () => {
    const m = new MerkleAccumulator();
    const leaf = leafHash(0);
    m.addLeafHex(leaf);
    assert.equal(m.rootHex(), leaf);
    assert.equal(m.leafCount, 1);
  });

  it('two leaves returns sha256(left_bytes || right_bytes)', () => {
    const m = new MerkleAccumulator();
    const l0 = leafHash(0);
    const l1 = leafHash(1);
    m.addLeafHex(l0);
    m.addLeafHex(l1);

    const expected = sha256Pair(l0, l1);
    assert.equal(m.rootHex(), expected);
    assert.equal(m.leafCount, 2);
  });

  it('three leaves uses carry rule (no duplication)', () => {
    const m = new MerkleAccumulator();
    const l0 = leafHash(0);
    const l1 = leafHash(1);
    const l2 = leafHash(2);

    m.addLeafHex(l0);
    m.addLeafHex(l1);
    m.addLeafHex(l2);

    // After adding l0 and l1: levels[0] = null, levels[1] = sha256Pair(l0, l1)
    // After adding l2: levels[0] = l2, levels[1] = sha256Pair(l0, l1)
    // rootHex folds bottom-to-top: acc starts as l2 (level 0),
    // then pairs with level 1 node: sha256Pair(sha256Pair(l0, l1), acc)
    const parent01 = sha256Pair(l0, l1);
    const expected = sha256Pair(parent01, l2);
    assert.equal(m.rootHex(), expected);
  });

  it('four leaves (power of 2) — balanced tree', () => {
    const m = new MerkleAccumulator();
    const leaves = Array.from({ length: 4 }, (_, i) => leafHash(i));
    for (const l of leaves) m.addLeafHex(l);

    // Level 1: p01 = sha256Pair(l0, l1), p23 = sha256Pair(l2, l3)
    // Level 2: root = sha256Pair(p01, p23)
    const p01 = sha256Pair(leaves[0], leaves[1]);
    const p23 = sha256Pair(leaves[2], leaves[3]);
    const expected = sha256Pair(p01, p23);
    assert.equal(m.rootHex(), expected);
    assert.equal(m.leafCount, 4);
  });

  it('five leaves — carry at level 0', () => {
    const m = new MerkleAccumulator();
    const leaves = Array.from({ length: 5 }, (_, i) => leafHash(i));
    for (const l of leaves) m.addLeafHex(l);

    // After 4 leaves: levels = [null, null, sha256Pair(p01, p23)]
    // After leaf 4: levels = [l4, null, sha256Pair(p01, p23)]
    // rootHex: acc = l4 (from level 0), then sha256Pair(level2Node, l4)
    const p01 = sha256Pair(leaves[0], leaves[1]);
    const p23 = sha256Pair(leaves[2], leaves[3]);
    const top4 = sha256Pair(p01, p23);
    const expected = sha256Pair(top4, leaves[4]);
    assert.equal(m.rootHex(), expected);
  });

  it('seven leaves — multiple carries', () => {
    const m = new MerkleAccumulator();
    const leaves = Array.from({ length: 7 }, (_, i) => leafHash(i));
    for (const l of leaves) m.addLeafHex(l);

    // Build step by step:
    // After 4: levels = [null, null, top4]  where top4 = sha256Pair(p01, p23)
    // After 5: levels = [l4, null, top4]
    // After 6: levels = [null, p45, top4]   where p45 = sha256Pair(l4, l5)
    // After 7 (l6): levels = [l6, p45, top4]
    // rootHex: acc = l6 → sha256Pair(p45, l6) → sha256Pair(top4, that)
    const p01 = sha256Pair(leaves[0], leaves[1]);
    const p23 = sha256Pair(leaves[2], leaves[3]);
    const top4 = sha256Pair(p01, p23);
    const p45 = sha256Pair(leaves[4], leaves[5]);
    const acc1 = sha256Pair(p45, leaves[6]);
    const expected = sha256Pair(top4, acc1);
    assert.equal(m.rootHex(), expected);
  });

  it('eight leaves (power of 2) — fully balanced', () => {
    const m = new MerkleAccumulator();
    const leaves = Array.from({ length: 8 }, (_, i) => leafHash(i));
    for (const l of leaves) m.addLeafHex(l);

    const p01 = sha256Pair(leaves[0], leaves[1]);
    const p23 = sha256Pair(leaves[2], leaves[3]);
    const p45 = sha256Pair(leaves[4], leaves[5]);
    const p67 = sha256Pair(leaves[6], leaves[7]);
    const top4a = sha256Pair(p01, p23);
    const top4b = sha256Pair(p45, p67);
    const expected = sha256Pair(top4a, top4b);
    assert.equal(m.rootHex(), expected);
    assert.equal(m.leafCount, 8);
  });

  it('large tree (64 leaves) produces a deterministic root', () => {
    const m = new MerkleAccumulator();
    const leaves = Array.from({ length: 64 }, (_, i) => leafHash(i));
    for (const l of leaves) m.addLeafHex(l);

    const root = m.rootHex();
    assert.ok(root, 'expected a root');
    assert.equal(root.length, 64, 'root should be 64-char hex');
    assert.match(root, /^[0-9a-f]{64}$/, 'root should be lowercase hex');
    assert.equal(m.leafCount, 64);
  });

  it('large tree (100 leaves) — odd count', () => {
    const m = new MerkleAccumulator();
    const leaves = Array.from({ length: 100 }, (_, i) => leafHash(i));
    for (const l of leaves) m.addLeafHex(l);

    const root = m.rootHex();
    assert.ok(root, 'expected a root');
    assert.equal(root.length, 64);
    assert.equal(m.leafCount, 100);
  });

  it('determinism: same input → same root', () => {
    const run = () => {
      const m = new MerkleAccumulator();
      for (let i = 0; i < 13; i++) m.addLeafHex(leafHash(i));
      return m.rootHex();
    };

    const root1 = run();
    const root2 = run();
    assert.equal(root1, root2);
  });

  it('order sensitivity: different order → different root', () => {
    const l0 = leafHash(0);
    const l1 = leafHash(1);
    const l2 = leafHash(2);

    const m1 = new MerkleAccumulator();
    m1.addLeafHex(l0);
    m1.addLeafHex(l1);
    m1.addLeafHex(l2);

    const m2 = new MerkleAccumulator();
    m2.addLeafHex(l2);
    m2.addLeafHex(l1);
    m2.addLeafHex(l0);

    assert.notEqual(m1.rootHex(), m2.rootHex());
  });

  it('rootHex format: 64-char lowercase hex', () => {
    const m = new MerkleAccumulator();
    m.addLeafHex(leafHash(0));
    m.addLeafHex(leafHash(1));
    const root = m.rootHex()!;
    assert.equal(root.length, 64);
    assert.match(root, /^[0-9a-f]{64}$/);
  });
});
