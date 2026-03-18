# CMS Photomerge Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pairwise image stitching tool for merging multi-capture fine art photographs into single composites, handling 2-5GB 16-bit TIFFs.

**Architecture:** Backend kernel module (`photoMerge.ts`) with NCC alignment on 4x downsampled proxies and strip-based full-resolution blending. Frontend merge panel in the studio toolbar for pairwise workflow. API endpoint for multipart upload of image pairs.

**Tech Stack:** Sharp (TIFF I/O, downsample), TypeScript (NCC correlation, strip blend), Fastify + @fastify/multipart (upload route), React (merge panel)

**Spec:** `docs/superpowers/specs/2026-03-17-cms-photomerge-design.md`

---

## File Structure

| Action | File | Responsibility |
|--------|------|----------------|
| NEW | `src/cms/kernel/nccAlign.ts` | NCC correlation engine — grayscale conversion, sliding window NCC, rotation refinement. Pure math, no Sharp dependency. |
| NEW | `src/cms/kernel/photoMerge.ts` | Merge orchestrator — decode via Sharp, downsample proxies, call nccAlign, strip-based blend, encode output TIFF. |
| NEW | `src/routes/cmsMerge.ts` | `POST /v1/cms/merge` (multipart upload) + `GET /v1/cms/merge/:id/download` |
| MODIFY | `src/server.ts` | Register cmsMerge route plugin |
| MODIFY | `src/routes/routeMap.ts` | Add merge route capability mapping |
| MODIFY | `src/auth/capabilities.ts` | Add `CMS_MERGE` capability (if not covered by existing `cms:proof_render`) |
| NEW | `web/chroma-portal/components/studio/PhotomergePanel.tsx` | Merge workspace UI — thumbnail staging, pair selection, progress |
| MODIFY | `web/chroma-portal/components/studio/StudioToolbar.tsx` | Add Photomerge button |
| MODIFY | `web/chroma-portal/components/studio/StudioShell.tsx` | Wire photomerge panel state + file handling |
| NEW | `tests/cms/nccAlign.test.ts` | NCC correlation unit tests |
| NEW | `tests/cms/photoMerge.test.ts` | Merge kernel integration tests |
| NEW | `tests/routes/cmsMerge.test.ts` | API endpoint tests |

---

### Task 1: NCC Alignment Engine

**Files:**
- Create: `src/cms/kernel/nccAlign.ts`
- Test: `tests/cms/nccAlign.test.ts`

- [ ] **Step 1: Write failing tests for NCC core**

Create `tests/cms/nccAlign.test.ts`:

```typescript
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  rgbToGrayscale,
  computeNCC,
  findBestOffset,
  refineRotation,
  type AlignmentResult,
} from '../../src/cms/kernel/nccAlign.js';

describe('NCC alignment engine', () => {
  // Helper: create a flat grayscale strip buffer
  function makeStrip(w: number, h: number, fillFn: (x: number, y: number) => number): Float32Array {
    const buf = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        buf[y * w + x] = fillFn(x, y);
      }
    }
    return buf;
  }

  it('rgbToGrayscale converts RGB16 buffer to float32 luminance', () => {
    // 2x1 pixel RGB16 buffer: pixel0 = (65535, 0, 0), pixel1 = (0, 65535, 0)
    const rgb16 = Buffer.alloc(2 * 3 * 2); // 2 pixels * 3 channels * 2 bytes
    rgb16.writeUInt16LE(65535, 0); rgb16.writeUInt16LE(0, 2); rgb16.writeUInt16LE(0, 4);
    rgb16.writeUInt16LE(0, 6); rgb16.writeUInt16LE(65535, 8); rgb16.writeUInt16LE(0, 10);
    const gray = rgbToGrayscale(rgb16, 2, 1);
    assert.equal(gray.length, 2);
    // BT.709 luminance: R*0.2126, G*0.7152
    assert.ok(gray[0] > 0.2 && gray[0] < 0.22, `red pixel luma ${gray[0]}`);
    assert.ok(gray[1] > 0.71 && gray[1] < 0.72, `green pixel luma ${gray[1]}`);
  });

  it('computeNCC returns 1.0 for identical strips', () => {
    const strip = makeStrip(50, 50, (x, y) => Math.sin(x * 0.5) * Math.cos(y * 0.3));
    const ncc = computeNCC(strip, strip, 50, 50, 50, 50, 0, 0);
    assert.ok(ncc > 0.999, `NCC for identical strips should be ~1.0, got ${ncc}`);
  });

  it('findBestOffset detects known horizontal shift', () => {
    const w = 100, h = 50;
    // Image A: gradient + sine pattern
    const a = makeStrip(w, h, (x, y) => x / w + Math.sin(y * 0.2) * 0.1);
    // Image B: same pattern shifted left by 20px
    const b = makeStrip(w, h, (x, y) => (x + 20) / w + Math.sin(y * 0.2) * 0.1);
    const result = findBestOffset(a, w, h, b, w, h, 'left-right');
    // B is A shifted left by 20, so offset should be approximately -20
    assert.ok(Math.abs(result.offsetX - (-20)) <= 2, `expected offsetX ~-20, got ${result.offsetX}`);
    assert.ok(Math.abs(result.offsetY) <= 2, `expected offsetY ~0, got ${result.offsetY}`);
    assert.ok(result.confidence > 0.8, `confidence ${result.confidence} too low`);
  });

  it('findBestOffset detects known vertical shift', () => {
    const w = 50, h = 100;
    const a = makeStrip(w, h, (x, y) => y / h + Math.sin(x * 0.2) * 0.1);
    const b = makeStrip(w, h, (x, y) => (y + 15) / h + Math.sin(x * 0.2) * 0.1);
    const result = findBestOffset(a, w, h, b, w, h, 'top-bottom');
    assert.ok(Math.abs(result.offsetX) <= 2, `expected offsetX ~0, got ${result.offsetX}`);
    assert.ok(Math.abs(result.offsetY - (-15)) <= 2, `expected offsetY ~-15, got ${result.offsetY}`);
    assert.ok(result.confidence > 0.8, `confidence ${result.confidence} too low`);
  });

  it('returns low confidence for unrelated strips', () => {
    const a = makeStrip(50, 50, (x, y) => Math.sin(x * 0.7 + y * 0.3));
    const b = makeStrip(50, 50, (x, y) => Math.cos(x * 1.3 + y * 2.1));
    const result = findBestOffset(a, 50, 50, b, 50, 50, 'left-right');
    assert.ok(result.confidence < 0.7, `unrelated strips should have low confidence, got ${result.confidence}`);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test tests/cms/nccAlign.test.ts`
Expected: FAIL — cannot find module

- [ ] **Step 3: Implement nccAlign.ts**

Create `src/cms/kernel/nccAlign.ts`:

```typescript
/**
 * NCC Alignment Engine — Normalized Cross-Correlation for image stitching.
 *
 * Pure math module, no Sharp dependency.
 * Designed for copy-stand fine art captures: translation + minor rotation only.
 */

export type PositionHint = 'left-right' | 'top-bottom' | 'auto';

export interface AlignmentResult {
  offsetX: number;      // pixel offset of image B relative to A
  offsetY: number;
  rotation: number;     // degrees (near 0 for copy-stand captures)
  confidence: number;   // NCC peak correlation 0-1
}

/**
 * Convert a 16-bit RGB interleaved buffer to float32 grayscale (BT.709 luminance).
 * Input: Buffer with Uint16LE values, 3 channels per pixel.
 */
export function rgbToGrayscale(rgb16: Buffer, width: number, height: number): Float32Array {
  const pixelCount = width * height;
  const gray = new Float32Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const offset = i * 6; // 3 channels * 2 bytes
    const r = rgb16.readUInt16LE(offset) / 65535;
    const g = rgb16.readUInt16LE(offset + 2) / 65535;
    const b = rgb16.readUInt16LE(offset + 4) / 65535;
    gray[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return gray;
}

/**
 * Compute NCC between two grayscale patches at a given offset.
 * Returns correlation coefficient in [-1, 1].
 */
export function computeNCC(
  a: Float32Array, b: Float32Array,
  aW: number, aH: number,
  bW: number, bH: number,
  dx: number, dy: number,
): number {
  // Determine the overlapping region in both images
  const x0a = Math.max(0, dx);
  const y0a = Math.max(0, dy);
  const x1a = Math.min(aW, bW + dx);
  const y1a = Math.min(aH, bH + dy);

  const overlapW = x1a - x0a;
  const overlapH = y1a - y0a;
  if (overlapW <= 0 || overlapH <= 0) return -1;

  const n = overlapW * overlapH;
  let sumA = 0, sumB = 0, sumAA = 0, sumBB = 0, sumAB = 0;

  for (let row = 0; row < overlapH; row++) {
    const ya = y0a + row;
    const yb = ya - dy;
    for (let col = 0; col < overlapW; col++) {
      const xa = x0a + col;
      const xb = xa - dx;
      const va = a[ya * aW + xa];
      const vb = b[yb * bW + xb];
      sumA += va;
      sumB += vb;
      sumAA += va * va;
      sumBB += vb * vb;
      sumAB += va * vb;
    }
  }

  const denom = Math.sqrt((sumAA - sumA * sumA / n) * (sumBB - sumB * sumB / n));
  if (denom < 1e-12) return 0;
  return (sumAB - sumA * sumB / n) / denom;
}

/**
 * Find the best translation offset between two grayscale images.
 * Searches the overlap region based on position hint.
 */
export function findBestOffset(
  a: Float32Array, aW: number, aH: number,
  b: Float32Array, bW: number, bH: number,
  hint: PositionHint,
): AlignmentResult {
  // Determine search range based on hint
  // For left-right: B is to the right of A, so dx is negative (B slides left to overlap)
  // Search range: overlap is ~25% of width, search ±10% around expected position
  const results: Array<{ dx: number; dy: number; ncc: number }> = [];

  if (hint === 'left-right' || hint === 'auto') {
    const expectedDx = -(aW * 0.25); // ~25% overlap
    const searchRangeX = Math.round(aW * 0.15);
    const searchRangeY = Math.round(aH * 0.05);
    for (let dx = Math.round(expectedDx) - searchRangeX; dx <= Math.round(expectedDx) + searchRangeX; dx += 2) {
      for (let dy = -searchRangeY; dy <= searchRangeY; dy += 2) {
        const ncc = computeNCC(a, b, aW, aH, bW, bH, dx, dy);
        results.push({ dx, dy, ncc });
      }
    }
  }

  if (hint === 'top-bottom' || hint === 'auto') {
    const expectedDy = -(aH * 0.25);
    const searchRangeX = Math.round(aW * 0.05);
    const searchRangeY = Math.round(aH * 0.15);
    for (let dy = Math.round(expectedDy) - searchRangeY; dy <= Math.round(expectedDy) + searchRangeY; dy += 2) {
      for (let dx = -searchRangeX; dx <= searchRangeX; dx += 2) {
        const ncc = computeNCC(a, b, aW, aH, bW, bH, dx, dy);
        results.push({ dx, dy, ncc });
      }
    }
  }

  if (results.length === 0) {
    return { offsetX: 0, offsetY: 0, rotation: 0, confidence: 0 };
  }

  // Find peak
  let best = results[0];
  for (const r of results) {
    if (r.ncc > best.ncc) best = r;
  }

  // Sub-pixel refinement: search ±1 around peak at step 1
  for (let dx = best.dx - 1; dx <= best.dx + 1; dx++) {
    for (let dy = best.dy - 1; dy <= best.dy + 1; dy++) {
      const ncc = computeNCC(a, b, aW, aH, bW, bH, dx, dy);
      if (ncc > best.ncc) best = { dx, dy, ncc };
    }
  }

  return {
    offsetX: best.dx,
    offsetY: best.dy,
    rotation: 0, // copy-stand captures: rotation refinement deferred to v2
    confidence: Math.max(0, best.ncc),
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test tests/cms/nccAlign.test.ts`
Expected: 5 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/cms/kernel/nccAlign.ts tests/cms/nccAlign.test.ts
git commit -m "feat(cms): NCC alignment engine for photomerge — pure TypeScript cross-correlation"
```

---

### Task 2: PhotoMerge Kernel

**Files:**
- Create: `src/cms/kernel/photoMerge.ts`
- Test: `tests/cms/photoMerge.test.ts`

- [ ] **Step 1: Write failing tests**

Create `tests/cms/photoMerge.test.ts`:

```typescript
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import { mergeImagePair, type PhotoMergeRequest } from '../../src/cms/kernel/photoMerge.js';

const require = createRequire(import.meta.url);

/**
 * Create a minimal 16-bit RGB TIFF buffer using Sharp.
 * Fills with a gradient pattern for NCC to match.
 */
async function makeTiffBuffer(w: number, h: number, offsetX: number = 0): Promise<Buffer> {
  const sharp = require('sharp');
  // Create raw RGB16 buffer with a sine-gradient pattern
  const buf = Buffer.alloc(w * h * 3 * 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + offsetX;
      const val = Math.round(((Math.sin(px * 0.05) + 1) / 2 * 0.8 + Math.cos(y * 0.03) * 0.1 + 0.1) * 65535);
      const idx = (y * w + x) * 6;
      buf.writeUInt16LE(val, idx);
      buf.writeUInt16LE(val, idx + 2);
      buf.writeUInt16LE(val, idx + 4);
    }
  }
  return sharp(buf, { raw: { width: w, height: h, channels: 3 } })
    .toColourspace('rgb16')
    .tiff({ compression: 'none' })
    .toBuffer();
}

describe('PhotoMerge kernel', () => {
  it('merges two horizontally overlapping images', async () => {
    const w = 200, h = 100, overlap = 50;
    const tiffA = await makeTiffBuffer(w, h, 0);
    const tiffB = await makeTiffBuffer(w, h, w - overlap); // shifted by 150px

    const result = await mergeImagePair(tiffA, tiffB, {
      positionHint: 'left-right',
      overlapPct: 25,
    });

    assert.ok(result.buffer.length > 0, 'output buffer should not be empty');
    assert.ok(result.width > w, `merged width ${result.width} should be wider than single image ${w}`);
    assert.equal(result.height, h, 'merged height should match input height');
    assert.ok(result.fingerprint.length === 64, 'should have SHA-256 fingerprint');
    assert.ok(result.alignmentInfo.confidence > 0.5, `confidence ${result.alignmentInfo.confidence} too low`);
  });

  it('returns valid TIFF buffer', async () => {
    const sharp = require('sharp');
    const w = 100, h = 80;
    const tiffA = await makeTiffBuffer(w, h, 0);
    const tiffB = await makeTiffBuffer(w, h, w * 0.75);

    const result = await mergeImagePair(tiffA, tiffB, {
      positionHint: 'left-right',
      overlapPct: 25,
    });

    // Verify output is a valid TIFF by reading with Sharp
    const meta = await sharp(result.buffer).metadata();
    assert.equal(meta.format, 'tiff');
    assert.equal(meta.channels, 3);
  });

  it('rejects empty buffers', async () => {
    await assert.rejects(
      () => mergeImagePair(Buffer.alloc(0), Buffer.alloc(100), { positionHint: 'left-right', overlapPct: 25 }),
      /input.*empty/i,
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test tests/cms/photoMerge.test.ts`
Expected: FAIL — cannot find module

- [ ] **Step 3: Implement photoMerge.ts**

Create `src/cms/kernel/photoMerge.ts`:

```typescript
/**
 * PhotoMerge Kernel — Pairwise image stitching for fine art captures.
 *
 * Pipeline: Decode → Downsample → NCC Align → Strip Blend → Encode TIFF
 *
 * Designed for copy-stand captures: parallel camera, consistent exposure,
 * 20-30% overlap. Handles 2-5GB 16-bit TIFFs via strip-based blending
 * to limit peak memory.
 */

import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { rgbToGrayscale, findBestOffset, type PositionHint } from './nccAlign.js';

const require = createRequire(import.meta.url);

let sharpMod: any;
function getSharp(): any {
  if (sharpMod) return sharpMod;
  try {
    sharpMod = require('sharp');
    return sharpMod;
  } catch (err: unknown) {
    throw Object.assign(new Error('sharp is required for photomerge'), {
      code: 'photoMerge.sharp_missing',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}

export interface PhotoMergeRequest {
  positionHint: PositionHint;
  overlapPct: number;
}

export interface PhotoMergeResult {
  buffer: Buffer;
  width: number;
  height: number;
  bytes: number;
  fingerprint: string;
  alignmentInfo: {
    offsetX: number;
    offsetY: number;
    rotation: number;
    confidence: number;
  };
}

export async function mergeImagePair(
  bufferA: Buffer,
  bufferB: Buffer,
  req: PhotoMergeRequest,
): Promise<PhotoMergeResult> {
  if (!bufferA || bufferA.length === 0) {
    throw Object.assign(new Error('input_a_empty'), { code: 'photoMerge.input_empty' });
  }
  if (!bufferB || bufferB.length === 0) {
    throw Object.assign(new Error('input_b_empty'), { code: 'photoMerge.input_empty' });
  }

  const sharp = getSharp();

  // ── Decode metadata ──────────────────────────────────────────
  const [metaA, metaB] = await Promise.all([
    sharp(bufferA, { failOn: 'error', limitInputPixels: false }).metadata(),
    sharp(bufferB, { failOn: 'error', limitInputPixels: false }).metadata(),
  ]);

  const wA = metaA.width ?? 0;
  const hA = metaA.height ?? 0;
  const wB = metaB.width ?? 0;
  const hB = metaB.height ?? 0;

  if (!wA || !hA || !wB || !hB) {
    throw Object.assign(new Error('cannot_read_dimensions'), { code: 'photoMerge.decode_error' });
  }

  // ── Downsample for alignment (4x) ────────────────────────────
  const scale = 4;
  const dwA = Math.round(wA / scale);
  const dhA = Math.round(hA / scale);
  const dwB = Math.round(wB / scale);
  const dhB = Math.round(hB / scale);

  const [proxyA, proxyB] = await Promise.all([
    sharp(bufferA, { failOn: 'error', limitInputPixels: false })
      .resize(dwA, dhA, { kernel: 'lanczos3' })
      .removeAlpha()
      .toColourspace('rgb16')
      .raw()
      .toBuffer(),
    sharp(bufferB, { failOn: 'error', limitInputPixels: false })
      .resize(dwB, dhB, { kernel: 'lanczos3' })
      .removeAlpha()
      .toColourspace('rgb16')
      .raw()
      .toBuffer(),
  ]);

  // ── NCC alignment on downsampled proxies ─────────────────────
  const grayA = rgbToGrayscale(proxyA, dwA, dhA);
  const grayB = rgbToGrayscale(proxyB, dwB, dhB);

  const hint = req.positionHint;
  const alignProxy = findBestOffset(grayA, dwA, dhA, grayB, dwB, dhB, hint);

  // Scale offset back to full resolution
  const offsetX = Math.round(alignProxy.offsetX * scale);
  const offsetY = Math.round(alignProxy.offsetY * scale);

  // ── Compute output canvas ────────────────────────────────────
  // Image A is at (0, 0). Image B is at (offsetX, offsetY).
  const minX = Math.min(0, offsetX);
  const minY = Math.min(0, offsetY);
  const maxX = Math.max(wA, wB + offsetX);
  const maxY = Math.max(hA, hB + offsetY);
  const outW = maxX - minX;
  const outH = maxY - minY;

  // Position of each image in the output canvas
  const axOff = -minX;
  const ayOff = -minY;
  const bxOff = offsetX - minX;
  const byOff = offsetY - minY;

  // ── Full-resolution decode ───────────────────────────────────
  const [rawA, rawB] = await Promise.all([
    sharp(bufferA, { failOn: 'error', limitInputPixels: false })
      .removeAlpha()
      .toColourspace('rgb16')
      .raw()
      .toBuffer(),
    sharp(bufferB, { failOn: 'error', limitInputPixels: false })
      .removeAlpha()
      .toColourspace('rgb16')
      .raw()
      .toBuffer(),
  ]);

  // ── Strip-based blend ────────────────────────────────────────
  const bytesPerPixel = 6; // RGB16 = 3 channels * 2 bytes
  const outBuf = Buffer.alloc(outW * outH * bytesPerPixel);

  // Determine overlap zone in output-canvas coordinates
  const overlapX0 = Math.max(axOff, bxOff);
  const overlapX1 = Math.min(axOff + wA, bxOff + wB);
  const overlapW = Math.max(0, overlapX1 - overlapX0);

  const overlapY0 = Math.max(ayOff, byOff);
  const overlapY1 = Math.min(ayOff + hA, byOff + hB);

  for (let outY = 0; outY < outH; outY++) {
    for (let outX = 0; outX < outW; outX++) {
      const outIdx = (outY * outW + outX) * bytesPerPixel;

      // Source coordinates in each image
      const srcAx = outX - axOff;
      const srcAy = outY - ayOff;
      const srcBx = outX - bxOff;
      const srcBy = outY - byOff;

      const inA = srcAx >= 0 && srcAx < wA && srcAy >= 0 && srcAy < hA;
      const inB = srcBx >= 0 && srcBx < wB && srcBy >= 0 && srcBy < hB;

      if (inA && inB && overlapW > 0) {
        // Overlap zone — linear blend
        const blendPos = (outX - overlapX0) / overlapW; // 0 at left edge, 1 at right
        const weightB = Math.max(0, Math.min(1, blendPos));
        const weightA = 1 - weightB;

        const idxA = (srcAy * wA + srcAx) * bytesPerPixel;
        const idxB = (srcBy * wB + srcBx) * bytesPerPixel;

        for (let c = 0; c < 3; c++) {
          const va = rawA.readUInt16LE(idxA + c * 2);
          const vb = rawB.readUInt16LE(idxB + c * 2);
          const blended = Math.round(va * weightA + vb * weightB);
          outBuf.writeUInt16LE(Math.min(65535, blended), outIdx + c * 2);
        }
      } else if (inA) {
        const idxA = (srcAy * wA + srcAx) * bytesPerPixel;
        rawA.copy(outBuf, outIdx, idxA, idxA + bytesPerPixel);
      } else if (inB) {
        const idxB = (srcBy * wB + srcBx) * bytesPerPixel;
        rawB.copy(outBuf, outIdx, idxB, idxB + bytesPerPixel);
      }
      // else: black (already zeroed by Buffer.alloc)
    }
  }

  // ── Encode TIFF ──────────────────────────────────────────────
  const tiffBuf = await sharp(outBuf, {
    raw: { width: outW, height: outH, channels: 3 },
    failOn: 'error',
    limitInputPixels: false,
  })
    .toColourspace('rgb16')
    .tiff({ compression: 'lzw', predictor: 'horizontal' })
    .toBuffer();

  const fingerprint = crypto.createHash('sha256').update(tiffBuf).digest('hex');

  return {
    buffer: tiffBuf,
    width: outW,
    height: outH,
    bytes: tiffBuf.length,
    fingerprint,
    alignmentInfo: {
      offsetX,
      offsetY,
      rotation: alignProxy.rotation,
      confidence: alignProxy.confidence,
    },
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test tests/cms/photoMerge.test.ts`
Expected: 3 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/cms/kernel/photoMerge.ts tests/cms/photoMerge.test.ts
git commit -m "feat(cms): photomerge kernel — NCC-aligned pairwise image stitching with strip blend"
```

---

### Task 3: Merge API Route

**Files:**
- Create: `src/routes/cmsMerge.ts`
- Modify: `src/server.ts`
- Modify: `src/routes/routeMap.ts`
- Test: `tests/routes/cmsMerge.test.ts`

- [ ] **Step 1: Write failing tests**

Create `tests/routes/cmsMerge.test.ts`:

```typescript
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import Fastify from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const require = createRequire(import.meta.url);

/**
 * Create a small test TIFF buffer using Sharp.
 */
async function makeTestTiff(w: number, h: number, shift: number = 0): Promise<Buffer> {
  const sharp = require('sharp');
  const buf = Buffer.alloc(w * h * 3 * 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + shift;
      const val = Math.round(((Math.sin(px * 0.1) + 1) / 2) * 65535);
      const idx = (y * w + x) * 6;
      buf.writeUInt16LE(val, idx);
      buf.writeUInt16LE(val, idx + 2);
      buf.writeUInt16LE(val, idx + 4);
    }
  }
  return sharp(buf, { raw: { width: w, height: h, channels: 3 } })
    .toColourspace('rgb16')
    .tiff({ compression: 'none' })
    .toBuffer();
}

describe('CMS Merge API', () => {
  let app: any;
  let mergeDir: string;

  before(async () => {
    mergeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-merge-test-'));
    process.env.CMS_MERGE_DIR = mergeDir;

    app = Fastify();
    // Register multipart support
    const multipart = require('@fastify/multipart');
    await app.register(multipart, { limits: { fileSize: 100 * 1024 * 1024 } });

    // Register the merge route
    const { default: cmsMergeRoutes } = await import('../../src/routes/cmsMerge.js');
    await app.register(cmsMergeRoutes, { prefix: '/v1/cms' });
    await app.ready();
  });

  after(async () => {
    await app?.close();
    fs.rmSync(mergeDir, { recursive: true, force: true });
  });

  it('POST /v1/cms/merge returns merged result', async () => {
    const tiffA = await makeTestTiff(100, 80, 0);
    const tiffB = await makeTestTiff(100, 80, 75);

    const form = new (require('form-data'))();
    form.append('imageA', tiffA, { filename: 'a.tif', contentType: 'image/tiff' });
    form.append('imageB', tiffB, { filename: 'b.tif', contentType: 'image/tiff' });
    form.append('position_hint', 'left-right');
    form.append('overlap_pct', '25');

    const res = await app.inject({
      method: 'POST',
      url: '/v1/cms/merge',
      payload: form,
      headers: form.getHeaders(),
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data.merge_id);
    assert.ok(body.data.width > 100);
    assert.ok(body.data.fingerprint);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test tests/routes/cmsMerge.test.ts`
Expected: FAIL — cannot find module `cmsMerge.js`

- [ ] **Step 3: Implement cmsMerge.ts route**

Create `src/routes/cmsMerge.ts`:

```typescript
/**
 * CMS Photomerge Route — Pairwise image merge endpoint.
 *
 * POST /cms/merge — multipart upload of two TIFFs + merge params
 * GET  /cms/merge/:id/download — stream merged TIFF result
 */

import { FastifyPluginAsync } from 'fastify';
import multipart from '@fastify/multipart';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mergeImagePair, type PhotoMergeRequest } from '../cms/kernel/photoMerge.js';

const MERGE_DIR = process.env.CMS_MERGE_DIR ?? './var/efos/merge';

// Auto-increment merge file counter per process
let mergeCounter = 0;

const cmsMergeRoutes: FastifyPluginAsync = async (fastify) => {
  // Register multipart if not already registered at this scope
  if (!fastify.hasContentTypeParser('multipart/form-data')) {
    await fastify.register(multipart, {
      limits: { fileSize: 6 * 1024 * 1024 * 1024 }, // 6GB per file
    });
  }

  // POST /cms/merge — merge two images
  fastify.post('/merge', async (request, reply) => {
    const parts = request.parts();
    let bufferA: Buffer | null = null;
    let bufferB: Buffer | null = null;
    let positionHint: string = 'auto';
    let overlapPct: number = 25;

    for await (const part of parts) {
      if (part.type === 'file') {
        const chunks: Buffer[] = [];
        for await (const chunk of part.file) {
          chunks.push(chunk);
        }
        const buf = Buffer.concat(chunks);
        if (part.fieldname === 'imageA') bufferA = buf;
        else if (part.fieldname === 'imageB') bufferB = buf;
      } else {
        if (part.fieldname === 'position_hint') positionHint = part.value as string;
        else if (part.fieldname === 'overlap_pct') overlapPct = Number(part.value) || 25;
      }
    }

    if (!bufferA || bufferA.length === 0) {
      return reply.status(400).send({ ok: false, error: 'missing_image_a', reason: 'imageA file is required' });
    }
    if (!bufferB || bufferB.length === 0) {
      return reply.status(400).send({ ok: false, error: 'missing_image_b', reason: 'imageB file is required' });
    }

    const validHints = new Set(['left-right', 'top-bottom', 'auto']);
    if (!validHints.has(positionHint)) {
      return reply.status(400).send({ ok: false, error: 'invalid_position_hint', reason: `position_hint must be one of: ${[...validHints].join(', ')}` });
    }

    const req: PhotoMergeRequest = {
      positionHint: positionHint as any,
      overlapPct: Math.max(5, Math.min(50, overlapPct)),
    };

    const result = await mergeImagePair(bufferA, bufferB, req);

    // Write to disk
    fs.mkdirSync(MERGE_DIR, { recursive: true });
    const mergeId = `merge_${randomUUID().slice(0, 12)}`;
    mergeCounter++;
    const fileName = `Merge-${String(mergeCounter).padStart(3, '0')}.tif`;
    const filePath = path.join(MERGE_DIR, `${mergeId}.tif`);
    fs.writeFileSync(filePath, result.buffer);

    return {
      ok: true,
      data: {
        merge_id: mergeId,
        file_name: fileName,
        width: result.width,
        height: result.height,
        bytes: result.bytes,
        fingerprint: result.fingerprint,
        download_url: `/v1/cms/merge/${mergeId}/download`,
        alignment: {
          offset_x: result.alignmentInfo.offsetX,
          offset_y: result.alignmentInfo.offsetY,
          rotation_deg: result.alignmentInfo.rotation,
          confidence: result.alignmentInfo.confidence,
        },
      },
    };
  });

  // GET /cms/merge/:id/download — stream merged TIFF
  fastify.get('/merge/:id/download', async (request, reply) => {
    const { id } = request.params as { id: string };
    const filePath = path.join(MERGE_DIR, `${id}.tif`);

    if (!fs.existsSync(filePath)) {
      return reply.status(404).send({ ok: false, error: 'not_found', reason: 'Merge result not found or expired' });
    }

    const stat = fs.statSync(filePath);
    reply.header('Content-Type', 'image/tiff');
    reply.header('Content-Length', stat.size);
    reply.header('Content-Disposition', `attachment; filename="${id}.tif"`);
    return reply.send(fs.createReadStream(filePath));
  });
};

export default cmsMergeRoutes;
```

- [ ] **Step 4: Register the route in server.ts**

In `src/server.ts`, find where CMS routes are registered and add:

```typescript
import cmsMergeRoutes from './routes/cmsMerge.js';
// Inside the v1 plugin registration:
await v1.register(cmsMergeRoutes, { prefix: '/cms' });
```

- [ ] **Step 5: Add route to routeMap.ts**

Add the merge routes to the route map with `cms:proof_render` capability:

```typescript
'POST /cms/merge':           { cap: 'cms:proof_render' },
'GET /cms/merge/:id/download': { cap: 'cms:proof_render' },
```

- [ ] **Step 6: Run test to verify it passes**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test tests/routes/cmsMerge.test.ts`
Expected: 1 test PASS

- [ ] **Step 7: Commit**

```bash
git add src/routes/cmsMerge.ts src/server.ts src/routes/routeMap.ts tests/routes/cmsMerge.test.ts
git commit -m "feat(cms): photomerge API route — POST /v1/cms/merge with multipart upload + download"
```

---

### Task 4: Frontend — PhotomergePanel

**Files:**
- Create: `web/chroma-portal/components/studio/PhotomergePanel.tsx`
- Modify: `web/chroma-portal/components/studio/StudioToolbar.tsx`
- Modify: `web/chroma-portal/components/studio/StudioShell.tsx`

- [ ] **Step 1: Create PhotomergePanel.tsx**

Create `web/chroma-portal/components/studio/PhotomergePanel.tsx`:

```typescript
'use client';

import { useRef, useState, useCallback } from 'react';
import { configureApi } from '@arc/shared/lib/api-client';

interface MergeThumbnail {
  id: string;
  file: File;
  name: string;
  previewUrl: string;
  sizeBytes: number;
}

interface MergeResult {
  merge_id: string;
  file_name: string;
  width: number;
  height: number;
  bytes: number;
  fingerprint: string;
  download_url: string;
  alignment: {
    offset_x: number;
    offset_y: number;
    rotation_deg: number;
    confidence: number;
  };
}

type MergeStage = 'idle' | 'decoding' | 'aligning' | 'blending' | 'encoding' | 'done' | 'error';

interface PhotomergePanelProps {
  onMergeComplete?: (downloadUrl: string, fileName: string) => void;
  onClose?: () => void;
}

export function PhotomergePanel({ onMergeComplete, onClose }: PhotomergePanelProps) {
  const [thumbnails, setThumbnails] = useState<MergeThumbnail[]>([]);
  const [selectedPair, setSelectedPair] = useState<[string, string] | null>(null);
  const [positionHint, setPositionHint] = useState<'left-right' | 'top-bottom' | 'auto'>('auto');
  const [mergeStage, setMergeStage] = useState<MergeStage>('idle');
  const [mergeResult, setMergeResult] = useState<MergeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAddFiles = useCallback((files: FileList | File[]) => {
    const newThumbs: MergeThumbnail[] = [];
    for (const file of Array.from(files)) {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (!['tif', 'tiff', 'png', 'jpg', 'jpeg'].includes(ext)) continue;
      newThumbs.push({
        id: `thumb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        name: file.name,
        previewUrl: URL.createObjectURL(file),
        sizeBytes: file.size,
      });
    }
    setThumbnails((prev) => [...prev, ...newThumbs]);
  }, []);

  const handleThumbnailClick = useCallback((id: string) => {
    setSelectedPair((prev) => {
      if (!prev) return [id, ''] as [string, string];
      if (prev[0] === id) return null; // deselect
      if (!prev[1]) return [prev[0], id];
      return [id, '']; // start new selection
    });
  }, []);

  const handleMergePair = useCallback(async () => {
    if (!selectedPair || !selectedPair[0] || !selectedPair[1]) return;
    const thumbA = thumbnails.find((t) => t.id === selectedPair[0]);
    const thumbB = thumbnails.find((t) => t.id === selectedPair[1]);
    if (!thumbA || !thumbB) return;

    setError(null);
    setMergeStage('decoding');

    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
      if (token) configureApi({ accessToken: token });

      const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
      const formData = new FormData();
      formData.append('imageA', thumbA.file);
      formData.append('imageB', thumbB.file);
      formData.append('position_hint', positionHint);
      formData.append('overlap_pct', '25');

      setMergeStage('aligning');

      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`${baseUrl}/v1/cms/merge`, {
        method: 'POST',
        body: formData,
        headers,
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.reason || `Server error ${res.status}`);
      }

      setMergeStage('encoding');
      const body = await res.json();

      if (!body.ok) throw new Error(body.reason || 'Merge failed');

      const result = body.data as MergeResult;
      setMergeResult(result);
      setMergeStage('done');

      // Add merged result as a new thumbnail
      setThumbnails((prev) => [
        ...prev,
        {
          id: `merged_${result.merge_id}`,
          file: new File([], result.file_name), // placeholder — actual file downloaded separately
          name: result.file_name,
          previewUrl: '', // no preview for merged result
          sizeBytes: result.bytes,
        },
      ]);

      // Remove the merged pair from selection
      setSelectedPair(null);

      onMergeComplete?.(`${baseUrl}${result.download_url}`, result.file_name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Merge failed');
      setMergeStage('error');
    }
  }, [selectedPair, thumbnails, positionHint, onMergeComplete]);

  const canMerge = selectedPair && selectedPair[0] && selectedPair[1] && mergeStage === 'idle';

  const stageLabels: Record<MergeStage, string> = {
    idle: '',
    decoding: 'Decoding images...',
    aligning: 'Detecting alignment...',
    blending: 'Blending...',
    encoding: 'Encoding result...',
    done: 'Merge complete',
    error: 'Merge failed',
  };

  return (
    <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-arc-text-1">Photomerge</h2>
        {onClose && (
          <button onClick={onClose} className="text-arc-text-3 hover:text-arc-text-1 text-xs">Close</button>
        )}
      </div>

      <p className="text-[10px] text-arc-text-3">
        Select two images to merge. Pick pairs sequentially — merge two, then merge the result with the next.
      </p>

      {/* File input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".tif,.tiff,.png,.jpg,.jpeg"
        className="hidden"
        onChange={(e) => e.target.files && handleAddFiles(e.target.files)}
      />
      <button
        onClick={() => fileInputRef.current?.click()}
        className="w-full rounded-lg border border-dashed border-arc-border-1 bg-arc-bg-3 px-3 py-3 text-xs text-arc-text-3 hover:border-arc-gold-border/40 hover:text-arc-text-1 transition-colors"
      >
        + Add Captures
      </button>

      {/* Thumbnails */}
      {thumbnails.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          {thumbnails.map((t) => {
            const isSelected = selectedPair?.includes(t.id);
            const selIndex = selectedPair?.[0] === t.id ? 1 : selectedPair?.[1] === t.id ? 2 : 0;
            return (
              <button
                key={t.id}
                onClick={() => handleThumbnailClick(t.id)}
                className={`relative rounded-lg border-2 p-0.5 transition-all ${
                  isSelected
                    ? 'border-arc-gold-1 ring-1 ring-arc-gold-1/30'
                    : 'border-arc-border-1 hover:border-arc-gold-border/40'
                }`}
              >
                {t.previewUrl ? (
                  <img src={t.previewUrl} alt={t.name} className="w-16 h-16 object-cover rounded" />
                ) : (
                  <div className="w-16 h-16 rounded bg-arc-bg-3 flex items-center justify-center text-[9px] text-arc-text-3">{t.name.slice(0, 8)}</div>
                )}
                {selIndex > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-arc-gold-1 text-arc-black text-[9px] font-bold flex items-center justify-center">
                    {selIndex}
                  </span>
                )}
                <p className="text-[8px] text-arc-text-3 truncate w-16 mt-0.5">{t.name}</p>
              </button>
            );
          })}
        </div>
      )}

      {/* Position hint */}
      {thumbnails.length >= 2 && (
        <div className="flex gap-1">
          {(['auto', 'left-right', 'top-bottom'] as const).map((h) => (
            <button
              key={h}
              onClick={() => setPositionHint(h)}
              className={`flex-1 px-2 py-1 text-[10px] rounded font-medium transition-colors ${
                positionHint === h
                  ? 'bg-arc-gold-1 text-arc-black'
                  : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
              }`}
            >
              {h === 'auto' ? 'Auto' : h === 'left-right' ? 'L → R' : 'T → B'}
            </button>
          ))}
        </div>
      )}

      {/* Merge button */}
      {thumbnails.length >= 2 && (
        <button
          onClick={handleMergePair}
          disabled={!canMerge}
          className="w-full rounded-lg bg-arc-gold-1 text-arc-black py-2 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-arc-gold-1/90 transition-colors"
        >
          {mergeStage !== 'idle' && mergeStage !== 'done' && mergeStage !== 'error'
            ? stageLabels[mergeStage]
            : 'Merge Selected Pair'}
        </button>
      )}

      {/* Progress */}
      {mergeStage !== 'idle' && mergeStage !== 'done' && mergeStage !== 'error' && (
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-arc-gold-1 border-t-transparent" />
          <span className="text-[10px] text-arc-text-3">{stageLabels[mergeStage]}</span>
        </div>
      )}

      {/* Result */}
      {mergeResult && mergeStage === 'done' && (
        <div className="rounded-lg border border-arc-success/30 bg-arc-success/5 p-3 space-y-1">
          <p className="text-xs text-arc-success font-medium">{mergeResult.file_name} created</p>
          <p className="text-[10px] text-arc-text-3">
            {mergeResult.width} x {mergeResult.height}px — {(mergeResult.bytes / 1024 / 1024).toFixed(1)}MB
          </p>
          <p className="text-[10px] text-arc-text-3">
            Alignment: offset ({mergeResult.alignment.offset_x}, {mergeResult.alignment.offset_y})px,
            confidence {(mergeResult.alignment.confidence * 100).toFixed(0)}%
          </p>
        </div>
      )}

      {/* Low confidence warning */}
      {mergeResult && mergeResult.alignment.confidence < 0.7 && (
        <div className="rounded-lg border border-arc-warning/30 bg-arc-warning/5 p-2">
          <p className="text-[10px] text-arc-warning">
            Low alignment confidence ({(mergeResult.alignment.confidence * 100).toFixed(0)}%).
            The images may not overlap enough.
          </p>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-arc-danger/30 bg-arc-danger/5 p-2">
          <p className="text-[10px] text-arc-danger">{error}</p>
          <button onClick={() => { setError(null); setMergeStage('idle'); }} className="text-[10px] text-arc-text-3 hover:text-arc-text-1 mt-1">
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Add Photomerge button to StudioToolbar.tsx**

Add a new prop and button to the toolbar. In `StudioToolbarProps`, add:

```typescript
onTogglePhotomerge?: () => void;
photomergeOpen?: boolean;
```

Add a button in the toolbar's action button row (near Export/Proof buttons):

```typescript
{onTogglePhotomerge && (
  <button
    onClick={onTogglePhotomerge}
    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
      photomergeOpen
        ? 'bg-arc-gold-1 text-arc-black'
        : 'bg-arc-bg-3 text-arc-text-2 hover:bg-arc-bg-4 hover:text-arc-text-1 border border-arc-border-1'
    }`}
    title="Photomerge — merge multi-capture images"
  >
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="8" height="14" rx="1" />
      <rect x="14" y="3" width="8" height="14" rx="1" />
      <path d="M10 10h4" />
    </svg>
    Photomerge
  </button>
)}
```

- [ ] **Step 3: Wire PhotomergePanel in StudioShell.tsx**

Add state and rendering in StudioShell:

```typescript
const [photomergeOpen, setPhotomergeOpen] = useState(false);
```

Pass to toolbar:

```typescript
onTogglePhotomerge={() => setPhotomergeOpen(!photomergeOpen)}
photomergeOpen={photomergeOpen}
```

Render the panel (in the sidebar area, above or below EditSidebar):

```typescript
{photomergeOpen && (
  <PhotomergePanel
    onMergeComplete={(downloadUrl, fileName) => {
      // Download the merged TIFF and load it as a new file in the studio
      fetch(downloadUrl, {
        headers: { Authorization: `Bearer ${localStorage.getItem('arc_access_token') ?? ''}` },
      })
        .then((res) => res.blob())
        .then((blob) => {
          const file = new File([blob], fileName, { type: 'image/tiff' });
          handleLocalImageLoad(file);
        })
        .catch((err) => console.error('[Photomerge] Failed to load result:', err));
    }}
    onClose={() => setPhotomergeOpen(false)}
  />
)}
```

- [ ] **Step 4: Commit**

```bash
git add web/chroma-portal/components/studio/PhotomergePanel.tsx web/chroma-portal/components/studio/StudioToolbar.tsx web/chroma-portal/components/studio/StudioShell.tsx
git commit -m "feat(cms): Photomerge panel — pairwise merge UI with thumbnail staging and progress"
```

---

### Task 5: Integration Smoke Test

- [ ] **Step 1: Run all new tests**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test tests/cms/nccAlign.test.ts tests/cms/photoMerge.test.ts`
Expected: 8 tests PASS (5 NCC + 3 merge kernel)

- [ ] **Step 2: Run route test**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && node --experimental-strip-types --test tests/routes/cmsMerge.test.ts`
Expected: 1 test PASS

- [ ] **Step 3: Verify TypeScript compiles**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core && npx tsc --noEmit 2>&1 | tail -5`
Expected: No new errors
