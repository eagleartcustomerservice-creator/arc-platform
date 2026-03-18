import type { FastifyPluginAsync } from 'fastify';
import multipart from '@fastify/multipart';
import crypto from 'node:crypto';
import ObjectStorageService from '../services/objectStorage.js';

function nowIso(): string {
  return new Date().toISOString();
}

function sha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function actorIdFromRequest(request: any): string | null {
  return request?.actor?.actor_person_id
    || request?.actor?.person_id
    || request?.user?.id
    || null;
}

function isValidSha256(value: string): boolean {
  return /^[a-fA-F0-9]{64}$/.test(value);
}

const PROFILE_KINDS = new Set(['icc_rgb', 'icc_cmyk', 'icc_gray', 'colorspace']);
const PROFILE_STATES = new Set(['staged', 'approved', 'archived']);

const adminProfilesRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const storage = ObjectStorageService.fromEnv();

  await fastify.register(multipart, {
    limits: {
      fileSize: 32 * 1024 * 1024,
      files: 1,
      fields: 10,
    },
  });

  // POST /v1/admin/profiles
  fastify.post('/admin/profiles', async (request, reply) => {
    const actorId = actorIdFromRequest(request as any);
    if (!actorId) {
      return reply.code(401).send({ error: { code: 'auth.required' } });
    }

    let fileBuffer: Buffer | null = null;
    let label = '';
    let kind = 'icc_rgb';
    let mimeType: string | undefined;

    try {
      const parts = request.parts();
      for await (const part of parts) {
        if (part.type === 'file') {
          if (part.fieldname !== 'file') continue;
          fileBuffer = await part.toBuffer();
          mimeType = part.mimetype || 'application/octet-stream';
          continue;
        }

        if (part.fieldname === 'label') {
          label = String((part as any).value ?? '').trim();
          continue;
        }
        if (part.fieldname === 'kind') {
          kind = String((part as any).value ?? 'icc_rgb').trim() || 'icc_rgb';
        }
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return reply.code(400).send({ error: { code: 'profile.multipart.invalid', message } });
    }

    if (!fileBuffer || fileBuffer.length === 0) {
      return reply.code(400).send({ error: { code: 'profile.file.required' } });
    }
    if (!label) {
      return reply.code(400).send({ error: { code: 'profile.label.required' } });
    }
    if (!PROFILE_KINDS.has(kind)) {
      return reply.code(400).send({ error: { code: 'profile.kind.invalid' } });
    }

    const digest = sha256(fileBuffer);
    const bytes = fileBuffer.length;
    const objectKey = `profiles/${digest}.icc`;

    await storage.putObjectBytes({
      objectKey,
      data: fileBuffer,
      contentType: mimeType || 'application/octet-stream',
    });

    const existing = db
      .prepare('SELECT sha256 FROM profiles WHERE sha256 = ? LIMIT 1')
      .get(digest) as { sha256: string } | undefined;

    if (!existing) {
      db.prepare(`
        INSERT INTO profiles
          (sha256, label, kind, bytes, object_key, approval_state, uploaded_by, uploaded_at)
        VALUES
          (?, ?, ?, ?, ?, 'staged', ?, ?)
      `).run(digest, label, kind, bytes, objectKey, actorId, nowIso());
    }

    const row = db
      .prepare(`
        SELECT sha256, bytes, approval_state, label, kind
        FROM profiles
        WHERE sha256 = ?
      `)
      .get(digest) as any;

    return reply.send(row);
  });

  // POST /v1/admin/profiles/:sha256/approve
  fastify.post('/admin/profiles/:sha256/approve', async (request, reply) => {
    const actorId = actorIdFromRequest(request as any);
    if (!actorId) {
      return reply.code(401).send({ error: { code: 'auth.required' } });
    }

    const { sha256: profileSha } = request.params as { sha256: string };
    if (!isValidSha256(profileSha)) {
      return reply.code(400).send({ error: { code: 'profile.sha256.invalid' } });
    }

    const row = db
      .prepare('SELECT sha256, approval_state FROM profiles WHERE sha256 = ? LIMIT 1')
      .get(profileSha) as { sha256: string; approval_state: string } | undefined;

    if (!row) {
      return reply.code(404).send({ error: { code: 'profile.not_found' } });
    }
    if (row.approval_state === 'archived') {
      return reply.code(409).send({ error: { code: 'profile.archived' } });
    }

    if (row.approval_state !== 'approved') {
      db.prepare(`
        UPDATE profiles
        SET approval_state = 'approved',
            approved_by = ?,
            approved_at = ?,
            archived_at = NULL
        WHERE sha256 = ?
      `).run(actorId, nowIso(), profileSha);
    }

    return reply.send({ ok: true });
  });

  // GET /v1/admin/profiles
  fastify.get('/admin/profiles', async (request, reply) => {
    const actorId = actorIdFromRequest(request as any);
    if (!actorId) {
      return reply.code(401).send({ error: { code: 'auth.required' } });
    }

    const q = request.query as {
      state?: string;
      kind?: string;
      limit?: string;
    };

    const state = q.state ? String(q.state).trim() : null;
    const kind = q.kind ? String(q.kind).trim() : null;
    const limit = Math.min(Math.max(parseInt(String(q.limit ?? '200'), 10) || 200, 1), 500);

    if (state && !PROFILE_STATES.has(state)) {
      return reply.code(400).send({ error: { code: 'profile.state.invalid' } });
    }
    if (kind && !PROFILE_KINDS.has(kind)) {
      return reply.code(400).send({ error: { code: 'profile.kind.invalid' } });
    }

    const items = db.prepare(`
      SELECT sha256, label, kind, bytes, object_key, approval_state, uploaded_at, approved_at
      FROM profiles
      WHERE (? IS NULL OR approval_state = ?)
        AND (? IS NULL OR kind = ?)
      ORDER BY uploaded_at DESC
      LIMIT ?
    `).all(state, state, kind, kind, limit);

    return reply.send({ items });
  });
};

export default adminProfilesRoutes;
