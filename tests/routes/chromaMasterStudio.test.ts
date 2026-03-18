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

const ADOBE_RGB_1998_PROFILE_REF = (
  process.env.CMS_ADOBE_RGB_1998_ICC_PATH?.trim()
  || '/Users/marshallnorriscott/Desktop/Adobe ICC Profiles (bundler)/RGB/AdobeRGB1998.icc'
);

function seedApprovedCpc(cpcId = 'cpc_test_approved') {
  const now = new Date().toISOString();
  const profileSha = repeatHex('a');

  db.prepare(`
    INSERT INTO profiles (
      sha256, label, kind, bytes, object_key, approval_state,
      uploaded_by, uploaded_at, approved_by, approved_at
    ) VALUES (?, ?, 'icc_rgb', ?, ?, 'approved', ?, ?, ?, ?)
  `).run(
    profileSha,
    'Test ICC',
    1234,
    `profiles/${profileSha}.icc`,
    'tester',
    now,
    'tester',
    now,
  );

  db.prepare(`
    INSERT INTO cpc (
      id, label, working_space, output_profile_sha256, approval_state,
      created_by, created_at, approved_by, approved_at
    ) VALUES (?, ?, 'AdobeRGB1998', ?, 'approved', ?, ?, ?, ?)
  `).run(
    cpcId,
    `Policy ${cpcId}`,
    profileSha,
    'tester',
    now,
    'tester',
    now,
  );

  return cpcId;
}

const SAMPLE_GRAPH = {
  schema: 'cms.edit_graph.v1',
  seed: 12345,
  ops: [
    { op: 'white_balance', params: { temp: 5000, tint: 0 } },
    { op: 'exposure', params: { ev: 0.2 } },
    { op: 'crop', params: { enabled: false, x: 0, y: 0, w: 0, h: 0 } },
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
  db.prepare('DELETE FROM cms_scorecards').run();
  db.prepare('DELETE FROM cms_measurements').run();
  db.prepare('DELETE FROM cms_evidence_links').run();
  db.prepare('DELETE FROM cms_evidence').run();
  db.prepare('DELETE FROM cms_master_manifests').run();
  db.prepare('DELETE FROM cms_renders').run();
  db.prepare('DELETE FROM cms_edit_graphs').run();
  db.prepare('DELETE FROM cms_sessions').run();
  db.prepare('DELETE FROM cms_color_specs').run();
  db.prepare('DELETE FROM cms_metrics_packs').run();
  db.prepare('DELETE FROM cpc').run();
  db.prepare('DELETE FROM profiles').run();
  db.prepare('DELETE FROM efos_color_pipeline_configs').run();
});

describe('Chroma Master Studio routes', () => {
  it('creates session, graph, and queues preview/export', async () => {
    const cpcId = seedApprovedCpc();

    const createSessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_test_1',
        input_object_key: 'masters/input/asset_test_1.tiff',
        input_sha256: repeatHex('f'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });

    assert.equal(createSessionRes.statusCode, 201);
    const sessionBody = createSessionRes.json();
    assert.equal(sessionBody.ok, true);
    assert.match(sessionBody.data.session_id, /^cms_/);
    const sessionId = sessionBody.data.session_id as string;

    const graphRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: SAMPLE_GRAPH,
    });

    assert.equal(graphRes.statusCode, 201);
    const graphBody = graphRes.json();
    assert.equal(graphBody.ok, true);
    assert.equal(graphBody.data.version, 1);
    assert.equal(graphBody.data.duplicate, false);

    const duplicateGraphRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: SAMPLE_GRAPH,
    });

    assert.equal(duplicateGraphRes.statusCode, 201);
    const duplicateBody = duplicateGraphRes.json();
    assert.equal(duplicateBody.data.duplicate, true);

    const graphSha = graphBody.data.graph_sha256 as string;

    const previewRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: {
        graph_sha256: graphSha,
        size: '1024',
      },
    });

    assert.equal(previewRes.statusCode, 200);
    const previewBody = previewRes.json();
    assert.equal(previewBody.ok, true);
    assert.equal(previewBody.data.kind, 'preview');
    assert.equal(previewBody.data.deduped, false);
    const previewRenderId = previewBody.data.render_id as string;

    const previewDedupedRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: {
        graph_sha256: graphSha,
        size: '1024',
      },
    });

    assert.equal(previewDedupedRes.statusCode, 200);
    const previewDedupedBody = previewDedupedRes.json();
    assert.equal(previewDedupedBody.ok, true);
    assert.equal(previewDedupedBody.data.deduped, true);
    assert.equal(previewDedupedBody.data.render_id, previewRenderId);

    const exportRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/export`,
      payload: {
        graph_sha256: graphSha,
        export_spec: {
          schema: 'cms.export_spec.v1',
          format: 'tiff',
          bit_depth: 16,
          color_space: 'AdobeRGB1998',
          embed_icc_profile_sha256: repeatHex('1'),
          dpi: { x: 300, y: 300 },
          resample: { enabled: false },
          no_stretch: true,
        },
      },
    });

    assert.equal(exportRes.statusCode, 200);
    const exportBody = exportRes.json();
    assert.equal(exportBody.ok, true);
    assert.equal(exportBody.data.kind, 'master');
    assert.equal(exportBody.data.deduped, false);
    const exportRenderId = exportBody.data.render_id as string;

    const exportDedupedRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/export`,
      payload: {
        graph_sha256: graphSha,
        export_spec: {
          schema: 'cms.export_spec.v1',
          format: 'tiff',
          bit_depth: 16,
          color_space: 'AdobeRGB1998',
          embed_icc_profile_sha256: repeatHex('1'),
          dpi: { x: 300, y: 300 },
          resample: { enabled: false },
          no_stretch: true,
        },
      },
    });

    assert.equal(exportDedupedRes.statusCode, 200);
    const exportDedupedBody = exportDedupedRes.json();
    assert.equal(exportDedupedBody.ok, true);
    assert.equal(exportDedupedBody.data.deduped, true);
    assert.equal(exportDedupedBody.data.render_id, exportRenderId);

    const adminDetailRes = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}`,
    });

    assert.equal(adminDetailRes.statusCode, 200);
    const adminBody = adminDetailRes.json();
    assert.equal(adminBody.ok, true);
    assert.equal(adminBody.data.session.id, sessionId);
    assert.equal(adminBody.data.graphs.length, 1);
    assert.equal(adminBody.data.renders.length, 2);
  });

  it('accepts frontend graph shapes and canonicalizes op params for proof parity', async () => {
    const cpcId = seedApprovedCpc();

    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_ui_graph_1',
        input_object_key: 'masters/input/asset_ui_graph_1.tiff',
        input_sha256: repeatHex('d'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    const sessionId = sessionRes.json().data.session_id as string;

    const uiGraph = {
      working_space: 'AdobeRGB1998',
      ops: [
        { op: 'white_balance', params: { mode: 'temp', temperature: 5200, tint: 8 } },
        { op: 'levels', params: { black_point: 10, white_point: 245, midtone: 1.2 } },
        { op: 'crop', params: { mode: 'free', rect_norm: { x: 0.1, y: 0.2, w: 0.7, h: 0.6 } } },
        {
          op: 'hsl',
          params: {
            red: { hue: 12, saturation: -18, lightness: 6 },
            blue: { hue: -8, saturation: 14, lightness: 0 },
          },
        },
        { op: 'reproduction', params: { response: 'reproduction', working_space: 'adobe_rgb_1998' } },
      ],
    };

    const graphRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: uiGraph,
    });

    assert.equal(graphRes.statusCode, 201);
    const graphId = graphRes.json().data.graph_id as string;

    const getGraphRes = await app.inject({
      method: 'GET',
      url: `/cms/graphs/${graphId}`,
    });
    assert.equal(getGraphRes.statusCode, 200);
    const graphPayload = getGraphRes.json().data.graph as any;
    assert.equal(graphPayload.working_space, 'AdobeRGB1998');

    const wb = graphPayload.ops.find((op: any) => op.op === 'white_balance')?.params;
    assert.equal(wb.temp_k, 5200);
    assert.equal(wb.temperature, 5200);
    assert.equal(wb.tint, 8);

    const levels = graphPayload.ops.find((op: any) => op.op === 'levels')?.params;
    assert.equal(levels.black_point, 10);
    assert.equal(levels.white_point, 245);
    assert.equal(levels.midtone, 1.2);
    assert.equal(Math.round(levels.black_in * 255), 10);
    assert.equal(Math.round(levels.white_in * 255), 245);
    assert.equal(levels.gamma, 1.2);

    const crop = graphPayload.ops.find((op: any) => op.op === 'crop')?.params;
    assert.equal(crop.enabled, true);
    assert.deepEqual(crop.rect_norm, { x: 0.1, y: 0.2, w: 0.7, h: 0.6 });
    assert.deepEqual(crop.rect, { x: 0.1, y: 0.2, w: 0.7, h: 0.6 });

    const hsl = graphPayload.ops.find((op: any) => op.op === 'hsl')?.params;
    assert.deepEqual(hsl.red, { hue: 12, saturation: -18, lightness: 6 });
    assert.deepEqual(hsl.blue, { hue: -8, saturation: 14, lightness: 0 });

    const reproduction = graphPayload.ops.find((op: any) => op.op === 'reproduction')?.params;
    assert.equal(reproduction.working_space, 'adobe_rgb_1998');
    assert.equal(reproduction.working_space_profile_ref, ADOBE_RGB_1998_PROFILE_REF);
    assert.equal(reproduction.response, 'reproduction');

    const parityRes = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}/parity`,
    });
    assert.equal(parityRes.statusCode, 200);
    const parity = parityRes.json().data;
    assert.equal(parity.parity, 'preview_only');
    assert.ok((parity.ops.preview_only as string[]).includes('reproduction'));
    assert.equal((parity.ops.unknown as string[]).length, 0);
  });

  it('keeps Hasselblad reproduction spaces unbound to ICC until profiles are provided', async () => {
    const cpcId = seedApprovedCpc();

    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_repro_hasselblad_1',
        input_object_key: 'masters/input/asset_repro_hasselblad_1.tiff',
        input_sha256: repeatHex('e'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    const sessionId = sessionRes.json().data.session_id as string;

    const graphRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: {
        working_space: 'AdobeRGB1998',
        ops: [
          { op: 'reproduction', params: { working_space: 'hasselblad_lstar_rgb', response: 'reproduction' } },
        ],
      },
    });

    assert.equal(graphRes.statusCode, 201);
    const graphId = graphRes.json().data.graph_id as string;

    const getGraphRes = await app.inject({
      method: 'GET',
      url: `/cms/graphs/${graphId}`,
    });
    assert.equal(getGraphRes.statusCode, 200);
    const graphPayload = getGraphRes.json().data.graph as any;
    const reproduction = graphPayload.ops.find((op: any) => op.op === 'reproduction')?.params;
    assert.equal(reproduction.working_space, 'hasselblad_lstar_rgb');
    assert.equal(reproduction.working_space_profile_ref, null);
  });

  it('blocks master export when graph contains preview-only ops', async () => {
    const cpcId = seedApprovedCpc();

    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_export_guard_1',
        input_object_key: 'masters/input/asset_export_guard_1.tiff',
        input_sha256: repeatHex('b'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    const sessionId = sessionRes.json().data.session_id as string;

    const graphRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: {
        working_space: 'AdobeRGB1998',
        ops: [
          { op: 'exposure', params: { ev: 0.25 } },
          { op: 'hsl', params: { red: { hue: 10, saturation: 5, lightness: 0 } } },
        ],
      },
    });

    assert.equal(graphRes.statusCode, 201);
    const graphSha = graphRes.json().data.graph_sha256 as string;

    const exportRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/export`,
      payload: {
        graph_sha256: graphSha,
        export_spec: {
          schema: 'cms.export_spec.v1',
          format: 'tiff',
          bit_depth: 16,
          color_space: 'AdobeRGB1998',
          embed_icc_profile_sha256: repeatHex('a'),
          dpi: { x: 300, y: 300 },
          resample: { enabled: false },
          no_stretch: true,
        },
      },
    });

    assert.equal(exportRes.statusCode, 409);
    const body = exportRes.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'cms.export.preview_only_ops');
  });

  it('normalizes legacy split-map HSL params into channel objects', async () => {
    const cpcId = seedApprovedCpc();

    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_hsl_legacy_1',
        input_object_key: 'masters/input/asset_hsl_legacy_1.tiff',
        input_sha256: repeatHex('c'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    const sessionId = sessionRes.json().data.session_id as string;

    const graphRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: {
        working_space: 'AdobeRGB1998',
        ops: [
          {
            op: 'hsl',
            params: {
              hue: { red: 14 },
              sat: { red: -22 },
              lum: { red: 7 },
            },
          },
        ],
      },
    });

    assert.equal(graphRes.statusCode, 201);
    const graphId = graphRes.json().data.graph_id as string;

    const getGraphRes = await app.inject({
      method: 'GET',
      url: `/cms/graphs/${graphId}`,
    });
    assert.equal(getGraphRes.statusCode, 200);
    const graphPayload = getGraphRes.json().data.graph as any;
    const hsl = graphPayload.ops.find((op: any) => op.op === 'hsl')?.params;
    assert.deepEqual(hsl.red, { hue: 14, saturation: -22, lightness: 7 });
  });

  it('verifies render fingerprint for preview render', async () => {
    const cpcId = seedApprovedCpc();

    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_verify_1',
        input_object_key: 'masters/input/asset_verify_1.tiff',
        input_sha256: repeatHex('f'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    const sessionId = sessionRes.json().data.session_id;

    const graphRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: SAMPLE_GRAPH,
    });
    const graphSha = graphRes.json().data.graph_sha256;

    const previewRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: { graph_sha256: graphSha, size: '1024' },
    });
    const renderId = previewRes.json().data.render_id;

    // Verify the render fingerprint
    const verifyRes = await app.inject({
      method: 'GET',
      url: `/cms/renders/${renderId}/verify`,
    });
    assert.equal(verifyRes.statusCode, 200);
    const body = verifyRes.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.ok, true);
    assert.equal(body.data.status, 'match');
    assert.ok(body.data.stored_fp);
    assert.ok(body.data.expected_fp);
    assert.equal(body.data.stored_fp, body.data.expected_fp);
    assert.equal(body.data.mismatch_reason_code, null);
  });

  it('verifies render fingerprint for master export', async () => {
    const cpcId = seedApprovedCpc();

    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_verify_2',
        input_object_key: 'masters/input/asset_verify_2.tiff',
        input_sha256: repeatHex('e'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    const sessionId = sessionRes.json().data.session_id;

    const graphRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: SAMPLE_GRAPH,
    });
    const graphSha = graphRes.json().data.graph_sha256;

    const exportRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/export`,
      payload: {
        graph_sha256: graphSha,
        export_spec: {
          schema: 'cms.export_spec.v1',
          format: 'tiff',
          bit_depth: 16,
          color_space: 'AdobeRGB1998',
          embed_icc_profile_sha256: repeatHex('1'),
          dpi: { x: 300, y: 300 },
          resample: { enabled: false },
          no_stretch: true,
        },
      },
    });
    const renderId = exportRes.json().data.render_id;

    const verifyRes = await app.inject({
      method: 'GET',
      url: `/cms/renders/${renderId}/verify`,
    });
    assert.equal(verifyRes.statusCode, 200);
    const body = verifyRes.json();
    assert.equal(body.data.ok, true);
    assert.equal(body.data.status, 'match');
    assert.equal(body.data.stored_fp, body.data.expected_fp);
  });

  it('detects tampered render fingerprint', async () => {
    const cpcId = seedApprovedCpc();

    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_verify_3',
        input_object_key: 'masters/input/asset_verify_3.tiff',
        input_sha256: repeatHex('d'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    const sessionId = sessionRes.json().data.session_id;

    const graphRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: SAMPLE_GRAPH,
    });
    const graphSha = graphRes.json().data.graph_sha256;

    const previewRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: { graph_sha256: graphSha, size: '1024' },
    });
    const renderId = previewRes.json().data.render_id;

    // Tamper with the stored fingerprint
    db.prepare('UPDATE cms_renders SET render_fingerprint_sha256 = ? WHERE id = ?')
      .run(repeatHex('0'), renderId);

    const verifyRes = await app.inject({
      method: 'GET',
      url: `/cms/renders/${renderId}/verify`,
    });
    assert.equal(verifyRes.statusCode, 200);
    const body = verifyRes.json();
    assert.equal(body.data.ok, false);
    assert.equal(body.data.status, 'mismatch');
    assert.equal(body.data.mismatch_reason_code, 'cms.render.fingerprint.mismatch');
    assert.notEqual(body.data.stored_fp, body.data.expected_fp);
  });

  it('reports missing fingerprint', async () => {
    const cpcId = seedApprovedCpc();

    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_verify_4',
        input_object_key: 'masters/input/asset_verify_4.tiff',
        input_sha256: repeatHex('c'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    const sessionId = sessionRes.json().data.session_id;

    const graphRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/graphs`,
      payload: SAMPLE_GRAPH,
    });
    const graphSha = graphRes.json().data.graph_sha256;

    const previewRes = await app.inject({
      method: 'POST',
      url: `/cms/sessions/${sessionId}/render/preview`,
      payload: { graph_sha256: graphSha, size: '1024' },
    });
    const renderId = previewRes.json().data.render_id;

    // Null out the stored fingerprint
    db.prepare('UPDATE cms_renders SET render_fingerprint_sha256 = NULL WHERE id = ?')
      .run(renderId);

    const verifyRes = await app.inject({
      method: 'GET',
      url: `/cms/renders/${renderId}/verify`,
    });
    assert.equal(verifyRes.statusCode, 200);
    const body = verifyRes.json();
    assert.equal(body.data.ok, false);
    assert.equal(body.data.status, 'missing');
    assert.equal(body.data.mismatch_reason_code, 'cms.render.fingerprint.missing');
  });

  it('returns 404 for non-existent render verify', async () => {
    const verifyRes = await app.inject({
      method: 'GET',
      url: '/cms/renders/cms_render_nonexistent/verify',
    });
    assert.equal(verifyRes.statusCode, 404);
  });

  // ── Evidence Store + Attach ─────────────────────────────────────────────

  it('stores evidence and retrieves it by id', async () => {
    const storeRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/evidence',
      payload: {
        kind: 'cms_verify_bundle',
        subject_type: 'cms_session',
        subject_id: 'sess_test_1',
        evidence_json: { schema: 'cms.verify_bundle.v1', data: 'test' },
        attest: false,
      },
    });

    assert.equal(storeRes.statusCode, 201);
    const storeBody = storeRes.json();
    assert.equal(storeBody.ok, true);
    assert.ok(storeBody.data.evidence_id);
    assert.ok(storeBody.data.evidence_sha256);

    const evidenceId = storeBody.data.evidence_id;

    // Retrieve by ID
    const getRes = await app.inject({
      method: 'GET',
      url: `/admin/cms/evidence/${evidenceId}`,
    });

    assert.equal(getRes.statusCode, 200);
    const getBody = getRes.json();
    assert.equal(getBody.ok, true);
    assert.equal(getBody.data.id, evidenceId);
    assert.equal(getBody.data.kind, 'cms_verify_bundle');
    assert.equal(getBody.data.subject_type, 'cms_session');
    assert.equal(getBody.data.subject_id, 'sess_test_1');
  });

  it('stores attested evidence with attestation_id', async () => {
    const storeRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/evidence',
      payload: {
        kind: 'forensic_export',
        subject_type: 'incident',
        subject_id: 'inc_123',
        evidence_json: { mismatches: [{ render_id: 'r1' }] },
        attest: true,
      },
    });

    assert.equal(storeRes.statusCode, 201);
    const body = storeRes.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.attestation_id, 'attestation_id should be set when attest=true');
  });

  it('attaches evidence to a link and lists by link', async () => {
    // Store evidence first
    const storeRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/evidence',
      payload: {
        kind: 'cms_verify_bundle',
        subject_type: 'cms_session',
        subject_id: 'sess_attach_1',
        evidence_json: { test: true },
      },
    });
    const evidenceId = storeRes.json().data.evidence_id;

    // Attach to a link
    const attachRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/evidence/${evidenceId}/attach`,
      payload: {
        link_type: 'incident',
        link_id: 'inc_456',
      },
    });

    assert.equal(attachRes.statusCode, 201);
    const attachBody = attachRes.json();
    assert.equal(attachBody.ok, true);
    assert.ok(attachBody.data.link_id);

    // List by link
    const listRes = await app.inject({
      method: 'GET',
      url: '/admin/cms/evidence/by-link?link_type=incident&link_id=inc_456',
    });

    assert.equal(listRes.statusCode, 200);
    const listBody = listRes.json();
    assert.equal(listBody.ok, true);
    assert.ok(Array.isArray(listBody.data.items));
    assert.equal(listBody.data.items.length, 1);
    assert.equal(listBody.data.items[0].evidence_id, evidenceId);
    assert.equal(listBody.data.items[0].kind, 'cms_verify_bundle');
  });

  it('returns empty list for unlinked evidence', async () => {
    const listRes = await app.inject({
      method: 'GET',
      url: '/admin/cms/evidence/by-link?link_type=incident&link_id=nonexistent',
    });

    assert.equal(listRes.statusCode, 200);
    const body = listRes.json();
    assert.equal(body.data.items.length, 0);
  });

  it('rejects attach for non-existent evidence', async () => {
    const attachRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/evidence/ev_nonexistent/attach',
      payload: {
        link_type: 'incident',
        link_id: 'inc_789',
      },
    });

    assert.equal(attachRes.statusCode, 404);
  });

  it('rejects evidence store with missing fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/evidence',
      payload: { kind: 'test' },
    });

    assert.equal(res.statusCode, 400);
  });

  it('rejects attach with missing link_type/link_id', async () => {
    // Store evidence first
    const storeRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/evidence',
      payload: {
        kind: 'test',
        subject_type: 'cms_session',
        subject_id: 'sess_1',
        evidence_json: {},
      },
    });
    const evidenceId = storeRes.json().data.evidence_id;

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/evidence/${evidenceId}/attach`,
      payload: { link_type: 'incident' },
    });

    assert.equal(res.statusCode, 400);
  });

  it('returns 404 for non-existent evidence by id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/cms/evidence/ev_does_not_exist',
    });

    assert.equal(res.statusCode, 404);
  });

  it('rejects by-link query with missing params', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/cms/evidence/by-link?link_type=incident',
    });

    assert.equal(res.statusCode, 400);
  });

  it('rejects session creation when cpc is missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_test_2',
        input_object_key: 'masters/input/asset_test_2.tiff',
        input_sha256: repeatHex('f'),
        input_mime: 'image/tiff',
        cpc_id: 'cpc_missing',
      },
    });

    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'cpc.not_found');
  });

  // ── Metrics Packs ─────────────────────────────────────────────────────

  it('creates a draft metrics pack', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: {
        name: 'Test Pack',
        description: 'Unit test pack',
        de00_mean_max: 2.0,
        de00_p95_max: 4.0,
        de00_max_max: 6.0,
      },
    });

    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.match(body.data.id, /^cmp_/);
    assert.equal(body.data.name, 'Test Pack');
    assert.equal(body.data.status, 'draft');
    assert.equal(body.data.de00_mean_max, 2.0);
    assert.equal(body.data.pack_hash, null);
  });

  it('activates a draft metrics pack', async () => {
    // Create draft
    const createRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { name: 'Activate Test' },
    });
    const packId = createRes.json().data.id;

    // Activate
    const activateRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { action: 'activate', pack_id: packId },
    });

    assert.equal(activateRes.statusCode, 200);
    const body = activateRes.json();
    assert.equal(body.data.status, 'active');
    assert.ok(body.data.pack_hash, 'pack_hash should be set after activation');
  });

  it('retires an active metrics pack', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { name: 'Retire Test' },
    });
    const packId = createRes.json().data.id;

    await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { action: 'activate', pack_id: packId },
    });

    const retireRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { action: 'retire', pack_id: packId },
    });

    assert.equal(retireRes.statusCode, 200);
    assert.equal(retireRes.json().data.status, 'retired');
  });

  // ── Measurements + Scorecards ─────────────────────────────────────────

  // Golden fixture: 24 ColorChecker patches with small known deviations
  const GOLDEN_PATCHES = [
    // Neutral patches (grays) — used for neutrality + TRC
    { ref_L: 95.19, ref_a: -1.03, ref_b: 2.93, meas_L: 95.00, meas_a: -0.80, meas_b: 3.10, is_neutral: true, is_trc: true },
    { ref_L: 81.29, ref_a: -0.57, ref_b: 0.44, meas_L: 81.50, meas_a: -0.40, meas_b: 0.60, is_neutral: true, is_trc: true },
    { ref_L: 66.89, ref_a: -0.75, ref_b: -0.06, meas_L: 67.10, meas_a: -0.50, meas_b: 0.10, is_neutral: true, is_trc: true },
    { ref_L: 50.76, ref_a: -0.13, ref_b: 0.14, meas_L: 51.00, meas_a: 0.10, meas_b: 0.30, is_neutral: true, is_trc: true },
    { ref_L: 35.66, ref_a: -0.42, ref_b: -1.23, meas_L: 35.90, meas_a: -0.20, meas_b: -1.00, is_neutral: true, is_trc: true },
    { ref_L: 20.64, ref_a: 0.07, ref_b: -0.46, meas_L: 20.80, meas_a: 0.20, meas_b: -0.30, is_neutral: true, is_trc: true },
    // Chromatic patches
    { ref_L: 37.97, ref_a: 13.55, ref_b: 14.06, meas_L: 38.20, meas_a: 13.80, meas_b: 14.30 },
    { ref_L: 65.70, ref_a: 18.13, ref_b: 17.81, meas_L: 65.90, meas_a: 18.40, meas_b: 18.00 },
    { ref_L: 49.93, ref_a: -4.88, ref_b: -21.93, meas_L: 50.10, meas_a: -4.60, meas_b: -21.70 },
    { ref_L: 43.14, ref_a: -13.10, ref_b: 21.91, meas_L: 43.30, meas_a: -12.90, meas_b: 22.10 },
    { ref_L: 55.11, ref_a: 8.84, ref_b: -25.40, meas_L: 55.30, meas_a: 9.10, meas_b: -25.20 },
    { ref_L: 70.72, ref_a: -33.40, ref_b: -0.20, meas_L: 70.90, meas_a: -33.20, meas_b: 0.00 },
    { ref_L: 62.66, ref_a: 36.07, ref_b: 57.10, meas_L: 62.80, meas_a: 36.30, meas_b: 57.30 },
    { ref_L: 40.02, ref_a: 10.41, ref_b: -45.96, meas_L: 40.20, meas_a: 10.60, meas_b: -45.70 },
    { ref_L: 51.12, ref_a: 48.24, ref_b: 16.25, meas_L: 51.30, meas_a: 48.50, meas_b: 16.40 },
    { ref_L: 30.33, ref_a: 22.98, ref_b: -21.59, meas_L: 30.50, meas_a: 23.20, meas_b: -21.40 },
    { ref_L: 72.53, ref_a: -23.71, ref_b: 57.26, meas_L: 72.70, meas_a: -23.50, meas_b: 57.50 },
    { ref_L: 71.94, ref_a: 19.36, ref_b: 67.86, meas_L: 72.10, meas_a: 19.60, meas_b: 68.10 },
    { ref_L: 28.78, ref_a: 14.18, ref_b: -50.30, meas_L: 29.00, meas_a: 14.40, meas_b: -50.10 },
    { ref_L: 55.26, ref_a: -38.34, ref_b: 31.37, meas_L: 55.40, meas_a: -38.10, meas_b: 31.60 },
    { ref_L: 42.10, ref_a: 53.38, ref_b: 28.19, meas_L: 42.30, meas_a: 53.60, meas_b: 28.40 },
    { ref_L: 81.73, ref_a: 4.04, ref_b: 79.82, meas_L: 81.90, meas_a: 4.20, meas_b: 80.00 },
    { ref_L: 51.94, ref_a: 49.99, ref_b: -14.57, meas_L: 52.10, meas_a: 50.20, meas_b: -14.40 },
    { ref_L: 51.04, ref_a: -28.63, ref_b: -28.64, meas_L: 51.20, meas_a: -28.40, meas_b: -28.40 },
  ];

  function seedActiveMetricsPack(packId = 'cmp_test_active') {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_metrics_packs (id, name, status,
        de00_mean_max, de00_p95_max, de00_max_max,
        neutral_mean_max, neutral_max_max,
        trc_rmse_max, trc_max_deviation,
        pack_hash, created_by, created_at, updated_at)
      VALUES (?, 'Test Active Pack', 'active',
        1.5, 3.0, 5.0,
        1.0, 2.0,
        2.0, 4.0,
        'testhash', ?, ?, ?)
    `).run(packId, 'tester', now, now);
    return packId;
  }

  function seedSessionForMeasurements() {
    const cpcId = seedApprovedCpc();
    const now = new Date().toISOString();
    const sessionId = 'cms_test_meas_session';
    db.prepare(`
      INSERT INTO cms_sessions (id, asset_id, input_object_key, input_sha256, input_mime,
        policy_id, cpc_id, cpc_snapshot_json, cpc_snapshot_sha256, status, created_by, created_at, updated_at)
      VALUES (?, 'asset_meas', 'masters/input/meas.tiff', ?, 'image/tiff',
        ?, ?, '{}', ?, 'draft', 'tester', ?, ?)
    `).run(sessionId, repeatHex('b'), cpcId, cpcId, repeatHex('c'), now, now);
    return sessionId;
  }

  it('ingests a valid measurement', async () => {
    const sessionId = seedSessionForMeasurements();
    seedActiveMetricsPack();

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: {
        chart_type: 'ColorChecker24',
        patches: GOLDEN_PATCHES,
      },
    });

    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.match(body.data.id, /^cmm_/);
    assert.equal(body.data.session_id, sessionId);
    assert.equal(body.data.chart_type, 'ColorChecker24');
    assert.equal(body.data.patch_count, 24);
    assert.ok(body.data.patches_sha256);
  });

  it('rejects measurement with invalid chart_type', async () => {
    const sessionId = seedSessionForMeasurements();

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: {
        chart_type: 'SpyderCheckr',
        patches: GOLDEN_PATCHES,
      },
    });

    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
  });

  it('deduplicates measurement by patches_sha256', async () => {
    const sessionId = seedSessionForMeasurements();
    seedActiveMetricsPack();

    const res1 = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: GOLDEN_PATCHES },
    });
    assert.equal(res1.statusCode, 201);
    const id1 = res1.json().data.id;

    const res2 = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: GOLDEN_PATCHES },
    });
    assert.equal(res2.statusCode, 200);
    assert.equal(res2.json().data.duplicate, true);
    assert.equal(res2.json().data.id, id1);
  });

  it('lists measurements for session', async () => {
    const sessionId = seedSessionForMeasurements();
    seedActiveMetricsPack();

    await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: GOLDEN_PATCHES },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.items.length, 1);
    assert.equal(body.data.items[0].chart_type, 'ColorChecker24');
  });

  it('computes scorecard from measurement', async () => {
    const sessionId = seedSessionForMeasurements();
    const packId = seedActiveMetricsPack();

    const measRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: GOLDEN_PATCHES },
    });
    const measurementId = measRes.json().data.id;

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measurementId },
    });

    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.match(body.data.id, /^cmsc_/);
    assert.equal(body.data.session_id, sessionId);
    assert.equal(body.data.metrics_pack_id, packId);
    assert.equal(typeof body.data.de00_mean, 'number');
    assert.equal(typeof body.data.de00_max, 'number');
    assert.equal(typeof body.data.passed, 'number');
    assert.ok(body.data.scorecard_hash);
  });

  it('evaluates scorecard pass/fail correctly', async () => {
    const sessionId = seedSessionForMeasurements();
    // Create a very strict pack that should fail
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_metrics_packs (id, name, status,
        de00_mean_max, de00_p95_max, de00_max_max,
        neutral_mean_max, neutral_max_max,
        trc_rmse_max, trc_max_deviation,
        pack_hash, created_by, created_at, updated_at)
      VALUES ('cmp_strict', 'Strict', 'active',
        0.1, 0.2, 0.3,
        0.1, 0.2,
        0.05, 0.1,
        'stricthash', 'tester', ?, ?)
    `).run(now, now);

    const measRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: GOLDEN_PATCHES },
    });
    const measurementId = measRes.json().data.id;

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measurementId, metrics_pack_id: 'cmp_strict' },
    });

    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.data.passed, 0, 'Should fail with very strict thresholds');
  });

  it('scorecard is deterministic (same input = same hash)', async () => {
    const sessionId = seedSessionForMeasurements();
    const packId = seedActiveMetricsPack();

    const measRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: GOLDEN_PATCHES },
    });
    const measurementId = measRes.json().data.id;

    const res1 = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measurementId },
    });
    const hash1 = res1.json().data.scorecard_hash;

    // Second call should return duplicate with same hash
    const res2 = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measurementId },
    });

    assert.equal(res2.statusCode, 200);
    assert.equal(res2.json().data.duplicate, true);
    assert.equal(res2.json().data.scorecard_hash, hash1);
  });

  it('full integration: session → measurement → scorecard', async () => {
    const cpcId = seedApprovedCpc();
    seedActiveMetricsPack();

    // Create session via API
    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_e2e',
        input_object_key: 'masters/input/e2e.tiff',
        input_sha256: repeatHex('a'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    assert.equal(sessionRes.statusCode, 201);
    const sessionId = sessionRes.json().data.session_id;

    // Ingest measurement
    const measRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: GOLDEN_PATCHES },
    });
    assert.equal(measRes.statusCode, 201);
    const measurementId = measRes.json().data.id;

    // Session should have metrics_pack_id frozen
    const detailRes = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}`,
    });
    assert.equal(detailRes.statusCode, 200);
    assert.ok(detailRes.json().data.session.metrics_pack_id, 'metrics_pack_id should be frozen on session');

    // Compute scorecard
    const scRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measurementId },
    });
    assert.equal(scRes.statusCode, 201);
    const scorecard = scRes.json().data;
    assert.equal(typeof scorecard.passed, 'number');
    assert.ok(scorecard.scorecard_hash);

    // List scorecards
    const listRes = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}/scorecards`,
    });
    assert.equal(listRes.statusCode, 200);
    assert.equal(listRes.json().data.items.length, 1);

    // List measurements
    const measListRes = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
    });
    assert.equal(measListRes.statusCode, 200);
    assert.equal(measListRes.json().data.items.length, 1);
  });

  // ── Color Specs ───────────────────────────────────────────────────────

  it('creates a draft color spec', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/color-specs',
      payload: {
        name: 'Test Print Spec',
        working_space: 'lab_d50',
        illuminant: 'D50',
        observer: '2deg',
        intent: 'print',
      },
    });

    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.match(body.data.id, /^csp_/);
    assert.equal(body.data.name, 'Test Print Spec');
    assert.equal(body.data.status, 'draft');
    assert.equal(body.data.working_space, 'lab_d50');
    assert.equal(body.data.illuminant, 'D50');
    assert.equal(body.data.intent, 'print');
    assert.equal(body.data.spec_hash, null);
  });

  it('activates a draft color spec with immutability hash', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/color-specs',
      payload: { name: 'Activate Spec', working_space: 'AdobeRGB1998' },
    });
    const specId = createRes.json().data.id;

    const activateRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/color-specs',
      payload: { action: 'activate', spec_id: specId },
    });

    assert.equal(activateRes.statusCode, 200);
    const body = activateRes.json();
    assert.equal(body.data.status, 'active');
    assert.ok(body.data.spec_hash, 'spec_hash should be set after activation');
  });

  it('retires an active color spec', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/color-specs',
      payload: { name: 'Retire Spec', working_space: 'ProPhotoRGB' },
    });
    const specId = createRes.json().data.id;

    await app.inject({
      method: 'POST',
      url: '/admin/cms/color-specs',
      payload: { action: 'activate', spec_id: specId },
    });

    const retireRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/color-specs',
      payload: { action: 'retire', spec_id: specId },
    });

    assert.equal(retireRes.statusCode, 200);
    assert.equal(retireRes.json().data.status, 'retired');
  });

  it('rejects invalid intent on color spec', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/color-specs',
      payload: { name: 'Bad', working_space: 'lab_d50', intent: 'web' },
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.json().ok, false);
  });

  it('lists color specs by status', async () => {
    // Create and activate a spec
    const createRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/color-specs',
      payload: { name: 'Filter Spec', working_space: 'lab_d50' },
    });
    const specId = createRes.json().data.id;

    await app.inject({
      method: 'POST',
      url: '/admin/cms/color-specs',
      payload: { action: 'activate', spec_id: specId },
    });

    const activeRes = await app.inject({
      method: 'GET',
      url: '/admin/cms/color-specs?status=active',
    });
    assert.equal(activeRes.statusCode, 200);
    const items = activeRes.json().data.items;
    assert.ok(items.length >= 1);
    assert.ok(items.every((s: any) => s.status === 'active'));
  });

  it('freezes color_spec_id on session at creation time', async () => {
    // Create and activate a color spec
    const specRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/color-specs',
      payload: { name: 'Freeze Spec', working_space: 'lab_d50' },
    });
    const specId = specRes.json().data.id;
    await app.inject({
      method: 'POST',
      url: '/admin/cms/color-specs',
      payload: { action: 'activate', spec_id: specId },
    });

    // Create session — should auto-freeze active spec
    const cpcId = seedApprovedCpc();
    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_spec_freeze',
        input_object_key: 'masters/input/spec_freeze.tiff',
        input_sha256: repeatHex('9'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
        pipeline_version: 'chroma-cms@1.0.0',
      },
    });

    assert.equal(sessionRes.statusCode, 201);
    const session = sessionRes.json().data;
    assert.equal(session.color_spec_id, specId, 'color_spec_id should be frozen from active spec');
    assert.equal(session.pipeline_version, 'chroma-cms@1.0.0');
  });

  it('propagates color_spec_id to scorecard', async () => {
    // Setup: active spec + active pack + session + measurement
    const specRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/color-specs',
      payload: { name: 'Scorecard Spec', working_space: 'lab_d50' },
    });
    const specId = specRes.json().data.id;
    await app.inject({
      method: 'POST',
      url: '/admin/cms/color-specs',
      payload: { action: 'activate', spec_id: specId },
    });

    seedActiveMetricsPack();
    const cpcId = seedApprovedCpc();

    const sessionRes = await app.inject({
      method: 'POST',
      url: '/cms/sessions',
      payload: {
        asset_id: 'asset_sc_spec',
        input_object_key: 'masters/input/sc_spec.tiff',
        input_sha256: repeatHex('8'),
        input_mime: 'image/tiff',
        cpc_id: cpcId,
      },
    });
    const sessionId = sessionRes.json().data.session_id;

    const measRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: GOLDEN_PATCHES },
    });
    const measurementId = measRes.json().data.id;

    const scRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measurementId },
    });

    assert.equal(scRes.statusCode, 201);
    const scorecard = scRes.json().data;
    assert.equal(scorecard.color_spec_id, specId, 'scorecard should carry color_spec_id from session');
  });
});
