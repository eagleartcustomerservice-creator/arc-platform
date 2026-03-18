import type { FastifyInstance } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { segmentImage } from '../services/segmentationService.js';
import { CAPABILITIES as CAP } from '../auth/capabilities.js';

export default async function segmentationRoutes(fastify: FastifyInstance) {
  fastify.post<{ Params: { id: string } }>(
    '/cms/sessions/:id/segment',
    {
      preHandler: [(fastify as any).requireCapability(CAP.CMS_SESSIONS_READ)],
    },
    async (request, reply) => {
      const { id: sessionId } = request.params;

      const db = (fastify as any).db;
      const session = db
        .prepare('SELECT input_object_key FROM cms_sessions WHERE session_id = ?')
        .get(sessionId);

      if (!session) {
        return reply.status(404).send({ ok: false, error: 'Session not found' });
      }

      try {
        const imagePath = path.resolve(session.input_object_key);
        if (!fs.existsSync(imagePath)) {
          return reply.status(404).send({ ok: false, error: 'Source image not found' });
        }

        const { data, info } = await sharp(imagePath)
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });

        const result = await segmentImage(
          new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
          info.width,
          info.height,
        );

        const buffer = Buffer.from(result.mask.buffer);
        reply
          .header('Content-Type', 'application/octet-stream')
          .header('X-Mask-Width', result.maskW)
          .header('X-Mask-Height', result.maskH)
          .send(buffer);
      } catch (err: any) {
        if (err.message?.includes('model not found')) {
          return reply.status(503).send({
            ok: false,
            error: 'Segmentation model not available on this server',
          });
        }
        request.log.error(err, 'Segmentation failed');
        return reply.status(500).send({ ok: false, error: 'Segmentation failed' });
      }
    },
  );
}
