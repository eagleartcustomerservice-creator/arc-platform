import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';

const cortexWakeRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    '/cortex/wake/start',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (_request, reply) => {
      const status = fastify.cortexOrchestrator.startWakeWord();
      return reply.send({ ok: true, ...status });
    },
  );

  fastify.post(
    '/cortex/wake/stop',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (_request, reply) => {
      const status = fastify.cortexOrchestrator.stopWakeWord();
      return reply.send({ ok: true, ...status });
    },
  );

  fastify.get(
    '/cortex/wake/status',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const status = fastify.cortexOrchestrator.getWakeWordStatus();
      return reply.send({ ok: true, ...status });
    },
  );

  fastify.post(
    '/cortex/wake/trigger',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        text?: string;
        commandWindowSeconds?: number;
      };
      const result = fastify.cortexOrchestrator.triggerWakeWord({
        text: typeof body.text === 'string' ? body.text : undefined,
        commandWindowSeconds:
          typeof body.commandWindowSeconds === 'number' && Number.isFinite(body.commandWindowSeconds)
            ? body.commandWindowSeconds
            : undefined,
      });
      return reply.code(202).send({ ok: true, ...result });
    },
  );
};

export default cortexWakeRoutes;
