import { FastifyPluginAsync } from 'fastify';

const opsDiagnosticsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/ops/_authz-check', async (request, reply) => {
    const actor = (request as any).actor as any;
    if (!actor) {
      return reply.code(401).send({
        ok: false,
        error: 'AUTH_REQUIRED',
        reason: 'Authentication required',
      });
    }

    return reply.send({
      ok: true,
      actor: {
        person_id: actor.actor_person_id,
        caps: actor.caps,
        tier: actor.tier,
        email: actor.email,
        exp: actor.exp,
      },
    });
  });
};

export default opsDiagnosticsRoutes;
