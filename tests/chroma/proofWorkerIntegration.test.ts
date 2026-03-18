import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import { runCmsWorker, type CmsWorkerContext } from '../../dist-app/modules/chroma_master_studio/worker/worker.js';
import { buildRenderFingerprint } from '../../dist-app/modules/chroma_master_studio/worker/fingerprint.js';

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function repeatHex(ch: string): string {
  return ch.repeat(64);
}

let db: Database;

before(() => {
  db = migrate();
});

after(() => {
  db.close();
});

function nowIso(): string {
  return new Date().toISOString();
}

/** Build a fake TIFF buffer that Sharp can decode (1x1 pixel via sharp) */
async function make1x1Tiff(): Promise<Buffer> {
  const imported = await import('sharp');
  const sharp = (imported as any).default ?? imported;
  return sharp({
    create: { width: 2, height: 2, channels: 3, background: { r: 128, g: 64, b: 200 } },
  })
    .tiff({ compression: 'lzw' })
    .toBuffer();
}

/** Seed profiles + CPC + session + graph + recipe (committed) + proof render row */
function seedProofRenderChain(opts: {
  tiffObjectKey: string;
  inputSha256: string;
}) {
  const now = nowIso();
  const profileSha = repeatHex('a');
  const cpcId = 'cpc_proof_int';
  const sessionId = `cms_int_${crypto.randomUUID().slice(0, 8)}`;

  db.pragma('foreign_keys = OFF');

  // Profile
  db.prepare(`
    INSERT OR IGNORE INTO profiles (sha256, label, kind, bytes, object_key, approval_state,
      uploaded_by, uploaded_at, approved_by, approved_at)
    VALUES (?, 'Test AdobeRGB', 'icc_rgb', 1234, ?, 'approved', 'tester', ?, 'tester', ?)
  `).run(profileSha, `profiles/${profileSha}.icc`, now, now);

  // CPC
  db.prepare(`
    INSERT OR IGNORE INTO cpc (id, label, working_space, output_profile_sha256, approval_state,
      created_by, created_at, approved_by, approved_at)
    VALUES (?, 'Proof CPC', 'AdobeRGB1998', ?, 'approved', 'tester', ?, 'tester', ?)
  `).run(cpcId, profileSha, now, now);

  // CPC snapshot
  const cpcSnapshot = {
    cpc_id: cpcId,
    working_space: 'AdobeRGB1998',
    output_profile_sha256: profileSha,
  };
  const cpcSnapshotJson = JSON.stringify(cpcSnapshot);
  const cpcSnapshotSha = sha256Hex(cpcSnapshotJson);

  // Session
  db.prepare(`
    INSERT INTO cms_sessions (id, asset_id, input_object_key, input_sha256, input_mime,
      policy_id, cpc_id, cpc_snapshot_json, cpc_snapshot_sha256, status, created_by, created_at, updated_at)
    VALUES (?, 'asset_proof_int', ?, ?, 'image/tiff',
      ?, ?, ?, ?, 'draft', 'tester', ?, ?)
  `).run(sessionId, opts.tiffObjectKey, opts.inputSha256, cpcId, cpcId, cpcSnapshotJson, cpcSnapshotSha, now, now);

  // Edit graph
  const graphOps = { schema: 'cms.edit_graph.v1', seed: 42, ops: [{ op: 'exposure', params: { ev: 0.1 } }] };
  const graphJson = JSON.stringify(graphOps);
  const graphSha = sha256Hex(graphJson);
  const graphId = `cmg_${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(`
    INSERT INTO cms_edit_graphs (id, session_id, version, graph_sha256, graph_json, created_by, created_at)
    VALUES (?, ?, 1, ?, ?, 'tester', ?)
  `).run(graphId, sessionId, graphSha, graphJson, now);

  // Edit recipe (committed)
  const recipeEnvelope = {
    schema: 'cms.edit_recipe.v1',
    session_id: sessionId,
    graph_id: graphId,
    graph_sha256: graphSha,
    graph_version: 1,
    cpc_id: cpcId,
  };
  const recipeJson = JSON.stringify(recipeEnvelope);
  const recipeHash = sha256Hex(recipeJson);
  const recipeId = `rcp_${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(`
    INSERT INTO cms_edit_recipes (id, session_id, graph_id, graph_sha256, recipe_json, recipe_hash,
      status, created_by, created_at, committed_at, committed_by)
    VALUES (?, ?, ?, ?, ?, ?, 'committed', 'tester', ?, ?, 'tester')
  `).run(recipeId, sessionId, graphId, graphSha, recipeJson, recipeHash, now, now);

  // Fingerprint
  const fp = buildRenderFingerprint({
    input_sha256: opts.inputSha256,
    graph_sha256: graphSha,
    cpc_snapshot_sha256: cpcSnapshotSha,
    kind: 'proof',
    preview_size: null,
    export_spec_sha256: null,
    engine_build_id: 'dev',
    worker_version: 'v1',
  });

  // Render row (queued, kind=proof)
  const renderId = `cmr_${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(`
    INSERT INTO cms_renders (id, session_id, kind, status, graph_sha256,
      render_fingerprint_sha256, engine_build_id, worker_version, recipe_id, created_at)
    VALUES (?, ?, 'proof', 'queued', ?, ?, 'dev', 'v1', ?, ?)
  `).run(renderId, sessionId, graphSha, fp, recipeId, now);

  return { sessionId, graphSha, recipeId, renderId, cpcSnapshotSha, profileSha, fp };
}

function buildCtx(objectMap: Record<string, Buffer>): CmsWorkerContext {
  const uploaded: Record<string, Buffer> = {};
  const events: Array<{ channel: string; payload: Record<string, unknown> }> = [];

  return {
    db,
    objectStorage: {
      getObjectBytes: async (key: string) => {
        const buf = objectMap[key];
        if (!buf) throw new Error(`object not found: ${key}`);
        return buf;
      },
      putObjectStream: async (key: string, chunks: AsyncIterable<Uint8Array>) => {
        const parts: Buffer[] = [];
        for await (const chunk of chunks) parts.push(Buffer.from(chunk));
        uploaded[key] = Buffer.concat(parts);
      },
    },
    pubsub: {
      publish: async (channel: string, payload: Record<string, unknown>) => {
        events.push({ channel, payload });
      },
    },
    logger: {
      info: () => {},
      warn: () => {},
      error: () => {},
    },
    // Expose test helpers
    _uploaded: uploaded,
    _events: events,
  } as any;
}

beforeEach(() => {
  db.pragma('foreign_keys = OFF');
  db.prepare('DELETE FROM cms_renders').run();
  db.prepare('DELETE FROM cms_edit_recipes').run();
  db.prepare('DELETE FROM cms_edit_graphs').run();
  db.prepare('DELETE FROM cms_sessions').run();
  db.prepare('DELETE FROM cpc').run();
  db.prepare('DELETE FROM profiles').run();
  try { db.prepare('DELETE FROM efos_color_pipeline_configs').run(); } catch {}
});

describe('Proof worker integration', () => {
  it('processes a queued proof render to succeeded', async () => {
    const tiffBuf = await make1x1Tiff();
    const tiffSha = sha256Hex(tiffBuf);
    const objectKey = 'masters/input/proof_int_test.tiff';

    const seed = seedProofRenderChain({ tiffObjectKey: objectKey, inputSha256: tiffSha });
    const ctx = buildCtx({
      [objectKey]: tiffBuf,
      // The ICC profile load will fail because our profile row points to profiles/<sha>.icc
      // which won't exist in the mock store — but we can add it:
      [`profiles/${seed.profileSha}.icc`]: Buffer.from('FAKE_ICC_PROFILE_FOR_TEST'),
    });

    await runCmsWorker(ctx, { once: true });

    // Verify render row is succeeded
    const render = db.prepare('SELECT * FROM cms_renders WHERE id=?').get(seed.renderId) as any;
    if (render.status === 'failed') {
      console.log('RENDER FAILED:', render.error_code, render.error_message);
    }
    assert.equal(render.status, 'succeeded');
    assert.ok(render.out_object_key);
    assert.ok(render.out_sha256);
    assert.ok(render.out_bytes > 0);
    assert.ok(render.out_width > 0);
    assert.ok(render.out_height > 0);
    assert.equal(render.out_dpi_x, 300);
    assert.equal(render.out_dpi_y, 300);
    assert.ok(render.finished_at);

    // Verify output was uploaded
    const uploaded = (ctx as any)._uploaded;
    const outKey = render.out_object_key as string;
    assert.ok(uploaded[outKey], 'proof TIFF should be uploaded');
    assert.ok(uploaded[outKey].length > 0, 'uploaded file should not be empty');

    // Verify events emitted
    const events = (ctx as any)._events;
    const successEvent = events.find((e: any) => e.payload.type === 'cms.render.succeeded');
    assert.ok(successEvent, 'should emit cms.render.succeeded');
    assert.equal(successEvent.payload.kind, 'proof');
    assert.equal(successEvent.payload.render_id, seed.renderId);
    assert.equal(successEvent.payload.render_profile, 'proof_v1');
  });

  it('proof render output key follows convention cms/<session>/proof/<fp>.tiff', async () => {
    const tiffBuf = await make1x1Tiff();
    const tiffSha = sha256Hex(tiffBuf);
    const objectKey = 'masters/input/proof_path_test.tiff';

    const seed = seedProofRenderChain({ tiffObjectKey: objectKey, inputSha256: tiffSha });
    const ctx = buildCtx({
      [objectKey]: tiffBuf,
      [`profiles/${seed.profileSha}.icc`]: Buffer.from('FAKE_ICC'),
    });

    await runCmsWorker(ctx, { once: true });

    const render = db.prepare('SELECT * FROM cms_renders WHERE id=?').get(seed.renderId) as any;
    assert.equal(render.status, 'succeeded');
    const expectedPrefix = `cms/${seed.sessionId}/proof/`;
    assert.ok(render.out_object_key.startsWith(expectedPrefix), `key should start with ${expectedPrefix}`);
    assert.ok(render.out_object_key.endsWith('.tiff'), 'key should end with .tiff');
  });

  it('proof render populates ICC profile sha on render row', async () => {
    const tiffBuf = await make1x1Tiff();
    const tiffSha = sha256Hex(tiffBuf);
    const objectKey = 'masters/input/proof_icc_test.tiff';

    const seed = seedProofRenderChain({ tiffObjectKey: objectKey, inputSha256: tiffSha });
    const ctx = buildCtx({
      [objectKey]: tiffBuf,
      [`profiles/${seed.profileSha}.icc`]: Buffer.from('FAKE_ICC'),
    });

    await runCmsWorker(ctx, { once: true });

    const render = db.prepare('SELECT * FROM cms_renders WHERE id=?').get(seed.renderId) as any;
    assert.equal(render.status, 'succeeded');
    assert.equal(render.out_icc_profile_sha256, seed.profileSha);
  });

  it('proof render fingerprint is immutable (recomputed matches stored)', async () => {
    const tiffBuf = await make1x1Tiff();
    const tiffSha = sha256Hex(tiffBuf);
    const objectKey = 'masters/input/proof_fp_test.tiff';

    const seed = seedProofRenderChain({ tiffObjectKey: objectKey, inputSha256: tiffSha });

    // Tamper the fingerprint — should fail
    db.prepare('UPDATE cms_renders SET render_fingerprint_sha256=? WHERE id=?')
      .run(repeatHex('b'), seed.renderId);

    const ctx = buildCtx({
      [objectKey]: tiffBuf,
      [`profiles/${seed.profileSha}.icc`]: Buffer.from('FAKE_ICC'),
    });

    await runCmsWorker(ctx, { once: true });

    const render = db.prepare('SELECT * FROM cms_renders WHERE id=?').get(seed.renderId) as any;
    assert.equal(render.status, 'failed');
    assert.equal(render.error_code, 'cms.render.fingerprint.mismatch');
  });

  it('proof render fails gracefully on missing input object', async () => {
    const tiffSha = repeatHex('c');
    const objectKey = 'masters/input/nonexistent.tiff';

    const seed = seedProofRenderChain({ tiffObjectKey: objectKey, inputSha256: tiffSha });
    const ctx = buildCtx({
      // Deliberately don't include the input object
      [`profiles/${seed.profileSha}.icc`]: Buffer.from('FAKE_ICC'),
    });

    await runCmsWorker(ctx, { once: true });

    const render = db.prepare('SELECT * FROM cms_renders WHERE id=?').get(seed.renderId) as any;
    assert.equal(render.status, 'failed');
    assert.ok(render.error_message);
  });

  it('proof render fails on unapproved ICC profile', async () => {
    const tiffBuf = await make1x1Tiff();
    const tiffSha = sha256Hex(tiffBuf);
    const objectKey = 'masters/input/proof_unapp_test.tiff';

    const seed = seedProofRenderChain({ tiffObjectKey: objectKey, inputSha256: tiffSha });

    // Change profile to pending
    db.prepare('UPDATE profiles SET approval_state=? WHERE sha256=?')
      .run('pending', seed.profileSha);

    const ctx = buildCtx({
      [objectKey]: tiffBuf,
      [`profiles/${seed.profileSha}.icc`]: Buffer.from('FAKE_ICC'),
    });

    await runCmsWorker(ctx, { once: true });

    const render = db.prepare('SELECT * FROM cms_renders WHERE id=?').get(seed.renderId) as any;
    assert.equal(render.status, 'failed');
    assert.equal(render.error_code, 'cms.icc.not_approved');
  });

  it('proof render is deterministic (same inputs → same output sha)', async () => {
    const tiffBuf = await make1x1Tiff();
    const tiffSha = sha256Hex(tiffBuf);

    // Run 1
    const objectKey1 = 'masters/input/det_test_1.tiff';
    const seed1 = seedProofRenderChain({ tiffObjectKey: objectKey1, inputSha256: tiffSha });
    const ctx1 = buildCtx({
      [objectKey1]: tiffBuf,
      [`profiles/${seed1.profileSha}.icc`]: Buffer.from('FAKE_ICC'),
    });
    await runCmsWorker(ctx1, { once: true });
    const r1 = db.prepare('SELECT * FROM cms_renders WHERE id=?').get(seed1.renderId) as any;

    // Clean and run 2 with identical inputs
    db.prepare('DELETE FROM cms_renders').run();
    db.prepare('DELETE FROM cms_edit_recipes').run();
    db.prepare('DELETE FROM cms_edit_graphs').run();
    db.prepare('DELETE FROM cms_sessions').run();

    const objectKey2 = 'masters/input/det_test_1.tiff'; // same key
    const seed2 = seedProofRenderChain({ tiffObjectKey: objectKey2, inputSha256: tiffSha });
    const ctx2 = buildCtx({
      [objectKey2]: tiffBuf,
      [`profiles/${seed2.profileSha}.icc`]: Buffer.from('FAKE_ICC'),
    });
    await runCmsWorker(ctx2, { once: true });
    const r2 = db.prepare('SELECT * FROM cms_renders WHERE id=?').get(seed2.renderId) as any;

    assert.equal(r1.status, 'succeeded');
    assert.equal(r2.status, 'succeeded');
    assert.equal(r1.out_sha256, r2.out_sha256, 'deterministic: same input should produce same output SHA');
  });

  it('proof render emits events to both admin:cms and session-specific channels', async () => {
    const tiffBuf = await make1x1Tiff();
    const tiffSha = sha256Hex(tiffBuf);
    const objectKey = 'masters/input/proof_events_test.tiff';

    const seed = seedProofRenderChain({ tiffObjectKey: objectKey, inputSha256: tiffSha });
    const ctx = buildCtx({
      [objectKey]: tiffBuf,
      [`profiles/${seed.profileSha}.icc`]: Buffer.from('FAKE_ICC'),
    });

    await runCmsWorker(ctx, { once: true });

    const events = (ctx as any)._events as Array<{ channel: string; payload: any }>;
    const adminEvents = events.filter((e) => e.channel === 'admin:cms');
    const sessionEvents = events.filter((e) => e.channel === `admin:cms:sessions:${seed.sessionId}`);

    assert.ok(adminEvents.length >= 1, 'should emit to admin:cms');
    assert.ok(sessionEvents.length >= 1, 'should emit to session channel');
  });

  it('no-op when no queued renders exist', async () => {
    const ctx = buildCtx({});
    // Should return without error when no renders queued
    await runCmsWorker(ctx, { once: true });
    // No assertions needed — just verifying it doesn't throw
  });
});
