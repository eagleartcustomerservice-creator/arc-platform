import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { recipeSha256 } from '../engine/recipeHash.js';

function nowIso(): string {
  return new Date().toISOString();
}

function getOrgId(req: any, payload?: Record<string, unknown>): string | null {
  const actorOrg = req?.actor?.org_id ?? req?.user?.org_id;
  const bodyOrg = payload && typeof payload.org_id === 'string' ? payload.org_id : undefined;
  const orgId = String(actorOrg ?? bodyOrg ?? '').trim();
  return orgId || null;
}

function defaultRecipe(rawAssetId: string): Record<string, unknown> {
  return {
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
      transform: {
        rotate_deg: 0,
        flip_x: false,
        flip_y: false,
        crop: { mode: 'none', rect_norm: null },
      },
      detail: {
        sharpen: { amount: 40, radius: 1.0 },
        denoise: { luma: 0, chroma: 0 },
      },
    },
    output: {
      render_intent: 'relative_colorimetric',
      bit_depth: 16,
      format: 'jpeg_preview',
      embed_profile: true,
    },
  };
}

export async function registerEditRecipeRoutes(app: FastifyInstance): Promise<void> {
  app.post('/chroma/edit-recipes', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const orgId = getOrgId(req, body);
    const rawAssetId = String(body.raw_asset_id ?? '').trim();

    if (!orgId) return reply.code(401).send({ error: { code: 'auth.required' } });
    if (!rawAssetId) return reply.code(400).send({ error: { code: 'chroma.raw_asset_id.required' } });

    const raw = (app as any).db
      .prepare('SELECT id FROM chroma_raw_assets WHERE id=? AND org_id=?')
      .get(rawAssetId, orgId);
    if (!raw) return reply.code(404).send({ error: { code: 'chroma.raw_asset.not_found' } });

    const recipe = defaultRecipe(rawAssetId);
    const recipeJson = JSON.stringify(recipe);
    const sha = recipeSha256(recipeJson);
    const id = `er_${crypto.randomUUID()}`;

    (app as any).db
      .prepare(
        `INSERT INTO chroma_edit_recipes
          (id, org_id, raw_asset_id, recipe_json, recipe_sha256, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'draft', ?)`,
      )
      .run(id, orgId, rawAssetId, recipeJson, sha, nowIso());

    return reply.send({ id, status: 'draft', recipe_sha256: sha });
  });

  app.put('/chroma/edit-recipes/:id', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const orgId = getOrgId(req, body);
    const { id } = req.params as { id: string };

    if (!orgId) return reply.code(401).send({ error: { code: 'auth.required' } });
    if (!body.recipe || typeof body.recipe !== 'object') {
      return reply.code(400).send({ error: { code: 'chroma.recipe.required' } });
    }

    const row = (app as any).db
      .prepare('SELECT id, status FROM chroma_edit_recipes WHERE id=? AND org_id=?')
      .get(id, orgId) as { id: string; status: string } | undefined;

    if (!row) return reply.code(404).send({ error: { code: 'chroma.edit_recipe.not_found' } });
    if (row.status !== 'draft') {
      return reply.code(400).send({ error: { code: 'chroma.edit_recipe.not_editable' } });
    }

    const recipeJson = JSON.stringify(body.recipe);
    const sha = recipeSha256(recipeJson);

    (app as any).db
      .prepare(
        `UPDATE chroma_edit_recipes
         SET recipe_json=?, recipe_sha256=?
         WHERE id=? AND org_id=? AND status='draft'`,
      )
      .run(recipeJson, sha, id, orgId);

    return reply.send({ id, status: 'draft', recipe_sha256: sha });
  });

  app.post('/chroma/edit-recipes/:id/lock', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const orgId = getOrgId(req, body);
    const { id } = req.params as { id: string };

    if (!orgId) return reply.code(401).send({ error: { code: 'auth.required' } });

    const row = (app as any).db
      .prepare('SELECT id, status, recipe_sha256 FROM chroma_edit_recipes WHERE id=? AND org_id=?')
      .get(id, orgId) as { id: string; status: string; recipe_sha256: string } | undefined;

    if (!row) return reply.code(404).send({ error: { code: 'chroma.edit_recipe.not_found' } });
    if (row.status !== 'draft') {
      return reply.code(400).send({ error: { code: 'chroma.edit_recipe.not_lockable' } });
    }

    (app as any).db
      .prepare(
        `UPDATE chroma_edit_recipes
         SET status='locked', locked_at=?
         WHERE id=? AND org_id=? AND status='draft'`,
      )
      .run(nowIso(), id, orgId);

    return reply.send({ id, status: 'locked', recipe_sha256: row.recipe_sha256 });
  });

  app.get('/chroma/edit-recipes', async (req, reply) => {
    const orgId = getOrgId(req, req.query as any);
    if (!orgId) return reply.code(401).send({ error: { code: 'auth.required' } });

    const q = (req.query ?? {}) as Record<string, unknown>;
    const rawAssetId = q.raw_asset_id ? String(q.raw_asset_id) : null;
    const includeRecipe = String(q.include_recipe ?? '').toLowerCase() === 'true';

    const db = (app as any).db;
    if (includeRecipe) {
      const rows = rawAssetId
        ? db
            .prepare(
              `SELECT id, raw_asset_id, status, recipe_sha256, recipe_json, created_at, locked_at
               FROM chroma_edit_recipes
               WHERE org_id=? AND raw_asset_id=?
               ORDER BY created_at DESC
               LIMIT 50`,
            )
            .all(orgId, rawAssetId)
        : db
            .prepare(
              `SELECT id, raw_asset_id, status, recipe_sha256, recipe_json, created_at, locked_at
               FROM chroma_edit_recipes
               WHERE org_id=?
               ORDER BY created_at DESC
               LIMIT 50`,
            )
            .all(orgId);

      return reply.send(
        rows.map((row: any) => {
          let recipe: unknown = null;
          if (typeof row.recipe_json === 'string' && row.recipe_json.length > 0) {
            try {
              recipe = JSON.parse(row.recipe_json);
            } catch {
              recipe = null;
            }
          }
          return { ...row, recipe };
        }),
      );
    }

    const rows = rawAssetId
      ? db
          .prepare(
            `SELECT id, raw_asset_id, status, recipe_sha256, created_at, locked_at
             FROM chroma_edit_recipes
             WHERE org_id=? AND raw_asset_id=?
             ORDER BY created_at DESC
             LIMIT 50`,
          )
          .all(orgId, rawAssetId)
      : db
          .prepare(
            `SELECT id, raw_asset_id, status, recipe_sha256, created_at, locked_at
             FROM chroma_edit_recipes
             WHERE org_id=?
             ORDER BY created_at DESC
             LIMIT 50`,
          )
          .all(orgId);

    return reply.send(rows);
  });
}
