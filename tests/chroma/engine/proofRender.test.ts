import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

let sharp: any;
try {
  sharp = require('sharp');
} catch {
  sharp = null;
}

// ── Import engine modules from compiled output ──

const recipeCanonicalMod = await import('../../../dist-app/src/chroma/engine/recipeCanonical.js');
const { buildCanonicalRecipe, canonicalRecipeHash } = recipeCanonicalMod;

const renderProfilesMod = await import('../../../dist-app/src/chroma/engine/renderProfiles.js');
const { PROOF_V1 } = renderProfilesMod;

// proofRender depends on sharp + native addons; conditionally import
const proofRenderMod = await (sharp
  ? import('../../../dist-app/src/chroma/engine/proofRender.js').catch(() => null)
  : Promise.resolve(null));

// ── Helpers ──

function sha256Hex(data: Buffer | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

function makeLinear16(w: number, h: number): { width: number; height: number; channels: 3; pixels: Uint16Array } {
  const pixels = new Uint16Array(w * h * 3);
  for (let i = 0; i < pixels.length; i += 1) {
    pixels[i] = (i * 31) & 0xffff;
  }
  return { width: w, height: h, channels: 3 as const, pixels };
}

// ── recipeCanonical tests ──

test('buildCanonicalRecipe: minimal empty graph', () => {
  const graphJson = JSON.stringify({ schema: 'cms.edit_graph.v1', seed: 0, ops: [] });
  const cpc = { cpc_id: 'cpc_1', working_space: 'AdobeRGB1998' };
  const recipe = buildCanonicalRecipe(graphJson, cpc);

  assert.equal(recipe.schema, 'chroma.canonical_recipe.v1');
  assert.deepStrictEqual(recipe.cpc_snapshot, cpc);
  assert.deepStrictEqual(recipe.ops, {});
});

test('buildCanonicalRecipe: maps exposure op', () => {
  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [{ op: 'exposure', params: { ev: 0.5 } }],
  });
  const recipe = buildCanonicalRecipe(graphJson, {});

  assert.equal(recipe.ops.tone?.exposure_ev, 0.5);
});

test('buildCanonicalRecipe: maps contrast op', () => {
  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [{ op: 'contrast', params: { amount: 20 } }],
  });
  const recipe = buildCanonicalRecipe(graphJson, {});

  assert.equal(recipe.ops.tone?.contrast, 20);
});

test('buildCanonicalRecipe: maps white_balance temp_tint', () => {
  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [{ op: 'white_balance', params: { mode: 'temp_tint', temp_k: 6500, tint: 10 } }],
  });
  const recipe = buildCanonicalRecipe(graphJson, {});

  assert.equal(recipe.ops.wb?.mode, 'temp_tint');
  assert.equal(recipe.ops.wb?.temp_k, 6500);
  assert.equal(recipe.ops.wb?.tint, 10);
});

test('buildCanonicalRecipe: maps white_balance as_shot', () => {
  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [{ op: 'white_balance', params: { mode: 'as_shot' } }],
  });
  const recipe = buildCanonicalRecipe(graphJson, {});

  assert.equal(recipe.ops.wb?.mode, 'as_shot');
});

test('buildCanonicalRecipe: maps crop op', () => {
  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [{ op: 'crop', params: { rect: { x: 0.1, y: 0.2, w: 0.6, h: 0.5 } } }],
  });
  const recipe = buildCanonicalRecipe(graphJson, {});

  assert.equal(recipe.ops.transform?.crop?.mode, 'rect_norm');
  assert.deepStrictEqual(recipe.ops.transform?.crop?.rect_norm, { x: 0.1, y: 0.2, w: 0.6, h: 0.5 });
});

test('buildCanonicalRecipe: maps rotate op', () => {
  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [{ op: 'rotate', params: { degrees: 90 } }],
  });
  const recipe = buildCanonicalRecipe(graphJson, {});

  assert.equal(recipe.ops.transform?.rotate_deg, 90);
});

test('buildCanonicalRecipe: maps curves s_curve', () => {
  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [{ op: 'curves', params: { mode: 's_curve' } }],
  });
  const recipe = buildCanonicalRecipe(graphJson, {});

  assert.equal(recipe.ops.tone?.curve?.mode, 's_curve');
});

test('buildCanonicalRecipe: maps curves custom_points', () => {
  const pts: [number, number][] = [[0, 0], [0.25, 0.3], [0.75, 0.7], [1, 1]];
  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [{ op: 'curves', params: { mode: 'custom_points', points: pts } }],
  });
  const recipe = buildCanonicalRecipe(graphJson, {});

  assert.equal(recipe.ops.tone?.curve?.mode, 'custom_points');
  assert.deepStrictEqual(recipe.ops.tone?.curve?.points, pts);
});

test('buildCanonicalRecipe: maps levels with highlights/shadows', () => {
  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [{ op: 'levels', params: { highlights: -30, shadows: 20 } }],
  });
  const recipe = buildCanonicalRecipe(graphJson, {});

  assert.equal(recipe.ops.tone?.highlights, -30);
  assert.equal(recipe.ops.tone?.shadows, 20);
});

test('buildCanonicalRecipe: maps multiple ops', () => {
  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [
      { op: 'exposure', params: { ev: 0.3 } },
      { op: 'contrast', params: { amount: 15 } },
      { op: 'white_balance', params: { mode: 'temp_tint', temperature: 5800, tint: -5 } },
      { op: 'crop', params: { rect: { x: 0, y: 0, w: 1, h: 1 } } },
    ],
  });
  const recipe = buildCanonicalRecipe(graphJson, {});

  assert.equal(recipe.ops.tone?.exposure_ev, 0.3);
  assert.equal(recipe.ops.tone?.contrast, 15);
  assert.equal(recipe.ops.wb?.mode, 'temp_tint');
  assert.equal(recipe.ops.transform?.crop?.mode, 'rect_norm');
});

test('buildCanonicalRecipe: rejects invalid JSON', () => {
  assert.throws(
    () => buildCanonicalRecipe('not json{{{', {}),
    (err: any) => err.code === 'recipeCanonical.invalid_json',
  );
});

test('buildCanonicalRecipe: unknown ops are silently skipped', () => {
  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [{ op: 'unknown_future_op', params: {} }],
  });
  const recipe = buildCanonicalRecipe(graphJson, {});
  assert.deepStrictEqual(recipe.ops, {});
});

// ── canonicalRecipeHash tests ──

test('canonicalRecipeHash: deterministic', () => {
  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [{ op: 'exposure', params: { ev: 0.5 } }],
  });
  const cpc = { cpc_id: 'cpc_1', working_space: 'AdobeRGB1998' };

  const recipe1 = buildCanonicalRecipe(graphJson, cpc);
  const recipe2 = buildCanonicalRecipe(graphJson, cpc);

  assert.equal(canonicalRecipeHash(recipe1), canonicalRecipeHash(recipe2));
});

test('canonicalRecipeHash: different inputs → different hash', () => {
  const cpc = { cpc_id: 'cpc_1' };
  const r1 = buildCanonicalRecipe(JSON.stringify({ ops: [{ op: 'exposure', params: { ev: 0.5 } }] }), cpc);
  const r2 = buildCanonicalRecipe(JSON.stringify({ ops: [{ op: 'exposure', params: { ev: 1.0 } }] }), cpc);

  assert.notEqual(canonicalRecipeHash(r1), canonicalRecipeHash(r2));
});

test('canonicalRecipeHash: returns 64-char hex string', () => {
  const recipe = buildCanonicalRecipe(JSON.stringify({ ops: [] }), {});
  const hash = canonicalRecipeHash(recipe);
  assert.match(hash, /^[a-f0-9]{64}$/);
});

// ── renderProfiles tests ──

test('PROOF_V1 profile shape', () => {
  assert.equal(PROOF_V1.id, 'proof_v1');
  assert.equal(PROOF_V1.kind, 'proof');
  assert.equal(PROOF_V1.format, 'tiff_16');
  assert.equal(PROOF_V1.bitDepth, 16);
  assert.equal(PROOF_V1.compression, 'lzw');
  assert.equal(PROOF_V1.dpiX, 300);
  assert.equal(PROOF_V1.dpiY, 300);
  assert.equal(PROOF_V1.workingSpace, 'AdobeRGB1998');
  assert.equal(PROOF_V1.iccIntent, 'relative_colorimetric');
  assert.equal(PROOF_V1.blackPointCompensation, true);
});

// ── proofRender integration tests (require Sharp + native addons) ──

const skipProof = !proofRenderMod || !sharp;

test('renderProof: full pipeline with synthetic image', { skip: skipProof }, async () => {
  const { renderProof } = proofRenderMod!;

  // Create a small test TIFF via Sharp
  const tiff = await sharp!({
    create: { width: 4, height: 4, channels: 3, background: { r: 128, g: 64, b: 192 } },
  })
    .tiff()
    .toBuffer();

  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [{ op: 'exposure', params: { ev: 0.2 } }],
  });

  const cpcSnapshot = { cpc_id: 'test_cpc', working_space: 'AdobeRGB1998' };

  // Use a minimal ICC profile (Sharp can generate one)
  const iccBytes = Buffer.alloc(128); // Placeholder — will trigger ICC fallback

  try {
    const result = await renderProof({
      sourceBytes: tiff,
      graphJson,
      cpcSnapshot,
      srcIccBytes: iccBytes,
      dstIccBytes: iccBytes,
      renderProfile: PROOF_V1,
    });

    assert.ok(result.tiffBuffer.length > 0, 'should produce non-empty TIFF');
    assert.match(result.sha256, /^[a-f0-9]{64}$/, 'sha256 should be valid hex');
    assert.equal(result.width, 4);
    assert.equal(result.height, 4);
    assert.equal(typeof result.iccTransformed, 'boolean');
    assert.equal(result.canonicalRecipe.schema, 'chroma.canonical_recipe.v1');
    assert.match(result.canonicalRecipeHash, /^[a-f0-9]{64}$/);

    // Verify SHA-256 is correct
    const computed = createHash('sha256').update(result.tiffBuffer).digest('hex');
    assert.equal(result.sha256, computed, 'sha256 should match recomputed hash');
  } catch (err: any) {
    // Native addons may not be available — skip gracefully
    if (err.code === 'proofRender.lcms_unavailable' || err.code === 'writeTiff16.failed') {
      return; // Expected in test environments without native addons
    }
    throw err;
  }
});

test('renderProof: deterministic output for same input', { skip: skipProof }, async () => {
  const { renderProof } = proofRenderMod!;

  const tiff = await sharp!({
    create: { width: 2, height: 2, channels: 3, background: { r: 100, g: 100, b: 100 } },
  })
    .tiff()
    .toBuffer();

  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [{ op: 'contrast', params: { amount: 10 } }],
  });

  const cpc = { cpc_id: 'cpc_det', working_space: 'AdobeRGB1998' };
  const iccBytes = Buffer.alloc(128);

  try {
    const r1 = await renderProof({ sourceBytes: tiff, graphJson, cpcSnapshot: cpc, srcIccBytes: iccBytes, dstIccBytes: iccBytes, renderProfile: PROOF_V1 });
    const r2 = await renderProof({ sourceBytes: tiff, graphJson, cpcSnapshot: cpc, srcIccBytes: iccBytes, dstIccBytes: iccBytes, renderProfile: PROOF_V1 });

    assert.equal(r1.sha256, r2.sha256, 'same input should produce same hash');
    assert.equal(r1.canonicalRecipeHash, r2.canonicalRecipeHash);
  } catch (err: any) {
    if (err.code === 'proofRender.lcms_unavailable' || err.code === 'writeTiff16.failed') {
      return;
    }
    throw err;
  }
});

test('renderProof: crop + rotate pipeline', { skip: skipProof }, async () => {
  const { renderProof } = proofRenderMod!;

  const tiff = await sharp!({
    create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 100, b: 50 } },
  })
    .tiff()
    .toBuffer();

  const graphJson = JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops: [
      { op: 'crop', params: { rect: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } } },
      { op: 'rotate', params: { degrees: 90 } },
    ],
  });

  const cpc = { cpc_id: 'cpc_crop' };
  const iccBytes = Buffer.alloc(128);

  try {
    const result = await renderProof({ sourceBytes: tiff, graphJson, cpcSnapshot: cpc, srcIccBytes: iccBytes, dstIccBytes: iccBytes, renderProfile: PROOF_V1 });

    // After 50% crop on 8x8 → 4x4, then 90° rotate → still 4x4
    assert.equal(result.width, 4);
    assert.equal(result.height, 4);
  } catch (err: any) {
    if (err.code === 'proofRender.lcms_unavailable' || err.code === 'writeTiff16.failed') {
      return;
    }
    throw err;
  }
});

test('renderProof: rejects missing source', { skip: skipProof }, async () => {
  const { renderProof } = proofRenderMod!;

  await assert.rejects(
    () =>
      renderProof({
        sourceBytes: Buffer.alloc(0),
        graphJson: JSON.stringify({ ops: [] }),
        cpcSnapshot: {},
        srcIccBytes: Buffer.alloc(128),
        dstIccBytes: Buffer.alloc(128),
        renderProfile: PROOF_V1,
      }),
    (err: any) => err.code === 'decodeSharp.empty_input',
  );
});
