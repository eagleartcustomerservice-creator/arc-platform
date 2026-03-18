/**
 * EFOS Derivative Output Routes
 *
 * Routes:
 *   GET /efos/derivatives/:job_id/output — stream the output BigTIFF for a completed job
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import { sendNotFound, sendBadRequest } from '@arc/shared/utils/response';

export default async function efosDerivativeOutputRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  /**
   * GET /efos/derivatives/:job_id/output
   *
   * Streams the output BigTIFF file for a finalized derivative job.
   * Returns 404 if job not found, 400 if not finalized or no output path.
   */
  fastify.get(
    '/efos/derivatives/:job_id/output',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };

      const job = db.prepare(
        'SELECT job_id, status, out_path, finalized_at FROM efos_derivative_jobs WHERE job_id = ?',
      ).get(job_id) as any;

      if (!job) {
        return sendNotFound(reply, 'Derivative job not found');
      }

      if (job.status !== 'done') {
        return sendBadRequest(reply, `Job not completed (status: ${job.status})`);
      }

      if (!job.finalized_at || !job.out_path) {
        return sendBadRequest(reply, 'Job not finalized — no output file available');
      }

      // Verify file exists on disk
      try {
        await fsPromises.stat(job.out_path);
      } catch (err: any) {
        if (err.code === 'ENOENT') {
          return sendNotFound(reply, 'Output file not found on disk');
        }
        throw err;
      }

      reply.header('Content-Type', 'image/tiff');
      reply.header('Content-Disposition', `attachment; filename="${job_id}.tif"`);

      const stream = fs.createReadStream(job.out_path);
      return reply.send(stream);
    },
  );
}
