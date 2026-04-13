// arc-core/src/routes/chromaMasterArtistLayers.ts
import type { FastifyInstance } from 'fastify';
import { CmaLayerService } from '../services/cmaLayerService.js';

export default async function chromaMasterArtistLayerRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const svc = new CmaLayerService(db);

  // Parse raw binary bodies for the pixels PUT endpoint
  fastify.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer' },
    (_req: any, body: Buffer, done: (err: Error | null, body?: Buffer) => void) => done(null, body),
  );

  // ── Layers CRUD ───────────────────────────────────────────────

  // GET /chroma-artist/documents/:docId/layers
  fastify.get('/chroma-artist/documents/:docId/layers', async (req, reply) => {
    const { docId } = req.params as any;
    const layers = svc.listLayers(docId);
    return reply.send({ ok: true, data: layers });
  });

  // POST /chroma-artist/documents/:docId/layers
  fastify.post('/chroma-artist/documents/:docId/layers', async (req, reply) => {
    const { docId } = req.params as any;
    const body = req.body as any;
    const layer = svc.upsertLayer({
      layer_id: body.layer_id,
      doc_id: docId,
      name: body.name,
      opacity: body.opacity,
      blend_mode: body.blend_mode,
      visible: body.visible,
      sort_order: body.sort_order,
    });
    return reply.code(201).send({ ok: true, data: layer });
  });

  // PATCH /chroma-artist/documents/:docId/layers/:layerId
  fastify.patch('/chroma-artist/documents/:docId/layers/:layerId', async (req, reply) => {
    const { docId, layerId } = req.params as any;
    const body = req.body as any;
    const layer = svc.upsertLayer({ layer_id: layerId, doc_id: docId, ...body });
    return reply.send({ ok: true, data: layer });
  });

  // DELETE /chroma-artist/documents/:docId/layers/:layerId
  fastify.delete('/chroma-artist/documents/:docId/layers/:layerId', async (req, reply) => {
    const { layerId } = req.params as any;
    svc.deleteLayer(layerId);
    return reply.send({ ok: true });
  });

  // ── Pixel blobs ───────────────────────────────────────────────

  // GET /chroma-artist/documents/:docId/layers/:layerId/pixels
  fastify.get('/chroma-artist/documents/:docId/layers/:layerId/pixels', async (req, reply) => {
    const { layerId } = req.params as any;
    const pixels = svc.getPixels(layerId);
    if (!pixels) return reply.code(404).send({ ok: false, error: 'NOT_FOUND' });
    return reply
      .header('Content-Type', 'application/octet-stream')
      .send(pixels);
  });

  // PUT /chroma-artist/documents/:docId/layers/:layerId/pixels
  fastify.put('/chroma-artist/documents/:docId/layers/:layerId/pixels', async (req, reply) => {
    const { layerId } = req.params as any;
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      return reply.code(400).send({ ok: false, error: 'EMPTY_BODY' });
    }
    svc.upsertPixels(layerId, body);
    return reply.send({ ok: true });
  });
}
