/**
 * EFOS Derivative Resize — Versioned Merkle Tree Tests
 *
 * Covers:
 *  1.  tileLeafHashV1 — returns 64-char hex
 *  2.  tileLeafHashV1 — deterministic (same inputs = same hash)
 *  3.  tileLeafHashV1 — different tileIndex = different hash
 *  4.  tileLeafHashV1 — different tileSha256 = different hash
 *  5.  tileLeafHashV1 — uses versioned preimage (EFOS-DERIV-TILE-V1)
 *  6.  merkleNodeHashV1 — returns 64-char hex
 *  7.  merkleNodeHashV1 — deterministic
 *  8.  merkleNodeHashV1 — order-sensitive (left/right swapped = different hash)
 *  9.  merkleNodeHashV1 — uses versioned preimage (EFOS-MERKLE-V1)
 * 10.  merkleRootV1 — returns null for empty array
 * 11.  merkleRootV1 — single leaf returns the leaf hash itself
 * 12.  merkleRootV1 — two leaves returns node hash of both
 * 13.  merkleRootV1 — three leaves (odd) duplicates last
 * 14.  merkleRootV1 — four leaves (balanced tree)
 * 15.  merkleRootV1 — deterministic (same inputs = same root)
 * 16.  merkleProofPathV1 — returns null for empty array
 * 17.  merkleProofPathV1 — returns null for out-of-range index
 * 18.  merkleProofPathV1 — returns empty array for single leaf
 * 19.  merkleProofPathV1 — two leaves: proof for index 0 has right sibling
 * 20.  merkleProofPathV1 — four leaves: proof has 2 steps
 * 21.  verifyMerkleProofV1 — valid proof returns true
 * 22.  verifyMerkleProofV1 — wrong leaf hash returns false
 * 23.  verifyMerkleProofV1 — wrong root returns false
 * 24.  verifyMerkleProofV1 — round-trip for all leaves in a 5-leaf tree
 *
 * 24 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  tileLeafHashV1,
  merkleNodeHashV1,
  merkleRootV1,
  merkleProofPathV1,
  verifyMerkleProofV1,
  TILE_LEAF_VERSION,
  MERKLE_NODE_VERSION,
  MERKLE_FORMAT_VERSION,
} from '../../src/services/efosResizeMerkle.js';

/* ── Helpers ────────────────────────────────────────────────── */

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

/** Generate a fake 64-char hex tile hash */
function fakeTileHash(n: number): string {
  return sha256(`tile-content-${n}`);
}

/* ── Constants ──────────────────────────────────────────────── */

describe('efosResizeMerkle — constants', () => {
  it('TILE_LEAF_VERSION is EFOS-DERIV-TILE-V1', () => {
    assert.equal(TILE_LEAF_VERSION, 'EFOS-DERIV-TILE-V1');
  });

  it('MERKLE_NODE_VERSION is EFOS-MERKLE-V1', () => {
    assert.equal(MERKLE_NODE_VERSION, 'EFOS-MERKLE-V1');
  });

  it('MERKLE_FORMAT_VERSION is resize-merkle.v1', () => {
    assert.equal(MERKLE_FORMAT_VERSION, 'resize-merkle.v1');
  });
});

/* ── tileLeafHashV1 ─────────────────────────────────────────── */

describe('efosResizeMerkle — tileLeafHashV1', () => {
  it('1. returns 64-char hex', () => {
    const h = tileLeafHashV1(0, fakeTileHash(0));
    assert.equal(h.length, 64);
    assert.match(h, /^[0-9a-f]{64}$/);
  });

  it('2. deterministic (same inputs = same hash)', () => {
    const h1 = tileLeafHashV1(3, fakeTileHash(7));
    const h2 = tileLeafHashV1(3, fakeTileHash(7));
    assert.equal(h1, h2);
  });

  it('3. different tileIndex = different hash', () => {
    const th = fakeTileHash(0);
    assert.notEqual(tileLeafHashV1(0, th), tileLeafHashV1(1, th));
  });

  it('4. different tileSha256 = different hash', () => {
    assert.notEqual(
      tileLeafHashV1(0, fakeTileHash(0)),
      tileLeafHashV1(0, fakeTileHash(1)),
    );
  });

  it('5. uses versioned preimage', () => {
    const tileHash = fakeTileHash(5);
    const expected = sha256(`EFOS-DERIV-TILE-V1\n3\n${tileHash}`);
    assert.equal(tileLeafHashV1(3, tileHash), expected);
  });
});

/* ── merkleNodeHashV1 ───────────────────────────────────────── */

describe('efosResizeMerkle — merkleNodeHashV1', () => {
  it('6. returns 64-char hex', () => {
    const h = merkleNodeHashV1(fakeTileHash(0), fakeTileHash(1));
    assert.equal(h.length, 64);
    assert.match(h, /^[0-9a-f]{64}$/);
  });

  it('7. deterministic', () => {
    const a = fakeTileHash(0);
    const b = fakeTileHash(1);
    assert.equal(merkleNodeHashV1(a, b), merkleNodeHashV1(a, b));
  });

  it('8. order-sensitive (left/right swapped)', () => {
    const a = fakeTileHash(0);
    const b = fakeTileHash(1);
    assert.notEqual(merkleNodeHashV1(a, b), merkleNodeHashV1(b, a));
  });

  it('9. uses versioned preimage', () => {
    const a = fakeTileHash(0);
    const b = fakeTileHash(1);
    const expected = sha256(`EFOS-MERKLE-V1\n${a}\n${b}`);
    assert.equal(merkleNodeHashV1(a, b), expected);
  });
});

/* ── merkleRootV1 ───────────────────────────────────────────── */

describe('efosResizeMerkle — merkleRootV1', () => {
  it('10. returns null for empty array', () => {
    assert.equal(merkleRootV1([]), null);
  });

  it('11. single leaf returns the leaf hash itself', () => {
    const leaf = fakeTileHash(0);
    assert.equal(merkleRootV1([leaf]), leaf);
  });

  it('12. two leaves returns node hash of both', () => {
    const a = fakeTileHash(0);
    const b = fakeTileHash(1);
    const expected = merkleNodeHashV1(a, b);
    assert.equal(merkleRootV1([a, b]), expected);
  });

  it('13. three leaves (odd) — duplicates last', () => {
    const a = fakeTileHash(0);
    const b = fakeTileHash(1);
    const c = fakeTileHash(2);
    // Level 0: [a, b, c, c]  (duplicate last)
    // Level 1: [node(a,b), node(c,c)]
    // Root: node(node(a,b), node(c,c))
    const left = merkleNodeHashV1(a, b);
    const right = merkleNodeHashV1(c, c);
    const expected = merkleNodeHashV1(left, right);
    assert.equal(merkleRootV1([a, b, c]), expected);
  });

  it('14. four leaves (balanced)', () => {
    const leaves = [0, 1, 2, 3].map(fakeTileHash);
    const l01 = merkleNodeHashV1(leaves[0], leaves[1]);
    const l23 = merkleNodeHashV1(leaves[2], leaves[3]);
    const expected = merkleNodeHashV1(l01, l23);
    assert.equal(merkleRootV1(leaves), expected);
  });

  it('15. deterministic (same inputs = same root)', () => {
    const leaves = [0, 1, 2].map(fakeTileHash);
    assert.equal(merkleRootV1(leaves), merkleRootV1(leaves));
  });
});

/* ── merkleProofPathV1 ──────────────────────────────────────── */

describe('efosResizeMerkle — merkleProofPathV1', () => {
  it('16. returns null for empty array', () => {
    assert.equal(merkleProofPathV1([], 0), null);
  });

  it('17. returns null for out-of-range index', () => {
    const leaves = [fakeTileHash(0)];
    assert.equal(merkleProofPathV1(leaves, 1), null);
    assert.equal(merkleProofPathV1(leaves, -1), null);
  });

  it('18. returns empty array for single leaf', () => {
    const leaves = [fakeTileHash(0)];
    const proof = merkleProofPathV1(leaves, 0);
    assert.ok(proof);
    assert.equal(proof.length, 0);
  });

  it('19. two leaves: proof for index 0 has right sibling', () => {
    const a = fakeTileHash(0);
    const b = fakeTileHash(1);
    const proof = merkleProofPathV1([a, b], 0);
    assert.ok(proof);
    assert.equal(proof.length, 1);
    assert.equal(proof[0].hash, b);
    assert.equal(proof[0].position, 'right');
  });

  it('20. four leaves: proof has 2 steps', () => {
    const leaves = [0, 1, 2, 3].map(fakeTileHash);
    const proof = merkleProofPathV1(leaves, 0);
    assert.ok(proof);
    assert.equal(proof.length, 2);
    // First step: sibling at index 1 (right)
    assert.equal(proof[0].hash, leaves[1]);
    assert.equal(proof[0].position, 'right');
  });
});

/* ── verifyMerkleProofV1 ────────────────────────────────────── */

describe('efosResizeMerkle — verifyMerkleProofV1', () => {
  it('21. valid proof returns true', () => {
    const leaves = [0, 1, 2, 3].map(fakeTileHash);
    const root = merkleRootV1(leaves)!;
    const proof = merkleProofPathV1(leaves, 2)!;
    assert.ok(verifyMerkleProofV1(leaves[2], proof, root));
  });

  it('22. wrong leaf hash returns false', () => {
    const leaves = [0, 1, 2, 3].map(fakeTileHash);
    const root = merkleRootV1(leaves)!;
    const proof = merkleProofPathV1(leaves, 2)!;
    assert.equal(verifyMerkleProofV1(fakeTileHash(99), proof, root), false);
  });

  it('23. wrong root returns false', () => {
    const leaves = [0, 1, 2, 3].map(fakeTileHash);
    const proof = merkleProofPathV1(leaves, 0)!;
    assert.equal(verifyMerkleProofV1(leaves[0], proof, 'a'.repeat(64)), false);
  });

  it('24. round-trip for all leaves in a 5-leaf tree', () => {
    const leaves = [0, 1, 2, 3, 4].map(fakeTileHash);
    const root = merkleRootV1(leaves)!;

    for (let i = 0; i < leaves.length; i++) {
      const proof = merkleProofPathV1(leaves, i)!;
      assert.ok(proof, `proof should exist for index ${i}`);
      assert.ok(
        verifyMerkleProofV1(leaves[i], proof, root),
        `proof verification failed for leaf ${i}`,
      );
    }
  });
});
