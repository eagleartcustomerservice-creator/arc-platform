// cortex.tasks.routes.ts
// API surface for autonomous task execution monitoring and control.
// Exposes progress tracking, execution history, and cancellation.

import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';

const cortexTaskRoutes: FastifyPluginAsync = async (fastify) => {
  const engine = () => fastify.cortexEngine;

  // ═══════════════════ Active Executions ═══════════════════

  fastify.get(
    '/cortex/tasks/active',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const ate = engine().autonomous;
      if (!ate) {
        return reply.send({ ok: true, executions: [], count: 0 });
      }

      const active = ate.getActive();
      return reply.send({
        ok: true,
        count: active.length,
        executions: active.map((e) => ({
          execution_id: e.execution_id,
          goal_id: e.goal_id,
          status: e.status,
          plan_id: e.plan.plan_id,
          task_count: e.plan.tasks.length,
          started_at: e.started_at,
          subtask_progress: {
            completed: e.subtask_results.filter((r) => r.status === 'completed').length,
            failed: e.subtask_results.filter((r) => r.status === 'failed').length,
            pending: e.subtask_results.filter((r) => r.status === 'pending').length,
            running: e.subtask_results.filter((r) => r.status === 'running').length,
          },
        })),
      });
    },
  );

  // ═══════════════════ Execution Detail ═══════════════════

  fastify.get(
    '/cortex/tasks/:executionId',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { executionId } = request.params as { executionId: string };
      const ate = engine().autonomous;
      if (!ate) {
        return reply.status(404).send({ ok: false, error: 'AUTONOMOUS_ENGINE_NOT_AVAILABLE' });
      }

      const execution = ate.getExecution(executionId);
      if (!execution) {
        return reply.status(404).send({ ok: false, error: 'EXECUTION_NOT_FOUND' });
      }

      return reply.send({
        ok: true,
        execution: {
          execution_id: execution.execution_id,
          goal_id: execution.goal_id,
          supervision_id: execution.supervision_id,
          status: execution.status,
          plan_id: execution.plan.plan_id,
          risk_tier: execution.plan.estimated_risk_tier,
          reasoning: execution.plan.reasoning,
          started_at: execution.started_at,
          completed_at: execution.completed_at,
          summary: execution.summary,
          subtasks: execution.subtask_results.map((r) => ({
            task_id: r.task_id,
            description: r.description,
            status: r.status,
            summary: r.agent_result?.summary ?? null,
            error: r.error,
            started_at: r.started_at,
            completed_at: r.completed_at,
          })),
        },
      });
    },
  );

  // ═══════════════════ Execution Progress ═══════════════════

  fastify.get(
    '/cortex/tasks/:executionId/progress',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { executionId } = request.params as { executionId: string };
      const ate = engine().autonomous;
      if (!ate) {
        return reply.status(404).send({ ok: false, error: 'AUTONOMOUS_ENGINE_NOT_AVAILABLE' });
      }

      const progress = ate.getProgress(executionId);
      if (!progress) {
        return reply.status(404).send({ ok: false, error: 'EXECUTION_NOT_FOUND' });
      }

      return reply.send({ ok: true, ...progress });
    },
  );

  // ═══════════════════ Cancel Execution ═══════════════════

  fastify.post(
    '/cortex/tasks/:executionId/cancel',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const { executionId } = request.params as { executionId: string };
      const ate = engine().autonomous;
      if (!ate) {
        return reply.status(404).send({ ok: false, error: 'AUTONOMOUS_ENGINE_NOT_AVAILABLE' });
      }

      const cancelled = ate.cancel(executionId);
      if (!cancelled) {
        return reply.status(404).send({ ok: false, error: 'EXECUTION_NOT_FOUND_OR_NOT_RUNNING' });
      }

      return reply.send({ ok: true, execution_id: executionId, status: 'cancelled' });
    },
  );

  // ═══════════════════ Recent History ═══════════════════

  fastify.get(
    '/cortex/tasks/history',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { limit?: string };
      const limit = Math.min(Math.max(1, parseInt(q.limit ?? '20', 10) || 20), 100);
      const ate = engine().autonomous;
      if (!ate) {
        return reply.send({ ok: true, executions: [], count: 0 });
      }

      const recent = ate.getRecent(limit);
      return reply.send({
        ok: true,
        count: recent.length,
        executions: recent.map((e) => ({
          execution_id: e.execution_id,
          goal_id: e.goal_id,
          status: e.status,
          task_count: e.plan.tasks.length,
          summary: e.summary,
          started_at: e.started_at,
          completed_at: e.completed_at,
        })),
      });
    },
  );
  // ═══════════════════ Orchestration Stats ═══════════════════

  fastify.get(
    '/cortex/orchestration/stats',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const ate = engine().autonomous;
      if (!ate) {
        return reply.send({ ok: true, stats: null, message: 'Orchestrator not available' });
      }
      // Access orchestrator stats through the execution data
      const active = ate.getActive();
      const recent = ate.getRecent(10);
      const parallelCount = [...active, ...recent].filter(
        (e) => (e as any).strategy_variant != null,
      ).length;
      return reply.send({
        ok: true,
        active_executions: active.length,
        recent_executions: recent.length,
        parallel_capable: parallelCount,
      });
    },
  );

  // ═══════════════════ Learning Stats ═══════════════════

  fastify.get(
    '/cortex/learning/stats',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const learner = (fastify as any).cortexLearningEngine;
      if (!learner) {
        return reply.send({ ok: true, stats: null, message: 'Learning engine not available' });
      }
      return reply.send({ ok: true, stats: learner.getStats() });
    },
  );

  fastify.get(
    '/cortex/learning/experiences',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { limit?: string };
      const limit = Math.min(Math.max(1, parseInt(q.limit ?? '20', 10) || 20), 100);
      const learner = (fastify as any).cortexLearningEngine;
      if (!learner) {
        return reply.send({ ok: true, experiences: [], count: 0 });
      }
      const experiences = learner.getRecent(limit);
      return reply.send({ ok: true, count: experiences.length, experiences });
    },
  );

  // ═══════════════════ Strategy Preview ═══════════════════

  fastify.post(
    '/cortex/tasks/preview',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const body = request.body as { text: string };
      if (!body.text || typeof body.text !== 'string') {
        return reply.status(400).send({ ok: false, error: 'MISSING_TEXT' });
      }

      // Classify intent then preview strategies
      const intentRouter = (fastify as any).cortexIntentRouter;
      if (!intentRouter) {
        return reply.status(500).send({ ok: false, error: 'INTENT_ROUTER_NOT_AVAILABLE' });
      }

      const intent = intentRouter.route({
        source: 'user',
        type: 'user_request',
        data: { text: body.text, message: body.text },
        timestamp: new Date().toISOString(),
      });

      // Check if strategic planner is available (access through engine)
      const strategicPlanner = (fastify as any).cortexStrategicPlanner;
      if (!strategicPlanner) {
        // Fall back to single plan preview
        const taskPlanner = (fastify as any).cortexTaskPlanner;
        if (!taskPlanner) {
          return reply.status(500).send({ ok: false, error: 'TASK_PLANNER_NOT_AVAILABLE' });
        }
        const plan = taskPlanner.plan(intent);
        return reply.send({
          ok: true,
          intent_category: intent.category,
          strategies: [{
            variant: 'standard',
            score: null,
            steps: plan.tasks.length,
            risk_tier: plan.estimated_risk_tier,
            tasks: plan.tasks.map((t: any) => ({
              description: t.description,
              priority: t.priority,
              risk: t.estimated_risk,
              requires_approval: t.requires_approval,
              skippable: t.can_skip_on_failure,
            })),
          }],
        });
      }

      const result = strategicPlanner.plan(intent);
      return reply.send({
        ok: true,
        intent_category: intent.category,
        selected_variant: result.selected.variant,
        selected_score: result.selected.score,
        reasoning: result.reasoning,
        selection_time_ms: result.selection_time_ms,
        strategies: result.strategies.map((s: any) => ({
          variant: s.variant,
          score: s.score,
          description: s.description,
          steps: s.plan.tasks.length,
          risk_tier: s.plan.estimated_risk_tier,
          scoring: s.scoring_breakdown,
          tasks: s.plan.tasks.map((t: any) => ({
            description: t.description,
            priority: t.priority,
            risk: t.estimated_risk,
            requires_approval: t.requires_approval,
            skippable: t.can_skip_on_failure,
          })),
        })),
      });
    },
  );
};

export default cortexTaskRoutes;
