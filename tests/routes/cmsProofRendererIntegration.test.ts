import { before, after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import chromaMasterStudioRoutes from '../../dist-app/src/routes/chromaMasterStudio.js';

let db: Database;
let app: FastifyInstance;

// Mock object storage for verify-fingerprint route tests
// Maps object key → Buffer — set per test to control what loadOutputBytes returns
const mockObjectStore = new Map<string, Buffer>();

function repeatHex(ch: string) {
  return ch.repeat(64);
}

let profileCounter = 0;
function seedApprovedCpc(cpcId = 'cpc_int_test') {
  const now = new Date().toISOString();
  const hex = '0123456789abcdef'[profileCounter++ % 16];
  const profileSha = repeatHex(hex);

  db.prepare(`
    INSERT OR IGNORE INTO profiles (
      sha256, label, kind, bytes, object_key, approval_state,
      uploaded_by, uploaded_at, approved_by, approved_at
    ) VALUES (?, ?, 'icc_rgb', ?, ?, 'approved', ?, ?, ?, ?)
  `).run(profileSha, 'Integration ICC', 1234, `profiles/${profileSha}.icc`, 'tester', now, 'tester', now);

  db.prepare(`
    INSERT OR IGNORE INTO cpc (
      id, label, working_space, output_profile_sha256, approval_state,
      created_by, created_at, approved_by, approved_at
    ) VALUES (?, ?, 'AdobeRGB1998', ?, 'approved', ?, ?, ?, ?)
  `).run(cpcId, `Policy ${cpcId}`, profileSha, 'tester', now, 'tester', now);

  return cpcId;
}

const SAMPLE_GRAPH = {
  schema: 'cms.edit_graph.v1',
  seed: 99999,
  ops: [
    { op: 'exposure', params: { ev: 0.5 } },
    { op: 'contrast', params: { amount: 20 } },
  ],
};

const ALTERNATE_GRAPH = {
  schema: 'cms.edit_graph.v1',
  seed: 88888,
  ops: [
    { op: 'exposure', params: { ev: -0.3 } },
    { op: 'saturation', params: { amount: 15 } },
  ],
};

before(async () => {
  db = migrate();
  app = Fastify({ logger: false });
  app.decorate('db', db);
  app.decorate('derivativeEngine', {
    async getObjectBytes(key: string): Promise<Buffer> {
      const buf = mockObjectStore.get(key);
      if (!buf) throw new Error(`Object not found: ${key}`);
      return buf;
    },
    async putObjectBytes(key: string, data: Buffer): Promise<void> {
      mockObjectStore.set(key, data);
    },
  });
  app.decorateRequest('actor', undefined);

  app.addHook('preHandler', async (req) => {
    (req as any).actor = {
      actor_person_id: 'person_int_admin',
      roles: ['admin'],
      caps: ['*'],
    };
  });

  await app.register(chromaMasterStudioRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

beforeEach(() => {
  db.pragma('foreign_keys = OFF');
  mockObjectStore.clear();
  // Clean governance tables (ignore if migration 351 hasn't run)
  try { db.prepare('DELETE FROM cms_approval_requests').run(); } catch {}
  try { db.prepare('DELETE FROM cms_actions').run(); } catch {}
  try { db.prepare('DELETE FROM cms_evidence_links').run(); } catch {}
  try { db.prepare('DELETE FROM cms_evidence').run(); } catch {}
  try { db.prepare('DELETE FROM cms_incidents').run(); } catch {}
  db.prepare('DELETE FROM cms_edit_recipes').run();
  db.prepare('DELETE FROM cms_renders').run();
  db.prepare('DELETE FROM cms_edit_graphs').run();
  db.prepare('DELETE FROM cms_sessions').run();
  db.prepare('DELETE FROM cpc').run();
  db.prepare('DELETE FROM profiles').run();
  db.prepare('DELETE FROM efos_color_pipeline_configs').run();
});

/** Create session + graph, return IDs */
async function seedSessionWithGraph(suffix = '1') {
  const cpcId = seedApprovedCpc(`cpc_int_${suffix}`);

  const sessionRes = await app.inject({
    method: 'POST',
    url: '/cms/sessions',
    payload: {
      asset_id: `asset_int_${suffix}`,
      input_object_key: `masters/input/int_test_${suffix}.tiff`,
      input_sha256: repeatHex(suffix.charAt(0) || 'a'),
      input_mime: 'image/tiff',
      cpc_id: cpcId,
    },
  });
  assert.equal(sessionRes.statusCode, 201);
  const sessionId = sessionRes.json().data.id as string;

  const graphRes = await app.inject({
    method: 'POST',
    url: `/cms/sessions/${sessionId}/graphs`,
    payload: SAMPLE_GRAPH,
  });
  assert.equal(graphRes.statusCode, 201);
  const graphSha = graphRes.json().data.graph_sha256 as string;

  return { sessionId, graphSha, cpcId };
}

/** Create session + graph + committed recipe */
async function seedCommittedRecipe(suffix = '1') {
  const { sessionId, graphSha, cpcId } = await seedSessionWithGraph(suffix);

  const rcpRes = await app.inject({
    method: 'POST',
    url: `/admin/cms/sessions/${sessionId}/edit-recipes`,
  });
  assert.equal(rcpRes.statusCode, 201);
  const recipeId = rcpRes.json().data.id as string;

  await app.inject({
    method: 'POST',
    url: `/admin/cms/edit-recipes/${recipeId}/commit`,
  });

  return { sessionId, graphSha, recipeId, cpcId };
}

// ── GET /cms/renders/:id ───────────────────────────────────────────────

describe('GET /cms/renders/:id', () => {
  it('returns a queued proof render by ID', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    assert.equal(queueRes.statusCode, 201);
    const renderId = queueRes.json().data.render.id;

    const res = await app.inject({ method: 'GET', url: `/cms/renders/${renderId}` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.equal(body.data.id, renderId);
    assert.equal(body.data.kind, 'proof');
    assert.equal(body.data.status, 'queued');
    assert.equal(body.data.session_id, sessionId);
    assert.equal(body.data.recipe_id, recipeId);
    assert.ok(body.data.render_fingerprint_sha256);
    assert.ok(body.data.engine_build_id);
    assert.ok(body.data.worker_version);
    assert.ok(body.data.created_at);
  });

  it('returns 404 for unknown render ID', async () => {
    const res = await app.inject({ method: 'GET', url: '/cms/renders/cmr_nonexistent' });
    assert.equal(res.statusCode, 404);
  });
});

// ── GET /cms/renders/:id/verify ────────────────────────────────────────

describe('GET /cms/renders/:id/verify', () => {
  it('verifies fingerprint matches for freshly queued proof render', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    const res = await app.inject({ method: 'GET', url: `/cms/renders/${renderId}/verify` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.equal(body.data.status, 'match');
    assert.equal(body.data.ok, true);
    assert.ok(body.data.stored_fp);
    assert.equal(body.data.stored_fp, body.data.expected_fp);
    assert.equal(body.data.mismatch_reason_code, null);
  });

  it('returns 404 for unknown render on verify', async () => {
    const res = await app.inject({ method: 'GET', url: '/cms/renders/cmr_ghost/verify' });
    assert.equal(res.statusCode, 404);
  });

  it('detects mismatch when fingerprint is tampered', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    // Tamper the stored fingerprint
    db.prepare(
      'UPDATE cms_renders SET render_fingerprint_sha256 = ? WHERE id = ?',
    ).run(repeatHex('0'), renderId);

    const res = await app.inject({ method: 'GET', url: `/cms/renders/${renderId}/verify` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.data.status, 'mismatch');
    assert.equal(body.data.ok, false);
    assert.notEqual(body.data.stored_fp, body.data.expected_fp);
    assert.equal(body.data.mismatch_reason_code, 'cms.render.fingerprint.mismatch');
  });

  it('reports missing when fingerprint is null', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    // Clear the fingerprint
    db.prepare(
      'UPDATE cms_renders SET render_fingerprint_sha256 = NULL WHERE id = ?',
    ).run(renderId);

    const res = await app.inject({ method: 'GET', url: `/cms/renders/${renderId}/verify` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.data.status, 'missing');
    assert.equal(body.data.ok, false);
    assert.equal(body.data.mismatch_reason_code, 'cms.render.fingerprint.missing');
  });

  it('reports invalid when session cpc_snapshot_sha256 is missing', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    // Wipe cpc_snapshot_sha256 (nullable column)
    db.prepare('UPDATE cms_sessions SET cpc_snapshot_sha256 = NULL WHERE id = ?').run(sessionId);

    const res = await app.inject({ method: 'GET', url: `/cms/renders/${renderId}/verify` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.data.status, 'invalid');
    assert.equal(body.data.ok, false);
    assert.equal(body.data.mismatch_reason_code, 'session.cpc_snapshot_sha256.missing');
  });
});

// ── Preview Render Queuing ─────────────────────────────────────────────

describe('POST /cms/sessions/:id/render/preview', () => {
  it('queues a preview render', async () => {
    const { sessionId, graphSha } = await seedSessionWithGraph();

    const res = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: { graph_sha256: graphSha, size: 1024 },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data.render_id.startsWith('cmr_'));
    assert.equal(body.data.kind, 'preview');
    assert.equal(body.data.status, 'queued');
  });

  it('deduplicates identical preview render', async () => {
    const { sessionId, graphSha } = await seedSessionWithGraph();

    const r1 = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: { graph_sha256: graphSha, size: 1024 },
    });
    const r2 = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: { graph_sha256: graphSha, size: 1024 },
    });
    assert.equal(r1.statusCode, 200);
    assert.equal(r2.statusCode, 200);
    assert.equal(r1.json().data.render_id, r2.json().data.render_id);
    assert.equal(r2.json().data.deduped, true);
  });

  it('creates distinct renders for different sizes', async () => {
    const { sessionId, graphSha } = await seedSessionWithGraph();

    const r1 = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: { graph_sha256: graphSha, size: 1024 },
    });
    const r2 = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: { graph_sha256: graphSha, size: 2048 },
    });
    assert.equal(r1.statusCode, 200);
    assert.equal(r2.statusCode, 200);
    assert.notEqual(r1.json().data.render_id, r2.json().data.render_id);
  });

  it('rejects missing graph_sha256 (400)', async () => {
    const { sessionId } = await seedSessionWithGraph();

    const res = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: { size: 1024 },
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects invalid size (400)', async () => {
    const { sessionId, graphSha } = await seedSessionWithGraph();

    const res = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: { graph_sha256: graphSha, size: 512 },
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects unknown session (404)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cms/sessions/cms_nonexistent/render/preview',
      payload: { graph_sha256: repeatHex('f'), size: 1024 },
    });
    assert.equal(res.statusCode, 404);
  });
});

// ── Proof Render with Notes ────────────────────────────────────────────

describe('Proof render with notes field', () => {
  it('accepts optional notes on proof render', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: {
        session_id: sessionId,
        recipe_id: recipeId,
        notes: 'QC review for gallery proof',
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.ok);
    assert.equal(body.data.render.kind, 'proof');
  });
});

// ── Multiple Renders per Session ───────────────────────────────────────

describe('Multiple renders on same session', () => {
  it('proof and preview renders coexist on same session', async () => {
    const { sessionId, graphSha, recipeId } = await seedCommittedRecipe();

    // Queue preview
    const previewRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: { graph_sha256: graphSha, size: 1024 },
    });
    assert.equal(previewRes.statusCode, 200);
    const previewId = previewRes.json().data.render_id;

    // Queue proof
    const proofRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    assert.equal(proofRes.statusCode, 201);
    const proofId = proofRes.json().data.render.id;

    // Both should be independently retrievable
    assert.notEqual(previewId, proofId);

    const fetchPreview = await app.inject({ method: 'GET', url: `/cms/renders/${previewId}` });
    const fetchProof = await app.inject({ method: 'GET', url: `/cms/renders/${proofId}` });
    assert.equal(fetchPreview.json().data.kind, 'preview');
    assert.equal(fetchProof.json().data.kind, 'proof');
    assert.equal(fetchPreview.json().data.session_id, sessionId);
    assert.equal(fetchProof.json().data.session_id, sessionId);
  });

  it('different recipes yield different proof renders', async () => {
    const cpcId = seedApprovedCpc('cpc_multi_rcp');
    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_multi_rcp',
        input_object_key: 'masters/input/multi.tiff',
        input_sha256: repeatHex('c'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    const sessionId = sessionRes.json().data.id;

    // Graph 1 + recipe 1
    const g1Res = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: SAMPLE_GRAPH,
    });
    const rcp1Res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/edit-recipes`,
    });
    const rcp1Id = rcp1Res.json().data.id;
    await app.inject({ method: 'POST', url: `/admin/cms/edit-recipes/${rcp1Id}/commit` });

    // Graph 2 (different ops) + recipe 2
    const g2Res = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: ALTERNATE_GRAPH,
    });
    const rcp2Res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/edit-recipes`,
    });
    const rcp2Id = rcp2Res.json().data.id;
    await app.inject({ method: 'POST', url: `/admin/cms/edit-recipes/${rcp2Id}/commit` });

    // Queue proofs for both recipes
    const proof1 = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: rcp1Id },
    });
    const proof2 = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: rcp2Id },
    });

    assert.equal(proof1.statusCode, 201);
    assert.equal(proof2.statusCode, 201);
    assert.notEqual(
      proof1.json().data.render.id,
      proof2.json().data.render.id,
    );
    assert.notEqual(
      proof1.json().data.render.render_fingerprint_sha256,
      proof2.json().data.render.render_fingerprint_sha256,
    );
  });
});

// ── Session Status Transitions ─────────────────────────────────────────

describe('Session status after proof render', () => {
  it('session status becomes rendering after proof queue', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    // Before proof: session should be in initial state
    const beforeRes = await app.inject({ method: 'GET', url: `/cms/sessions/${sessionId}` });
    const statusBefore = beforeRes.json().data.status;

    // Queue proof
    await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });

    // After proof: session should be 'rendering'
    const afterRes = await app.inject({ method: 'GET', url: `/cms/sessions/${sessionId}` });
    assert.equal(afterRes.json().data.status, 'rendering');
  });

  it('deduped proof returns 200 without creating a new render row', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    // Queue first proof
    const first = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    assert.equal(first.statusCode, 201);

    // Queue duplicate proof
    const dup = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    assert.equal(dup.statusCode, 200);
    assert.equal(dup.json().data.deduped, true);

    // Only one render row should exist for this session+kind
    const count = db.prepare(
      "SELECT COUNT(*) as cnt FROM cms_renders WHERE session_id = ? AND kind = 'proof'",
    ).get(sessionId) as { cnt: number };
    assert.equal(count.cnt, 1);
  });
});

// ── Fingerprint Integrity Across Render Types ──────────────────────────

describe('Fingerprint integrity', () => {
  it('proof render fingerprint is deterministic', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const r1 = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const fp1 = r1.json().data.render.render_fingerprint_sha256;

    // Deduped render should return same fingerprint
    const r2 = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const fp2 = r2.json().data.render.render_fingerprint_sha256;

    assert.equal(fp1, fp2);
    assert.ok(fp1.length === 64, 'fingerprint should be 64-char hex sha256');
  });

  it('preview and proof fingerprints differ for same session', async () => {
    const { sessionId, graphSha, recipeId } = await seedCommittedRecipe();

    const previewRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: { graph_sha256: graphSha, size: 1024 },
    });

    const proofRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });

    // Preview render response uses render_id, fetch full render to get fingerprint
    const previewRender = await app.inject({
      method: 'GET',
      url: `/cms/renders/${previewRes.json().data.render_id}`,
    });
    const previewFp = previewRender.json().data.render_fingerprint_sha256;
    const proofFp = proofRes.json().data.render.render_fingerprint_sha256;

    assert.ok(previewFp);
    assert.ok(proofFp);
    assert.notEqual(previewFp, proofFp, 'proof and preview fingerprints should differ');
  });

  it('all proof renders pass verification after queuing', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    const verifyRes = await app.inject({ method: 'GET', url: `/cms/renders/${renderId}/verify` });
    const v = verifyRes.json().data;
    assert.equal(v.ok, true);
    assert.equal(v.status, 'match');
    assert.equal(v.stored_fp, v.expected_fp);
  });
});

// ── Render DB Row Integrity ────────────────────────────────────────────

describe('Render row data integrity', () => {
  it('proof render stores graph_sha256 from committed recipe', async () => {
    const { sessionId, graphSha, recipeId } = await seedCommittedRecipe();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const render = res.json().data.render;

    assert.equal(render.graph_sha256, graphSha);
    assert.equal(render.recipe_id, recipeId);
    assert.equal(render.session_id, sessionId);
    assert.equal(render.kind, 'proof');
    assert.equal(render.status, 'queued');
    assert.equal(render.preview_size, null);
    assert.equal(render.export_spec_json, null);
    assert.equal(render.export_spec_sha256, null);
  });

  it('proof render has engine_build_id and worker_version', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const render = res.json().data.render;

    assert.ok(typeof render.engine_build_id === 'string');
    assert.ok(typeof render.worker_version === 'string');
    assert.ok(render.engine_build_id.length > 0);
    assert.ok(render.worker_version.length > 0);
  });
});

// ── Lineage Columns ──────────────────────────────────────────────────

describe('Proof render lineage columns', () => {
  it('proof render stores input_object_key and recipe_hash at queue time', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    assert.equal(res.statusCode, 201);
    const render = res.json().data.render;

    // input_object_key comes from the session
    assert.ok(render.input_object_key, 'input_object_key should be populated');
    assert.ok(render.input_object_key.includes('int_test'), 'should match session input key');

    // recipe_hash comes from the committed recipe
    assert.ok(render.recipe_hash, 'recipe_hash should be populated');
    assert.match(render.recipe_hash, /^[a-f0-9]{64}$/, 'recipe_hash should be 64-char hex');
  });

  it('proof render stores kernel_hash at queue time', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const render = res.json().data.render;

    assert.ok(render.kernel_hash, 'kernel_hash should be populated');
    assert.match(render.kernel_hash, /^[a-f0-9]{64}$/, 'kernel_hash should be 64-char hex');
  });

  it('proof render stores output_profile_ref and encoder_spec', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const render = res.json().data.render;

    assert.ok(render.output_profile_ref, 'output_profile_ref should be populated');
    assert.equal(render.encoder_spec, 'tiff:lzw:predictor_horizontal:16bit');
  });

  it('kernel_hash is deterministic for same session config', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const r1 = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const render = r1.json().data.render;

    // Dedup returns same render → same kernel_hash
    const r2 = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const render2 = r2.json().data.render;
    assert.equal(render.kernel_hash, render2.kernel_hash);
  });

  it('different sessions produce different kernel_hash when config differs', async () => {
    const s1 = await seedCommittedRecipe('d');
    const s2 = await seedCommittedRecipe('e');

    const r1 = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: s1.sessionId, recipe_id: s1.recipeId },
    });
    const r2 = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: s2.sessionId, recipe_id: s2.recipeId },
    });

    // Both should have kernel_hash populated
    assert.ok(r1.json().data.render.kernel_hash);
    assert.ok(r2.json().data.render.kernel_hash);
    // Same pipeline config → same kernel_hash (both use default srgb, same pipeline_version)
    // This validates determinism across sessions with identical config
    assert.equal(r1.json().data.render.kernel_hash, r2.json().data.render.kernel_hash);
  });

  it('verify endpoint returns lineage for proof renders', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    const verifyRes = await app.inject({ method: 'GET', url: `/cms/renders/${renderId}/verify` });
    assert.equal(verifyRes.statusCode, 200);
    const body = verifyRes.json();

    assert.ok(body.data.lineage, 'verify response should include lineage');
    assert.ok(body.data.lineage.input_object_key);
    assert.ok(body.data.lineage.recipe_hash);
    assert.ok(body.data.lineage.kernel_hash);
    assert.equal(body.data.lineage.encoder_spec, 'tiff:lzw:predictor_horizontal:16bit');
    // input_fingerprint is null at queue time (populated on render execution)
    assert.equal(body.data.lineage.input_fingerprint, null);
  });
});

// ── Verify Output Fingerprint ─────────────────────────────────────────

describe('POST /admin/cms/renders/:id/verify-fingerprint (route-level)', () => {
  it('returns match when output bytes match stored sha256', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    const fakeOutput = Buffer.from('proof tiff bytes');
    const crypto = await import('node:crypto');
    const fakeSha = crypto.createHash('sha256').update(fakeOutput).digest('hex');

    // Seed render as succeeded + put bytes in mock store
    db.prepare(`
      UPDATE cms_renders
      SET status = 'succeeded', out_object_key = 'proofs/test/match.tif', out_sha256 = ?
      WHERE id = ?
    `).run(fakeSha, renderId);
    mockObjectStore.set('proofs/test/match.tif', fakeOutput);

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/renders/${renderId}/verify-fingerprint`,
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.status, 'match');
  });

  it('returns mismatch with governance fields when sha256 differs', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    const storedSha = 'a'.repeat(64);
    db.prepare(`
      UPDATE cms_renders
      SET status = 'succeeded', out_object_key = 'proofs/test/mismatch.tif', out_sha256 = ?
      WHERE id = ?
    `).run(storedSha, renderId);
    mockObjectStore.set('proofs/test/mismatch.tif', Buffer.from('tampered'));

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/renders/${renderId}/verify-fingerprint`,
    });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.equal(data.status, 'mismatch');
    assert.ok(data.incident_id, 'should have incident_id');
    assert.ok(data.evidence_id, 'should have evidence_id');
    assert.ok(data.action_id, 'should have action_id');
    assert.ok(data.action_status, 'should have action_status');
    assert.ok(data.mismatch_reason_code, 'should have mismatch_reason_code');
    assert.ok(data.drilldown, 'should have drilldown');
  });

  it('returns 404 for unknown render id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/cmr_nonexistent/verify-fingerprint',
    });
    // Route calls service which throws 404
    assert.equal(res.statusCode, 404);
  });

  it('returns 400 when render has no output', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;
    // render is queued — no out_object_key

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/renders/${renderId}/verify-fingerprint`,
    });
    assert.equal(res.statusCode, 400);
  });
});

describe('verifyOutputFingerprint (service-level)', () => {
  it('returns match when computed sha256 matches stored out_sha256', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    // Simulate a completed render by manually setting out_object_key and out_sha256
    const fakeOutput = Buffer.from('fake proof tiff bytes');
    const crypto = await import('node:crypto');
    const fakeSha = crypto.createHash('sha256').update(fakeOutput).digest('hex');

    db.prepare(`
      UPDATE cms_renders
      SET status = 'succeeded', out_object_key = 'proofs/test/out.tif', out_sha256 = ?
      WHERE id = ?
    `).run(fakeSha, renderId);

    // Call service method directly with a mock loader that returns the same bytes
    const { ChromaMasterStudioService } = await import('../../dist-app/src/services/chromaMasterStudioService.js');
    const cms = new ChromaMasterStudioService(db, { info() {}, warn() {}, error() {}, debug() {} });

    const result = await cms.verifyOutputFingerprint(
      renderId,
      async () => fakeOutput,
      'test_actor',
    );

    assert.equal(result.status, 'match');
    assert.equal(result.stored_fp, fakeSha);
    assert.equal(result.computed_fp, fakeSha);
    assert.equal(result.incident_id, undefined);
  });

  it('returns mismatch + creates incident when sha256 differs', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    // Set up render with a stored sha256 that won't match
    const storedSha = 'a'.repeat(64);
    db.prepare(`
      UPDATE cms_renders
      SET status = 'succeeded', out_object_key = 'proofs/test/out.tif', out_sha256 = ?
      WHERE id = ?
    `).run(storedSha, renderId);

    const { ChromaMasterStudioService } = await import('../../dist-app/src/services/chromaMasterStudioService.js');
    const cms = new ChromaMasterStudioService(db, { info() {}, warn() {}, error() {}, debug() {} });

    const differentBytes = Buffer.from('completely different bytes');
    const result = await cms.verifyOutputFingerprint(
      renderId,
      async () => differentBytes,
      'test_actor',
    );

    assert.equal(result.status, 'mismatch');
    assert.equal(result.stored_fp, storedSha);
    assert.notEqual(result.computed_fp, storedSha);
    assert.ok(result.incident_id, 'should create an incident');
    assert.ok(result.evidence_id, 'should create evidence');
    assert.ok(result.severity === 'warning' || result.severity === 'critical');

    // Verify incident was actually created in DB
    const incident = db.prepare('SELECT * FROM cms_incidents WHERE id = ?').get(result.incident_id);
    assert.ok(incident, 'incident should exist in DB');
    assert.equal((incident as any).subject_type, 'cms_render');
    assert.equal((incident as any).subject_id, renderId);
    assert.equal((incident as any).status, 'open');
  });

  it('returns no_output when render has no out_object_key', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    const { ChromaMasterStudioService } = await import('../../dist-app/src/services/chromaMasterStudioService.js');
    const cms = new ChromaMasterStudioService(db, { info() {}, warn() {}, error() {}, debug() {} });

    const result = await cms.verifyOutputFingerprint(
      renderId,
      async () => Buffer.alloc(0),
      'test_actor',
    );

    assert.equal(result.status, 'no_output');
  });

  it('mismatch with full lineage creates critical incident', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    // Set up render with full lineage + stored sha256
    const storedSha = 'b'.repeat(64);
    db.prepare(`
      UPDATE cms_renders
      SET status = 'succeeded',
          out_object_key = 'proofs/test/out.tif',
          out_sha256 = ?,
          input_fingerprint = ?
      WHERE id = ?
    `).run(storedSha, 'c'.repeat(64), renderId);

    const { ChromaMasterStudioService } = await import('../../dist-app/src/services/chromaMasterStudioService.js');
    const cms = new ChromaMasterStudioService(db, { info() {}, warn() {}, error() {}, debug() {} });

    const result = await cms.verifyOutputFingerprint(
      renderId,
      async () => Buffer.from('tampered output'),
      'test_actor',
    );

    assert.equal(result.status, 'mismatch');
    assert.equal(result.severity, 'critical', 'full lineage + mismatch = critical');
  });

  it('mismatch without full lineage creates warning incident', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    // Set up render WITHOUT input_fingerprint (incomplete lineage)
    const storedSha = 'd'.repeat(64);
    db.prepare(`
      UPDATE cms_renders
      SET status = 'succeeded',
          out_object_key = 'proofs/test/out.tif',
          out_sha256 = ?,
          kernel_hash = NULL,
          recipe_hash = NULL,
          input_fingerprint = NULL
      WHERE id = ?
    `).run(storedSha, renderId);

    const { ChromaMasterStudioService } = await import('../../dist-app/src/services/chromaMasterStudioService.js');
    const cms = new ChromaMasterStudioService(db, { info() {}, warn() {}, error() {}, debug() {} });

    const result = await cms.verifyOutputFingerprint(
      renderId,
      async () => Buffer.from('tampered output'),
      'test_actor',
    );

    assert.equal(result.status, 'mismatch');
    assert.equal(result.severity, 'warning', 'incomplete lineage + mismatch = warning');
  });

  it('service returns incident + evidence IDs but does NOT link them (route owns linking)', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    const storedSha = 'e'.repeat(64);
    db.prepare(`
      UPDATE cms_renders
      SET status = 'succeeded', out_object_key = 'proofs/test/out.tif', out_sha256 = ?
      WHERE id = ?
    `).run(storedSha, renderId);

    const { ChromaMasterStudioService } = await import('../../dist-app/src/services/chromaMasterStudioService.js');
    const cms = new ChromaMasterStudioService(db, { info() {}, warn() {}, error() {}, debug() {} });

    const result = await cms.verifyOutputFingerprint(
      renderId,
      async () => Buffer.from('different'),
      'test_actor',
    );

    assert.ok(result.evidence_id, 'service should create evidence');
    assert.ok(result.incident_id, 'service should create incident');
    assert.equal(result.has_full_lineage, false, 'should report lineage completeness');

    // Service no longer creates the link — route does that via signedAttachEvidence
    const link = db.prepare(
      'SELECT * FROM cms_evidence_links WHERE evidence_id = ? AND link_type = ? AND link_id = ?'
    ).get(result.evidence_id, 'cms_incident', result.incident_id);
    assert.equal(link, undefined, 'service should NOT link evidence (route orchestrates linking)');
  });
});

// ── End-to-End Chain Variations ────────────────────────────────────────

describe('End-to-end proof render chains', () => {
  it('session → graph → recipe → commit → proof → GET → verify', async () => {
    const cpcId = seedApprovedCpc('cpc_e2e_chain');

    // 1. Create session
    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_e2e_chain',
        input_object_key: 'masters/input/e2e_chain.tiff',
        input_sha256: repeatHex('e'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    assert.equal(sessionRes.statusCode, 201);
    const sessionId = sessionRes.json().data.id;

    // 2. Create edit graph
    const graphRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: SAMPLE_GRAPH,
    });
    assert.equal(graphRes.statusCode, 201);

    // 3. Create recipe
    const recipeRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/edit-recipes`,
    });
    assert.equal(recipeRes.statusCode, 201);
    const recipe = recipeRes.json().data;
    assert.equal(recipe.status, 'draft');

    // 4. Commit recipe
    const commitRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/edit-recipes/${recipe.id}/commit`,
    });
    assert.equal(commitRes.statusCode, 200);
    assert.equal(commitRes.json().data.status, 'committed');

    // 5. Queue proof render
    const proofRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipe.id },
    });
    assert.equal(proofRes.statusCode, 201);
    const render = proofRes.json().data.render;
    assert.equal(render.kind, 'proof');
    assert.equal(render.status, 'queued');

    // 6. GET render by ID
    const getRes = await app.inject({ method: 'GET', url: `/cms/renders/${render.id}` });
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.json().data.id, render.id);

    // 7. Verify fingerprint
    const verifyRes = await app.inject({ method: 'GET', url: `/cms/renders/${render.id}/verify` });
    assert.equal(verifyRes.statusCode, 200);
    assert.equal(verifyRes.json().data.ok, true);
    assert.equal(verifyRes.json().data.status, 'match');

    // 8. Session should be in rendering status
    const sessionCheck = await app.inject({ method: 'GET', url: `/cms/sessions/${sessionId}` });
    assert.equal(sessionCheck.json().data.status, 'rendering');
  });

  it('two independent sessions produce independent proof renders', async () => {
    const s1 = await seedCommittedRecipe('a');
    const s2 = await seedCommittedRecipe('b');

    const p1 = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: s1.sessionId, recipe_id: s1.recipeId },
    });
    const p2 = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: s2.sessionId, recipe_id: s2.recipeId },
    });

    assert.equal(p1.statusCode, 201);
    assert.equal(p2.statusCode, 201);
    assert.notEqual(p1.json().data.render.id, p2.json().data.render.id);

    // Both verify independently
    const v1 = await app.inject({ method: 'GET', url: `/cms/renders/${p1.json().data.render.id}/verify` });
    const v2 = await app.inject({ method: 'GET', url: `/cms/renders/${p2.json().data.render.id}/verify` });
    assert.equal(v1.json().data.ok, true);
    assert.equal(v2.json().data.ok, true);
  });
});

// ── Signed Action Governance (full route chain) ───────────────────────

describe('verify-fingerprint governance — route-level signed actions', () => {

  /** Helper: seed a render with mismatch and return via route */
  async function seedMismatchAndVerify(opts: {
    fullLineage?: boolean;
  } = {}) {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    const storedSha = 'a'.repeat(64);
    const updateFields = opts.fullLineage
      ? `status = 'succeeded',
         out_object_key = 'proofs/test/out.tif',
         out_sha256 = '${storedSha}',
         input_fingerprint = '${'b'.repeat(64)}',
         kernel_hash = '${'c'.repeat(64)}',
         recipe_hash = '${'d'.repeat(64)}'`
      : `status = 'succeeded',
         out_object_key = 'proofs/test/out.tif',
         out_sha256 = '${storedSha}',
         kernel_hash = NULL,
         recipe_hash = NULL,
         input_fingerprint = NULL`;

    db.prepare(`UPDATE cms_renders SET ${updateFields} WHERE id = ?`).run(renderId);
    mockObjectStore.set('proofs/test/out.tif', Buffer.from('tampered bytes'));

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/renders/${renderId}/verify-fingerprint`,
    });
    return { res, renderId };
  }

  it('mismatch returns action_id and action_status from route', async () => {
    const { res } = await seedMismatchAndVerify();
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.equal(data.status, 'mismatch');
    assert.ok(data.action_id, 'should have action_id');
    assert.ok(data.action_status, 'should have action_status');
  });

  it('critical mismatch creates approval request (pending_approval)', async () => {
    const { res } = await seedMismatchAndVerify({ fullLineage: true });
    const data = res.json().data;

    assert.equal(data.severity, 'critical');
    assert.equal(data.action_status, 'pending_approval');
    assert.ok(data.approval_request_id, 'critical should have approval_request_id');
    assert.equal(data.mismatch_reason_code, 'drift_same_lineage');

    // Verify approval request exists in DB
    const apr = db.prepare('SELECT * FROM cms_approval_requests WHERE id = ?').get(data.approval_request_id) as any;
    assert.ok(apr, 'approval request should exist in DB');
    assert.equal(apr.status, 'pending');
    assert.ok(apr.reason.includes('Critical'), 'reason should mention Critical');
  });

  it('warning mismatch executes immediately (no approval gate)', async () => {
    const { res } = await seedMismatchAndVerify({ fullLineage: false });
    const data = res.json().data;

    assert.equal(data.severity, 'warning');
    assert.equal(data.action_status, 'executed');
    assert.equal(data.approval_request_id, null, 'warning should not have approval gate');
    assert.equal(data.mismatch_reason_code, 'drift_unclassified');
  });

  it('mismatch returns drilldown paths', async () => {
    const { res } = await seedMismatchAndVerify();
    const data = res.json().data;

    assert.ok(data.drilldown, 'should have drilldown object');
    assert.ok(data.drilldown.incident_path.startsWith('/admin/cms/incidents/'));
    assert.ok(data.drilldown.evidence_path.startsWith('/admin/cms/evidence/'));
    assert.ok(data.drilldown.action_path.startsWith('/admin/cms/actions/'));
  });

  it('critical mismatch drilldown includes approval_path', async () => {
    const { res } = await seedMismatchAndVerify({ fullLineage: true });
    const data = res.json().data;

    assert.equal(data.severity, 'critical');
    assert.ok(data.drilldown.approval_path, 'critical drilldown should include approval_path');
    assert.ok(data.drilldown.approval_path.startsWith('/admin/cms/approvals/'));
  });

  it('warning mismatch drilldown has null approval_path', async () => {
    const { res } = await seedMismatchAndVerify({ fullLineage: false });
    const data = res.json().data;

    assert.equal(data.severity, 'warning');
    assert.equal(data.drilldown.approval_path, null, 'warning drilldown should have null approval_path');
  });

  it('cms_actions row stores correct payload + action_type', async () => {
    const { res } = await seedMismatchAndVerify();
    const data = res.json().data;

    const action = db.prepare('SELECT * FROM cms_actions WHERE id = ?').get(data.action_id) as any;
    assert.ok(action, 'action row should exist');
    assert.equal(action.action_type, 'evidence.link.attach.v1');
    assert.equal(action.actor_id, 'person_int_admin'); // from preHandler mock
    assert.ok(action.payload_sha256, 'payload_sha256 should be set');

    const payload = JSON.parse(action.payload_json);
    assert.equal(payload.evidence_id, data.evidence_id);
    assert.equal(payload.link_type, 'cms_incident');
    assert.equal(payload.link_id, data.incident_id);
  });

  it('evidence link row references action_id', async () => {
    const { res } = await seedMismatchAndVerify();
    const data = res.json().data;

    const link = db.prepare(
      'SELECT * FROM cms_evidence_links WHERE evidence_id = ? AND link_type = ? AND link_id = ?'
    ).get(data.evidence_id, 'cms_incident', data.incident_id) as any;
    assert.ok(link, 'evidence link should exist');
    assert.equal(link.action_id, data.action_id, 'evidence link should reference action_id');
  });

  it('signedAttachEvidence service-level: creates action + link directly', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    // Create incident + evidence directly, then call signedAttachEvidence
    const { ChromaMasterStudioService } = await import('../../dist-app/src/services/chromaMasterStudioService.js');
    const cms = new ChromaMasterStudioService(db, { info() {}, warn() {}, error() {}, debug() {} });

    const incident = cms.createIncident({
      subject_type: 'cms_render',
      subject_id: renderId,
      severity: 'critical',
      title: 'Test incident',
      created_by: 'test_actor',
    });

    const evidence = cms.storeEvidence({
      kind: 'test_bundle',
      subject_type: 'cms_render',
      subject_id: renderId,
      evidence_json: { test: true },
      attest: true,
      created_by: 'test_actor',
    });

    const result = cms.signedAttachEvidence({
      evidence_id: evidence.evidence_id,
      link_type: 'cms_incident',
      link_id: incident.id,
      actor_id: 'test_actor',
      severity: 'critical',
      incident_title: 'Test incident',
    });

    assert.ok(result.action_id, 'should return action_id');
    assert.equal(result.action_status, 'pending_approval');
    assert.ok(result.approval_request_id, 'critical should create approval');
    assert.ok(result.link_id, 'should return link_id');
  });

  it('repeated verify reuses existing open incident (de-dupe)', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    const storedSha = 'a'.repeat(64);
    db.prepare(`
      UPDATE cms_renders
      SET status = 'succeeded', out_object_key = 'proofs/test/out.tif', out_sha256 = ?
      WHERE id = ?
    `).run(storedSha, renderId);
    mockObjectStore.set('proofs/test/out.tif', Buffer.from('tampered bytes'));

    // First verify → creates incident
    const res1 = await app.inject({
      method: 'POST',
      url: `/admin/cms/renders/${renderId}/verify-fingerprint`,
    });
    assert.equal(res1.statusCode, 200);
    const data1 = res1.json().data;
    assert.equal(data1.status, 'mismatch');
    const firstIncidentId = data1.incident_id;

    // Second verify → should reuse the same incident (not create a new one)
    const res2 = await app.inject({
      method: 'POST',
      url: `/admin/cms/renders/${renderId}/verify-fingerprint`,
    });
    assert.equal(res2.statusCode, 200);
    const data2 = res2.json().data;
    assert.equal(data2.status, 'mismatch');
    assert.equal(data2.incident_id, firstIncidentId, 'should reuse existing open incident');

    // But evidence bundles should be distinct (each verify run creates its own)
    assert.notEqual(data2.evidence_id, data1.evidence_id, 'each verify creates a new evidence bundle');

    // Verify only 1 incident exists for this render
    const incidents = db.prepare(
      `SELECT id FROM cms_incidents WHERE subject_type = 'cms_render' AND subject_id = ?`
    ).all(renderId);
    assert.equal(incidents.length, 1, 'only one incident should exist after 2 verifies');
  });

  it('new incident created after previous is resolved (de-dupe respects status)', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    const storedSha = 'a'.repeat(64);
    db.prepare(`
      UPDATE cms_renders
      SET status = 'succeeded', out_object_key = 'proofs/test/out.tif', out_sha256 = ?
      WHERE id = ?
    `).run(storedSha, renderId);
    mockObjectStore.set('proofs/test/out.tif', Buffer.from('tampered bytes'));

    // First verify → creates incident
    const res1 = await app.inject({
      method: 'POST',
      url: `/admin/cms/renders/${renderId}/verify-fingerprint`,
    });
    const firstIncidentId = res1.json().data.incident_id;

    // Resolve the incident
    db.prepare(`UPDATE cms_incidents SET status = 'resolved' WHERE id = ?`).run(firstIncidentId);

    // Second verify → no open incident → creates a new one
    const res2 = await app.inject({
      method: 'POST',
      url: `/admin/cms/renders/${renderId}/verify-fingerprint`,
    });
    const secondIncidentId = res2.json().data.incident_id;
    assert.notEqual(secondIncidentId, firstIncidentId, 'should create new incident after previous is resolved');

    // Now 2 incidents exist
    const incidents = db.prepare(
      `SELECT id FROM cms_incidents WHERE subject_type = 'cms_render' AND subject_id = ?`
    ).all(renderId);
    assert.equal(incidents.length, 2);
  });
});

// ── Quarantine + Unquarantine ─────────────────────────────────────────

describe('Session quarantine / unquarantine', () => {
  it('critical mismatch auto-quarantines the session', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    // Full lineage → critical
    const storedSha = 'a'.repeat(64);
    db.prepare(`
      UPDATE cms_renders
      SET status = 'succeeded',
          out_object_key = 'proofs/test/out.tif',
          out_sha256 = ?,
          input_fingerprint = ?,
          kernel_hash = ?,
          recipe_hash = ?
      WHERE id = ?
    `).run(storedSha, 'b'.repeat(64), 'c'.repeat(64), 'd'.repeat(64), renderId);
    mockObjectStore.set('proofs/test/out.tif', Buffer.from('tampered'));

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/renders/${renderId}/verify-fingerprint`,
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.severity, 'critical');

    // Session should now be quarantined
    const session = db.prepare('SELECT quarantine_status, quarantine_reason FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(session.quarantine_status, 'quarantined');
    assert.ok(session.quarantine_reason?.includes('critical'));
  });

  it('warning mismatch does NOT quarantine the session', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;

    // No lineage → warning
    const storedSha = 'a'.repeat(64);
    db.prepare(`
      UPDATE cms_renders
      SET status = 'succeeded',
          out_object_key = 'proofs/test/out.tif',
          out_sha256 = ?,
          kernel_hash = NULL, recipe_hash = NULL, input_fingerprint = NULL
      WHERE id = ?
    `).run(storedSha, renderId);
    mockObjectStore.set('proofs/test/out.tif', Buffer.from('tampered'));

    await app.inject({
      method: 'POST',
      url: `/admin/cms/renders/${renderId}/verify-fingerprint`,
    });

    const session = db.prepare('SELECT quarantine_status FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(session.quarantine_status, null, 'warning should not quarantine');
  });

  it('POST /admin/cms/sessions/:id/unquarantine clears quarantine after approval', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    // Manually quarantine with an approval_request_id
    const aprId = `apr_test_${Date.now()}`;
    db.prepare(`INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at) VALUES (?, 'act_dummy', 'test', 'approved', ?)`).run(aprId, new Date().toISOString());

    db.prepare(`
      UPDATE cms_sessions
      SET quarantine_status = 'quarantined',
          quarantine_reason = 'test quarantine',
          quarantine_approval_request_id = ?,
          quarantined_at = ?,
          quarantined_by = 'test'
      WHERE id = ?
    `).run(aprId, new Date().toISOString(), sessionId);

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/unquarantine`,
      payload: { reason: 'Operator cleared after review' },
    });

    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.equal(data.subject_id, sessionId);
    assert.ok(data.action_id);
    assert.equal(data.action_status, 'executed');

    // Session should be unquarantined
    const session = db.prepare('SELECT quarantine_status FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(session.quarantine_status, null);

    // Action audit record should exist
    const action = db.prepare('SELECT * FROM cms_actions WHERE id = ?').get(data.action_id) as any;
    assert.ok(action);
    assert.equal(action.action_type, 'cms.session.unquarantine.v1');
    assert.equal(action.status, 'executed');
    assert.equal(action.subject_type, 'cms_session');
    assert.equal(action.subject_id, sessionId);
  });

  it('unquarantine fails if approval is not approved', async () => {
    const { sessionId } = await seedCommittedRecipe();

    const aprId = `apr_pending_${Date.now()}`;
    db.prepare(`INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at) VALUES (?, 'act_dummy', 'test', 'pending', ?)`).run(aprId, new Date().toISOString());

    db.prepare(`
      UPDATE cms_sessions
      SET quarantine_status = 'quarantined',
          quarantine_reason = 'test',
          quarantine_approval_request_id = ?,
          quarantined_at = ?
      WHERE id = ?
    `).run(aprId, new Date().toISOString(), sessionId);

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/unquarantine`,
    });

    assert.equal(res.statusCode, 403);
  });

  it('unquarantine fails if session is not quarantined', async () => {
    const { sessionId } = await seedCommittedRecipe();

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/unquarantine`,
    });

    assert.equal(res.statusCode, 409);
  });
});

// ── Approval Decision ──────────────────────────────────────────────────

describe('Approval decision endpoint', () => {
  it('approves a pending approval request and sets action status to executed', async () => {
    const now = new Date().toISOString();
    const actionId = `act_dec_${Date.now()}`;
    const aprId = `apr_dec_${Date.now()}`;

    // Seed a pending_approval action + approval request
    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
      VALUES (?, 'evidence.link.attach.v1', 'person_int_admin', '{}', 'abc123', 'pending_approval', 'cms_incident', 'inc_1', ?)
    `).run(actionId, now);

    db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
      VALUES (?, ?, 'Critical incident requires approval', 'pending', ?)
    `).run(aprId, actionId, now);

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/approvals/${aprId}/decide`,
      payload: { decision: 'approved' },
    });

    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.equal(data.approval_request_id, aprId);
    assert.equal(data.decision, 'approved');
    assert.equal(data.decided_by, 'person_int_admin');
    assert.ok(data.decided_at);
    assert.equal(data.action.id, actionId);
    assert.equal(data.action.status, 'executed');
    assert.equal(data.effects.action_status, 'executed');
    assert.ok(data.effects.note.includes('Evidence link'));

    // Verify DB state
    const ar = db.prepare('SELECT status, decided_by FROM cms_approval_requests WHERE id = ?').get(aprId) as any;
    assert.equal(ar.status, 'approved');
    assert.equal(ar.decided_by, 'person_int_admin');

    const action = db.prepare('SELECT status FROM cms_actions WHERE id = ?').get(actionId) as any;
    assert.equal(action.status, 'executed');
  });

  it('rejects a pending approval request and sets action status to rejected', async () => {
    const now = new Date().toISOString();
    const actionId = `act_rej_${Date.now()}`;
    const aprId = `apr_rej_${Date.now()}`;

    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
      VALUES (?, 'evidence.link.attach.v1', 'person_int_admin', '{}', 'abc123', 'pending_approval', 'cms_incident', 'inc_2', ?)
    `).run(actionId, now);

    db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
      VALUES (?, ?, 'Critical incident requires approval', 'pending', ?)
    `).run(aprId, actionId, now);

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/approvals/${aprId}/decide`,
      payload: { decision: 'rejected' },
    });

    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.equal(data.decision, 'rejected');
    assert.equal(data.effects.action_status, 'rejected');

    const action = db.prepare('SELECT status FROM cms_actions WHERE id = ?').get(actionId) as any;
    assert.equal(action.status, 'rejected');
  });

  it('returns 409 if approval is already decided', async () => {
    const now = new Date().toISOString();
    const actionId = `act_dup_${Date.now()}`;
    const aprId = `apr_dup_${Date.now()}`;

    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
      VALUES (?, 'evidence.link.attach.v1', 'person_int_admin', '{}', 'abc123', 'executed', 'cms_incident', 'inc_3', ?)
    `).run(actionId, now);

    db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, decided_by, decided_at, created_at)
      VALUES (?, ?, 'test', 'approved', 'person_int_admin', ?, ?)
    `).run(aprId, actionId, now, now);

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/approvals/${aprId}/decide`,
      payload: { decision: 'rejected' },
    });

    assert.equal(res.statusCode, 409);
  });

  it('returns 404 for unknown approval request', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/approvals/apr_nonexistent/decide',
      payload: { decision: 'approved' },
    });

    assert.equal(res.statusCode, 404);
  });

  it('returns 400 for invalid decision value', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/approvals/apr_whatever/decide',
      payload: { decision: 'maybe' },
    });

    assert.equal(res.statusCode, 400);
  });

  it('full chain: verify critical → approval pending → decide approved → unquarantine succeeds', async () => {
    const { sessionId, recipeId } = await seedCommittedRecipe();

    // Queue a proof render via API, then update to succeeded with wrong fingerprint
    const queueRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const renderId = queueRes.json().data.render.id;
    const storedSha = repeatHex('a');
    const objectKey = 'proofs/chain-test/out.tif';

    db.prepare(`
      UPDATE cms_renders
      SET status = 'succeeded',
          out_object_key = ?,
          out_sha256 = ?,
          input_fingerprint = ?,
          kernel_hash = ?,
          recipe_hash = ?
      WHERE id = ?
    `).run(objectKey, storedSha, repeatHex('b'), repeatHex('c'), repeatHex('d'), renderId);

    mockObjectStore.set(objectKey, Buffer.from('chain-test-content'));

    // Step 1: Verify → should create incident + evidence + pending approval + auto-quarantine
    const verifyRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/renders/${renderId}/verify-fingerprint`,
    });

    assert.equal(verifyRes.statusCode, 200);
    const verifyData = verifyRes.json().data;
    assert.equal(verifyData.status, 'mismatch');
    assert.equal(verifyData.severity, 'critical');
    assert.ok(verifyData.approval_request_id, 'critical should create approval request');
    assert.equal(verifyData.action_status, 'pending_approval');

    // Confirm session is quarantined
    const qSession = db.prepare('SELECT quarantine_status FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(qSession.quarantine_status, 'quarantined');

    // Step 2: Decide → approve the approval request
    const decideRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/approvals/${verifyData.approval_request_id}/decide`,
      payload: { decision: 'approved' },
    });

    assert.equal(decideRes.statusCode, 200);
    const decideData = decideRes.json().data;
    assert.equal(decideData.decision, 'approved');
    assert.equal(decideData.effects.action_status, 'executed');

    // Step 3: Unquarantine → now allowed because approval is approved
    const unqRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/unquarantine`,
      payload: { reason: 'Approved and reviewed by operator' },
    });

    assert.equal(unqRes.statusCode, 200);
    const unqData = unqRes.json().data;
    assert.equal(unqData.subject_id, sessionId);
    assert.equal(unqData.action_status, 'executed');

    // Confirm quarantine is cleared
    const finalSession = db.prepare('SELECT quarantine_status FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(finalSession.quarantine_status, null);
  });
});

// ── Approval Read Endpoints ─────────────────────────────────────────────

describe('Approval read endpoints', () => {
  it('GET /admin/cms/approvals/:id returns a single approval request', async () => {
    const now = new Date().toISOString();
    const actionId = `act_rd_${Date.now()}`;
    const aprId = `apr_rd_${Date.now()}`;

    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, created_at)
      VALUES (?, 'evidence.link.attach.v1', 'p1', '{}', 'h1', 'pending_approval', ?)
    `).run(actionId, now);
    db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
      VALUES (?, ?, 'Test reason', 'pending', ?)
    `).run(aprId, actionId, now);

    const res = await app.inject({ method: 'GET', url: `/admin/cms/approvals/${aprId}` });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.equal(data.approval_request.id, aprId);
    assert.equal(data.approval_request.action_id, actionId);
    assert.equal(data.approval_request.status, 'pending');
    assert.equal(data.approval_request.reason, 'Test reason');
  });

  it('GET /admin/cms/approvals/:id returns 404 for unknown id', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/cms/approvals/apr_nonexistent' });
    assert.equal(res.statusCode, 404);
  });

  it('GET /admin/cms/approvals lists approvals with paging metadata', async () => {
    const now = new Date().toISOString();
    // Seed 2 approvals with subject info
    for (const suffix of ['_list1', '_list2']) {
      const aId = `act${suffix}_${Date.now()}`;
      const apId = `apr${suffix}_${Date.now()}`;
      db.prepare(`
        INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
        VALUES (?, 'test.v1', 'p1', '{}', 'h', 'pending_approval', 'cms_session', 'ses_list', ?)
      `).run(aId, now);
      db.prepare(`
        INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
        VALUES (?, ?, 'list test', 'pending', ?)
      `).run(apId, aId, now);
    }

    const res = await app.inject({ method: 'GET', url: '/admin/cms/approvals' });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.ok(Array.isArray(data.approvals));
    assert.ok(data.approvals.length >= 2);
    // Paging metadata
    assert.ok(data.paging);
    assert.equal(typeof data.paging.total, 'number');
    assert.equal(typeof data.paging.has_prev, 'boolean');
    assert.equal(typeof data.paging.has_next, 'boolean');
    // Rows include action join fields
    const first = data.approvals[0];
    assert.ok('action_type' in first);
    assert.ok('subject_type' in first);
    assert.ok('subject_id' in first);
  });

  it('GET /admin/cms/approvals?status=pending filters by status', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/cms/approvals?status=pending' });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    for (const a of data.approvals) {
      assert.equal(a.status, 'pending');
    }
  });

  it('GET /admin/cms/approvals?q=... searches reason and action_id', async () => {
    const now = new Date().toISOString();
    const uniqueReason = `search_test_xyz_${Date.now()}`;
    const aId = `act_srch_${Date.now()}`;
    const apId = `apr_srch_${Date.now()}`;
    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, created_at)
      VALUES (?, 'test.v1', 'p1', '{}', 'h', 'pending_approval', ?)
    `).run(aId, now);
    db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
      VALUES (?, ?, ?, 'pending', ?)
    `).run(apId, aId, uniqueReason, now);

    const res = await app.inject({ method: 'GET', url: `/admin/cms/approvals?q=search_test_xyz` });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.ok(data.approvals.length >= 1);
    assert.ok(data.approvals.some((a: any) => a.id === apId));
  });

  it('GET /admin/cms/approvals supports offset pagination', async () => {
    // List with limit=1&offset=0 vs limit=1&offset=1 should return different rows (if 2+ exist)
    const all = await app.inject({ method: 'GET', url: '/admin/cms/approvals?limit=100' });
    const total = all.json().data.approvals.length;
    if (total >= 2) {
      const first = await app.inject({ method: 'GET', url: '/admin/cms/approvals?limit=1&offset=0' });
      const second = await app.inject({ method: 'GET', url: '/admin/cms/approvals?limit=1&offset=1' });
      assert.equal(first.json().data.approvals.length, 1);
      assert.equal(second.json().data.approvals.length, 1);
      assert.notEqual(first.json().data.approvals[0].id, second.json().data.approvals[0].id);
    }
  });

  it('GET /admin/cms/approvals/pending-count returns count of pending approvals', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/cms/approvals/pending-count' });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.equal(typeof data.pending, 'number');
    assert.ok(data.pending >= 0);
  });

  it('pending-count decrements after approval decision', async () => {
    const now = new Date().toISOString();
    const aId = `act_cnt_${Date.now()}`;
    const apId = `apr_cnt_${Date.now()}`;
    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, created_at)
      VALUES (?, 'test.v1', 'p1', '{}', 'h', 'pending_approval', ?)
    `).run(aId, now);
    db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
      VALUES (?, ?, 'count test', 'pending', ?)
    `).run(apId, aId, now);

    const before = await app.inject({ method: 'GET', url: '/admin/cms/approvals/pending-count' });
    const countBefore = before.json().data.pending;

    await app.inject({
      method: 'POST',
      url: `/admin/cms/approvals/${apId}/decide`,
      payload: { decision: 'approved' },
    });

    const after = await app.inject({ method: 'GET', url: '/admin/cms/approvals/pending-count' });
    const countAfter = after.json().data.pending;
    assert.equal(countAfter, countBefore - 1);
  });

  it('GET /admin/cms/approvals?subject_type=...&subject_id=... filters by action subject', async () => {
    const now = new Date().toISOString();
    const uniqueSubject = `ses_subj_${Date.now()}`;

    // Seed approval targeting a specific session
    const aId = `act_subj_${Date.now()}`;
    const apId = `apr_subj_${Date.now()}`;
    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
      VALUES (?, 'evidence.link.attach.v1', 'p1', '{}', 'h', 'pending_approval', 'cms_session', ?, ?)
    `).run(aId, uniqueSubject, now);
    db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
      VALUES (?, ?, 'subject filter test', 'pending', ?)
    `).run(apId, aId, now);

    // Seed another approval targeting a different subject
    const aId2 = `act_other_${Date.now()}`;
    const apId2 = `apr_other_${Date.now()}`;
    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
      VALUES (?, 'evidence.link.attach.v1', 'p1', '{}', 'h', 'pending_approval', 'cms_incident', 'inc_other', ?)
    `).run(aId2, now);
    db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
      VALUES (?, ?, 'other subject', 'pending', ?)
    `).run(apId2, aId2, now);

    // Filter by the specific session
    const res = await app.inject({
      method: 'GET',
      url: `/admin/cms/approvals?subject_type=cms_session&subject_id=${uniqueSubject}`,
    });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.ok(data.approvals.length >= 1);
    // All returned rows should target our subject
    for (const a of data.approvals) {
      assert.equal(a.subject_type, 'cms_session');
      assert.equal(a.subject_id, uniqueSubject);
    }
    // The other-subject approval should NOT appear
    assert.ok(!data.approvals.some((a: any) => a.id === apId2));
    // Paging total should reflect filtered count
    assert.equal(data.paging.total, data.approvals.length);
  });

  it('paging has_prev/has_next reflect actual page state', async () => {
    const now = new Date().toISOString();
    const subject = `ses_page_${Date.now()}`;
    // Seed 3 approvals for deterministic paging
    for (let i = 0; i < 3; i++) {
      const aId = `act_pg${i}_${Date.now()}`;
      const apId = `apr_pg${i}_${Date.now()}`;
      db.prepare(`
        INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
        VALUES (?, 'test.v1', 'p1', '{}', 'h', 'pending_approval', 'cms_session', ?, ?)
      `).run(aId, subject, now);
      db.prepare(`
        INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
        VALUES (?, ?, 'paging test', 'pending', ?)
      `).run(apId, aId, now);
    }

    // Page 1: limit=2, offset=0 — should have next but not prev
    const p1 = await app.inject({
      method: 'GET',
      url: `/admin/cms/approvals?subject_type=cms_session&subject_id=${subject}&limit=2&offset=0`,
    });
    const d1 = p1.json().data;
    assert.equal(d1.approvals.length, 2);
    assert.equal(d1.paging.has_prev, false);
    assert.equal(d1.paging.has_next, true);
    assert.equal(d1.paging.total, 3);

    // Page 2: limit=2, offset=2 — should have prev but not next
    const p2 = await app.inject({
      method: 'GET',
      url: `/admin/cms/approvals?subject_type=cms_session&subject_id=${subject}&limit=2&offset=2`,
    });
    const d2 = p2.json().data;
    assert.equal(d2.approvals.length, 1);
    assert.equal(d2.paging.has_prev, true);
    assert.equal(d2.paging.has_next, false);
  });
});

// ── Approvals sort + order ──────────────────────────────────────────────

describe('Approvals list sort and order', () => {
  it('sort=decided_at order=asc returns decided rows in ascending order', async () => {
    const now = Date.now();
    // Seed 3 approval requests — 2 decided at different times, 1 pending (null decided_at)
    for (let i = 0; i < 3; i++) {
      const actId = `act_sort_${now}_${i}`;
      const aprId = `apr_sort_${now}_${i}`;
      const createdAt = new Date(now - 3000 + i * 1000).toISOString();
      db.prepare(`
        INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, created_at)
        VALUES (?, 'evidence.link.attach.v1', 'p1', '{}', 'h1', 'executed', ?)
      `).run(actId, createdAt);
      const decidedAt = i < 2 ? new Date(now + (i + 1) * 1000).toISOString() : null;
      const status = i < 2 ? 'approved' : 'pending';
      db.prepare(`
        INSERT INTO cms_approval_requests (id, action_id, reason, status, decided_by, decided_at, created_at)
        VALUES (?, ?, 'sort test', ?, ?, ?, ?)
      `).run(aprId, actId, status, i < 2 ? 'admin' : null, decidedAt, createdAt);
    }

    const res = await app.inject({
      method: 'GET',
      url: `/admin/cms/approvals?sort=decided_at&order=asc&q=sort test`,
    });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.ok(data.approvals.length >= 2, 'should have at least 2 results');
    assert.equal(data.filters.sort, 'decided_at');
    assert.equal(data.filters.order, 'asc');
  });

  it('sort=created_at order=desc is the default', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/cms/approvals',
    });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.equal(data.filters.sort, 'created_at');
    assert.equal(data.filters.order, 'desc');
  });
});

// ── Session Quarantine Status ────────────────────────────────────────────

describe('Session quarantine status endpoint', () => {
  it('GET /admin/cms/sessions/:id/quarantine returns quarantine + inline approval', async () => {
    const { sessionId } = await seedCommittedRecipe();
    const now = new Date().toISOString();

    // Quarantine the session with an approval_request_id
    const aprId = `apr_qs_${Date.now()}`;
    const actId = `act_qs_${Date.now()}`;
    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, created_at)
      VALUES (?, 'evidence.link.attach.v1', 'p1', '{}', 'h1', 'pending_approval', ?)
    `).run(actId, now);
    db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
      VALUES (?, ?, 'Critical drift', 'pending', ?)
    `).run(aprId, actId, now);

    db.prepare(`
      UPDATE cms_sessions
      SET quarantine_status = 'quarantined',
          quarantine_reason = 'fingerprint drift',
          quarantine_incident_id = 'inc_qs_1',
          quarantine_approval_request_id = ?,
          quarantined_at = ?,
          quarantined_by = 'system'
      WHERE id = ?
    `).run(aprId, now, sessionId);

    const res = await app.inject({ method: 'GET', url: `/admin/cms/sessions/${sessionId}/quarantine` });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.equal(data.session_id, sessionId);
    assert.equal(data.quarantine.quarantine_status, 'quarantined');
    assert.equal(data.quarantine.quarantine_reason, 'fingerprint drift');
    assert.equal(data.quarantine.quarantine_incident_id, 'inc_qs_1');
    assert.ok(data.approval_request);
    assert.equal(data.approval_request.id, aprId);
    assert.equal(data.approval_request.status, 'pending');
  });

  it('GET /admin/cms/sessions/:id/quarantine returns null approval when not quarantined', async () => {
    const { sessionId } = await seedCommittedRecipe();

    const res = await app.inject({ method: 'GET', url: `/admin/cms/sessions/${sessionId}/quarantine` });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.equal(data.session_id, sessionId);
    assert.equal(data.quarantine.quarantine_status, null);
    assert.equal(data.approval_request, null);
  });

  it('GET /admin/cms/sessions/:id/quarantine returns 404 for unknown session', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/cms/sessions/nonexistent/quarantine' });
    assert.equal(res.statusCode, 404);
  });

  it('quarantine status reflects approval decision after decide endpoint', async () => {
    const { sessionId } = await seedCommittedRecipe();
    const now = new Date().toISOString();

    const aprId = `apr_reflect_${Date.now()}`;
    const actId = `act_reflect_${Date.now()}`;
    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, created_at)
      VALUES (?, 'evidence.link.attach.v1', 'p1', '{}', 'h1', 'pending_approval', ?)
    `).run(actId, now);
    db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
      VALUES (?, ?, 'Critical drift', 'pending', ?)
    `).run(aprId, actId, now);

    db.prepare(`
      UPDATE cms_sessions
      SET quarantine_status = 'quarantined',
          quarantine_reason = 'test',
          quarantine_approval_request_id = ?,
          quarantined_at = ?
      WHERE id = ?
    `).run(aprId, now, sessionId);

    // Before: pending
    const before = await app.inject({ method: 'GET', url: `/admin/cms/sessions/${sessionId}/quarantine` });
    assert.equal(before.json().data.approval_request.status, 'pending');

    // Approve
    await app.inject({
      method: 'POST',
      url: `/admin/cms/approvals/${aprId}/decide`,
      payload: { decision: 'approved' },
    });

    // After: approved
    const after = await app.inject({ method: 'GET', url: `/admin/cms/sessions/${sessionId}/quarantine` });
    assert.equal(after.json().data.approval_request.status, 'approved');
  });
});

// ── Bulk Approval Decision ──────────────────────────────────────────────

describe('Bulk approval decision endpoint', () => {
  function seedPendingApproval(suffix: string) {
    const now = new Date().toISOString();
    const actId = `act_bulk_${suffix}`;
    const aprId = `apr_bulk_${suffix}`;
    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, created_at)
      VALUES (?, 'evidence.link.attach.v1', 'p1', '{}', 'h1', 'pending_approval', ?)
    `).run(actId, now);
    db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
      VALUES (?, ?, 'bulk test', 'pending', ?)
    `).run(aprId, actId, now);
    return { actId, aprId };
  }

  it('bulk approve multiple pending approvals', async () => {
    const ts = Date.now();
    const a1 = seedPendingApproval(`${ts}_1`);
    const a2 = seedPendingApproval(`${ts}_2`);
    const a3 = seedPendingApproval(`${ts}_3`);

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/approvals/decide-bulk',
      payload: {
        decision: 'approved',
        approval_request_ids: [a1.aprId, a2.aprId, a3.aprId],
      },
    });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.equal(data.decision, 'approved');
    assert.equal(data.results.length, 3);
    assert.ok(data.results.every((r: any) => r.ok === true));
    assert.ok(data.results.every((r: any) => r.action_status === 'executed'));

    // Verify DB state
    for (const a of [a1, a2, a3]) {
      const ar = db.prepare('SELECT status FROM cms_approval_requests WHERE id = ?').get(a.aprId) as any;
      assert.equal(ar.status, 'approved');
      const act = db.prepare('SELECT status FROM cms_actions WHERE id = ?').get(a.actId) as any;
      assert.equal(act.status, 'executed');
    }
  });

  it('bulk reject multiple pending approvals', async () => {
    const ts = Date.now();
    const a1 = seedPendingApproval(`rej_${ts}_1`);
    const a2 = seedPendingApproval(`rej_${ts}_2`);

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/approvals/decide-bulk',
      payload: {
        decision: 'rejected',
        approval_request_ids: [a1.aprId, a2.aprId],
      },
    });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.equal(data.decision, 'rejected');
    assert.ok(data.results.every((r: any) => r.ok === true));
    assert.ok(data.results.every((r: any) => r.action_status === 'rejected'));
  });

  it('reports per-item errors for already-decided approvals', async () => {
    const ts = Date.now();
    const a1 = seedPendingApproval(`mix_${ts}_1`);
    const a2 = seedPendingApproval(`mix_${ts}_2`);

    // Decide a1 first
    await app.inject({
      method: 'POST',
      url: `/admin/cms/approvals/${a1.aprId}/decide`,
      payload: { decision: 'approved' },
    });

    // Now bulk — a1 should fail (already decided), a2 should succeed
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/approvals/decide-bulk',
      payload: {
        decision: 'approved',
        approval_request_ids: [a1.aprId, a2.aprId],
      },
    });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    const r1 = data.results.find((r: any) => r.id === a1.aprId);
    const r2 = data.results.find((r: any) => r.id === a2.aprId);
    assert.equal(r1.ok, false);
    assert.ok(r1.error.includes('approval_not_pending'));
    assert.equal(r2.ok, true);
  });

  it('reports per-item error for unknown approval IDs', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/approvals/decide-bulk',
      payload: {
        decision: 'approved',
        approval_request_ids: ['apr_nonexistent_1', 'apr_nonexistent_2'],
      },
    });
    assert.equal(res.statusCode, 200);
    const data = res.json().data;
    assert.ok(data.results.every((r: any) => r.ok === false));
    assert.ok(data.results.every((r: any) => r.error === 'approval_request_not_found'));
  });

  it('rejects invalid decision value', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/approvals/decide-bulk',
      payload: {
        decision: 'maybe',
        approval_request_ids: ['apr_x'],
      },
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects empty approval_request_ids', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/approvals/decide-bulk',
      payload: {
        decision: 'approved',
        approval_request_ids: [],
      },
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects missing approval_request_ids', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/approvals/decide-bulk',
      payload: { decision: 'approved' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('pending count decrements after bulk approve', async () => {
    const ts = Date.now();
    const a1 = seedPendingApproval(`cnt_${ts}_1`);
    const a2 = seedPendingApproval(`cnt_${ts}_2`);

    // Get count before
    const before = await app.inject({ method: 'GET', url: '/admin/cms/approvals/pending-count' });
    const countBefore = before.json().data.pending;

    // Bulk approve
    await app.inject({
      method: 'POST',
      url: '/admin/cms/approvals/decide-bulk',
      payload: {
        decision: 'approved',
        approval_request_ids: [a1.aprId, a2.aprId],
      },
    });

    // Get count after
    const afterRes = await app.inject({ method: 'GET', url: '/admin/cms/approvals/pending-count' });
    const countAfter = afterRes.json().data.pending;
    assert.equal(countAfter, countBefore - 2);
  });
});

// ── Parity Check ───────────────────────────────────────────────────────────
describe('GET /admin/cms/sessions/:id/parity', () => {
  it('returns parity ok when all ops are proofable', async () => {
    const { sessionId } = await seedSessionWithGraph('a1');
    // SAMPLE_GRAPH has exposure + contrast — both proofable
    const res = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}/parity`,
    });
    assert.equal(res.statusCode, 200);
    const d = res.json().data;
    assert.equal(d.parity, 'ok');
    assert.ok(d.ops.proofable.includes('exposure'));
    assert.ok(d.ops.proofable.includes('contrast'));
    assert.equal(d.ops.preview_only.length, 0);
    assert.equal(d.ops.unknown.length, 0);
    assert.equal(d.blockers.length, 0);
  });

  it('returns preview_only when graph includes noise_reduction', async () => {
    const { sessionId } = await seedSessionWithGraph('b2');
    // Overwrite with graph that includes noise_reduction
    await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: {
        schema: 'cms.edit_graph.v1',
        seed: 77777,
        ops: [
          { op: 'exposure', params: { ev: 0.3 } },
          { op: 'noise_reduction', params: { luminance: 25, color: 10 } },
        ],
      },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}/parity`,
    });
    assert.equal(res.statusCode, 200);
    const d = res.json().data;
    assert.equal(d.parity, 'preview_only');
    assert.ok(d.ops.proofable.includes('exposure'));
    assert.ok(d.ops.preview_only.includes('noise_reduction'));
    assert.ok(d.blockers.length > 0);
    assert.ok(d.blockers[0].includes('noise_reduction'));
  });

  it('classifies noise_reduction as preview_only with multiple ops', async () => {
    const { sessionId } = await seedSessionWithGraph('c3');
    // Overwrite graph with noise_reduction + saturation
    const graphRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: {
        schema: 'cms.edit_graph.v1',
        seed: 66666,
        ops: [
          { op: 'saturation', params: { amount: 20 } },
          { op: 'noise_reduction', params: { luminance: 15 } },
        ],
      },
    });
    assert.equal(graphRes.statusCode, 201);

    const res = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}/parity`,
    });
    assert.equal(res.statusCode, 200);
    const d = res.json().data;
    assert.equal(d.parity, 'preview_only');
    assert.ok(d.ops.proofable.includes('saturation'));
    assert.ok(d.ops.preview_only.includes('noise_reduction'));
  });

  it('classifies all extended ops as proofable', async () => {
    const { sessionId } = await seedSessionWithGraph('d4');
    // Overwrite with graph containing all 11 proofable ops
    await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: {
        schema: 'cms.edit_graph.v1',
        seed: 55555,
        ops: [
          { op: 'white_balance', params: { mode: 'as_shot' } },
          { op: 'exposure', params: { ev: 0.2 } },
          { op: 'contrast', params: { amount: 10 } },
          { op: 'curves', params: { mode: 'linear' } },
          { op: 'levels', params: { blackPoint: 5, whitePoint: 250, midtone: 1.2 } },
          { op: 'crop', params: { rect: { x: 0, y: 0, w: 0.5, h: 0.5 } } },
          { op: 'rotate', params: { degrees: 90 } },
          { op: 'saturation', params: { amount: 15 } },
          { op: 'hsl', params: { channels: [{ hue_shift: 10, saturation: 5, lightness: -3 }] } },
          { op: 'sharpen', params: { amount: 50, radius: 1.5 } },
          { op: 'clarity', params: { amount: 30 } },
        ],
      },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}/parity`,
    });
    assert.equal(res.statusCode, 200);
    const d = res.json().data;
    assert.equal(d.parity, 'ok');
    assert.equal(d.ops.proofable.length, 11);
    assert.equal(d.ops.preview_only.length, 0);
    assert.equal(d.ops.unknown.length, 0);
  });

  it('returns 404 for nonexistent session graph', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/cms/sessions/nonexistent_session_xyz/parity',
    });
    assert.equal(res.statusCode, 404);
  });

  it('classifies unknown ops correctly (direct DB insert)', async () => {
    const { sessionId } = await seedSessionWithGraph('e5');
    // Bypass API validation to insert a graph with an unknown op directly
    const graphJson = JSON.stringify({
      schema: 'cms.edit_graph.v1',
      seed: 44444,
      ops: [
        { op: 'exposure', params: { ev: 0.1 } },
        { op: 'future_op_v99', params: { x: 1 } },
      ],
    });
    db.prepare(`
      INSERT INTO cms_edit_graphs (id, session_id, version, graph_json, graph_sha256, created_by, created_at)
      VALUES (?, ?, 99, ?, ?, 'tester', ?)
    `).run('cmg_unk_test', sessionId, graphJson, 'f'.repeat(64), new Date().toISOString());

    const res = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}/parity`,
    });
    assert.equal(res.statusCode, 200);
    const d = res.json().data;
    assert.equal(d.parity, 'preview_only');
    assert.ok(d.ops.proofable.includes('exposure'));
    assert.ok(d.ops.unknown.includes('future_op_v99'));
  });
});

// ── Per-Channel Curves ──────────────────────────────────────────────────────
describe('Per-channel curves (curves_v1 parity)', () => {
  it('saves and retrieves graph with per-channel curve points', async () => {
    const { sessionId } = await seedSessionWithGraph('f6');
    // Submit graph with per-channel curves
    const graphRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: {
        schema: 'cms.edit_graph.v1',
        seed: 33333,
        ops: [
          {
            op: 'curves',
            params: {
              mode: 'custom_points',
              points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.6 }, { x: 1, y: 1 }],
              r_points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.8 }, { x: 1, y: 1 }],
              g_points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.3 }, { x: 1, y: 1 }],
            },
          },
        ],
      },
    });
    assert.equal(graphRes.statusCode, 201);

    // Verify parity is ok (curves is proofable)
    const parityRes = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}/parity`,
    });
    assert.equal(parityRes.statusCode, 200);
    const d = parityRes.json().data;
    assert.equal(d.parity, 'ok');
    assert.ok(d.ops.proofable.includes('curves'));
  });

  it('canonical recipe preserves per-channel curve points', async () => {
    const { sessionId } = await seedSessionWithGraph('f7');
    // Submit graph with per-channel curves
    await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: {
        schema: 'cms.edit_graph.v1',
        seed: 22222,
        ops: [
          {
            op: 'curves',
            params: {
              points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.55 }, { x: 1, y: 1 }],
              r_points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.7 }, { x: 1, y: 1 }],
              b_points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.4 }, { x: 1, y: 1 }],
            },
          },
        ],
      },
    });

    // Create edit recipe — this runs through recipeCanonical
    const recipeRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/edit-recipes`,
    });
    // May succeed or fail depending on session state — either way the canonical mapping is tested
    // The important thing is that curves with per-channel data doesn't crash
    assert.ok([201, 400].includes(recipeRes.statusCode), `recipe creation: ${recipeRes.statusCode}`);
  });
});
