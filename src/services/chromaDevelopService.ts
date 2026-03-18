import { createHash, randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import Ajv from 'ajv';
import { canonicalize } from 'json-canonicalize';
import {
  CHROMA_EDIT_RECIPE_VERSION,
  chromaEditRecipeV1Schema,
  type ChromaEditRecipeV1,
} from '../schemas/chromaEditRecipe.js';

const ajv = new Ajv({ allErrors: true, strict: false });
const validateRecipe = ajv.compile<ChromaEditRecipeV1>(chromaEditRecipeV1Schema as any);

const SHA256_RE = /^[a-fA-F0-9]{64}$/;
const MIME_RE = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i;

export type ChromaRawAssetRow = {
  id: string;
  org_id: string;
  filename: string;
  mime: string;
  byte_length: number;
  sha256: string;
  storage_key: string;
  captured_at: string | null;
  created_at: string;
};

export type ChromaRawUploadSessionRow = {
  id: string;
  org_id: string;
  filename: string;
  mime: string;
  byte_length: number;
  storage_key: string;
  expected_sha256: string | null;
  status: 'initiated' | 'completed' | 'expired';
  raw_asset_id: string | null;
  created_at: string;
  completed_at: string | null;
};

export type ChromaEditRecipeRow = {
  id: string;
  org_id: string;
  raw_asset_id: string;
  recipe_json: string;
  recipe_sha256: string;
  status: 'draft' | 'locked' | 'archived';
  created_at: string;
  locked_at: string | null;
};

export type ChromaRenderRow = {
  id: string;
  org_id: string;
  raw_asset_id: string;
  edit_recipe_id: string;
  render_kind: 'preview' | 'proof' | 'master_tiff';
  render_status: 'queued' | 'running' | 'succeeded' | 'failed';
  output_format: 'jpeg' | 'tiff';
  byte_length: number;
  sha256: string;
  storage_key: string;
  recipe_sha256: string;
  raw_sha256: string;
  pipeline_version: string;
  created_at: string;
};

export class ChromaDevelopServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ChromaDevelopServiceError';
  }
}

export class ChromaDevelopService {
  constructor(private readonly db: Database) {}

  initiateRawUpload(input: {
    org_id: string;
    filename: string;
    mime: string;
    byte_length: number;
    storage_key: string;
    expected_sha256?: string | null;
  }): ChromaRawUploadSessionRow {
    const orgId = String(input.org_id ?? '').trim();
    const filename = String(input.filename ?? '').trim();
    const mime = String(input.mime ?? '').trim();
    const storageKey = String(input.storage_key ?? '').trim();
    const byteLength = Math.trunc(Number(input.byte_length ?? 0));
    const expectedSha = normalizeSha(input.expected_sha256 ?? null);

    if (!orgId) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'org_id is required');
    }
    if (!filename) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'filename is required');
    }
    if (!MIME_RE.test(mime)) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'mime must be a valid MIME type');
    }
    if (!storageKey) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'storage_key is required');
    }
    if (!Number.isFinite(byteLength) || byteLength <= 0) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'byte_length must be > 0');
    }

    const id = prefixedId('rus');
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO chroma_raw_upload_sessions (
          id, org_id, filename, mime, byte_length, storage_key,
          expected_sha256, status, raw_asset_id, created_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'initiated', NULL, ?, NULL)`,
      )
      .run(id, orgId, filename, mime, byteLength, storageKey, expectedSha, now);

    const row = this.getRawUploadSessionById(id);
    if (!row) {
      throw new ChromaDevelopServiceError(500, 'INTERNAL_ERROR', 'Failed to load created upload session');
    }
    return row;
  }

  completeRawUpload(input: {
    upload_session_id: string;
    sha256: string;
    captured_at?: string | null;
  }): { upload_session: ChromaRawUploadSessionRow; raw_asset: ChromaRawAssetRow } {
    const sessionId = String(input.upload_session_id ?? '').trim();
    const sha256 = normalizeSha(input.sha256);
    const capturedAt = input.captured_at ? String(input.captured_at).trim() : null;

    if (!sessionId) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'upload_session_id is required');
    }
    if (!sha256) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'sha256 must be a 64-char hex digest');
    }

    const session = this.getRawUploadSessionById(sessionId);
    if (!session) {
      throw new ChromaDevelopServiceError(404, 'NOT_FOUND', `Upload session ${sessionId} not found`);
    }
    if (session.status !== 'initiated') {
      if (session.status === 'completed' && session.raw_asset_id) {
        const existing = this.getRawAssetById(session.raw_asset_id);
        if (existing) {
          return { upload_session: session, raw_asset: existing };
        }
      }
      throw new ChromaDevelopServiceError(
        409,
        'INVALID_STATE',
        `Upload session ${sessionId} is not in initiated state`,
      );
    }
    if (session.expected_sha256 && session.expected_sha256.toLowerCase() !== sha256.toLowerCase()) {
      throw new ChromaDevelopServiceError(
        409,
        'HASH_MISMATCH',
        'Provided sha256 does not match expected_sha256 from initiate-upload',
      );
    }

    const rawAssetId = prefixedId('ra');
    const now = new Date().toISOString();

    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO chroma_raw_assets (
            id, org_id, filename, mime, byte_length, sha256, storage_key, captured_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          rawAssetId,
          session.org_id,
          session.filename,
          session.mime,
          session.byte_length,
          sha256,
          session.storage_key,
          capturedAt,
          now,
        );

      this.db
        .prepare(
          `UPDATE chroma_raw_upload_sessions
           SET status = 'completed', raw_asset_id = ?, completed_at = ?
           WHERE id = ?`,
        )
        .run(rawAssetId, now, session.id);
    });

    tx();

    const updatedSession = this.getRawUploadSessionById(session.id);
    const rawAsset = this.getRawAssetById(rawAssetId);

    if (!updatedSession || !rawAsset) {
      throw new ChromaDevelopServiceError(500, 'INTERNAL_ERROR', 'Failed to finalize raw upload');
    }

    return { upload_session: updatedSession, raw_asset: rawAsset };
  }

  getRawUploadSessionById(id: string): ChromaRawUploadSessionRow | null {
    const row = this.db
      .prepare('SELECT * FROM chroma_raw_upload_sessions WHERE id = ?')
      .get(id) as ChromaRawUploadSessionRow | undefined;
    return row ?? null;
  }

  listRawAssets(input: { limit?: number }): ChromaRawAssetRow[] {
    const limit = clampLimit(input.limit, 50, 1, 200);
    return this.db
      .prepare('SELECT * FROM chroma_raw_assets ORDER BY created_at DESC LIMIT ?')
      .all(limit) as ChromaRawAssetRow[];
  }

  getRawAssetById(id: string): ChromaRawAssetRow | null {
    const row = this.db.prepare('SELECT * FROM chroma_raw_assets WHERE id = ?').get(id) as ChromaRawAssetRow | undefined;
    return row ?? null;
  }

  createEditRecipe(input: {
    org_id: string;
    raw_asset_id: string;
    recipe_json?: unknown;
  }): ChromaEditRecipeRow & { recipe: unknown } {
    const orgId = String(input.org_id ?? '').trim();
    const rawAssetId = String(input.raw_asset_id ?? '').trim();

    if (!orgId) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'org_id is required');
    }
    if (!rawAssetId) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'raw_asset_id is required');
    }

    const rawAsset = this.getRawAssetById(rawAssetId);
    if (!rawAsset) {
      throw new ChromaDevelopServiceError(404, 'NOT_FOUND', `Raw asset ${rawAssetId} not found`);
    }
    if (rawAsset.org_id !== orgId) {
      throw new ChromaDevelopServiceError(403, 'FORBIDDEN', 'raw_asset_id does not belong to org_id');
    }

    const normalized = normalizeRecipe(rawAssetId, input.recipe_json ?? defaultRecipe(rawAssetId));
    const id = prefixedId('er');
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO chroma_edit_recipes (
          id, org_id, raw_asset_id, recipe_json, recipe_sha256, status, created_at, locked_at
        ) VALUES (?, ?, ?, ?, ?, 'draft', ?, NULL)`,
      )
      .run(id, orgId, rawAssetId, normalized.canonical_json, normalized.sha256, now);

    const row = this.getEditRecipeById(id);
    if (!row) {
      throw new ChromaDevelopServiceError(500, 'INTERNAL_ERROR', 'Failed to load created edit recipe');
    }
    return withParsedRecipe(row);
  }

  updateEditRecipe(id: string, recipeJson: unknown): ChromaEditRecipeRow & { recipe: unknown } {
    const existing = this.getEditRecipeById(id);
    if (!existing) {
      throw new ChromaDevelopServiceError(404, 'NOT_FOUND', `Edit recipe ${id} not found`);
    }
    if (existing.status === 'locked') {
      throw new ChromaDevelopServiceError(409, 'INVALID_STATE', 'Locked recipe cannot be modified');
    }
    if (existing.status === 'archived') {
      throw new ChromaDevelopServiceError(409, 'INVALID_STATE', 'Archived recipe cannot be modified');
    }

    const normalized = normalizeRecipe(existing.raw_asset_id, recipeJson);

    this.db
      .prepare(
        `UPDATE chroma_edit_recipes
         SET recipe_json = ?, recipe_sha256 = ?
         WHERE id = ?`,
      )
      .run(normalized.canonical_json, normalized.sha256, id);

    const updated = this.getEditRecipeById(id);
    if (!updated) {
      throw new ChromaDevelopServiceError(500, 'INTERNAL_ERROR', 'Failed to reload updated edit recipe');
    }
    return withParsedRecipe(updated);
  }

  lockEditRecipe(id: string): ChromaEditRecipeRow & { recipe: unknown } {
    const existing = this.getEditRecipeById(id);
    if (!existing) {
      throw new ChromaDevelopServiceError(404, 'NOT_FOUND', `Edit recipe ${id} not found`);
    }
    if (existing.status === 'archived') {
      throw new ChromaDevelopServiceError(409, 'INVALID_STATE', 'Archived recipe cannot be locked');
    }
    if (existing.status === 'locked') {
      return withParsedRecipe(existing);
    }

    const now = new Date().toISOString();
    this.db.prepare(`UPDATE chroma_edit_recipes SET status = 'locked', locked_at = ? WHERE id = ?`).run(now, id);

    const updated = this.getEditRecipeById(id);
    if (!updated) {
      throw new ChromaDevelopServiceError(500, 'INTERNAL_ERROR', 'Failed to reload locked recipe');
    }
    return withParsedRecipe(updated);
  }

  listEditRecipes(input: { raw_asset_id?: string; limit?: number }): Array<ChromaEditRecipeRow & { recipe: unknown }> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (input.raw_asset_id) {
      clauses.push('raw_asset_id = ?');
      params.push(input.raw_asset_id);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = clampLimit(input.limit, 50, 1, 200);
    const rows = this.db
      .prepare(`SELECT * FROM chroma_edit_recipes ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, limit) as ChromaEditRecipeRow[];

    return rows.map(withParsedRecipe);
  }

  getEditRecipeById(id: string): ChromaEditRecipeRow | null {
    const row = this.db
      .prepare('SELECT * FROM chroma_edit_recipes WHERE id = ?')
      .get(id) as ChromaEditRecipeRow | undefined;
    return row ?? null;
  }

  enqueueRender(input: {
    org_id: string;
    edit_recipe_id: string;
    render_kind: 'preview' | 'proof' | 'master_tiff';
    pipeline_version?: string;
  }): { render: ChromaRenderRow; queued: boolean } {
    const orgId = String(input.org_id ?? '').trim();
    const editRecipeId = String(input.edit_recipe_id ?? '').trim();
    const renderKind = input.render_kind;
    const pipelineVersion = String(input.pipeline_version ?? 'chroma.pipeline.v1').trim();

    if (!orgId) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'org_id is required');
    }
    if (!editRecipeId) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'edit_recipe_id is required');
    }
    if (!['preview', 'proof', 'master_tiff'].includes(renderKind)) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'render_kind must be preview|proof|master_tiff');
    }
    if (!pipelineVersion) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'pipeline_version cannot be empty');
    }

    const recipe = this.getEditRecipeById(editRecipeId);
    if (!recipe) {
      throw new ChromaDevelopServiceError(404, 'NOT_FOUND', `Edit recipe ${editRecipeId} not found`);
    }
    if (recipe.org_id !== orgId) {
      throw new ChromaDevelopServiceError(403, 'FORBIDDEN', 'edit_recipe_id does not belong to org_id');
    }
    if (recipe.status === 'archived') {
      throw new ChromaDevelopServiceError(409, 'INVALID_STATE', 'Cannot render archived recipe');
    }
    if (renderKind === 'master_tiff' && recipe.status !== 'locked') {
      throw new ChromaDevelopServiceError(409, 'INVALID_STATE', 'master_tiff requires a locked recipe');
    }

    const raw = this.getRawAssetById(recipe.raw_asset_id);
    if (!raw) {
      throw new ChromaDevelopServiceError(404, 'NOT_FOUND', `Raw asset ${recipe.raw_asset_id} not found`);
    }

    const digestInput = canonicalize({
      recipe_sha256: recipe.recipe_sha256,
      raw_sha256: raw.sha256,
      render_kind: renderKind,
      output_format: outputFormatForRenderKind(renderKind),
      pipeline_version: pipelineVersion,
    });

    const renderSha = sha256Hex(digestInput);
    const existing = this.db
      .prepare(
        `SELECT * FROM chroma_renders
         WHERE edit_recipe_id = ? AND render_kind = ? AND sha256 = ?`,
      )
      .get(editRecipeId, renderKind, renderSha) as ChromaRenderRow | undefined;

    if (existing) {
      return { render: existing, queued: false };
    }

    const id = prefixedId('rd');
    const now = new Date().toISOString();
    const storageKey = `chroma/renders/${renderKind}/${renderSha}.${outputFormatForRenderKind(renderKind)}`;

    this.db
      .prepare(
        `INSERT INTO chroma_renders (
          id, org_id, raw_asset_id, edit_recipe_id, render_kind, render_status, output_format,
          byte_length, sha256, storage_key, recipe_sha256, raw_sha256, pipeline_version, created_at
        ) VALUES (?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        orgId,
        raw.id,
        editRecipeId,
        renderKind,
        outputFormatForRenderKind(renderKind),
        0,
        renderSha,
        storageKey,
        recipe.recipe_sha256,
        raw.sha256,
        pipelineVersion,
        now,
      );

    const created = this.getRenderById(id);
    if (!created) {
      throw new ChromaDevelopServiceError(500, 'INTERNAL_ERROR', 'Failed to load queued render');
    }

    return { render: created, queued: true };
  }

  listRenders(input: { edit_recipe_id?: string; limit?: number }): ChromaRenderRow[] {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (input.edit_recipe_id) {
      clauses.push('edit_recipe_id = ?');
      params.push(input.edit_recipe_id);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = clampLimit(input.limit, 50, 1, 200);
    return this.db
      .prepare(`SELECT * FROM chroma_renders ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, limit) as ChromaRenderRow[];
  }

  getRenderById(id: string): ChromaRenderRow | null {
    const row = this.db.prepare('SELECT * FROM chroma_renders WHERE id = ?').get(id) as ChromaRenderRow | undefined;
    return row ?? null;
  }

  getRenderDownload(renderId: string): {
    render_id: string;
    render_status: ChromaRenderRow['render_status'];
    storage_key: string;
    sha256: string;
    download_url: string;
  } {
    const render = this.getRenderById(renderId);
    if (!render) {
      throw new ChromaDevelopServiceError(404, 'NOT_FOUND', `Render ${renderId} not found`);
    }

    const token = sha256Hex(`${render.id}:${render.sha256}:${render.pipeline_version}`).slice(0, 32);
    const downloadUrl = `https://storage.arc.local/${encodeURIComponent(render.storage_key)}?token=${token}`;

    return {
      render_id: render.id,
      render_status: render.render_status,
      storage_key: render.storage_key,
      sha256: render.sha256,
      download_url: downloadUrl,
    };
  }
}

function defaultRecipe(rawAssetId: string): ChromaEditRecipeV1 {
  return {
    recipe_version: CHROMA_EDIT_RECIPE_VERSION,
    raw_asset_id: rawAssetId,
    source_profile: { mode: 'embedded', embedded_profile_sha256: null },
    working_space: 'prophoto_rgb',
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
        crop: {
          mode: 'none',
          rect_norm: null,
        },
      },
      detail: {
        sharpen: { amount: 0, radius: 1 },
        denoise: { luma: 0, chroma: 0 },
      },
    },
    output: {
      render_intent: 'relative_colorimetric',
      bit_depth: 16,
      format: 'tiff_16',
      embed_profile: true,
    },
  };
}

function normalizeRecipe(
  expectedRawAssetId: string,
  recipeJson: unknown,
): { recipe: ChromaEditRecipeV1; canonical_json: string; sha256: string } {
  const parsed = parseRecipeInput(recipeJson);
  if (!validateRecipe(parsed)) {
    throw new ChromaDevelopServiceError(400, 'VALIDATION_FAILED', 'recipe_json failed EditRecipe v1 validation', {
      errors: validateRecipe.errors ?? [],
    });
  }

  if (parsed.raw_asset_id !== expectedRawAssetId) {
    throw new ChromaDevelopServiceError(
      400,
      'INVALID_REQUEST',
      'recipe_json.raw_asset_id must match the target raw asset',
    );
  }

  const canonicalJson = canonicalize(parsed as object);
  return {
    recipe: parsed,
    canonical_json: canonicalJson,
    sha256: sha256Hex(canonicalJson),
  };
}

function parseRecipeInput(value: unknown): ChromaEditRecipeV1 {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as ChromaEditRecipeV1;
    } catch (error) {
      throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'recipe_json must be valid JSON', {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ChromaDevelopServiceError(400, 'INVALID_REQUEST', 'recipe_json must be an object or JSON string');
  }

  return value as ChromaEditRecipeV1;
}

function withParsedRecipe(row: ChromaEditRecipeRow): ChromaEditRecipeRow & { recipe: unknown } {
  return {
    ...row,
    recipe: safeJsonParse(row.recipe_json),
  };
}

function safeJsonParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function outputFormatForRenderKind(renderKind: ChromaRenderRow['render_kind']): ChromaRenderRow['output_format'] {
  return renderKind === 'master_tiff' ? 'tiff' : 'jpeg';
}

function normalizeSha(input: string | null | undefined): string | null {
  if (input == null) return null;
  const value = String(input).trim().toLowerCase();
  if (!value) return null;
  if (!SHA256_RE.test(value)) return null;
  return value;
}

function prefixedId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

function sha256Hex(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function clampLimit(input: number | undefined, defaultValue: number, min: number, max: number): number {
  if (typeof input !== 'number' || !Number.isFinite(input)) {
    return defaultValue;
  }
  const rounded = Math.trunc(input);
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded;
}
