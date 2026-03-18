import { before, after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

let sharp: any;
try {
  sharp = require('sharp');
} catch {
  sharp = null;
}

const skip = !sharp;

// Import kernel modules from compiled output
const proofMod = await import('../../../dist-app/src/cms/kernel/proofRender.js');
const iccMod = await import('../../../dist-app/src/cms/kernel/iccProfileResolver.js');

const { renderProofImage } = proofMod;
const { resolveOutputIccProfileRef } = iccMod;

// ── Test helpers ──────────────────────────────────────────────────────────

let tmpDir: string;

before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-kernel-test-'));
});

after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function makeTestTiff(w = 4, h = 4): Promise<Buffer> {
  return sharp!({
    create: { width: w, height: h, channels: 3, background: { r: 128, g: 64, b: 192 } },
  })
    .tiff()
    .toBuffer();
}

async function makeTestPng(w = 4, h = 4): Promise<Buffer> {
  return sharp!({
    create: { width: w, height: h, channels: 3, background: { r: 200, g: 100, b: 50 } },
  })
    .png()
    .toBuffer();
}

function makeGraphJson(ops: any[] = []): string {
  return JSON.stringify({
    schema: 'cms.edit_graph.v1',
    seed: 0,
    ops,
  });
}

function makeReq(overrides: any = {}) {
  return {
    session: { id: 'ses_test', color_spec_id: null, input_object_key: 'test/input.tif', ...overrides.session },
    recipeRow: { id: 'rcp_test', recipe_hash: 'testhash', ...overrides.recipeRow },
    graphJson: overrides.graphJson ?? makeGraphJson(),
    outputProfileRef: overrides.outputProfileRef ?? 'srgb',
    outputDir: overrides.outputDir ?? tmpDir,
  };
}

// ── renderProofImage tests ────────────────────────────────────────────────

describe('renderProofImage', { skip }, () => {
  it('renders a minimal TIFF with no ops', async () => {
    const input = await makeTestTiff();
    const result = await renderProofImage(input, makeReq());

    assert.ok(result.buffer instanceof Buffer, 'result.buffer should be a Buffer');
    assert.ok(result.buffer.length > 0, 'buffer should be non-empty');
    assert.ok(result.outputPath?.endsWith('.tif'));
    assert.ok(result.bytes > 0);
    assert.ok(result.width > 0);
    assert.ok(result.height > 0);
    assert.match(result.fingerprint, /^[a-f0-9]{64}$/);
    assert.ok(fs.existsSync(result.outputPath!));
  });

  it('renders PNG input', async () => {
    const input = await makeTestPng();
    const result = await renderProofImage(input, makeReq());

    assert.ok(result.bytes > 0);
    assert.equal(result.width, 4);
    assert.equal(result.height, 4);
  });

  it('applies exposure op', async () => {
    const input = await makeTestTiff(8, 8);
    const graphJson = makeGraphJson([
      { op: 'exposure', params: { ev: 0.5 } },
    ]);
    const result = await renderProofImage(input, makeReq({ graphJson }));

    assert.ok(result.bytes > 0);
    assert.equal(result.width, 8);
    assert.equal(result.height, 8);
  });

  it('applies contrast op', async () => {
    const input = await makeTestTiff(8, 8);
    const graphJson = makeGraphJson([
      { op: 'contrast', params: { amount: 20 } },
    ]);
    const result = await renderProofImage(input, makeReq({ graphJson }));
    assert.ok(result.bytes > 0);
  });

  it('applies levels op', async () => {
    const input = await makeTestTiff(8, 8);
    const graphJson = makeGraphJson([
      { op: 'levels', params: { black_in: 0.1, white_in: 0.9, gamma: 1.2 } },
    ]);
    const result = await renderProofImage(input, makeReq({ graphJson }));
    assert.ok(result.bytes > 0);
  });

  it('applies sharpen op', async () => {
    const input = await makeTestTiff(16, 16);
    const graphJson = makeGraphJson([
      { op: 'sharpen', params: { amount: 50, radius: 1.0 } },
    ]);
    const result = await renderProofImage(input, makeReq({ graphJson }));
    assert.ok(result.bytes > 0);
  });

  it('applies crop op', async () => {
    const input = await makeTestTiff(16, 16);
    const graphJson = makeGraphJson([
      { op: 'crop', params: { rect: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } } },
    ]);
    const result = await renderProofImage(input, makeReq({ graphJson }));
    assert.equal(result.width, 8);
    assert.equal(result.height, 8);
  });

  it('applies rotate op', async () => {
    const input = await makeTestTiff(16, 8);
    const graphJson = makeGraphJson([
      { op: 'rotate', params: { degrees: 90 } },
    ]);
    const result = await renderProofImage(input, makeReq({ graphJson }));
    // After 90° rotation: 16x8 → 8x16
    assert.equal(result.width, 8);
    assert.equal(result.height, 16);
  });

  it('applies multiple ops in order', async () => {
    const input = await makeTestTiff(16, 16);
    const graphJson = makeGraphJson([
      { op: 'exposure', params: { ev: 0.3 } },
      { op: 'contrast', params: { amount: 15 } },
      { op: 'sharpen', params: { amount: 30, radius: 0.8 } },
    ]);
    const result = await renderProofImage(input, makeReq({ graphJson }));
    assert.ok(result.bytes > 0);
    assert.equal(result.width, 16);
    assert.equal(result.height, 16);
  });

  it('skips passthrough ops (saturation, hsl, reproduction, etc.)', async () => {
    const input = await makeTestTiff();
    const graphJson = makeGraphJson([
      { op: 'saturation', params: { amount: 50 } },
      { op: 'hsl', params: {} },
      { op: 'clarity', params: { amount: 30 } },
      { op: 'noise_reduction', params: { luma: 10 } },
      { op: 'reproduction', params: { response: 'reproduction' } },
    ]);
    const result = await renderProofImage(input, makeReq({ graphJson }));
    assert.ok(result.bytes > 0);
  });

  it('rejects unsupported ops', async () => {
    const input = await makeTestTiff();
    const graphJson = makeGraphJson([
      { op: 'magic_filter_2099', params: {} },
    ]);
    await assert.rejects(
      () => renderProofImage(input, makeReq({ graphJson })),
      (err: any) => err.code === 'proofRender.unsupported_ops',
    );
  });

  it('rejects empty input buffer', async () => {
    await assert.rejects(
      () => renderProofImage(Buffer.alloc(0), makeReq()),
      (err: any) => err.code === 'proofRender.input_empty',
    );
  });

  it('rejects invalid graph JSON', async () => {
    const input = await makeTestTiff();
    await assert.rejects(
      () => renderProofImage(input, makeReq({ graphJson: 'not{json' })),
      (err: any) => err.code === 'proofRender.graph_json_invalid',
    );
  });

  it('produces deterministic output for same input', async () => {
    const input = await makeTestTiff(4, 4);
    const graphJson = makeGraphJson([
      { op: 'exposure', params: { ev: 0.2 } },
    ]);
    const req = makeReq({ graphJson });

    const r1 = await renderProofImage(input, req);
    // Clean up first output so second write succeeds
    fs.unlinkSync(r1.outputPath!);
    const r2 = await renderProofImage(input, req);

    assert.equal(r1.fingerprint, r2.fingerprint, 'same input should produce same fingerprint');
  });

  it('output TIFF has ICC profile embedded', async () => {
    const input = await makeTestTiff(4, 4);
    const result = await renderProofImage(input, makeReq({ outputProfileRef: 'srgb' }));

    // Verify the output has an ICC profile
    const meta = await sharp!(result.outputPath!).metadata();
    assert.ok(meta.icc, 'output TIFF should have ICC profile embedded');
    assert.ok(meta.icc.length > 0, 'ICC profile should be non-empty');
  });

  it('output is 16-bit TIFF', async () => {
    const input = await makeTestTiff(4, 4);
    const result = await renderProofImage(input, makeReq());

    const meta = await sharp!(result.outputPath!).metadata();
    assert.equal(meta.format, 'tiff');
    // Sharp reports depth as 'ushort' for 16-bit
    assert.equal(meta.depth, 'ushort');
  });

  it('fingerprint matches sha256 of output file', async () => {
    const input = await makeTestTiff(4, 4);
    const result = await renderProofImage(input, makeReq());

    const fileContents = fs.readFileSync(result.outputPath!);
    const computed = crypto.createHash('sha256').update(fileContents).digest('hex');
    assert.equal(result.fingerprint, computed);
  });

  it('bytes matches file size', async () => {
    const input = await makeTestTiff(4, 4);
    const result = await renderProofImage(input, makeReq());

    const stat = fs.statSync(result.outputPath!);
    assert.equal(result.bytes, stat.size);
  });

  it('creates outputDir if missing', async () => {
    const input = await makeTestTiff(2, 2);
    const nestedDir = path.join(tmpDir, `nested-${Date.now()}`);
    const result = await renderProofImage(input, makeReq({ outputDir: nestedDir }));
    assert.ok(fs.existsSync(result.outputPath!));
  });
});

// ── iccProfileResolver tests ─────────────────────────────────────────────

describe('resolveOutputIccProfileRef', () => {
  it('accepts built-in srgb', () => {
    assert.equal(resolveOutputIccProfileRef('srgb'), 'srgb');
  });

  it('accepts built-in p3', () => {
    assert.equal(resolveOutputIccProfileRef('p3'), 'p3');
  });

  it('accepts built-in cmyk', () => {
    assert.equal(resolveOutputIccProfileRef('cmyk'), 'cmyk');
  });

  it('rejects empty ref', () => {
    assert.throws(
      () => resolveOutputIccProfileRef(''),
      (err: any) => err.code === 'icc.ref.empty',
    );
  });

  it('rejects non-existent absolute path', () => {
    assert.throws(
      () => resolveOutputIccProfileRef('/nonexistent/profile.icc'),
      (err: any) => err.code === 'icc.not_found',
    );
  });

  it('rejects non-existent relative ref', () => {
    assert.throws(
      () => resolveOutputIccProfileRef('totally_fake_profile'),
      (err: any) => err.code === 'icc.not_found',
    );
  });

  it('accepts absolute path that exists', () => {
    // Create a temp .icc file
    const tmpIcc = path.join(tmpDir, 'test.icc');
    fs.writeFileSync(tmpIcc, Buffer.from('fake icc data'));
    assert.equal(resolveOutputIccProfileRef(tmpIcc), tmpIcc);
  });

  it('resolves from PROFILES_DIR with .icc extension', () => {
    const profilesDir = path.join(tmpDir, 'profiles');
    fs.mkdirSync(profilesDir, { recursive: true });
    fs.writeFileSync(path.join(profilesDir, 'AdobeRGB1998.icc'), Buffer.from('fake'));

    const origEnv = process.env.PROFILES_DIR;
    process.env.PROFILES_DIR = profilesDir;
    try {
      const result = resolveOutputIccProfileRef('AdobeRGB1998');
      assert.equal(result, path.join(profilesDir, 'AdobeRGB1998.icc'));
    } finally {
      if (origEnv === undefined) delete process.env.PROFILES_DIR;
      else process.env.PROFILES_DIR = origEnv;
    }
  });
});
