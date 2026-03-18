import type { FastifyInstance } from 'fastify';
import { CmaDocumentService } from '../services/cmaDocumentService.js';

export default async function chromaMasterArtistRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const svc = new CmaDocumentService(db, fastify.log);

  // ── Documents ──────────────────────────────────────────

  fastify.post('/chroma-artist/documents', async (req, reply) => {
    const actor = (req as any).actor;
    const body = req.body as any;
    const doc = svc.createDocument({
      ...body,
      owner_person_id: actor.actor_person_id,
    });
    return reply.code(201).send({ ok: true, data: doc });
  });

  fastify.get('/chroma-artist/documents', async (req, reply) => {
    const actor = (req as any).actor;
    const query = req.query as any;
    const docs = svc.listDocuments({
      owner_person_id: query.all ? undefined : actor.actor_person_id,
      status: query.status,
      limit: Number(query.limit) || 50,
      offset: Number(query.offset) || 0,
    });
    return reply.send({ ok: true, data: docs });
  });

  fastify.get('/chroma-artist/documents/:docId', async (req, reply) => {
    const { docId } = req.params as any;
    const doc = svc.getDocumentById(docId);
    if (!doc) return reply.code(404).send({ ok: false, error: 'NOT_FOUND' });
    return reply.send({ ok: true, data: doc });
  });

  fastify.patch('/chroma-artist/documents/:docId', async (req, reply) => {
    const { docId } = req.params as any;
    const body = req.body as any;
    const doc = svc.updateDocument(docId, body);
    return reply.send({ ok: true, data: doc });
  });

  // ── Versions ───────────────────────────────────────────

  fastify.post('/chroma-artist/documents/:docId/versions', async (req, reply) => {
    const actor = (req as any).actor;
    const { docId } = req.params as any;
    const body = req.body as any;
    const ver = svc.createVersion({
      doc_id: docId,
      doc_json: typeof body.doc_json === 'string' ? body.doc_json : JSON.stringify(body.doc_json),
      snapshot_label: body.snapshot_label,
      asset_bundle_hash: body.asset_bundle_hash,
      font_manifest_hash: body.font_manifest_hash,
      created_by: actor.actor_person_id,
    });
    return reply.code(201).send({ ok: true, data: ver });
  });

  fastify.get('/chroma-artist/documents/:docId/versions', async (req, reply) => {
    const { docId } = req.params as any;
    const versions = svc.listVersions(docId);
    return reply.send({ ok: true, data: versions });
  });

  // ── Exports ────────────────────────────────────────────

  fastify.post('/chroma-artist/exports', async (req, reply) => {
    const actor = (req as any).actor;
    const body = req.body as any;
    const exp = svc.createExport({
      ...body,
      created_by: actor.actor_person_id,
    });
    return reply.code(201).send({ ok: true, data: exp });
  });

  fastify.get('/chroma-artist/exports/:exportId', async (req, reply) => {
    const { exportId } = req.params as any;
    const exp = svc.getExportById(exportId);
    if (!exp) return reply.code(404).send({ ok: false, error: 'NOT_FOUND' });
    return reply.send({ ok: true, data: exp });
  });
}
