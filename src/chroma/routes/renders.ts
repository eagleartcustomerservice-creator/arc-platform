import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { renderIdemKey } from '../engine/idempotency.js';
import type { ChromaRenderKind } from '../engine/types.js';

function nowIso(): string {
  return new Date().toISOString();
}

function getOrgId(req: any, payload?: Record<string, unknown>): string | null {
  const actorOrg = req?.actor?.org_id ?? req?.user?.org_id;
  const bodyOrg = payload && typeof payload.org_id === 'string' ? payload.org_id : undefined;
  const orgId = String(actorOrg ?? bodyOrg ?? '').trim();
  return orgId || null;
}

const ALLOWED_RENDER_KINDS: ChromaRenderKind[] = ['preview', 'proof', 'master_tiff'];

export async function registerRenderRoutes(app: FastifyInstance): Promise<void> {
  app.post('/chroma/renders', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const orgId = getOrgId(req, body);
    if (!orgId) return reply.code(401).send({ error: { code: 'auth.required' } });

    const rawAssetId = String(body.raw_asset_id ?? '').trim();
    const editRecipeId = String(body.edit_recipe_id ?? '').trim();
    const renderKind = String(body.render_kind ?? '').trim() as ChromaRenderKind;

    if (!rawAssetId || !editRecipeId || !renderKind) {
      return reply.code(400).send({ error: { code: 'chroma.render.missing_fields' } });
    }
    if (!ALLOWED_RENDER_KINDS.includes(renderKind)) {
      return reply.code(400).send({ error: { code: 'chroma.render.bad_kind' } });
    }

    const db = (app as any).db;
    const pipelineVersion = 'chroma-renderer@0.1.0';
    const outputFormat = renderKind === 'preview' ? 'jpeg' : 'tiff';

    const raw = db
      .prepare(
        `SELECT id, sha256, storage_key
         FROM chroma_raw_assets
         WHERE id=? AND org_id=?`,
      )
      .get(rawAssetId, orgId) as { id: string; sha256: string; storage_key: string } | undefined;
    if (!raw) return reply.code(404).send({ error: { code: 'chroma.raw_asset.not_found' } });

    const recipe = db
      .prepare(
        `SELECT id, status, recipe_sha256
         FROM chroma_edit_recipes
         WHERE id=? AND org_id=? AND raw_asset_id=?`,
      )
      .get(editRecipeId, orgId, rawAssetId) as
      | { id: string; status: 'draft' | 'locked' | 'archived'; recipe_sha256: string }
      | undefined;
    if (!recipe) return reply.code(404).send({ error: { code: 'chroma.edit_recipe.not_found' } });
    if (recipe.status === 'archived') {
      return reply.code(400).send({ error: { code: 'chroma.render.recipe_archived' } });
    }
    if ((renderKind === 'proof' || renderKind === 'master_tiff') && recipe.status !== 'locked') {
      return reply.code(400).send({ error: { code: 'chroma.render.requires_locked_recipe' } });
    }

    const idempotencyKey = renderIdemKey({
      raw_asset_id: rawAssetId,
      raw_sha256: raw.sha256,
      edit_recipe_id: editRecipeId,
      recipe_sha256: recipe.recipe_sha256,
      render_kind: renderKind,
      pipeline_version: pipelineVersion,
    });

    const renderJobId = `rj_${crypto.randomUUID()}`;
    const job = db.transaction(() => {
      const existing = db
        .prepare(
          `SELECT id, status
           FROM chroma_render_jobs
           WHERE org_id=? AND idempotency_key=?
           LIMIT 1`,
        )
        .get(orgId, idempotencyKey) as { id: string; status: string } | undefined;

      if (existing) {
        return existing;
      }

      db.prepare(
        `INSERT INTO chroma_render_jobs (
          id, org_id, raw_asset_id, edit_recipe_id, render_kind, output_format,
          pipeline_version, recipe_sha256, raw_sha256, idempotency_key,
          status, queued_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?)`,
      ).run(
        renderJobId,
        orgId,
        rawAssetId,
        editRecipeId,
        renderKind,
        outputFormat,
        pipelineVersion,
        recipe.recipe_sha256,
        raw.sha256,
        idempotencyKey,
        nowIso(),
      );

      return { id: renderJobId, status: 'queued' };
    })() as { id: string; status: string };

    return reply.send({
      render_job_id: job.id,
      status: job.status,
      idempotency_key: idempotencyKey,
    });
  });

  app.get('/chroma/renders', async (req, reply) => {
    const orgId = getOrgId(req, req.query as any);
    if (!orgId) return reply.code(401).send({ error: { code: 'auth.required' } });

    const q = (req.query ?? {}) as Record<string, unknown>;
    const editRecipeId = q.edit_recipe_id ? String(q.edit_recipe_id) : null;
    if (!editRecipeId) return reply.code(400).send({ error: { code: 'chroma.edit_recipe_id.required' } });

    const rows = (app as any).db
      .prepare(
        `SELECT id, render_kind, output_format, byte_length, sha256, storage_key, pipeline_version, created_at
         FROM chroma_renders
         WHERE org_id=? AND edit_recipe_id=?
         ORDER BY created_at DESC
         LIMIT 50`,
      )
      .all(orgId, editRecipeId);

    return reply.send(rows);
  });

  app.get('/chroma/render-jobs/:id', async (req, reply) => {
    const orgId = getOrgId(req, req.query as any);
    if (!orgId) return reply.code(401).send({ error: { code: 'auth.required' } });

    const { id } = req.params as { id: string };
    const row = (app as any).db
      .prepare('SELECT * FROM chroma_render_jobs WHERE id=? AND org_id=?')
      .get(id, orgId);

    if (!row) return reply.code(404).send({ error: { code: 'chroma.render_job.not_found' } });
    return reply.send(row);
  });
}

