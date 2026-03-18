/**
 * EFOS Admin Dashboard Routes
 *
 * Three admin endpoints for print job observability:
 *   GET /efos/admin/strip-events   — paginated strip event feed
 *   GET /efos/admin/strip-rates    — sparkline chart series
 *   GET /efos/admin/kpis           — KPI cards (progress, ETA, cache stats)
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import EfosRipService from '../services/efosRipService.js';
import { EfosStripEventService } from '../services/efosStripEventService.js';
import { estimateEta, computeStripProgress } from '../services/efosEta.js';
import {
  stripEventsQuerySchema,
  stripRatesQuerySchema,
  kpisQuerySchema,
} from '../schemas/efosAdminDashboard.js';
import {
  sendOk,
  sendNotFound,
} from '@arc/shared/utils/response';

export default async function efosAdminDashboardRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const ripService = new EfosRipService(db, fastify.log);
  const stripEventService = new EfosStripEventService(db);

  // ── GET /efos/admin/strip-events ─────────────────────────────────
  fastify.get(
    '/efos/admin/strip-events',
    { schema: { querystring: stripEventsQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as {
        job_id: string;
        event_type?: string;
        limit?: number;
        offset?: number;
      };

      const job = ripService.getJob(query.job_id);
      if (!job) {
        return sendNotFound(reply, 'RIP job not found');
      }

      const result = stripEventService.getStripEvents(query.job_id, {
        eventType: query.event_type,
        limit: query.limit,
        offset: query.offset,
      });

      return sendOk(reply, {
        events: result.events,
        total: result.total,
      });
    },
  );

  // ── GET /efos/admin/strip-rates ──────────────────────────────────
  fastify.get(
    '/efos/admin/strip-rates',
    { schema: { querystring: stripRatesQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as { job_id: string };

      const job = ripService.getJob(query.job_id);
      if (!job) {
        return sendNotFound(reply, 'RIP job not found');
      }

      const series = stripEventService.getStripRatesSeries(query.job_id);

      return sendOk(reply, { series });
    },
  );

  // ── GET /efos/admin/kpis ─────────────────────────────────────────
  fastify.get(
    '/efos/admin/kpis',
    { schema: { querystring: kpisQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as { job_id: string };

      const job = ripService.getJob(query.job_id);
      if (!job) {
        return sendNotFound(reply, 'RIP job not found');
      }

      // Progress: strips_total = ceil(height_px / tile_size)
      const stripsDone = stripEventService.getStripsDone(query.job_id);
      const progress = computeStripProgress(job.height_px, job.tile_size, stripsDone);

      // ETA: trimmed mean of last 20 strip durations
      const recentMs = stripEventService.getRecentStripMs(query.job_id, 20);
      const etaMs = estimateEta(recentMs, progress.strips_total - progress.strips_done);

      // Cache KPIs
      const cache = stripEventService.getCacheHitKpis(query.job_id);

      // Render snapshot
      let renderSnapshot: unknown = null;
      if (job.render_snapshot_json) {
        try {
          renderSnapshot = JSON.parse(job.render_snapshot_json);
        } catch {
          renderSnapshot = null;
        }
      }

      return sendOk(reply, {
        job_id: job.job_id,
        status: job.status,
        progress,
        eta_ms: etaMs,
        cache,
        render_snapshot: renderSnapshot
          ? {
              hash: job.render_snapshot_hash,
              sealed_at: job.render_sealed_at,
              snapshot: renderSnapshot,
            }
          : null,
      });
    },
  );
}
