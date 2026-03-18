import { before, after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import chromaMasterStudioRoutes from '../../dist-app/src/routes/chromaMasterStudio.js';

let db: Database;
let app: FastifyInstance;

function repeatHex(ch: string) {
  return ch.repeat(64);
}

function seedApprovedCpc(cpcId = 'cpc_test_approved') {
  const now = new Date().toISOString();
  const profileSha = repeatHex('a');

  db.prepare(`
    INSERT OR IGNORE INTO profiles (
      sha256, label, kind, bytes, object_key, approval_state,
      uploaded_by, uploaded_at, approved_by, approved_at
    ) VALUES (?, ?, 'icc_rgb', ?, ?, 'approved', ?, ?, ?, ?)
  `).run(profileSha, 'Test ICC', 1234, `profiles/${profileSha}.icc`, 'tester', now, 'tester', now);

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
  seed: 12345,
  ops: [
    { op: 'exposure', params: { ev: 0.2 } },
    { op: 'contrast', params: { amount: 10 } },
  ],
};

before(async () => {
  db = migrate();
  app = Fastify({ logger: false });
  app.decorate('db', db);
  app.decorateRequest('actor', undefined);

  app.addHook('preHandler', async (req) => {
    (req as any).actor = {
      actor_person_id: 'person_test_admin',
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
  db.prepare('DELETE FROM cms_edit_recipes').run();
  db.prepare('DELETE FROM cms_renders').run();
  db.prepare('DELETE FROM cms_edit_graphs').run();
  db.prepare('DELETE FROM cms_sessions').run();
  db.prepare('DELETE FROM cpc').run();
  db.prepare('DELETE FROM profiles').run();
  db.prepare('DELETE FROM efos_color_pipeline_configs').run();
});

/** Helper: create a session + graph + return ids */
async function seedSessionWithGraph() {
  const cpcId = seedApprovedCpc();

  const sessionRes = await app.inject({
    method: 'POST',
    url: '/cms/sessions',
    payload: {
      asset_id: 'asset_proof_1',
      input_object_key: 'masters/input/proof_test.tiff',
      input_sha256: repeatHex('f'),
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

  return { sessionId, graphSha };
}

// ── Edit Recipes ────────────────────────────────────────────────────────

describe('POST /admin/cms/sessions/:id/edit-recipes', () => {
  it('creates a recipe from latest graph (201)', async () => {
    const { sessionId } = await seedSessionWithGraph();
    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/edit-recipes`,
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data.id.startsWith('rcp_'));
    assert.equal(body.data.session_id, sessionId);
    assert.equal(body.data.status, 'draft');
    assert.ok(body.data.recipe_hash);
    assert.ok(body.data.recipe_json);
  });

  it('deduplicates identical recipes', async () => {
    const { sessionId } = await seedSessionWithGraph();
    const res1 = await app.inject({ method: 'POST', url: `/admin/cms/sessions/${sessionId}/edit-recipes` });
    const res2 = await app.inject({ method: 'POST', url: `/admin/cms/sessions/${sessionId}/edit-recipes` });
    assert.equal(res1.statusCode, 201);
    assert.equal(res2.statusCode, 201);
    assert.equal(res1.json().data.id, res2.json().data.id);
  });

  it('rejects session with no graphs (400)', async () => {
    const cpcId = seedApprovedCpc();
    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_no_graph',
        input_object_key: 'masters/input/no_graph.tiff',
        input_sha256: repeatHex('e'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    const sessionId = sessionRes.json().data.id;
    const res = await app.inject({ method: 'POST', url: `/admin/cms/sessions/${sessionId}/edit-recipes` });
    assert.equal(res.statusCode, 400);
  });

  it('rejects unknown session (404)', async () => {
    const res = await app.inject({ method: 'POST', url: '/admin/cms/sessions/cms_nonexistent/edit-recipes' });
    assert.equal(res.statusCode, 404);
  });
});

describe('GET /admin/cms/sessions/:id/edit-recipes', () => {
  it('lists recipes for session', async () => {
    const { sessionId } = await seedSessionWithGraph();
    await app.inject({ method: 'POST', url: `/admin/cms/sessions/${sessionId}/edit-recipes` });
    const res = await app.inject({ method: 'GET', url: `/admin/cms/sessions/${sessionId}/edit-recipes` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.equal(body.data.recipes.length, 1);
  });
});

describe('GET /admin/cms/edit-recipes/:id', () => {
  it('returns recipe by id', async () => {
    const { sessionId } = await seedSessionWithGraph();
    const createRes = await app.inject({ method: 'POST', url: `/admin/cms/sessions/${sessionId}/edit-recipes` });
    const recipeId = createRes.json().data.id;
    const res = await app.inject({ method: 'GET', url: `/admin/cms/edit-recipes/${recipeId}` });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.id, recipeId);
  });

  it('returns 404 for unknown recipe', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/cms/edit-recipes/rcp_nonexistent' });
    assert.equal(res.statusCode, 404);
  });
});

// ── Commit ────────────────────────────────────────────────────────────

describe('POST /admin/cms/edit-recipes/:id/commit', () => {
  it('commits a draft recipe', async () => {
    const { sessionId } = await seedSessionWithGraph();
    const createRes = await app.inject({ method: 'POST', url: `/admin/cms/sessions/${sessionId}/edit-recipes` });
    const recipeId = createRes.json().data.id;

    const res = await app.inject({ method: 'POST', url: `/admin/cms/edit-recipes/${recipeId}/commit` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.equal(body.data.status, 'committed');
    assert.ok(body.data.committed_at);
    assert.equal(body.data.committed_by, 'person_test_admin');
  });

  it('commit is idempotent', async () => {
    const { sessionId } = await seedSessionWithGraph();
    const createRes = await app.inject({ method: 'POST', url: `/admin/cms/sessions/${sessionId}/edit-recipes` });
    const recipeId = createRes.json().data.id;

    await app.inject({ method: 'POST', url: `/admin/cms/edit-recipes/${recipeId}/commit` });
    const res2 = await app.inject({ method: 'POST', url: `/admin/cms/edit-recipes/${recipeId}/commit` });
    assert.equal(res2.statusCode, 200);
    assert.equal(res2.json().data.status, 'committed');
  });

  it('rejects unknown recipe (404)', async () => {
    const res = await app.inject({ method: 'POST', url: '/admin/cms/edit-recipes/rcp_nonexistent/commit' });
    assert.equal(res.statusCode, 404);
  });
});

// ── Proof Renders ────────────────────────────────────────────────────

describe('POST /admin/cms/renders/proof', () => {
  it('queues proof render for committed recipe (201)', async () => {
    const { sessionId } = await seedSessionWithGraph();

    // Create + commit recipe
    const rcpRes = await app.inject({ method: 'POST', url: `/admin/cms/sessions/${sessionId}/edit-recipes` });
    const recipeId = rcpRes.json().data.id;
    await app.inject({ method: 'POST', url: `/admin/cms/edit-recipes/${recipeId}/commit` });

    // Queue proof render
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data.render.id.startsWith('cmr_'));
    assert.equal(body.data.render.kind, 'proof');
    assert.equal(body.data.render.status, 'queued');
    assert.equal(body.data.render.recipe_id, recipeId);
    assert.ok(body.data.render.render_fingerprint_sha256);
    assert.equal(body.data.deduped, false);
  });

  it('deduplicates identical proof render', async () => {
    const { sessionId } = await seedSessionWithGraph();
    const rcpRes = await app.inject({ method: 'POST', url: `/admin/cms/sessions/${sessionId}/edit-recipes` });
    const recipeId = rcpRes.json().data.id;
    await app.inject({ method: 'POST', url: `/admin/cms/edit-recipes/${recipeId}/commit` });

    const r1 = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    const r2 = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    assert.equal(r1.statusCode, 201);
    assert.equal(r2.statusCode, 200);
    assert.equal(r2.json().data.deduped, true);
    assert.equal(r1.json().data.render.id, r2.json().data.render.id);
  });

  it('rejects uncommitted recipe (400)', async () => {
    const { sessionId } = await seedSessionWithGraph();
    const rcpRes = await app.inject({ method: 'POST', url: `/admin/cms/sessions/${sessionId}/edit-recipes` });
    const recipeId = rcpRes.json().data.id;

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipeId },
    });
    assert.equal(res.statusCode, 400);
    assert.ok(res.json().error.includes('committed'));
  });

  it('rejects missing session_id (400)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { recipe_id: 'rcp_test' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects missing recipe_id (400)', async () => {
    const { sessionId } = await seedSessionWithGraph();
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId },
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects unknown recipe (404)', async () => {
    const { sessionId } = await seedSessionWithGraph();
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: 'rcp_nonexistent' },
    });
    assert.equal(res.statusCode, 404);
  });

  it('rejects recipe from different session (400)', async () => {
    const s1 = await seedSessionWithGraph();
    const rcpRes = await app.inject({ method: 'POST', url: `/admin/cms/sessions/${s1.sessionId}/edit-recipes` });
    const recipeId = rcpRes.json().data.id;
    await app.inject({ method: 'POST', url: `/admin/cms/edit-recipes/${recipeId}/commit` });

    // Create a second session
    const cpcId = seedApprovedCpc('cpc_test_approved_2');
    const s2Res = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_proof_2',
        input_object_key: 'masters/input/proof_test_2.tiff',
        input_sha256: repeatHex('d'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    const session2Id = s2Res.json().data.id;

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: session2Id, recipe_id: recipeId },
    });
    assert.equal(res.statusCode, 400);
    assert.ok(res.json().error.includes('mismatch'));
  });
});

// ── Full Chain ─────────────────────────────────────────────────────────

describe('Full proof renderer chain', () => {
  it('create recipe → commit → proof render → verify render row', async () => {
    const { sessionId } = await seedSessionWithGraph();

    // Step 1: Create recipe
    const rcpRes = await app.inject({ method: 'POST', url: `/admin/cms/sessions/${sessionId}/edit-recipes` });
    assert.equal(rcpRes.statusCode, 201);
    const recipe = rcpRes.json().data;

    // Verify recipe envelope contents
    const envelope = JSON.parse(recipe.recipe_json);
    assert.equal(envelope.schema, 'cms.edit_recipe.v1');
    assert.equal(envelope.session_id, sessionId);
    assert.ok(envelope.graph_sha256);
    assert.ok(envelope.graph_id);

    // Step 2: Commit recipe
    const commitRes = await app.inject({ method: 'POST', url: `/admin/cms/edit-recipes/${recipe.id}/commit` });
    assert.equal(commitRes.statusCode, 200);
    assert.equal(commitRes.json().data.status, 'committed');

    // Step 3: Queue proof render
    const proofRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/renders/proof',
      payload: { session_id: sessionId, recipe_id: recipe.id },
    });
    assert.equal(proofRes.statusCode, 201);
    const render = proofRes.json().data.render;

    // Step 4: Verify render row in DB
    assert.equal(render.kind, 'proof');
    assert.equal(render.status, 'queued');
    assert.equal(render.recipe_id, recipe.id);
    assert.ok(render.render_fingerprint_sha256);
    assert.equal(render.graph_sha256, envelope.graph_sha256);

    // Step 5: Verify fingerprint integrity
    const verifyRes = await app.inject({ method: 'GET', url: `/cms/renders/${render.id}/verify` });
    assert.equal(verifyRes.statusCode, 200);
    const verify = verifyRes.json();
    assert.ok(verify.ok);
    assert.equal(verify.data.status, 'match');
    assert.equal(verify.data.ok, true);

    // Step 6: Session status should be 'rendering'
    const sessionRes = await app.inject({ method: 'GET', url: `/cms/sessions/${sessionId}` });
    assert.equal(sessionRes.json().data.status, 'rendering');
  });
});
