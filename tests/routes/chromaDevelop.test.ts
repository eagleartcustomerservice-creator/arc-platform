import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import chromaDevelopRoutes from '../../dist-app/src/routes/chromaDevelop.js';

const ORG_ID = 'org_chroma_test';
const RAW_SHA = 'a'.repeat(64);

let db: Database;
let app: FastifyInstance;

before(async () => {
  db = migrate();
  db.pragma('foreign_keys = OFF');

  app = Fastify({ logger: false });
  app.decorate('db', db);
  await app.register(chromaDevelopRoutes);
  await app.ready();
});

after(async () => {
  if (app) await app.close();
  if (db) db.close();
});

beforeEach(() => {
  db.prepare('DELETE FROM chroma_render_job_events').run();
  db.prepare('DELETE FROM chroma_render_jobs').run();
  db.prepare('DELETE FROM chroma_renders').run();
  db.prepare('DELETE FROM chroma_edit_recipes').run();
  db.prepare('DELETE FROM chroma_raw_upload_sessions').run();
  db.prepare('DELETE FROM chroma_raw_assets').run();
});

async function createRawAsset(sha256 = RAW_SHA): Promise<string> {
  const initiate = await app.inject({
    method: 'POST',
    url: '/chroma/raw-assets/initiate-upload',
    payload: {
      org_id: ORG_ID,
      filename: 'capture_001.arw',
      mime: 'image/x-sony-arw',
      byte_length: 1024,
      storage_key: 'chroma/raw/capture_001.arw',
      expected_sha256: sha256,
    },
  });

  assert.equal(initiate.statusCode, 200);
  const uploadSessionId = initiate.json().upload_session_id as string;

  const complete = await app.inject({
    method: 'POST',
    url: '/chroma/raw-assets/complete-upload',
    payload: {
      org_id: ORG_ID,
      upload_session_id: uploadSessionId,
      sha256,
      captured_at: '2026-02-20T12:00:00.000Z',
    },
  });

  assert.equal(complete.statusCode, 200);
  return complete.json().id as string;
}

describe('Chroma Develop queue routes', () => {
  it('creates, updates, locks recipes and enqueues idempotent render jobs', async () => {
    const rawAssetId = await createRawAsset();

    const listRawAssets = await app.inject({
      method: 'GET',
      url: `/chroma/raw-assets?org_id=${ORG_ID}&limit=10`,
    });
    assert.equal(listRawAssets.statusCode, 200);
    assert.ok(Array.isArray(listRawAssets.json()));
    assert.ok(listRawAssets.json().some((row: any) => row.id === rawAssetId));

    const createRecipeA = await app.inject({
      method: 'POST',
      url: '/chroma/edit-recipes',
      payload: { org_id: ORG_ID, raw_asset_id: rawAssetId },
    });
    assert.equal(createRecipeA.statusCode, 200);
    const recipeA = createRecipeA.json() as { id: string; recipe_sha256: string };

    const createRecipeB = await app.inject({
      method: 'POST',
      url: '/chroma/edit-recipes',
      payload: { org_id: ORG_ID, raw_asset_id: rawAssetId },
    });
    assert.equal(createRecipeB.statusCode, 200);
    const recipeB = createRecipeB.json() as { id: string; recipe_sha256: string };

    assert.equal(
      recipeA.recipe_sha256,
      recipeB.recipe_sha256,
      'same default recipe must produce deterministic recipe sha',
    );

    const updateRecipe = await app.inject({
      method: 'PUT',
      url: `/chroma/edit-recipes/${recipeA.id}`,
      payload: {
        org_id: ORG_ID,
        recipe: {
          recipe_version: 'chroma.edit_recipe.v1',
          raw_asset_id: rawAssetId,
          source_profile: { mode: 'embedded', embedded_profile_sha256: null },
          working_space: 'adobe_rgb_1998',
          ops: {
            wb: { mode: 'as_shot', temp_k: null, tint: null, multipliers: null },
            tone: {
              exposure_ev: 0,
              contrast: 0,
              highlights: 0,
              shadows: 0,
              whites: 0,
              blacks: 0,
              curve: { mode: 'linear', points: null },
            },
            transform: { rotate_deg: 0, flip_x: false, flip_y: false, crop: { mode: 'none', rect_norm: null } },
            detail: { sharpen: { amount: 40, radius: 1.0 }, denoise: { luma: 0, chroma: 0 } },
          },
          output: { render_intent: 'relative_colorimetric', bit_depth: 16, format: 'jpeg_preview', embed_profile: true },
        },
      },
    });
    assert.equal(updateRecipe.statusCode, 200);
    assert.equal(updateRecipe.json().recipe_sha256, recipeA.recipe_sha256);

    const masterBeforeLock = await app.inject({
      method: 'POST',
      url: '/chroma/renders',
      payload: {
        org_id: ORG_ID,
        raw_asset_id: rawAssetId,
        edit_recipe_id: recipeA.id,
        render_kind: 'master_tiff',
      },
    });
    assert.equal(masterBeforeLock.statusCode, 400);
    assert.equal(masterBeforeLock.json().error.code, 'chroma.render.requires_locked_recipe');

    const lockRecipe = await app.inject({
      method: 'POST',
      url: `/chroma/edit-recipes/${recipeA.id}/lock`,
      payload: { org_id: ORG_ID },
    });
    assert.equal(lockRecipe.statusCode, 200);
    assert.equal(lockRecipe.json().status, 'locked');

    const enqueueFirst = await app.inject({
      method: 'POST',
      url: '/chroma/renders',
      payload: {
        org_id: ORG_ID,
        raw_asset_id: rawAssetId,
        edit_recipe_id: recipeA.id,
        render_kind: 'master_tiff',
      },
    });
    assert.equal(enqueueFirst.statusCode, 200);
    assert.equal(enqueueFirst.json().status, 'queued');

    const enqueueSecond = await app.inject({
      method: 'POST',
      url: '/chroma/renders',
      payload: {
        org_id: ORG_ID,
        raw_asset_id: rawAssetId,
        edit_recipe_id: recipeA.id,
        render_kind: 'master_tiff',
      },
    });
    assert.equal(enqueueSecond.statusCode, 200);
    assert.equal(enqueueSecond.json().status, 'queued');
    assert.equal(enqueueSecond.json().render_job_id, enqueueFirst.json().render_job_id);

    const jobStatus = await app.inject({
      method: 'GET',
      url: `/chroma/render-jobs/${enqueueFirst.json().render_job_id}?org_id=${ORG_ID}`,
    });
    assert.equal(jobStatus.statusCode, 200);
    assert.equal(jobStatus.json().status, 'queued');
    assert.equal(jobStatus.json().pipeline_version, 'chroma-renderer@0.1.0');
    assert.equal(jobStatus.json().recipe_sha256, recipeA.recipe_sha256);

    const listRenders = await app.inject({
      method: 'GET',
      url: `/chroma/renders?org_id=${ORG_ID}&edit_recipe_id=${recipeA.id}`,
    });
    assert.equal(listRenders.statusCode, 200);
    assert.ok(Array.isArray(listRenders.json()));
  });

  it('rejects complete-upload when hash mismatches expected sha', async () => {
    const initiate = await app.inject({
      method: 'POST',
      url: '/chroma/raw-assets/initiate-upload',
      payload: {
        org_id: ORG_ID,
        filename: 'capture_mismatch.nef',
        mime: 'image/x-nikon-nef',
        byte_length: 2048,
        storage_key: 'chroma/raw/capture_mismatch.nef',
        expected_sha256: '1'.repeat(64),
      },
    });

    assert.equal(initiate.statusCode, 200);
    const uploadSessionId = initiate.json().upload_session_id as string;

    const complete = await app.inject({
      method: 'POST',
      url: '/chroma/raw-assets/complete-upload',
      payload: {
        org_id: ORG_ID,
        upload_session_id: uploadSessionId,
        sha256: '2'.repeat(64),
      },
    });

    assert.equal(complete.statusCode, 409);
    assert.equal(complete.json().error.code, 'chroma.raw_upload.hash_mismatch');
  });

  it('refuses enqueue when recipe is archived', async () => {
    const rawAssetId = await createRawAsset('f'.repeat(64));

    const createRecipe = await app.inject({
      method: 'POST',
      url: '/chroma/edit-recipes',
      payload: { org_id: ORG_ID, raw_asset_id: rawAssetId },
    });
    assert.equal(createRecipe.statusCode, 200);
    const recipeId = createRecipe.json().id as string;

    db.prepare("UPDATE chroma_edit_recipes SET status = 'archived' WHERE id = ?").run(recipeId);

    const enqueue = await app.inject({
      method: 'POST',
      url: '/chroma/renders',
      payload: {
        org_id: ORG_ID,
        raw_asset_id: rawAssetId,
        edit_recipe_id: recipeId,
        render_kind: 'preview',
      },
    });

    assert.equal(enqueue.statusCode, 400);
    assert.equal(enqueue.json().error.code, 'chroma.render.recipe_archived');
  });
});

