import { randomUUID } from 'crypto';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';

/**
 * Asset Derivatives Delivery Routes
 *
 * Serves derivative availability and status for a given master asset.
 * The frontend reads from these endpoints to determine which derivatives
 * to use for display (thumb/card/hero/preview_wm) and shows a
 * "processing" state when derivatives are not yet ready.
 */
export default async function assetDerivativesRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  /**
   * GET /v1/assets/:master_id/derivatives
   *
   * Returns the derivative catalog for a master asset:
   * - All planned/queued/rendering/ready/failed derivatives
   * - Ready derivatives include object_key + dimensions for direct serving
   * - Non-ready derivatives include status so the UI can show "processing"
   */
  fastify.get(
    '/v1/assets/:master_id/derivatives',
    async (
      request: FastifyRequest<{ Params: { master_id: string } }>,
      reply: FastifyReply,
    ) => {
      const { master_id } = request.params;

      // 1. Verify asset exists
      const asset = db.prepare(
        'SELECT master_id, title FROM master_assets WHERE master_id = ?',
      ).get(master_id) as { master_id: string; title: string } | undefined;

      if (!asset) {
        return reply.code(404).send({ ok: false, error: 'Asset not found' });
      }

      // 2. Get all derivatives for this asset from the registry
      const derivatives = db.prepare(`
        SELECT
          ad.derivative_id,
          ad.spec_key,
          ad.spec_version,
          ad.status,
          ad.object_key,
          ad.output_sha256,
          ad.width_px,
          ad.height_px,
          ad.file_size_bytes,
          ad.format,
          ad.colorspace,
          ad.error_code,
          ad.rendered_at,
          dsc.display_name,
          dsc.family,
          dsc.sort_order
        FROM asset_derivatives ad
        LEFT JOIN derivative_spec_catalog dsc ON ad.spec_key = dsc.spec_key
        WHERE ad.master_id = ?
        ORDER BY dsc.sort_order ASC, ad.spec_key ASC
      `).all(master_id) as any[];

      // 3. Get analysis status
      const facts = db.prepare(
        'SELECT analyze_status, format_class, format_family, width_px, height_px, sniffed_mime FROM asset_master_facts WHERE master_id = ?',
      ).get(master_id) as any | undefined;

      // 4. Compute summary
      const readyCount = derivatives.filter((d: any) => d.status === 'ready').length;
      const totalCount = derivatives.length;
      const hasFailures = derivatives.some((d: any) => d.status === 'failed');

      // 5. Build response
      const available = derivatives
        .filter((d: any) => d.status === 'ready')
        .map((d: any) => ({
          spec_key: d.spec_key,
          display_name: d.display_name,
          family: d.family,
          object_key: d.object_key,
          width: d.width_px,
          height: d.height_px,
          format: d.format,
          file_size_bytes: d.file_size_bytes,
          rendered_at: d.rendered_at,
        }));

      const pending = derivatives
        .filter((d: any) => d.status !== 'ready' && d.status !== 'failed')
        .map((d: any) => ({
          spec_key: d.spec_key,
          display_name: d.display_name,
          status: d.status,
        }));

      const failed = derivatives
        .filter((d: any) => d.status === 'failed')
        .map((d: any) => ({
          spec_key: d.spec_key,
          display_name: d.display_name,
          error_code: d.error_code,
        }));

      return reply.send({
        ok: true,
        data: {
          master_id,
          analysis: facts
            ? {
                status: facts.analyze_status,
                format_class: facts.format_class,
                format_family: facts.format_family,
                width_px: facts.width_px,
                height_px: facts.height_px,
              }
            : null,
          summary: {
            total: totalCount,
            ready: readyCount,
            pending: totalCount - readyCount - (hasFailures ? failed.length : 0),
            failed: failed.length,
            all_ready: readyCount === totalCount && totalCount > 0,
          },
          available,
          pending,
          failed,
        },
      });
    },
  );

  /**
   * GET /v1/assets/:master_id/derivatives/:spec_key
   *
   * Returns a single derivative by spec key.
   * If ready: includes object_key for direct serving.
   * If not ready: returns status and processing state.
   */
  fastify.get(
    '/v1/assets/:master_id/derivatives/:spec_key',
    async (
      request: FastifyRequest<{
        Params: { master_id: string; spec_key: string };
      }>,
      reply: FastifyReply,
    ) => {
      const { master_id, spec_key } = request.params;

      const derivative = db.prepare(`
        SELECT
          ad.*,
          dsc.display_name,
          dsc.family,
          dsc.render_params_json
        FROM asset_derivatives ad
        LEFT JOIN derivative_spec_catalog dsc ON ad.spec_key = dsc.spec_key
        WHERE ad.master_id = ? AND ad.spec_key = ?
      `).get(master_id, spec_key) as any | undefined;

      if (!derivative) {
        return reply.code(404).send({
          ok: false,
          error: 'Derivative not found',
          reason: 'No derivative planned for this spec_key on this asset',
        });
      }

      return reply.send({
        ok: true,
        data: {
          derivative_id: derivative.derivative_id,
          master_id: derivative.master_id,
          spec_key: derivative.spec_key,
          spec_version: derivative.spec_version,
          display_name: derivative.display_name,
          family: derivative.family,
          status: derivative.status,
          object_key: derivative.status === 'ready' ? derivative.object_key : null,
          output_sha256: derivative.status === 'ready' ? derivative.output_sha256 : null,
          width: derivative.width_px,
          height: derivative.height_px,
          format: derivative.format,
          file_size_bytes: derivative.file_size_bytes,
          colorspace: derivative.colorspace,
          error_code: derivative.error_code,
          error_detail: derivative.error_detail,
          rendered_at: derivative.rendered_at,
          created_at: derivative.created_at,
        },
      });
    },
  );

  /**
   * POST /v1/assets/:master_id/derivatives/backfill
   *
   * Trigger re-analysis and derivative planning for an existing master asset.
   * Use this to generate derivatives for assets uploaded before the pipeline was active.
   */
  fastify.post(
    '/v1/assets/:master_id/derivatives/backfill',
    async (
      request: FastifyRequest<{ Params: { master_id: string } }>,
      reply: FastifyReply,
    ) => {
      const { master_id } = request.params;
      const engine = (fastify as any).derivativeEngine;

      if (!engine) {
        return reply.code(503).send({
          ok: false,
          error: 'Derivative engine not available',
        });
      }

      // 1. Get the master asset and its primary media file
      const asset = db.prepare(`
        SELECT ma.master_id, mam.file_id
        FROM master_assets ma
        LEFT JOIN master_asset_media mam ON ma.master_id = mam.master_id AND mam.media_role = 'primary'
        WHERE ma.master_id = ?
      `).get(master_id) as { master_id: string; file_id: string | null } | undefined;

      if (!asset) {
        return reply.code(404).send({ ok: false, error: 'Asset not found' });
      }

      if (!asset.file_id) {
        return reply.code(400).send({
          ok: false,
          error: 'Asset has no master file attached',
        });
      }

      // 2. Get the media file details
      const mediaFile = db.prepare(`
        SELECT file_id, object_key, content_hash_sha256, mime_type, original_filename
        FROM media_files WHERE file_id = ?
      `).get(asset.file_id) as any | undefined;

      if (!mediaFile) {
        return reply.code(400).send({
          ok: false,
          error: 'Master media file not found',
        });
      }

      // 3. Enqueue analyze (idempotent — will skip if already done with same hash+version)
      const jobId = engine.enqueueAnalyze({
        masterId: master_id,
        fileId: mediaFile.file_id,
        objectKey: mediaFile.object_key,
        contentHashSha256: mediaFile.content_hash_sha256,
        mimeType: mediaFile.mime_type,
        originalFilename: mediaFile.original_filename || 'unknown',
        triggeredBy: 'backfill',
      });

      return reply.send({
        ok: true,
        data: {
          master_id,
          job_id: jobId,
          enqueued: jobId !== null,
          message: jobId
            ? 'Backfill analysis enqueued'
            : 'Analysis already exists for this asset (idempotent skip)',
        },
      });
    },
  );
}
