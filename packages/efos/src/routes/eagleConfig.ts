import type { FastifyPluginAsync } from 'fastify';
import { sendOk, sendError, toHttpError } from '@arc/shared/utils/response';
import { requireCapability } from '@arc/shared/auth/guard';
import { CAPABILITIES } from '@arc/shared/auth/capabilities';
import {
  eaglePublishPresetBundleBody,
  eagleUpsertMediaCatalogBody,
  eagleUpsertMediaAliasesBody,
  eagleResolveMediaBody,
  eagleValidateJobPackageBody,
  eagleSealJobPackageBody,
  eagleListJobPackagesQuery,
  eagleListQcRecordsQuery,
  eagleCreateQcRecordBody,
  eagleListExceptionRequestsQuery,
  eagleCreateExceptionRequestBody,
  eagleResolveExceptionRequestBody,
  eagleListSitesQuery,
  eagleUpsertSiteTopologyBody,
  eaglePipelineStageStartBody,
  eaglePipelineStageCompleteBody,
  eaglePipelineStageFailBody,
  eagleWorkerPackagePullBody,
  eagleWorkerValidateLockBody,
  eagleWorkerRenderDerivativeBody,
  eagleWorkerRipSpoolBody,
  eagleWorkerPrintDispatchBody,
  eagleWorkerTelemetryCorrelateBody,
  eagleWorkerQcGateBody,
  eagleWorkerShipCloseoutBody,
  eagleWorkerExceptionResolveBody,
  eagleWorkerExceptionCreateBody,
  eagleDispatchGateEvaluateBody,
  eagleDispatchSelectTargetBody,
  eagleDispatchReleaseReservationBody,
  eagleDispatchConsumeReservationBody,
  eagleAppendTelemetryEventsBody,
  eagleCorrelateTelemetryBody,
  eagleShipCloseoutBody,
  eagleHotfolderIntakeBody,
} from '../schemas/eagleConfig.js';
import type {
  EagleSiteTopologyInput,
  EaglePipelineStageStartInput,
  EaglePipelineStageCompleteInput,
  EaglePipelineStageFailInput,
  EaglePackagePullInput,
  EagleValidateLockInput,
  EagleRenderDerivativeInput,
  EagleRipSpoolInput,
  EagleDispatchExecuteInput,
  EagleQcGateInput,
  EagleExceptionCreateInput,
  EagleExceptionResolveInput,
  DispatchGateParams,
  EagleDispatchSelectTargetInput,
  EagleDispatchReleaseReservationInput,
  EagleDispatchConsumeReservationInput,
  EagleTelemetryCorrelationInput,
  EagleTelemetryEventInput,
  EagleShipCloseoutInput,
  EagleHotfolderIntakeInput,
  PublishPresetBundleInput,
  MediaCatalogInput,
  MediaAliasInput,
} from '../services/eagleEfos.js';

const eagleConfigRoutes: FastifyPluginAsync = async (fastify) => {
  const svc = () => (fastify as any).eagleEfosService;

  fastify.get('/sites', {
    schema: { querystring: eagleListSitesQuery },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const query = request.query as { status?: 'active' | 'inactive' };
      const sites = svc().listSites({
        status: query?.status,
      });
      return sendOk(reply, { sites });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/sites/topology', {
    schema: { body: eagleUpsertSiteTopologyBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const body = request.body as EagleSiteTopologyInput;
      const topology = svc().upsertSiteTopology(body);
      return sendOk(reply, { topology }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.get('/sites/:site_id/topology', {
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const { site_id } = request.params as { site_id: string };
      const topology = svc().getSiteTopology(site_id);
      return sendOk(reply, { topology });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/pipeline/stages/start', {
    schema: { body: eaglePipelineStageStartBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const stageRun = svc().startPipelineStage(request.body as EaglePipelineStageStartInput);
      return sendOk(reply, { stage_run: stageRun }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/pipeline/stages/complete', {
    schema: { body: eaglePipelineStageCompleteBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const result = svc().completePipelineStage(request.body as EaglePipelineStageCompleteInput);
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/pipeline/stages/fail', {
    schema: { body: eaglePipelineStageFailBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const stageRun = svc().failPipelineStage(request.body as EaglePipelineStageFailInput);
      return sendOk(reply, { stage_run: stageRun });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/pipeline/workers/render-derivative', {
    schema: { body: eagleWorkerRenderDerivativeBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const body = request.body as EagleRenderDerivativeInput;
      const result = svc().completeRenderDerivative(body);
      if (!result.completed) {
        return sendError(
          reply,
          409,
          'RENDER_DERIVATIVE_INCOMPLETE',
          'Render derivative stage could not be completed for this job',
          result,
        );
      }
      return sendOk(reply, { render_derivative: result }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/pipeline/workers/package-pull', {
    schema: { body: eagleWorkerPackagePullBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const body = request.body as EaglePackagePullInput;
      const result = svc().executePackagePull(body);
      if (!result.completed) {
        return sendError(
          reply,
          409,
          'PACKAGE_PULL_INCOMPLETE',
          'Package pull stage could not be completed for this job',
          result,
        );
      }
      return sendOk(reply, { package_pull: result }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/pipeline/workers/validate-lock', {
    schema: { body: eagleWorkerValidateLockBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const body = request.body as EagleValidateLockInput;
      const result = svc().executeValidateAndLock(body);
      if (!result.completed) {
        return sendError(
          reply,
          409,
          'VALIDATE_LOCK_INCOMPLETE',
          'Validate and lock stage could not be completed for this job',
          result,
        );
      }
      return sendOk(reply, { validate_lock: result }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/pipeline/workers/rip-spool', {
    schema: { body: eagleWorkerRipSpoolBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const body = request.body as EagleRipSpoolInput;
      const result = svc().completeRipSpool(body);
      if (!result.completed) {
        return sendError(
          reply,
          409,
          'RIP_SPOOL_INCOMPLETE',
          'RIP spool stage could not be completed for this job',
          result,
        );
      }
      return sendOk(reply, { rip_spool: result }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/pipeline/workers/print-dispatch', {
    schema: { body: eagleWorkerPrintDispatchBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const body = request.body as EagleDispatchExecuteInput;
      const result = svc().executePrintDispatch(body);
      if (!result.dispatched) {
        return sendError(
          reply,
          409,
          'DISPATCH_EXECUTION_INCOMPLETE',
          'Print dispatch stage could not be completed for this job',
          result,
        );
      }
      return sendOk(reply, { print_dispatch: result }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/pipeline/workers/telemetry-correlate', {
    schema: { body: eagleWorkerTelemetryCorrelateBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const body = request.body as EagleTelemetryCorrelationInput;
      const result = svc().correlateTelemetryToDispatch(body);
      if (!result.correlated) {
        return sendError(
          reply,
          409,
          'TELEMETRY_CORRELATION_INCOMPLETE',
          'Telemetry correlation could not be completed for this job',
          result,
        );
      }
      return sendOk(reply, { telemetry_correlation: result }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/pipeline/workers/qc-gate', {
    schema: { body: eagleWorkerQcGateBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const actor = (request as any).actor;
      const body = request.body as EagleQcGateInput;
      const result = svc().executeQcGate({
        ...body,
        operator_id: body.operator_id ?? body.worker_id ?? actor?.sub ?? actor?.actor_person_id ?? null,
      });
      if (!result.completed) {
        return sendError(
          reply,
          409,
          'QC_GATE_INCOMPLETE',
          'QC gate stage could not be completed for this job',
          result,
        );
      }
      return sendOk(reply, { qc_gate: result }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/pipeline/workers/ship-closeout', {
    schema: { body: eagleWorkerShipCloseoutBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const actor = (request as any).actor;
      const body = request.body as EagleShipCloseoutInput & { worker_id?: string | null };
      const result = svc().completeShipCloseout({
        ...body,
        closed_by: body.closed_by ?? body.worker_id ?? actor?.sub ?? actor?.actor_person_id ?? null,
      });
      if (!result.closed) {
        return sendError(
          reply,
          409,
          'SHIP_CLOSEOUT_INCOMPLETE',
          'Ship closeout stage could not be completed for this job',
          result,
        );
      }
      return sendOk(reply, { ship_closeout: result }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/pipeline/workers/exception-resolve', {
    schema: { body: eagleWorkerExceptionResolveBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const actor = (request as any).actor;
      const body = request.body as EagleExceptionResolveInput;
      const result = svc().executeExceptionResolution({
        ...body,
        resolved_by: body.resolved_by ?? body.worker_id ?? actor?.sub ?? actor?.actor_person_id ?? null,
      });
      if (!result.completed) {
        return sendError(
          reply,
          409,
          'EXCEPTION_RESOLUTION_INCOMPLETE',
          'Exception resolution could not be completed',
          result,
        );
      }
      return sendOk(reply, { exception_resolution: result }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/pipeline/workers/exception-create', {
    schema: { body: eagleWorkerExceptionCreateBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const actor = (request as any).actor;
      const body = request.body as EagleExceptionCreateInput;
      const result = svc().executeExceptionCreate({
        ...body,
        requested_by: body.requested_by ?? body.worker_id ?? actor?.sub ?? actor?.actor_person_id ?? null,
      });
      if (!result.completed) {
        return sendError(
          reply,
          409,
          'EXCEPTION_CREATE_INCOMPLETE',
          'Exception request could not be created',
          result,
        );
      }
      return sendOk(reply, { exception_create: result }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.get('/pipeline/:job_id/:job_version', {
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const { job_id, job_version } = request.params as { job_id: string; job_version: string };
      const state = svc().getPipelineState(job_id, Number(job_version));
      return sendOk(reply, { pipeline: state });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/dispatch/gate/evaluate', {
    schema: { body: eagleDispatchGateEvaluateBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const result = svc().evaluateDispatchGate(request.body as DispatchGateParams);
      if (!result.ok) {
        return sendError(reply, 409, 'DISPATCH_GATE_BLOCKED', 'Dispatch blocked by EFOS gate policy', {
          errors: result.errors,
          warnings: result.warnings,
          package_row: result.package_row ?? null,
        });
      }
      return sendOk(reply, { dispatch_gate: result });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/dispatch/select-target', {
    schema: { body: eagleDispatchSelectTargetBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const selection = svc().selectDispatchTarget(request.body as EagleDispatchSelectTargetInput);
      if (!selection.ok) {
        return sendError(reply, 409, 'DISPATCH_TARGET_UNAVAILABLE', 'No eligible dispatch target available', selection);
      }
      return sendOk(reply, { dispatch_selection: selection }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/dispatch/reservations/:reservation_id/release', {
    schema: { body: eagleDispatchReleaseReservationBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const actor = (request as any).actor;
      const { reservation_id } = request.params as { reservation_id: string };
      const body = request.body as { reason?: string };
      const reservation = svc().releaseDispatchReservation({
        reservation_id,
        released_by: actor?.sub ?? actor?.actor_person_id ?? null,
        reason: body?.reason ?? null,
      } as EagleDispatchReleaseReservationInput);
      return sendOk(reply, { reservation });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/dispatch/reservations/:reservation_id/consume', {
    schema: { body: eagleDispatchConsumeReservationBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const actor = (request as any).actor;
      const { reservation_id } = request.params as { reservation_id: string };
      const body = request.body as { dispatch_metadata?: Record<string, unknown> };
      const result = svc().consumeDispatchReservation({
        reservation_id,
        consumed_by: actor?.sub ?? actor?.actor_person_id ?? null,
        dispatch_metadata: body?.dispatch_metadata ?? null,
      } as EagleDispatchConsumeReservationInput);
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/telemetry/events', {
    schema: { body: eagleAppendTelemetryEventsBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const body = request.body as {
        job_id: string;
        job_version?: number;
        printer_id?: string;
        events: EagleTelemetryEventInput[];
      };
      const requestedVersion = Number(body.job_version ?? 1);
      const jobVersion = Number.isInteger(requestedVersion) && requestedVersion > 0
        ? requestedVersion
        : 1;

      const result = svc().appendTelemetryEvents({
        job_id: body.job_id,
        job_version: jobVersion,
        printer_id: body.printer_id ?? null,
        events: body.events,
      });

      const eventTypes = new Set(
        (Array.isArray(body.events) ? body.events : [])
          .map((event) => String(event.type ?? '').trim().toUpperCase())
          .filter((eventType) => eventType.length > 0),
      );

      let packageStatus: 'PRINTING' | 'QC' | 'FAILED' | null = null;
      if (eventTypes.has('ERROR')) {
        packageStatus = 'FAILED';
      } else if (eventTypes.has('PRINT_COMPLETED') || eventTypes.has('PRINT_END')) {
        packageStatus = 'QC';
      } else if (eventTypes.has('PRINT_STARTED') || eventTypes.has('PRINT_START')) {
        packageStatus = 'PRINTING';
      }

      if (packageStatus) {
        const pkg = svc().getJobPackage(body.job_id, jobVersion);
        if (pkg) {
          svc().markJobPackageStatus(body.job_id, jobVersion, packageStatus);
        }
      }

      return sendOk(reply, {
        count: result.count,
        efos_package_status: packageStatus,
      }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/telemetry/correlate', {
    schema: { body: eagleCorrelateTelemetryBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const result = svc().correlateTelemetryToDispatch(request.body as EagleTelemetryCorrelationInput);
      if (!result.correlated) {
        return sendError(
          reply,
          409,
          'TELEMETRY_CORRELATION_INCOMPLETE',
          'Telemetry correlation could not be completed for this job',
          result,
        );
      }
      return sendOk(reply, { correlation: result }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/ship/closeout', {
    schema: { body: eagleShipCloseoutBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const actor = (request as any).actor;
      const body = request.body as EagleShipCloseoutInput;
      const result = svc().completeShipCloseout({
        ...body,
        closed_by: body.closed_by ?? actor?.sub ?? actor?.actor_person_id ?? null,
      });
      if (!result.closed) {
        return sendError(
          reply,
          409,
          'SHIP_CLOSEOUT_INCOMPLETE',
          'Ship closeout could not be completed for this job',
          result,
        );
      }
      return sendOk(reply, { ship_closeout: result }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/hotfolders/intake', {
    schema: { body: eagleHotfolderIntakeBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const intake = svc().ingestHotfolderInbound(request.body as EagleHotfolderIntakeInput);
      if (!intake.accepted) {
        return sendError(reply, 409, 'HOTFOLDER_INTAKE_REJECTED', 'Hotfolder intake rejected by deterministic validation policy', intake);
      }
      return sendOk(reply, { intake }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.get('/preset-bundles', {
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const query = request.query as { lane?: 'AQ' | 'SOL'; printer_class?: 'AQ44' | 'AQ64' | 'SOL64'; status?: string };
      const bundles = svc().listPresetBundles({
        lane: query?.lane,
        printer_class: query?.printer_class,
        status: query?.status,
      });
      return sendOk(reply, { bundles });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/preset-bundles', {
    schema: { body: eaglePublishPresetBundleBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_PRESETS_ADMIN)],
  }, async (request, reply) => {
    try {
      const actor = (request as any).actor;
      const published = svc().publishPresetBundle({
        ...(request.body as PublishPresetBundleInput),
        published_by: actor?.sub ?? actor?.actor_person_id ?? null,
      });
      return sendOk(reply, { preset_bundle: published }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/media/catalog', {
    schema: { body: eagleUpsertMediaCatalogBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const body = request.body as { items: MediaCatalogInput[] };
      const result = svc().upsertMediaCatalog(body.items);
      return sendOk(reply, result, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/media/aliases', {
    schema: { body: eagleUpsertMediaAliasesBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const body = request.body as { items: MediaAliasInput[] };
      const result = svc().upsertMediaAliases(body.items);
      return sendOk(reply, result, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/media/resolve', {
    schema: { body: eagleResolveMediaBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const body = request.body as { device_media_id: string; source?: string };
      const resolution = svc().resolveMediaAlias(body.device_media_id, body.source ?? 'global');
      if (!resolution.matched) {
        return sendError(reply, 409, 'MEDIA_UNKNOWN', `No canonical media mapping found for '${body.device_media_id}'`, {
          normalized_device_media_id: resolution.normalized_device_media_id,
        });
      }
      return sendOk(reply, resolution);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/job-packages/validate', {
    schema: { body: eagleValidateJobPackageBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const body = request.body as { manifest: Record<string, unknown> };
      const validation = svc().validateJobPackage(body.manifest);
      if (!validation.ok) {
        return sendError(reply, 409, 'JOB_PACKAGE_INVALID', 'Job package validation failed', {
          errors: validation.errors,
        });
      }
      return sendOk(reply, validation);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/job-packages/seal', {
    schema: { body: eagleSealJobPackageBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const actor = (request as any).actor;
      const body = request.body as { manifest: Record<string, unknown> };
      const pkg = svc().sealJobPackage(body.manifest, actor?.sub ?? actor?.actor_person_id ?? null);
      return sendOk(reply, { job_package: pkg }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.get('/job-packages', {
    schema: { querystring: eagleListJobPackagesQuery },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const query = request.query as {
        job_id?: string;
        status?: 'SEALED' | 'VALIDATED' | 'DISPATCHED' | 'PRINTING' | 'QC' | 'CLOSED' | 'FAILED' | 'CANCELED';
        site_id?: string;
        lane?: 'AQ' | 'SOL';
        printer_class?: 'AQ44' | 'AQ64' | 'SOL64';
        target_printer_id?: string;
        media_sku?: string;
        preset_id?: string;
        account_id?: string;
        project_id?: string;
        limit?: number;
        offset?: number;
      };
      const result = svc().listJobPackages(query);
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.get('/job-packages/:job_id/:job_version', {
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const { job_id, job_version } = request.params as { job_id: string; job_version: string };
      const row = svc().getJobPackage(job_id, Number(job_version));
      if (!row) {
        return sendError(reply, 404, 'NOT_FOUND', `Job package '${job_id}' v${job_version} not found`);
      }
      return sendOk(reply, { job_package: row });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.get('/qc/records', {
    schema: { querystring: eagleListQcRecordsQuery },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const query = request.query as {
        job_id?: string;
        job_version?: number;
        operator_id?: string;
        printer_id?: string;
        media_sku?: string;
        qc_result?: 'PASS' | 'FAIL';
        limit?: number;
        offset?: number;
      };
      const result = svc().listQcRecords(query);
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/qc/records', {
    schema: { body: eagleCreateQcRecordBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const actor = (request as any).actor;
      const body = request.body as {
        job_id: string;
        job_version?: number;
        printer_id?: string;
        media_sku?: string;
        qc_result: 'PASS' | 'FAIL';
        reason_codes?: string[];
        notes?: string;
        idempotency_key?: string;
      };
      const record = svc().recordQcRecord({
        ...body,
        operator_id: actor?.sub ?? actor?.actor_person_id ?? null,
      });
      return sendOk(reply, {
        qc_record: record.qc_record,
        qc_gate_stage: record.stage_run,
        auto_exception_request: record.auto_exception_request,
        warnings: record.warnings,
      }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.get('/exceptions', {
    schema: { querystring: eagleListExceptionRequestsQuery },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const query = request.query as {
        job_id?: string;
        job_version?: number;
        status?: 'pending' | 'approved' | 'denied' | 'applied';
        reason_code?: string;
        limit?: number;
        offset?: number;
      };
      const result = svc().listExceptionRequests(query);
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/exceptions', {
    schema: { body: eagleCreateExceptionRequestBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const actor = (request as any).actor;
      const body = request.body as {
        job_id: string;
        job_version?: number;
        reason_code: string;
        details?: Record<string, unknown>;
      };
      const exceptionRequest = svc().createExceptionRequest({
        ...body,
        requested_by: actor?.sub ?? actor?.actor_person_id ?? null,
      });
      return sendOk(reply, { exception_request: exceptionRequest }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/exceptions/:exception_id/resolve', {
    schema: { body: eagleResolveExceptionRequestBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const actor = (request as any).actor;
      const { exception_id } = request.params as { exception_id: string };
      const body = request.body as {
        resolution: 'approved' | 'denied' | 'applied';
        notes?: string;
        apply_reprint?: boolean;
      };
      const result = svc().resolveExceptionRequest({
        exception_id,
        resolution: body.resolution,
        notes: body.notes,
        apply_reprint: body.apply_reprint ?? false,
        resolved_by: actor?.sub ?? actor?.actor_person_id ?? null,
      });
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });
  // ══════════════════════════════════════════════════════════════
  // PRINTER LIVE STATUS
  // ══════════════════════════════════════════════════════════════

  /**
   * TCP probe — attempt to connect to a host:port with a short timeout.
   * Resolves true if the port is open, false otherwise.
   */
  async function tcpProbe(host: string, port: number, timeoutMs = 2000): Promise<boolean> {
    const net = await import('node:net');
    return new Promise((resolve) => {
      const socket = new net.Socket();
      const timer = setTimeout(() => { socket.destroy(); resolve(false); }, timeoutMs);
      socket.once('connect', () => { clearTimeout(timer); socket.destroy(); resolve(true); });
      socket.once('error', () => { clearTimeout(timer); socket.destroy(); resolve(false); });
      socket.connect(port, host);
    });
  }

  /**
   * Check if printer is reachable via CUPS.
   * First tries an exact match on printerId; if that fails, scans all CUPS queues
   * for a ready printer whose name contains the manufacturer hint.
   * Returns the resolved CUPS queue name, or null if nothing found.
   */
  async function cupsProbe(
    printerId: string,
    manufacturerHint?: string,
  ): Promise<string | null> {
    const { execFile } = await import('node:child_process');

    // Attempt exact queue lookup
    const exactOk = await new Promise<boolean>((resolve) => {
      execFile('lpstat', ['-p', printerId], { timeout: 3000 }, (err, stdout, stderr) => {
        if (err) return resolve(false);
        const out = ((stdout ?? '') + ' ' + (stderr ?? '')).toLowerCase();
        resolve(out.includes(printerId.toLowerCase()) && !out.includes('disabled') && !out.includes('offline'));
      });
    });
    if (exactOk) return printerId;

    // Fallback: scan all queues for a ready printer matching manufacturerHint
    return new Promise<string | null>((resolve) => {
      execFile('lpstat', ['-p'], { timeout: 3000 }, (err, stdout) => {
        if (err || !stdout) return resolve(null);
        for (const line of stdout.split('\n')) {
          const lower = line.toLowerCase();
          if (lower.includes('disabled') || lower.includes('offline')) continue;
          // Format: "printer QUEUE_NAME is idle.  enabled since ..."
          const m = line.match(/^printer\s+(\S+)\s+is\s+/i);
          if (!m) continue;
          const queueName = m[1];
          if (manufacturerHint && !queueName.toLowerCase().includes(manufacturerHint.toLowerCase())) continue;
          return resolve(queueName);
        }
        resolve(null);
      });
    });
  }

  /**
   * Discover all available CUPS queues (name + ready state).
   * Used by the Fleet tab registration UI.
   */
  async function discoverCupsQueues(): Promise<Array<{ queue: string; ready: boolean; description: string }>> {
    const { execFile } = await import('node:child_process');
    return new Promise((resolve) => {
      execFile('lpstat', ['-p'], { timeout: 5000 }, (err, stdout) => {
        if (err || !stdout) return resolve([]);
        const queues: Array<{ queue: string; ready: boolean; description: string }> = [];
        for (const line of stdout.split('\n')) {
          const m = line.match(/^printer\s+(\S+)\s+is\s+(\S+)/i);
          if (!m) continue;
          queues.push({
            queue: m[1],
            ready: !line.toLowerCase().includes('disabled') && !line.toLowerCase().includes('offline'),
            description: line.trim(),
          });
        }
        resolve(queues);
      });
    });
  }

  /**
   * Query CUPS marker attributes (ink levels, names, colors) via ipptool.
   * Optionally triggers ReportLevels first to refresh stale data.
   */
  async function cupsInkLevels(printerId: string, refreshFirst = true): Promise<{
    inkLevels: Array<{ channel: string; abbr: string; level: number; color: string }>;
    maintenanceTank: { level: number; capacity: 100 };
  } | null> {
    const { execFile } = await import('node:child_process');
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');

    // Trigger ReportLevels so the driver queries the hardware
    if (refreshFirst) {
      const cmdFile = path.join(os.tmpdir(), `cups_report_${printerId}.txt`);
      fs.writeFileSync(cmdFile, '#CUPS-COMMAND\nReportLevels\n');
      await new Promise<void>((resolve) => {
        execFile('lp', ['-d', printerId, '-o', 'document-format=application/vnd.cups-command', cmdFile],
          { timeout: 5000 }, () => { try { fs.unlinkSync(cmdFile); } catch {} resolve(); });
      });
      // Give the driver a moment to update markers
      await new Promise((r) => setTimeout(r, 1500));
    }

    // Query IPP marker attributes
    const ippFile = path.join(os.tmpdir(), `ipp_query_${printerId}.test`);
    fs.writeFileSync(ippFile, [
      '{',
      '  OPERATION Get-Printer-Attributes',
      '  GROUP operation-attributes-tag',
      '  ATTR charset attributes-charset utf-8',
      '  ATTR language attributes-natural-language en',
      `  ATTR uri printer-uri ipp://localhost/printers/${printerId}`,
      '  STATUS successful-ok',
      '}',
    ].join('\n'));

    return new Promise((resolve) => {
      execFile('ipptool', ['-tv', `ipp://localhost/printers/${printerId}`, ippFile],
        { timeout: 8000 }, (err, stdout) => {
          try { fs.unlinkSync(ippFile); } catch {}
          if (err || !stdout) return resolve(null);

          // Parse marker-names, marker-levels, marker-colors
          const namesMatch = stdout.match(/marker-names\s.*?=\s*(.+)/);
          const levelsMatch = stdout.match(/marker-levels\s.*?=\s*(.+)/);
          const colorsMatch = stdout.match(/marker-colors\s.*?=\s*(.+)/);
          if (!namesMatch || !levelsMatch) return resolve(null);

          const names = namesMatch[1].split(',').map((s: string) => s.trim());
          const levels = levelsMatch[1].split(',').map((s: string) => parseInt(s.trim(), 10));
          const colors = colorsMatch ? colorsMatch[1].split(',').map((s: string) => s.trim()) : [];

          // Build abbreviation from channel name
          const abbr = (name: string) => {
            const map: Record<string, string> = {
              photoblack: 'PK', mattblack: 'MK', matteblack: 'MK', black: 'BK',
              cyan: 'C', lightcyan: 'LC', magenta: 'M', vividmagenta: 'VM',
              vividlightmagenta: 'VLM', yellow: 'Y', gray: 'GY', lightgray: 'LGY',
              orange: 'O', green: 'G', violet: 'V', red: 'R', blue: 'B',
            };
            const key = name.toLowerCase().replace(/[\s\-_]+/g, '');
            return map[key] ?? name.slice(0, 3).toUpperCase();
          };

          const inkLevels = names.map((name: string, i: number) => ({
            channel: name,
            abbr: abbr(name),
            level: Number.isFinite(levels[i]) ? levels[i] : 0,
            color: colors[i] || '#888888',
          }));

          // No direct maintenance tank data from CUPS markers — return 0
          resolve({ inkLevels, maintenanceTank: { level: 0, capacity: 100 } });
        });
    });
  }

  /**
   * GET /config/printers/cups-queues
   * Returns all CUPS queues available on this host.
   * Used by the Fleet tab to help populate printer_id during registration.
   */
  fastify.get('/printers/cups-queues', async (_request, reply) => {
    try {
      const queues = await discoverCupsQueues();
      return sendOk(reply, { queues });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  /**
   * GET /config/printers/status
   * Returns real-time status for all registered printers by reading
   * telemetry events, probing network hosts, and checking CUPS.
   */
  fastify.get('/printers/status', async (_request, reply) => {
    try {
      const db = (fastify as any).db;
      if (!db) return sendError(reply, 500, 'NO_DB', 'Database not available');

      const printers = db.prepare(
        `SELECT printer_id, printer_class, manufacturer, adapter, host, enabled, updated_at
         FROM eagle_site_printers
         ORDER BY printer_id ASC`,
      ).all() as Array<{
        printer_id: string;
        printer_class: string;
        manufacturer: string;
        adapter: string;
        host: string | null;
        enabled: number;
        updated_at: string;
      }>;

      const nowMs = Date.now();
      const staleThresholdMs = 5 * 60 * 1000; // 5 minutes

      const result = await Promise.all(printers.map(async (p) => {
        // Read last telemetry event for this printer
        const lastEvent = db.prepare(
          `SELECT event_type, severity, event_ts, payload_json
           FROM eagle_telemetry_events
           WHERE printer_id = ?
           ORDER BY event_ts DESC
           LIMIT 1`,
        ).get(p.printer_id) as {
          event_type: string;
          severity: string;
          event_ts: string;
          payload_json: string | null;
        } | undefined;

        // Determine connected state from telemetry freshness
        let connected = false;
        let status: 'idle' | 'printing' | 'error' | 'maintenance' | 'offline' = 'offline';
        let lastSeen: string | null = null;

        if (lastEvent) {
          const eventMs = Date.parse(lastEvent.event_ts);
          lastSeen = lastEvent.event_ts;
          connected = Number.isFinite(eventMs) && (nowMs - eventMs) < staleThresholdMs;

          if (!connected) {
            status = 'offline';
          } else {
            const eventType = (lastEvent.event_type ?? '').toUpperCase();
            let payload: Record<string, unknown> = {};
            try { payload = JSON.parse(lastEvent.payload_json ?? '{}'); } catch { /* */ }

            const explicitStatus = String(payload.status ?? '').toUpperCase();
            if (explicitStatus === 'ERROR' || lastEvent.severity === 'error' || lastEvent.severity === 'critical') {
              status = 'error';
            } else if (explicitStatus === 'MAINTENANCE') {
              status = 'maintenance';
            } else if (eventType === 'PRINT_START' || eventType === 'PRINT_STARTED' || explicitStatus === 'BUSY') {
              status = 'printing';
            } else {
              status = 'idle';
            }
          }
        }

        // If no recent telemetry, try active probing to detect the printer
        let resolvedCupsQueue: string | null = null;
        if (!connected && p.enabled === 1) {
          try {
            if (p.host) {
              // Network printer — probe standard ports (9100=RAW, 631=IPP)
              const reachable = await tcpProbe(p.host, 9100, 2000) || await tcpProbe(p.host, 631, 2000);
              if (reachable) {
                connected = true;
                status = 'idle';
              }
            }
            if (!connected && (p.adapter === 'cups' || !p.host)) {
              // CUPS / USB printer — fuzzy-match against all available queues using manufacturer
              resolvedCupsQueue = await cupsProbe(p.printer_id, p.manufacturer);
              if (resolvedCupsQueue) {
                connected = true;
                status = 'idle';
              }
            }
          } catch {
            // Probe failed — stay disconnected
          }
        }

        // If printer is disabled in fleet config, always show offline
        if (p.enabled !== 1) {
          connected = false;
          status = 'offline';
        }

        // Only read ink levels when the printer is actually connected
        let inkLevels: Array<{ channel: string; abbr: string; level: number; color: string }> = [];
        let maintenanceTank = { level: 0, capacity: 100 };

        if (connected) {
          const inkEvent = db.prepare(
            `SELECT payload_json FROM eagle_telemetry_events
             WHERE printer_id = ? AND UPPER(event_type) = 'INK_LEVELS'
             ORDER BY event_ts DESC LIMIT 1`,
          ).get(p.printer_id) as { payload_json: string | null } | undefined;

          if (inkEvent?.payload_json) {
            try {
              const inkPayload = JSON.parse(inkEvent.payload_json);
              if (Array.isArray(inkPayload.ink_levels)) {
                inkLevels = inkPayload.ink_levels;
              }
              if (inkPayload.maintenance_tank) {
                maintenanceTank = inkPayload.maintenance_tank;
              }
            } catch { /* */ }
          }
        }

        // Fallback: if no telemetry ink data and printer is connected via CUPS, query CUPS markers.
        // Use resolvedCupsQueue (the actual OS queue name) when available — it may differ from printer_id.
        const cupsQueueForInk = resolvedCupsQueue ?? p.printer_id;
        if (inkLevels.length === 0 && connected && (p.adapter === 'cups' || !p.host)) {
          try {
            const cupsInk = await cupsInkLevels(cupsQueueForInk, true);
            if (cupsInk && cupsInk.inkLevels.length > 0) {
              inkLevels = cupsInk.inkLevels;
              maintenanceTank = cupsInk.maintenanceTank;
            }
          } catch { /* probe failed — leave empty */ }
        }

        // Recent messages from last 10 telemetry events
        const recentRows = db.prepare(
          `SELECT event_type, severity, event_ts, payload_json
           FROM eagle_telemetry_events
           WHERE printer_id = ? AND severity IN ('warn', 'error', 'critical')
           ORDER BY event_ts DESC LIMIT 10`,
        ).all(p.printer_id) as Array<{
          event_type: string;
          severity: string;
          event_ts: string;
          payload_json: string | null;
        }>;

        const messages = recentRows.map((r) => {
          let text = r.event_type;
          try {
            const rp = JSON.parse(r.payload_json ?? '{}');
            if (rp.message) text = String(rp.message);
          } catch { /* */ }
          return {
            ts: r.event_ts,
            text,
            severity: r.severity === 'critical' ? 'error' : r.severity as 'info' | 'warning' | 'error',
          };
        });

        return {
          printer_id: p.printer_id,
          model: `${p.manufacturer ? p.manufacturer.charAt(0).toUpperCase() + p.manufacturer.slice(1) + ' ' : ''}${p.printer_class}`,
          manufacturer: p.manufacturer ?? '',
          printer_class: p.printer_class,
          host: p.host,
          adapter: p.adapter,
          enabled: p.enabled === 1,
          connected,
          status,
          last_seen: lastSeen,
          inkLevels,
          maintenanceTank,
          messages,
        };
      }));

      // If no printers are registered, auto-discover via CUPS so the UI can still
      // show connection state and ink levels without requiring Fleet registration first.
      if (result.length === 0) {
        try {
          const discovered = await discoverCupsQueues();
          const discoveredResult = await Promise.all(
            discovered.filter((d) => d.ready).map(async (d) => {
              // Infer manufacturer from queue name (heuristic)
              const qLower = d.queue.toLowerCase();
              const manufacturer = qLower.includes('epson') ? 'epson'
                : qLower.includes('canon') ? 'canon'
                : 'unknown';

              let inkLevels: Array<{ channel: string; abbr: string; level: number; color: string }> = [];
              let maintenanceTank = { level: 0, capacity: 100 };
              try {
                const cupsInk = await cupsInkLevels(d.queue, false);
                if (cupsInk && cupsInk.inkLevels.length > 0) {
                  inkLevels = cupsInk.inkLevels;
                  maintenanceTank = cupsInk.maintenanceTank;
                }
              } catch { /* non-fatal */ }

              return {
                printer_id: d.queue,
                model: d.queue.replace(/_/g, ' '),
                manufacturer,
                printer_class: '',
                host: null,
                adapter: 'cups',
                enabled: true,
                connected: true,
                status: 'idle' as const,
                last_seen: null,
                inkLevels,
                maintenanceTank,
                messages: [],
                source: 'cups_discovered',
              };
            }),
          );
          return sendOk(reply, { printers: discoveredResult });
        } catch { /* fall through — return empty */ }
      }

      return sendOk(reply, { printers: result });
    } catch (err) {
      throw toHttpError(err);
    }
  });
};

export default eagleConfigRoutes;
