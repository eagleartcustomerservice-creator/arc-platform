/**
 * EFOS Derivative Manifest Routes
 *
 * Routes:
 *   GET /efos/derivatives/:job_id/manifest — download manifest JSON for a completed job
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import fs from 'node:fs/promises';
import { sendOk, sendNotFound, sendBadRequest } from '@arc/shared/utils/response';

export default async function efosDerivativeManifestRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  /**
   * GET /efos/derivatives/:job_id/manifest
   *
   * Returns the manifest JSON sidecar for a completed derivative job.
   * The manifest is a file on disk written during TIFF finalization.
   */
  fastify.get(
    '/efos/derivatives/:job_id/manifest',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };

      const job = db.prepare(
        'SELECT job_id, status, out_path, manifest_path, manifest_sha256 FROM efos_derivative_jobs WHERE job_id = ?',
      ).get(job_id) as any;

      if (!job) {
        return sendNotFound(reply, 'Derivative job not found');
      }

      if (job.status !== 'done') {
        return sendBadRequest(reply, `Job not completed (status: ${job.status})`);
      }

      if (!job.out_path) {
        return sendBadRequest(reply, 'No output path — job may not have produced a TIFF');
      }

      // Prefer explicit manifest_path (migration 147), fall back to convention
      const manifestPath = job.manifest_path ?? `${job.out_path}.manifest.json`;

      try {
        const text = await fs.readFile(manifestPath, 'utf8');
        const manifest = JSON.parse(text);

        reply.header('Content-Disposition', `attachment; filename="${job_id}.manifest.json"`);

        return sendOk(reply, {
          manifest,
          manifest_sha256: job.manifest_sha256 ?? null,
        });
      } catch (err: any) {
        if (err.code === 'ENOENT') {
          return sendNotFound(reply, 'Manifest file not found on disk');
        }
        throw err;
      }
    },
  );
}
