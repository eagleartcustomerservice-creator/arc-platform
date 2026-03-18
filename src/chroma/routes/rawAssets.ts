import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { extractRawMetadata } from '../engine/extractRawMetadata.js';
import ChromaObjectStorage from '../storage/objectStorage.js';

function nowIso(): string {
  return new Date().toISOString();
}

function getOrgId(req: any, payload?: Record<string, unknown>): string | null {
  const actorOrg = req?.actor?.org_id ?? req?.user?.org_id;
  const bodyOrg = payload && typeof payload.org_id === 'string' ? payload.org_id : undefined;
  const orgId = String(actorOrg ?? bodyOrg ?? '').trim();
  return orgId || null;
}

function isSha256Hex(value: string): boolean {
  return /^[a-f0-9]{64}$/i.test(value);
}

type RawAssetRow = {
  id: string;
  org_id: string;
  filename: string;
  mime: string;
  byte_length: number;
  sha256: string;
  storage_key: string;
  captured_at: string | null;
  created_at: string;
  metadata_json?: string | null;
};

function parseMetadataJson(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'string' || value.trim().length === 0) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
    return null;
  } catch {
    return null;
  }
}

function toRawAssetApi(row: RawAssetRow) {
  return {
    ...row,
    metadata: parseMetadataJson(row.metadata_json),
  };
}

export async function registerRawAssetRoutes(app: FastifyInstance): Promise<void> {
  const storage = new ChromaObjectStorage();

  async function persistRawMetadataIfMissing(orgId: string, rawAssetId: string): Promise<void> {
    const db = (app as any).db;
    const row = db
      .prepare(
        `SELECT id, org_id, storage_key, metadata_json
         FROM chroma_raw_assets
         WHERE id=? AND org_id=?`,
      )
      .get(rawAssetId, orgId) as { id: string; org_id: string; storage_key: string; metadata_json: string | null } | undefined;
    if (!row || row.metadata_json) return;

    try {
      const rawBytes = await storage.getBytes(row.storage_key);
      const metadata = await extractRawMetadata(rawBytes);
      db.prepare(
        `UPDATE chroma_raw_assets
         SET metadata_json=?
         WHERE id=? AND org_id=? AND metadata_json IS NULL`,
      ).run(JSON.stringify(metadata), rawAssetId, orgId);
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      (app as any).log?.warn?.(
        { raw_asset_id: rawAssetId, org_id: orgId, detail },
        'chroma raw metadata extraction failed',
      );
    }
  }

  app.post('/chroma/raw-assets/initiate-upload', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const orgId = getOrgId(req, body);
    if (!orgId) return reply.code(401).send({ error: { code: 'auth.required' } });

    const filename = String(body.filename ?? '').trim();
    const mime = String(body.mime ?? '').trim();
    const storageKey = String(body.storage_key ?? '').trim();
    const byteLength = Number(body.byte_length ?? 0);
    const expectedSha = String(body.expected_sha256 ?? '').trim().toLowerCase() || null;

    if (!filename || !mime || !storageKey || !Number.isFinite(byteLength) || byteLength <= 0) {
      return reply.code(400).send({ error: { code: 'chroma.raw_upload.missing_fields' } });
    }
    if (expectedSha && !isSha256Hex(expectedSha)) {
      return reply.code(400).send({ error: { code: 'chroma.raw_upload.bad_sha256' } });
    }

    const uploadSessionId = `rus_${crypto.randomUUID()}`;

    (app as any).db
      .prepare(
        `INSERT INTO chroma_raw_upload_sessions (
          id, org_id, filename, mime, byte_length, storage_key,
          expected_sha256, status, raw_asset_id, created_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'initiated', NULL, ?, NULL)`,
      )
      .run(uploadSessionId, orgId, filename, mime, byteLength, storageKey, expectedSha, nowIso());

    return reply.send({
      upload_session_id: uploadSessionId,
      status: 'initiated',
      storage_key: storageKey,
      expected_sha256: expectedSha,
    });
  });

  app.post('/chroma/raw-assets/complete-upload', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const orgId = getOrgId(req, body);
    if (!orgId) return reply.code(401).send({ error: { code: 'auth.required' } });

    const uploadSessionId = String(body.upload_session_id ?? '').trim();
    const sha256 = String(body.sha256 ?? '').trim().toLowerCase();
    const capturedAt = body.captured_at ? String(body.captured_at) : null;

    if (!uploadSessionId || !isSha256Hex(sha256)) {
      return reply.code(400).send({ error: { code: 'chroma.raw_upload.complete.bad_request' } });
    }

    const db = (app as any).db;
    const session = db
      .prepare('SELECT * FROM chroma_raw_upload_sessions WHERE id=?')
      .get(uploadSessionId) as
      | {
          id: string;
          org_id: string;
          filename: string;
          mime: string;
          byte_length: number;
          storage_key: string;
          expected_sha256: string | null;
          status: 'initiated' | 'completed' | 'expired';
          raw_asset_id: string | null;
        }
      | undefined;

    if (!session) {
      return reply.code(404).send({ error: { code: 'chroma.raw_upload.not_found' } });
    }
    if (session.org_id !== orgId) {
      return reply.code(403).send({ error: { code: 'chroma.raw_upload.forbidden' } });
    }

    if (session.status === 'completed' && session.raw_asset_id) {
      await persistRawMetadataIfMissing(orgId, session.raw_asset_id);
      const existing = db
        .prepare('SELECT * FROM chroma_raw_assets WHERE id=? AND org_id=?')
        .get(session.raw_asset_id, orgId) as RawAssetRow | undefined;
      if (existing) return reply.send(toRawAssetApi(existing));
    }

    if (session.status !== 'initiated') {
      return reply.code(400).send({ error: { code: 'chroma.raw_upload.not_open' } });
    }

    if (session.expected_sha256 && session.expected_sha256.toLowerCase() !== sha256) {
      return reply.code(409).send({ error: { code: 'chroma.raw_upload.hash_mismatch' } });
    }

    const rawAssetId = `ra_${crypto.randomUUID()}`;
    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO chroma_raw_assets (
          id, org_id, filename, mime, byte_length, sha256, storage_key, captured_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        rawAssetId,
        session.org_id,
        session.filename,
        session.mime,
        session.byte_length,
        sha256,
        session.storage_key,
        capturedAt,
        nowIso(),
      );

      db.prepare(
        `UPDATE chroma_raw_upload_sessions
         SET status='completed', raw_asset_id=?, completed_at=?
         WHERE id=? AND status='initiated'`,
      ).run(rawAssetId, nowIso(), uploadSessionId);
    });

    tx();

    await persistRawMetadataIfMissing(orgId, rawAssetId);

    const rawAsset = db
      .prepare('SELECT * FROM chroma_raw_assets WHERE id=? AND org_id=?')
      .get(rawAssetId, orgId) as RawAssetRow | undefined;
    if (!rawAsset) return reply.code(404).send({ error: { code: 'chroma.raw_asset.not_found' } });

    return reply.send(toRawAssetApi(rawAsset));
  });

  app.get('/chroma/raw-assets', async (req, reply) => {
    const orgId = getOrgId(req, req.query as any);
    if (!orgId) return reply.code(401).send({ error: { code: 'auth.required' } });

    const q = (req.query ?? {}) as Record<string, unknown>;
    const limitRaw = Number.parseInt(String(q.limit ?? '50'), 10);
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(limitRaw, 200)) : 50;

    const rows = (app as any).db
      .prepare(
        `SELECT id, filename, mime, byte_length, sha256, storage_key, captured_at, created_at, metadata_json
         FROM chroma_raw_assets
         WHERE org_id=?
         ORDER BY created_at DESC
         LIMIT ?`,
      )
      .all(orgId, limit) as RawAssetRow[];

    return reply.send(rows.map(toRawAssetApi));
  });

  app.get('/chroma/raw-assets/:id', async (req, reply) => {
    const orgId = getOrgId(req, req.query as any);
    if (!orgId) return reply.code(401).send({ error: { code: 'auth.required' } });

    const { id } = req.params as { id: string };
    const row = (app as any).db
      .prepare('SELECT * FROM chroma_raw_assets WHERE id=? AND org_id=?')
      .get(id, orgId) as RawAssetRow | undefined;

    if (!row) return reply.code(404).send({ error: { code: 'chroma.raw_asset.not_found' } });
    return reply.send(toRawAssetApi(row));
  });
}
