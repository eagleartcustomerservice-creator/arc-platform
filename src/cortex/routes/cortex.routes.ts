import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';
import { CortexHealthService } from '../services/CortexHealthService.js';
import { CortexSubsystemStatusService } from '../services/CortexSubsystemStatusService.js';

const cortexRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const healthService = new CortexHealthService(db);
  const subsystemService = new CortexSubsystemStatusService(db);
  fastify.get(
    '/cortex/status',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const status = fastify.cortexOrchestrator.getStatus();
      return reply.send({
        ok: true,
        mode: status.mode.mode,
        executeUntil: status.mode.executeExpiresAt,
        lastRun: status.lastRun
          ? {
              id: status.lastRun.runId,
              status: status.lastRun.status,
              finishedAt: status.lastRun.finishedAt,
            }
          : null,
        health: status.health,
      });
    },
  );

  fastify.post(
    '/cortex/mode',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        mode?: 'listen' | 'draft' | 'execute';
        ttlSeconds?: number;
        ttl_minutes?: number;
      };

      if (body.mode !== 'listen' && body.mode !== 'draft' && body.mode !== 'execute') {
        return reply.code(400).send({
          ok: false,
          error: 'VALIDATION_ERROR',
          reason: 'mode must be one of listen|draft|execute',
        });
      }

      const ttlMinutes =
        typeof body.ttlSeconds === 'number'
          ? Math.max(1, Math.ceil(body.ttlSeconds / 60))
          : body.ttl_minutes;
      const state = fastify.cortexOrchestrator.setMode(body.mode, ttlMinutes);
      return reply.send({ ok: true, mode: state });
    },
  );

  fastify.post(
    '/cortex/run',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        text?: string;
        source?: 'api' | 'voice' | 'wakeword';
        providerHint?: 'gmail' | 'apple_mail' | 'auto';
        dry_run?: boolean;
        context?: {
          frontmost_app?: string;
          clipboard_text?: string;
        };
        confirmations?: {
          voice?: boolean;
          visual?: boolean;
          ui?: boolean;
        };
        bulk_count?: number;
      };

      if (!body.text || typeof body.text !== 'string') {
        return reply.code(400).send({
          ok: false,
          error: 'VALIDATION_ERROR',
          reason: 'text is required',
        });
      }

      const result = await fastify.cortexOrchestrator.runTextCommand({
        text: body.text,
        source: body.source ?? 'api',
        providerHint: body.providerHint ?? 'auto',
        dryRun: body.dry_run === true,
        context: {
          frontmostApp: body.context?.frontmost_app,
          clipboardText: body.context?.clipboard_text,
          timestampIso: new Date().toISOString(),
        },
        voiceConfirmed: body.confirmations?.voice === true,
        visualConfirmed: body.confirmations?.visual === true,
        uiConfirmed: body.confirmations?.ui === true,
        bulkCount: typeof body.bulk_count === 'number' ? body.bulk_count : 1,
      });

      const blocked = result.result?.run.status === 'awaiting_confirmation';
      const prompt = blocked ? result.run?.plan.confirmationPrompt ?? 'Confirmation required' : '';
      return reply.code(201).send({
        ok: true,
        runId: result.runId,
        blocked,
        confirmationPrompt: prompt,
        result,
      });
    },
  );

  fastify.get(
    '/cortex/runs/:id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const params = request.params as { id: string };
      const detail = fastify.cortexOrchestrator.getRunDetail(params.id);
      if (!detail) {
        return reply.code(404).send({
          ok: false,
          error: 'RUN_NOT_FOUND',
          reason: `Unknown run: ${params.id}`,
        });
      }
      return reply.send({ ok: true, ...detail });
    },
  );
  // ── Health & Metrics ──

  fastify.get('/cortex/health', async (_request, reply) => {
    const data = healthService.getHealth();
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  fastify.get('/cortex/metrics', async (_request, reply) => {
    const data = {
      execution: healthService.getExecutionHealth(),
      goals: healthService.getGoalHealth(),
      agents: healthService.getAgentHealth(),
      memory: healthService.getMemoryHealth(),
      governance: healthService.getGovernanceHealth(),
      learning: healthService.getLearningHealth(),
    };
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  // ── Subsystem Status ──

  fastify.get('/cortex/subsystems', async (_request, reply) => {
    const data = subsystemService.getAllStatuses();
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  fastify.get('/cortex/subsystems/:slug/status', async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const data = subsystemService.getStatus(slug);
    if (!data) {
      return reply.code(404).send({ ok: false, error: 'Unknown subsystem', reason: `No subsystem: ${slug}` });
    }
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });
};

export default cortexRoutes;
