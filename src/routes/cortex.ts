import { FastifyPluginAsync } from 'fastify';
import { CAPABILITIES } from '../auth/capabilities.js';
import { requireCapability } from '../auth/guard.js';
import { CortexRuntimeService } from '../services/cortexRuntime.js';

function getCortexService(fastify: any): CortexRuntimeService {
  const existing = (fastify as any).cortexService as CortexRuntimeService | undefined;
  if (existing) return existing;
  const created = new CortexRuntimeService((fastify as any).db, fastify.log);
  (fastify as any).cortexService = created;
  return created;
}

const cortexRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/ops/agent/mode',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const actor = (request as any).actor as { actor_person_id?: string } | undefined;
      const service = getCortexService(fastify);
      const mode = service.getModeState(actor?.actor_person_id);
      return reply.send({ ok: true, mode });
    },
  );

  fastify.post(
    '/ops/agent/mode',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        mode?: 'listen' | 'draft' | 'execute';
        execute_for_minutes?: number;
        reason?: string;
      };
      if (body.mode !== 'listen' && body.mode !== 'draft' && body.mode !== 'execute') {
        return reply.code(400).send({
          ok: false,
          error: 'VALIDATION_ERROR',
          reason: 'mode must be one of listen|draft|execute',
        });
      }

      const actor = (request as any).actor as { actor_person_id?: string } | undefined;
      const service = getCortexService(fastify);
      try {
        const mode = service.setMode({
          mode: body.mode,
          actorPersonId: actor?.actor_person_id,
          reason: body.reason,
          executeForMinutes: body.execute_for_minutes,
        });
        return reply.send({ ok: true, mode });
      } catch (error: any) {
        const statusCode = typeof error?.statusCode === 'number' ? error.statusCode : 500;
        return reply.code(statusCode).send({
          ok: false,
          error: error?.code ?? 'RUNTIME_ERROR',
          reason: error?.message ?? 'Failed to set mode',
        });
      }
    },
  );

  fastify.get(
    '/ops/agent/catalog',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { category?: string; include_disabled?: string | boolean };
      const service = getCortexService(fastify);
      const actions = service.listCatalog({
        category: query.category,
        includeDisabled: query.include_disabled === true || query.include_disabled === 'true',
      });
      return reply.send({ ok: true, actions });
    },
  );

  fastify.get(
    '/ops/agent/runs',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { limit?: string; offset?: string };
      const limit = query.limit ? Number(query.limit) : 20;
      const offset = query.offset ? Number(query.offset) : 0;
      const service = getCortexService(fastify);
      const runs = service.listRuns(limit, offset);
      return reply.send({ ok: true, runs });
    },
  );

  fastify.get(
    '/ops/agent/runs/:run_id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const params = request.params as { run_id: string };
      const service = getCortexService(fastify);
      const detail = service.getRunDetail(params.run_id);
      if (!detail) {
        return reply.code(404).send({
          ok: false,
          error: 'RUN_NOT_FOUND',
          reason: `Unknown run: ${params.run_id}`,
        });
      }
      return reply.send({ ok: true, ...detail });
    },
  );

  fastify.post(
    '/ops/agent/runs',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        source?: 'hotkey' | 'voice' | 'api';
        raw_intent?: string;
        parsed_intent?: Record<string, unknown>;
        plan?: Record<string, unknown>;
        risk_tier?: 'low' | 'medium' | 'high' | 'critical';
        mode?: 'listen' | 'draft' | 'execute';
        command_window_ms?: number;
      };

      if (!body.raw_intent || typeof body.raw_intent !== 'string') {
        return reply.code(400).send({
          ok: false,
          error: 'VALIDATION_ERROR',
          reason: 'raw_intent (string) is required',
        });
      }

      const source = body.source ?? 'api';
      if (source !== 'hotkey' && source !== 'voice' && source !== 'api') {
        return reply.code(400).send({
          ok: false,
          error: 'VALIDATION_ERROR',
          reason: 'source must be one of hotkey|voice|api',
        });
      }

      const actor = (request as any).actor as { actor_person_id?: string } | undefined;
      const service = getCortexService(fastify);

      try {
        const run = service.createRun({
          source,
          rawIntent: body.raw_intent,
          parsedIntent: body.parsed_intent,
          plan: body.plan,
          riskTier: body.risk_tier,
          mode: body.mode,
          commandWindowMs: body.command_window_ms,
          actorPersonId: actor?.actor_person_id,
        });
        return reply.code(201).send({ ok: true, run });
      } catch (error: any) {
        const statusCode = typeof error?.statusCode === 'number' ? error.statusCode : 500;
        return reply.code(statusCode).send({
          ok: false,
          error: error?.code ?? 'RUNTIME_ERROR',
          reason: error?.message ?? 'Failed to create run',
        });
      }
    },
  );

  fastify.post(
    '/ops/agent/runs/:run_id/actions',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const params = request.params as { run_id: string };
      const body = (request.body ?? {}) as {
        action_id?: string;
        dry_run?: boolean;
        second_confirmation?: boolean;
        approval_token?: string;
        confirm_voice?: boolean;
        confirm_visual?: boolean;
        confirmations?: {
          voice?: boolean;
          visual?: boolean;
        };
        input?: Record<string, unknown>;
      };

      if (!body.action_id || typeof body.action_id !== 'string') {
        return reply.code(400).send({
          ok: false,
          error: 'VALIDATION_ERROR',
          reason: 'action_id (string) is required',
        });
      }

      const actor = (request as any).actor as { actor_person_id?: string } | undefined;
      const service = getCortexService(fastify);
      const actionInput: Record<string, unknown> = { ...(body.input ?? {}) };
      if (typeof body.confirm_voice === 'boolean') actionInput.confirm_voice = body.confirm_voice;
      if (typeof body.confirm_visual === 'boolean') actionInput.confirm_visual = body.confirm_visual;
      if (body.confirmations) actionInput.confirmations = body.confirmations;

      try {
        const result = service.executeAction({
          runId: params.run_id,
          actionId: body.action_id,
          actorPersonId: actor?.actor_person_id,
          dryRun: body.dry_run,
          secondConfirmation: body.second_confirmation,
          approvalToken: body.approval_token,
          input: actionInput,
        });
        return reply.code(201).send({ ok: true, ...result });
      } catch (error: any) {
        const statusCode = typeof error?.statusCode === 'number' ? error.statusCode : 500;
        return reply.code(statusCode).send({
          ok: false,
          error: error?.code ?? 'RUNTIME_ERROR',
          reason: error?.message ?? 'Failed to process action',
        });
      }
    },
  );
};

export default cortexRoutes;
