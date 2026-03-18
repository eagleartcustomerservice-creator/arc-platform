/**
 * Eagle Aqueous & Solvent Print Orchestrator — Route handlers
 *
 * These routes serve the AQUEOUS (AQ) and SOLVENT (SOL) print lanes only.
 * NOT for sublimation — see sublimation routes for dye-sub workflows.
 *
 * All routes live under /print (registered inside eagleRoutes with prefix '/v1/eagle').
 * Final paths: /v1/eagle/print/jobs, /v1/eagle/print/presets, etc.
 *
 * Auth is handled by the global auth plugin + routeMap.ts capability entries.
 */

import { FastifyPluginAsync } from 'fastify';
import { sendOk, sendError, toHttpError } from '@arc/shared/utils/response';
import { requireCapability } from '@arc/shared/auth/guard';
import { CAPABILITIES } from '@arc/shared/auth/capabilities';
import {
  eagleCreateJobBody,
  eagleAddItemsBody,
  eagleCommitJobBody,
  eagleImposeBody,
  eagleSubmitBody,
  eagleQcPassBody,
  eagleQcFailBody,
  eagleAgentEventsBody,
  eagleCancelJobBody,
  eagleCreatePresetBody,
  eagleCreateIccProfileBody,
} from '../schemas/eaglePrint.js';
import type {
  CreateJobInput,
  ManualItemInput,
  CommitJobInput,
  ImposeInput,
  SubmitInput,
  AgentEventsInput,
  CreatePresetInput,
  CreateIccProfileInput,
  EaglePrintJobStatus,
} from '../types/eaglePrint.js';
import { impose } from '../services/eagleImposition.js';
import { renderBigTiff } from '../services/eagleRender.js';
import { generatePreviewSvg } from '../services/eagleSvgPreview.js';

const eaglePrintRoutes: FastifyPluginAsync = async (fastify) => {
  const svc = () => (fastify as any).eaglePrintJobService;
  const efos = () => (fastify as any).eagleEfosService;
  const parseOptionalNumber = (value: unknown): number | null => {
    if (value === undefined || value === null || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const parseOptionalBoolean = (value: unknown): boolean | undefined => {
    if (typeof value === 'boolean') return value;
    if (typeof value !== 'string') return undefined;
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'on') return true;
    if (normalized === 'false' || normalized === '0' || normalized === 'no' || normalized === 'off') return false;
    return undefined;
  };

  // ── Presets + ICC Profiles ──────────────────────────────────────

  fastify.get('/presets', {
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const query = request.query as any;
      const presets = svc().listPresets({
        active_only: query?.active_only !== 'false',
        printer_model: query?.printer_model,
      });
      return sendOk(reply, { presets });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/presets', {
    schema: { body: eagleCreatePresetBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_PRESETS_ADMIN)],
  }, async (request, reply) => {
    try {
      const preset = svc().createPreset(request.body as CreatePresetInput);
      return sendOk(reply, { preset }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/icc-profiles', {
    schema: { body: eagleCreateIccProfileBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_PRESETS_ADMIN)],
  }, async (request, reply) => {
    try {
      const profile = svc().createIccProfile(request.body as CreateIccProfileInput);
      return sendOk(reply, { profile }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── Jobs ────────────────────────────────────────────────────────

  fastify.post('/jobs', {
    schema: { body: eagleCreateJobBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const actor = (request as any).actor;
      const job = svc().createDraft(request.body as CreateJobInput, actor?.sub);
      return sendOk(reply, { job }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.get('/jobs', {
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const query = request.query as any;
      const result = svc().listJobs({
        status: query?.status,
        printer_id: query?.printer_id,
        limit: query?.limit ? Number(query.limit) : undefined,
        offset: query?.offset ? Number(query.offset) : undefined,
      });
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.get('/jobs/:job_id', {
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const { job_id } = request.params as { job_id: string };
      const job = svc().getById(job_id);
      if (!job) {
        return sendError(reply, 404, 'NOT_FOUND', `Job '${job_id}' not found`);
      }
      const items = svc().getJobItemsWithDerivativeSpec(job_id);
      const outputs = svc().getOutputs(job_id);
      return sendOk(reply, { job, items, outputs });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── Items ───────────────────────────────────────────────────────

  fastify.post('/jobs/:job_id/items', {
    schema: { body: eagleAddItemsBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const { job_id } = request.params as { job_id: string };
      const actor = (request as any).actor;
      const body = request.body as { items: ManualItemInput[] };
      const items = svc().addItems(job_id, body.items, actor?.sub);
      return sendOk(reply, { items }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── Lifecycle: commit ───────────────────────────────────────────

  fastify.post('/jobs/:job_id/commit', {
    schema: { body: eagleCommitJobBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const { job_id } = request.params as { job_id: string };
      const actor = (request as any).actor;
      const job = svc().commit(job_id, (request.body ?? {}) as CommitJobInput, actor?.sub);
      return sendOk(reply, { job });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── Lifecycle: impose ───────────────────────────────────────────

  fastify.post('/jobs/:job_id/impose', {
    schema: { body: eagleImposeBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const { job_id } = request.params as { job_id: string };
      const actor = (request as any).actor;
      const body = request.body as ImposeInput;

      const job = svc().getById(job_id);
      if (!job) return sendError(reply, 404, 'NOT_FOUND', `Job '${job_id}' not found`);

      // Must be COMMITTED or IMPOSED (re-impose allowed)
      if (job.status !== 'COMMITTED' && job.status !== 'IMPOSED') {
        return sendError(reply, 409, 'INVALID_STATE', `Job must be COMMITTED or IMPOSED, got ${job.status}`);
      }

      const items = svc().getJobItems(job_id);
      if (items.length === 0) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'No items in job');
      }

      const result = impose(job, items, body);

      // Store layout plan + hash on job
      svc().setLayoutPlan(job_id, JSON.stringify(result.plan), result.layoutHash);

      // Transition to IMPOSED
      if (job.status === 'COMMITTED') {
        svc().transitionStatus(job_id, 'IMPOSED' as EaglePrintJobStatus, actor?.sub, {
          layout_hash: result.layoutHash,
          waste_percent: result.plan.computed.waste_percent,
        });
      }

      return sendOk(reply, {
        job: svc().getById(job_id),
        layout_hash: result.layoutHash,
        metrics: result.plan.computed,
      });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── Lifecycle: render ───────────────────────────────────────────

  fastify.post('/jobs/:job_id/render', {
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const { job_id } = request.params as { job_id: string };
      const actor = (request as any).actor;
      const body = (request.body ?? {}) as {
        derivatives_dir?: string;
        output_dir?: string;
        override_dpi?: number;
      };

      const job = svc().getById(job_id);
      if (!job) return sendError(reply, 404, 'NOT_FOUND', `Job '${job_id}' not found`);

      if (job.status !== 'IMPOSED') {
        return sendError(reply, 409, 'INVALID_STATE', `Job must be IMPOSED, got ${job.status}`);
      }

      const planJson = svc().getLayoutPlan(job_id);
      if (!planJson) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'No layout plan — run impose first');
      }

      const plan = JSON.parse(planJson);
      const derivativesDir = body.derivatives_dir ?? process.env.EAGLE_DERIVATIVES_DIR ?? './derivatives';
      const outputDir = body.output_dir ?? process.env.EAGLE_OUTPUT_DIR ?? './eagle-output';

      const result = await renderBigTiff(plan, job, {
        derivatives_dir: derivativesDir,
        output_dir: outputDir,
        override_dpi: body.override_dpi,
      });

      // Record output
      svc().recordOutput(job_id, {
        output_path: result.output_path,
        output_sha256: result.output_sha256,
        roll_length_in: result.roll_length_in,
        waste_percent: result.waste_percent,
        num_tiles: result.num_tiles,
        estimated_cuts: result.estimated_cuts,
      });

      // Transition to RENDERED
      const renderedJob = svc().transitionStatus(job_id, 'RENDERED' as EaglePrintJobStatus, actor?.sub, {
        output_sha256: result.output_sha256,
        render_dpi: result.render_dpi,
        canvas_size: `${result.canvas_width_px}×${result.canvas_height_px}`,
      });

      return sendOk(reply, { job: renderedJob, render: result });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── Lifecycle: submit ───────────────────────────────────────────

  fastify.post('/jobs/:job_id/submit', {
    schema: { body: eagleSubmitBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const { job_id } = request.params as { job_id: string };
      const actor = (request as any).actor;
      const body = request.body as SubmitInput;
      const currentJob = svc().getById(job_id);
      if (!currentJob) {
        return sendError(reply, 404, 'NOT_FOUND', `Job '${job_id}' not found`);
      }

      const dispatchGate = efos().evaluateDispatchGate({
        job_id,
        job_version: body.efos_job_version ?? 1,
        submit_printer_id: currentJob.printer_id,
        sensed_media_id: body.sensed_media_id ?? null,
        calibration_age_hours: body.calibration_age_hours ?? null,
        require_device_sensed_media: body.require_device_sensed_media ?? undefined,
      });

      if (!dispatchGate.ok) {
        return sendError(reply, 409, 'DISPATCH_GATE_BLOCKED', 'Dispatch blocked by EFOS gate policy', {
          errors: dispatchGate.errors,
          warnings: dispatchGate.warnings,
        });
      }

      const job = svc().submit(job_id, body, actor?.sub);
      if (dispatchGate.package_row) {
        efos().markJobPackageStatus(job_id, body.efos_job_version ?? 1, 'VALIDATED');
      }
      return sendOk(reply, { job, dispatch_gate_warnings: dispatchGate.warnings });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── Lifecycle: cancel ───────────────────────────────────────────

  fastify.post('/jobs/:job_id/cancel', {
    schema: { body: eagleCancelJobBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const { job_id } = request.params as { job_id: string };
      const actor = (request as any).actor;
      const body = (request.body ?? {}) as { reason?: string };
      const job = svc().cancel(job_id, body.reason, actor?.sub);
      return sendOk(reply, { job });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── Lifecycle: QC ───────────────────────────────────────────────

  fastify.post('/jobs/:job_id/qc/pass', {
    schema: { body: eagleQcPassBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const { job_id } = request.params as { job_id: string };
      const actor = (request as any).actor;
      const body = (request.body ?? {}) as {
        efos_job_version?: number;
        reason_codes?: string[];
        notes?: string;
      };
      const job = svc().transitionStatus(job_id, 'CLOSED' as EaglePrintJobStatus, actor?.sub, {
        qc_result: 'PASS',
        notes: body.notes ?? null,
      });

      const requestedPackageVersion = Number(body.efos_job_version ?? 1);
      const packageVersion = Number.isInteger(requestedPackageVersion) && requestedPackageVersion > 0
        ? requestedPackageVersion
        : 1;

      let qcRecord: Record<string, unknown> | null = null;
      let qcGateStage: Record<string, unknown> | null = null;
      let qcAutoExceptionRequest: Record<string, unknown> | null = null;
      let qcWarnings: string[] = [];
      const pkg = efos().getJobPackage(job_id, packageVersion);
      if (pkg) {
        const qc = efos().recordQcRecord({
          job_id,
          job_version: packageVersion,
          operator_id: actor?.sub ?? actor?.actor_person_id ?? null,
          qc_result: 'PASS',
          reason_codes: body.reason_codes ?? [],
          notes: body.notes ?? null,
        });
        qcRecord = qc.qc_record;
        qcGateStage = qc.stage_run;
        qcAutoExceptionRequest = qc.auto_exception_request;
        qcWarnings = qc.warnings;
        efos().markJobPackageStatus(job_id, packageVersion, 'CLOSED');
      }

      return sendOk(reply, {
        job,
        qc_record: qcRecord,
        qc_gate_stage: qcGateStage,
        auto_exception_request: qcAutoExceptionRequest,
        qc_warnings: qcWarnings,
      });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/jobs/:job_id/qc/fail', {
    schema: { body: eagleQcFailBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_MANAGE)],
  }, async (request, reply) => {
    try {
      const { job_id } = request.params as { job_id: string };
      const actor = (request as any).actor;
      const body = request.body as {
        efos_job_version?: number;
        reason: string;
        reason_codes?: string[];
        action?: string;
        notes?: string;
      };
      const job = svc().transitionStatus(job_id, 'FAILED' as EaglePrintJobStatus, actor?.sub, {
        qc_result: 'FAIL',
        reason: body.reason,
        action: body.action ?? 'HOLD',
        notes: body.notes ?? null,
      });

      const requestedPackageVersion = Number(body.efos_job_version ?? 1);
      const packageVersion = Number.isInteger(requestedPackageVersion) && requestedPackageVersion > 0
        ? requestedPackageVersion
        : 1;

      let qcRecord: Record<string, unknown> | null = null;
      let qcGateStage: Record<string, unknown> | null = null;
      let qcWarnings: string[] = [];
      let exceptionRequest: Record<string, unknown> | null = null;
      const pkg = efos().getJobPackage(job_id, packageVersion);
      if (pkg) {
        const reasonCodes = Array.from(new Set([
          body.reason,
          ...(Array.isArray(body.reason_codes) ? body.reason_codes : []),
        ].map((value) => String(value ?? '').trim()).filter((value) => value.length > 0)));

        const qc = efos().recordQcRecord({
          job_id,
          job_version: packageVersion,
          operator_id: actor?.sub ?? actor?.actor_person_id ?? null,
          qc_result: 'FAIL',
          reason_codes: reasonCodes,
          notes: body.notes ?? null,
        });
        qcRecord = qc.qc_record;
        qcGateStage = qc.stage_run;
        exceptionRequest = qc.auto_exception_request;
        qcWarnings = qc.warnings;
        efos().markJobPackageStatus(job_id, packageVersion, 'FAILED');
      }

      return sendOk(reply, {
        job,
        qc_record: qcRecord,
        qc_gate_stage: qcGateStage,
        qc_warnings: qcWarnings,
        exception_request: exceptionRequest,
      });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── Preview SVG ─────────────────────────────────────────────────

  fastify.get('/jobs/:job_id/preview.svg', {
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const { job_id } = request.params as { job_id: string };

      const planJson = svc().getLayoutPlan(job_id);
      if (!planJson) {
        return sendError(reply, 404, 'NOT_FOUND', 'No layout plan — run impose first');
      }

      const plan = JSON.parse(planJson);
      const svg = generatePreviewSvg(plan);
      return reply.type('image/svg+xml').send(svg);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── Events ──────────────────────────────────────────────────────

  fastify.get('/jobs/:job_id/events', {
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_JOBS_READ)],
  }, async (request, reply) => {
    try {
      const { job_id } = request.params as { job_id: string };
      const job = svc().getById(job_id);
      if (!job) return sendError(reply, 404, 'NOT_FOUND', `Job '${job_id}' not found`);
      const events = svc().getEvents(job_id);
      return sendOk(reply, { events });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── Agent ───────────────────────────────────────────────────────

  fastify.get('/agent/work', {
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const query = request.query as {
        printer_id?: string;
        efos_job_version?: number | string;
        sensed_media_id?: string;
        calibration_age_hours?: number | string;
        require_device_sensed_media?: boolean | string;
      };

      const requestedJobVersion = Number(query?.efos_job_version ?? 1);
      const efosJobVersion = Number.isInteger(requestedJobVersion) && requestedJobVersion > 0 ? requestedJobVersion : 1;
      const calibrationAgeHours = parseOptionalNumber(query?.calibration_age_hours);
      const requireDeviceSensedMedia = parseOptionalBoolean(query?.require_device_sensed_media);

      const submittedJobs = svc().listJobs({
        status: 'SUBMITTED',
        printer_id: query?.printer_id,
        limit: 200,
        offset: 0,
      }).jobs;

      const gateBlockedJobs: Array<{ job_id: string; errors: string[]; warnings: string[] }> = [];
      for (const candidateJob of submittedJobs) {
        const dispatchGate = efos().evaluateDispatchGate({
          job_id: candidateJob.eagle_print_job_id,
          job_version: efosJobVersion,
          submit_printer_id: candidateJob.printer_id,
          sensed_media_id: query?.sensed_media_id ?? null,
          calibration_age_hours: calibrationAgeHours,
          require_device_sensed_media: requireDeviceSensedMedia,
        });

        if (!dispatchGate.ok) {
          gateBlockedJobs.push({
            job_id: candidateJob.eagle_print_job_id,
            errors: dispatchGate.errors,
            warnings: dispatchGate.warnings,
          });
          continue;
        }

        const items = svc().getJobItems(candidateJob.eagle_print_job_id);
        return sendOk(reply, {
          job: candidateJob,
          items,
          dispatch_gate_warnings: dispatchGate.warnings,
          gate_blocked_jobs: gateBlockedJobs,
        });
      }

      return sendOk(reply, { job: null, gate_blocked_jobs: gateBlockedJobs });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/agent/work/:job_id/accept', {
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const { job_id } = request.params as { job_id: string };
      const actor = (request as any).actor;
      const agentId = actor?.sub ?? 'system-agent';
      const body = (request.body ?? {}) as {
        efos_job_version?: number;
        sensed_media_id?: string;
        calibration_age_hours?: number;
        require_device_sensed_media?: boolean;
      };

      const currentJob = svc().getById(job_id);
      if (!currentJob) {
        return sendError(reply, 404, 'NOT_FOUND', `Job '${job_id}' not found`);
      }

      const dispatchGate = efos().evaluateDispatchGate({
        job_id,
        job_version: body.efos_job_version ?? 1,
        submit_printer_id: currentJob.printer_id,
        sensed_media_id: body.sensed_media_id ?? null,
        calibration_age_hours: body.calibration_age_hours ?? null,
        require_device_sensed_media: body.require_device_sensed_media ?? undefined,
      });

      if (!dispatchGate.ok) {
        return sendError(reply, 409, 'DISPATCH_GATE_BLOCKED', 'Agent accept blocked by EFOS gate policy', {
          errors: dispatchGate.errors,
          warnings: dispatchGate.warnings,
        });
      }

      const job = svc().acceptWork(job_id, agentId);
      if (dispatchGate.package_row) {
        efos().markJobPackageStatus(job_id, body.efos_job_version ?? 1, 'DISPATCHED');
      }
      return sendOk(reply, { job, dispatch_gate_warnings: dispatchGate.warnings });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  fastify.post('/agent/events', {
    schema: { body: eagleAgentEventsBody },
    preHandler: [requireCapability(CAPABILITIES.EAGLE_PRINT_AGENT)],
  }, async (request, reply) => {
    try {
      const body = request.body as AgentEventsInput;
      const actor = (request as any).actor;
      const agentId = actor?.sub ?? 'system-agent';
      const job = svc().processAgentEvents(
        body.eagle_print_job_id,
        body.events,
        agentId,
      );
      const requestedPackageVersion = Number(body.efos_job_version ?? 1);
      const packageVersion = Number.isInteger(requestedPackageVersion) && requestedPackageVersion > 0
        ? requestedPackageVersion
        : 1;

      efos().appendTelemetryEvents({
        job_id: body.eagle_print_job_id,
        job_version: packageVersion,
        printer_id: job.printer_id,
        events: body.events,
      });

      const eventTypes = new Set(body.events.map((evt) => evt.type));
      let packageStatus: 'PRINTING' | 'QC' | 'FAILED' | null = null;
      if (eventTypes.has('ERROR')) {
        packageStatus = 'FAILED';
      } else if (eventTypes.has('PRINT_END')) {
        packageStatus = 'QC';
      } else if (eventTypes.has('PRINT_START')) {
        packageStatus = 'PRINTING';
      }

      if (packageStatus) {
        const pkg = efos().getJobPackage(body.eagle_print_job_id, packageVersion);
        if (pkg) {
          efos().markJobPackageStatus(body.eagle_print_job_id, packageVersion, packageStatus);
        }
      }

      return sendOk(reply, { job, efos_package_status: packageStatus });
    } catch (err) {
      throw toHttpError(err);
    }
  });
};

export default eaglePrintRoutes;
