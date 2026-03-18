// cortex.goals.routes.ts
// API surface for Cortex goal management — list, create, start, and summarize goals.

import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';

const cortexGoalRoutes: FastifyPluginAsync = async (fastify) => {
  const goals = () => fastify.cortexGoalManager;

  // GET /cortex/goals/summary — counts by status/priority
  fastify.get(
    '/cortex/goals/summary',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const summary = goals().getSummary();
      return reply.send({ ok: true, summary });
    },
  );

  // GET /cortex/goals — list goals, optional ?status= filter
  fastify.get(
    '/cortex/goals',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { status?: string; limit?: string };
      let list;
      if (q.status) {
        list = goals().getByStatus(q.status as any);
      } else {
        list = goals().getActive();
      }
      const limit = q.limit ? Math.min(Number(q.limit), 200) : 100;
      return reply.send({ ok: true, count: list.length, goals: list.slice(0, limit) });
    },
  );

  // POST /cortex/goals — create a new goal
  fastify.post(
    '/cortex/goals',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = request.body as {
        title: string;
        description?: string;
        category: string;
        priority?: string;
        parent_goal_id?: string;
        deadline_at?: string;
      };

      if (!body.title || !body.category) {
        return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS', reason: 'Required: title, category' });
      }

      const goal = goals().create({
        title: body.title,
        description: body.description,
        category: body.category,
        priority: (body.priority as any) ?? 'medium',
        parent_goal_id: body.parent_goal_id,
        deadline_at: body.deadline_at,
      });

      return reply.status(201).send({ ok: true, goal });
    },
  );

  // POST /cortex/goals/:id/start — transition goal to in_progress
  fastify.post(
    '/cortex/goals/:id/start',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const existing = goals().get(id);
      if (!existing) {
        return reply.status(404).send({ ok: false, error: 'GOAL_NOT_FOUND' });
      }

      goals().start(id);
      const updated = goals().get(id);
      return reply.send({ ok: true, goal: updated });
    },
  );
};

export default cortexGoalRoutes;
