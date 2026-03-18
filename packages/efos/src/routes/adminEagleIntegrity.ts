import { FastifyPluginAsync } from 'fastify';
import { sendOk, toHttpError } from '@arc/shared/utils/response';
import { requireCapability } from '@arc/shared/auth/guard';
import { CAPABILITIES } from '@arc/shared/auth/capabilities';
import { EagleIntegritySweep } from '../jobs/eagleIntegritySweep.js';
import { EaglePipelineConductorWorker } from '../jobs/eaglePipelineConductor.js';
import {
  listIntegrityFindingsQuerySchema,
  resolveIntegrityFindingBodySchema,
  runPipelineConductorBodySchema,
} from '../schemas/adminEagleIntegrity.js';

const adminEagleIntegrityRoutes: FastifyPluginAsync = async (fastify) => {
  const efos = () => (fastify as any).eagleEfosService;

  fastify.get('/admin/eagle/integrity-findings', {
    schema: { querystring: listIntegrityFindingsQuerySchema },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const query = request.query as {
        site_id?: string;
        status?: 'open' | 'resolved' | 'ignored';
        severity?: 'warn' | 'error' | 'critical';
        finding_type?: string;
        printer_id?: string;
        limit?: number;
        offset?: number;
      };

      const result = efos().listIntegrityFindings({
        site_id: query.site_id,
        status: query.status,
        severity: query.severity,
        finding_type: query.finding_type,
        printer_id: query.printer_id,
        limit: query.limit,
        offset: query.offset,
      });

      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/admin/eagle/integrity-findings/:finding_id/resolve', {
    schema: { body: resolveIntegrityFindingBodySchema },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_PRESETS_ADMIN)],
  }, async (request, reply) => {
    try {
      const { finding_id } = request.params as { finding_id: string };
      const body = request.body as {
        resolution: 'resolved' | 'ignored';
        notes?: string;
        release_quarantine?: boolean;
        cooldown_minutes?: number;
      };
      const actor = (request as any).actor;
      const actorId = actor?.actor_person_id ?? actor?.sub ?? null;

      const finding = efos().resolveIntegrityFinding({
        finding_id,
        resolution: body.resolution,
        resolved_by: actorId,
        notes: body.notes ?? null,
        release_quarantine: body.release_quarantine ?? false,
        cooldown_minutes: body.cooldown_minutes ?? null,
      });

      return sendOk(reply, { finding });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/admin/eagle/integrity-sweep/run', {
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_PRESETS_ADMIN)],
  }, async (_request, reply) => {
    try {
      const db = (fastify as any).db;
      const sweep = new EagleIntegritySweep(db, fastify.log);
      const result = await sweep.run();
      return sendOk(reply, { sweep: result });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/admin/eagle/pipeline-conductor/run', {
    schema: { body: runPipelineConductorBodySchema },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_PRESETS_ADMIN)],
  }, async (request, reply) => {
    try {
      const db = (fastify as any).db;
      const body = (request.body as {
        worker_id?: string;
        dry_run?: boolean;
        run_hotfolder?: boolean;
        run_dispatch?: boolean;
        run_telemetry?: boolean;
        run_qc?: boolean;
        run_ship?: boolean;
        telemetry_dispatch_grace_minutes?: number;
      }) ?? {};
      const worker = new EaglePipelineConductorWorker(db, fastify.log, {
        worker_id: body.worker_id?.trim() || 'admin-pipeline-conductor',
        run_hotfolder: body.run_hotfolder ?? true,
        run_dispatch: body.run_dispatch ?? true,
        run_telemetry: body.run_telemetry ?? true,
        run_qc: body.run_qc ?? true,
        run_ship: body.run_ship ?? true,
        telemetry_dispatch_grace_minutes: body.telemetry_dispatch_grace_minutes ?? 0,
      });
      const result = await worker.run({ dry_run: body.dry_run ?? false });
      return sendOk(reply, { pipeline: result });
    } catch (err) {
      throw toHttpError(err);
    }
  });
};

export default adminEagleIntegrityRoutes;
