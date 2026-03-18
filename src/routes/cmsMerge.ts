/**
 * CMS Photomerge Route — Pairwise image merge endpoint.
 *
 * POST /cms/merge — multipart upload of two TIFFs + merge params
 * GET  /cms/merge/:id/download — stream merged TIFF result
 */

import { FastifyPluginAsync } from 'fastify';
import multipart from '@fastify/multipart';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mergeImagePair, type PhotoMergeRequest } from '../cms/kernel/photoMerge.js';

const MERGE_DIR = process.env.CMS_MERGE_DIR ?? './var/efos/merge';

let mergeCounter = 0;

const cmsMergeRoutes: FastifyPluginAsync = async (fastify) => {
  if (!fastify.hasContentTypeParser('multipart/form-data')) {
    await fastify.register(multipart, {
      limits: { fileSize: 6 * 1024 * 1024 * 1024 },
    });
  }

  // POST /cms/merge
  fastify.post('/merge', async (request, reply) => {
    const parts = request.parts();
    let bufferA: Buffer | null = null;
    let bufferB: Buffer | null = null;
    let positionHint: string = 'auto';
    let overlapPct: number = 25;

    for await (const part of parts) {
      if (part.type === 'file') {
        const chunks: Buffer[] = [];
        for await (const chunk of part.file) {
          chunks.push(chunk);
        }
        const buf = Buffer.concat(chunks);
        if (part.fieldname === 'imageA') bufferA = buf;
        else if (part.fieldname === 'imageB') bufferB = buf;
      } else {
        if (part.fieldname === 'position_hint') positionHint = part.value as string;
        else if (part.fieldname === 'overlap_pct') overlapPct = Number(part.value) || 25;
      }
    }

    if (!bufferA || bufferA.length === 0) {
      return reply.status(400).send({ ok: false, error: 'missing_image_a', reason: 'imageA file is required' });
    }
    if (!bufferB || bufferB.length === 0) {
      return reply.status(400).send({ ok: false, error: 'missing_image_b', reason: 'imageB file is required' });
    }

    const validHints = new Set(['left-right', 'top-bottom', 'auto']);
    if (!validHints.has(positionHint)) {
      return reply.status(400).send({ ok: false, error: 'invalid_position_hint', reason: `position_hint must be one of: ${[...validHints].join(', ')}` });
    }

    const req: PhotoMergeRequest = {
      positionHint: positionHint as any,
      overlapPct: Math.max(5, Math.min(50, overlapPct)),
    };

    const result = await mergeImagePair(bufferA, bufferB, req);

    fs.mkdirSync(MERGE_DIR, { recursive: true });
    const mergeId = `merge_${randomUUID().slice(0, 12)}`;
    mergeCounter++;
    const fileName = `Merge-${String(mergeCounter).padStart(3, '0')}.tif`;
    const filePath = path.join(MERGE_DIR, `${mergeId}.tif`);
    fs.writeFileSync(filePath, result.buffer);

    return {
      ok: true,
      data: {
        merge_id: mergeId,
        file_name: fileName,
        width: result.width,
        height: result.height,
        bytes: result.bytes,
        fingerprint: result.fingerprint,
        download_url: `/v1/cms/merge/${mergeId}/download`,
        alignment: {
          offset_x: result.alignmentInfo.offsetX,
          offset_y: result.alignmentInfo.offsetY,
          rotation_deg: result.alignmentInfo.rotation,
          confidence: result.alignmentInfo.confidence,
        },
      },
    };
  });

  // GET /cms/merge/:id/download
  fastify.get('/merge/:id/download', async (request, reply) => {
    const { id } = request.params as { id: string };
    const filePath = path.join(MERGE_DIR, `${id}.tif`);

    if (!fs.existsSync(filePath)) {
      return reply.status(404).send({ ok: false, error: 'not_found', reason: 'Merge result not found or expired' });
    }

    const stat = fs.statSync(filePath);
    reply.header('Content-Type', 'image/tiff');
    reply.header('Content-Length', stat.size);
    reply.header('Content-Disposition', `attachment; filename="${id}.tif"`);
    return reply.send(fs.createReadStream(filePath));
  });
};

export default cmsMergeRoutes;
