import crypto from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';

function nowIso(): string {
  return new Date().toISOString();
}

function id(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

function actorIdFromRequest(request: any): string | null {
  return request?.actor?.actor_person_id
    || request?.actor?.person_id
    || request?.user?.id
    || null;
}

const WORKING_SPACES = new Set(['AdobeRGB1998', 'sRGB', 'ProPhotoRGB']);
const CPC_STATES = new Set(['staged', 'approved', 'archived']);

const adminCpcRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;

  // POST /v1/admin/cpc
  fastify.post('/admin/cpc', async (request, reply) => {
    const actorId = actorIdFromRequest(request as any);
    if (!actorId) {
      return reply.code(401).send({ error: { code: 'auth.required' } });
    }

    const body = request.body as {
      label?: string;
      working_space?: string;
      output_profile_sha256?: string;
    };

    const label = String(body?.label ?? '').trim();
    const workingSpace = String(body?.working_space ?? '').trim();
    const outputProfileSha256 = String(body?.output_profile_sha256 ?? '').trim().toLowerCase();

    if (!label || !workingSpace || !outputProfileSha256) {
      return reply.code(400).send({ error: { code: 'cpc.missing_fields' } });
    }
    if (!WORKING_SPACES.has(workingSpace)) {
      return reply.code(400).send({ error: { code: 'cpc.working_space.invalid' } });
    }
    if (!/^[a-f0-9]{64}$/.test(outputProfileSha256)) {
      return reply.code(400).send({ error: { code: 'cpc.output_profile_sha256.invalid' } });
    }

    const profile = db
      .prepare('SELECT sha256, approval_state FROM profiles WHERE sha256 = ? LIMIT 1')
      .get(outputProfileSha256) as { sha256: string; approval_state: string } | undefined;

    if (!profile) {
      return reply.code(404).send({ error: { code: 'profile.not_found' } });
    }
    if (profile.approval_state !== 'approved') {
      return reply.code(409).send({ error: { code: 'profile.not_approved' } });
    }

    const cpcId = id('cpc');
    const ts = nowIso();

    db.prepare(`
      INSERT INTO cpc
        (id, label, working_space, output_profile_sha256, approval_state, created_by, created_at)
      VALUES
        (?, ?, ?, ?, 'staged', ?, ?)
    `).run(cpcId, label, workingSpace, outputProfileSha256, actorId, ts);

    const row = db.prepare('SELECT * FROM cpc WHERE id = ?').get(cpcId);
    return reply.send(row);
  });

  // POST /v1/admin/cpc/:id/approve
  fastify.post('/admin/cpc/:id/approve', async (request, reply) => {
    const actorId = actorIdFromRequest(request as any);
    if (!actorId) {
      return reply.code(401).send({ error: { code: 'auth.required' } });
    }

    const { id: cpcId } = request.params as { id: string };
    const row = db
      .prepare('SELECT id, approval_state, output_profile_sha256 FROM cpc WHERE id = ? LIMIT 1')
      .get(cpcId) as { id: string; approval_state: string; output_profile_sha256: string } | undefined;

    if (!row) {
      return reply.code(404).send({ error: { code: 'cpc.not_found' } });
    }
    if (row.approval_state === 'archived') {
      return reply.code(409).send({ error: { code: 'cpc.archived' } });
    }

    const profile = db
      .prepare('SELECT sha256, approval_state FROM profiles WHERE sha256 = ? LIMIT 1')
      .get(row.output_profile_sha256) as { sha256: string; approval_state: string } | undefined;
    if (!profile) {
      return reply.code(404).send({ error: { code: 'profile.not_found' } });
    }
    if (profile.approval_state !== 'approved') {
      return reply.code(409).send({ error: { code: 'profile.not_approved' } });
    }

    if (row.approval_state !== 'approved') {
      db.prepare(`
        UPDATE cpc
        SET approval_state = 'approved',
            approved_by = ?,
            approved_at = ?,
            archived_at = NULL
        WHERE id = ?
      `).run(actorId, nowIso(), cpcId);
    }

    return reply.send({ ok: true });
  });

  // GET /v1/admin/cpc
  fastify.get('/admin/cpc', async (request, reply) => {
    const actorId = actorIdFromRequest(request as any);
    if (!actorId) {
      return reply.code(401).send({ error: { code: 'auth.required' } });
    }

    const q = request.query as { state?: string; limit?: string };
    const state = q.state ? String(q.state).trim() : null;
    const limit = Math.min(Math.max(parseInt(String(q.limit ?? '200'), 10) || 200, 1), 500);

    if (state && !CPC_STATES.has(state)) {
      return reply.code(400).send({ error: { code: 'cpc.state.invalid' } });
    }

    const items = db.prepare(`
      SELECT id, label, working_space, output_profile_sha256, approval_state, created_at, approved_at
      FROM cpc
      WHERE (? IS NULL OR approval_state = ?)
      ORDER BY created_at DESC
      LIMIT ?
    `).all(state, state, limit);

    return reply.send({ items });
  });

  // GET /v1/admin/cpc/:id
  fastify.get('/admin/cpc/:id', async (request, reply) => {
    const actorId = actorIdFromRequest(request as any);
    if (!actorId) {
      return reply.code(401).send({ error: { code: 'auth.required' } });
    }

    const { id: cpcId } = request.params as { id: string };
    const row = db.prepare('SELECT * FROM cpc WHERE id = ?').get(cpcId);
    if (!row) {
      return reply.code(404).send({ error: { code: 'cpc.not_found' } });
    }
    return reply.send(row);
  });
};

export default adminCpcRoutes;
