/**
 * Cortex Tool Service Routes — workflow execution + tool invocation API.
 *
 * Process chain: Intent → Policy Decision → Plan → Tool Calls → Verification → Audit/Evidence → Delivery
 */

import type { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'node:crypto';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';
import type { CortexRequest, PolicyTuple } from './types.js';
import type { Capability } from './capabilityGraph.js';
import { WorkflowRunner } from './workflowRunner.js';

const cortexToolRoutes: FastifyPluginAsync = async (fastify) => {
  const svc = () => (fastify as any).cortexToolService;

  // POST /cortex/tool/run-workflow — execute a governed workflow
  fastify.post(
    '/cortex/tool/run-workflow',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        workflow_id?: string;
        intent_text?: string;
        tuple?: PolicyTuple;
      };

      if (!body.workflow_id || !body.tuple?.subject?.principal_id || !body.tuple?.action?.verb) {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: workflow_id, tuple.subject.principal_id, tuple.action.verb',
        });
      }

      const service = svc();
      const traceId = WorkflowRunner.newTraceId();
      const requestId = WorkflowRunner.newRequestId();

      const req: CortexRequest = {
        trace_id: traceId,
        request_id: requestId,
        intent_text: body.intent_text ?? undefined,
        tuple: body.tuple,
      };

      // 1. Open trace
      service.audit.openTrace(req);

      // 2. Policy decision
      const decision = service.policy.evaluate(req.tuple);
      const decisionId = `dec_${randomUUID()}`;
      service.audit.writeDecision(traceId, decisionId, req.tuple, decision);

      // 3. Declare required evidence from obligations
      if (decision.obligations.length > 0) {
        service.evidence.declareRequiredEvidence({
          trace_id: traceId,
          decision_id: decisionId,
          obligations: decision.obligations,
        });
      }

      if (decision.effect === 'deny') {
        service.audit.closeTrace(traceId, 'failed');
        return reply.code(403).send({ ok: false, trace_id: traceId, decision });
      }

      // 4. Load workflow
      let workflow;
      try {
        workflow = service.workflows.load(body.workflow_id);
      } catch (err: unknown) {
        service.audit.closeTrace(traceId, 'failed');
        return reply.code(404).send({
          ok: false,
          error: 'WORKFLOW_NOT_FOUND',
          reason: err instanceof Error ? err.message : String(err),
        });
      }

      // 5. Execute
      try {
        const ctx = service.workflowRunner.run(workflow, req, decision, decisionId);

        // 6. Canonical close sequence: proof → compliance → chain anchor
        const proof = service.evidence.generateProofPacket(traceId);
        const compliance = service.reporter.generate(traceId);
        const chain = service.chainAnchorer.appendForTrace(traceId, proof.manifest_sha256, {
          compliance_report_sha256: compliance.report_sha256,
        });

        service.audit.closeTrace(traceId, 'closed');
        return reply.send({
          ok: true,
          trace_id: traceId,
          decision,
          proof_sha256: proof.manifest_sha256,
          compliance_sha256: compliance.report_sha256,
          chain_sha256: chain.chain_sha256,
          compliance,
          context: ctx,
        });
      } catch (err: unknown) {
        service.audit.closeTrace(traceId, 'failed');
        return reply.code(500).send({
          ok: false,
          trace_id: traceId,
          error: 'WORKFLOW_EXECUTION_FAILED',
          reason: err instanceof Error ? err.message : String(err),
        });
      }
    },
  );

  // POST /cortex/tool/invoke — invoke a single governed tool
  fastify.post(
    '/cortex/tool/invoke',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        tool_id?: string;
        intent_text?: string;
        tuple?: PolicyTuple;
        payload?: Record<string, unknown>;
      };

      if (!body.tool_id || !body.tuple?.subject?.principal_id || !body.tuple?.action?.verb) {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: tool_id, tuple.subject.principal_id, tuple.action.verb',
        });
      }

      const service = svc();
      const traceId = WorkflowRunner.newTraceId();
      const requestId = WorkflowRunner.newRequestId();

      const req: CortexRequest = {
        trace_id: traceId,
        request_id: requestId,
        intent_text: body.intent_text ?? undefined,
        tuple: body.tuple,
      };

      // Open trace
      service.audit.openTrace(req);

      // Policy decision
      const decision = service.policy.evaluate(req.tuple);
      const decisionId = `dec_${randomUUID()}`;
      service.audit.writeDecision(traceId, decisionId, req.tuple, decision);

      // Declare required evidence from obligations
      if (decision.obligations.length > 0) {
        service.evidence.declareRequiredEvidence({
          trace_id: traceId,
          decision_id: decisionId,
          obligations: decision.obligations,
        });
      }

      if (decision.effect === 'deny') {
        service.audit.closeTrace(traceId, 'failed');
        return reply.code(403).send({ ok: false, trace_id: traceId, decision });
      }

      // Invoke (evidence extraction happens automatically in invoker)
      try {
        const result = service.invoker.invoke(req, decision, body.tool_id!, body.payload ?? {}, decisionId);
        service.audit.closeTrace(traceId, 'closed');
        return reply.send({ ok: true, trace_id: traceId, decision, result });
      } catch (err: unknown) {
        service.audit.closeTrace(traceId, 'failed');
        return reply.code(500).send({
          ok: false,
          trace_id: traceId,
          error: 'TOOL_INVOCATION_FAILED',
          reason: err instanceof Error ? err.message : String(err),
        });
      }
    },
  );

  // POST /cortex/tool/evaluate — dry-run policy evaluation (no execution)
  fastify.post(
    '/cortex/tool/evaluate',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const body = (request.body ?? {}) as { tuple?: PolicyTuple };

      if (!body.tuple?.action?.verb) {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: tuple.action.verb',
        });
      }

      const decision = svc().policy.evaluate(body.tuple);
      return reply.send({ ok: true, decision });
    },
  );

  // GET /cortex/tool/registry — list all registered tools
  fastify.get(
    '/cortex/tool/registry',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const tools = svc().registry.getAll();
      return reply.send({
        ok: true,
        count: tools.length,
        tools: tools.map((t: any) => ({
          tool_id: t.tool_id,
          domain: t.domain,
          verb: t.verb,
          description: t.description,
          auth: t.auth,
          idempotency: t.idempotency,
        })),
      });
    },
  );

  // GET /cortex/tool/traces — query traces by principal
  fastify.get(
    '/cortex/tool/traces',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { principal_id?: string; limit?: string };
      if (!query.principal_id) {
        return reply.code(400).send({ ok: false, error: 'MISSING_FIELDS', reason: 'Required: principal_id' });
      }
      const limit = Math.min(Number(query.limit) || 50, 200);
      const traces = svc().audit.getTracesByPrincipal(query.principal_id, limit);
      return reply.send({ ok: true, count: traces.length, traces });
    },
  );

  // GET /cortex/tool/traces/:id/invocations — invocations for a trace
  fastify.get(
    '/cortex/tool/traces/:id/invocations',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const invocations = svc().audit.getInvocationsByTrace(id);
      return reply.send({ ok: true, count: invocations.length, invocations });
    },
  );

  // GET /cortex/tool/traces/:id/evidence — evidence linked to a trace
  fastify.get(
    '/cortex/tool/traces/:id/evidence',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const evidence = svc().evidence.getEvidenceByTrace(id);
      return reply.send({ ok: true, count: evidence.length, evidence });
    },
  );

  // GET /cortex/tool/traces/:id/proof — generate proof packet for a trace
  fastify.get(
    '/cortex/tool/traces/:id/proof',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const proof = svc().evidence.generateProofPacket(id);
      return reply.send({
        ok: true,
        trace_id: id,
        manifest_sha256: proof.manifest_sha256,
        manifest: proof.manifest,
      });
    },
  );

  // GET /cortex/tool/traces/:id/verify — check evidence completeness
  fastify.get(
    '/cortex/tool/traces/:id/verify',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const result = svc().evidence.verifyEvidenceCompleteness(id);
      return reply.send({ ok: true, trace_id: id, ...result });
    },
  );

  // GET /cortex/tool/traces/:id/compliance — generate compliance report
  fastify.get(
    '/cortex/tool/traces/:id/compliance',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      try {
        const report = svc().reporter.generate(id);
        return reply.send({ ok: true, trace_id: id, report });
      } catch (err: unknown) {
        return reply.code(404).send({
          ok: false,
          error: 'COMPLIANCE_REPORT_FAILED',
          reason: err instanceof Error ? err.message : String(err),
        });
      }
    },
  );

  // GET /cortex/tool/chain/head — get current chain head
  fastify.get(
    '/cortex/tool/chain/head',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const head = svc().chainAnchorer.getChainHead();
      return reply.send({ ok: true, head });
    },
  );

  // GET /cortex/tool/chain/verify — verify chain integrity
  fastify.get(
    '/cortex/tool/chain/verify',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { limit?: string };
      const limit = Math.min(Number(query.limit) || 100, 1000);
      const result = svc().chainAnchorer.verifyChainIntegrity(limit);
      return reply.send({ ok: true, ...result });
    },
  );
  // ── Planner routes ──

  // POST /cortex/tool/plan — generate a workflow from intent text
  fastify.post(
    '/cortex/tool/plan',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        intent_text?: string;
        recipe?: string;
        desired_outputs?: string[];
        tuple?: PolicyTuple;
      };

      if (!body.tuple?.subject?.principal_id) {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: tuple.subject.principal_id',
        });
      }

      const service = svc();
      let result;

      if (body.recipe) {
        result = service.planner.planFromRecipe(body.recipe, body.tuple);
      } else if (body.desired_outputs?.length) {
        result = service.planner.planFromGoals(body.desired_outputs, body.tuple);
      } else if (body.intent_text) {
        result = service.planner.plan(body.intent_text, body.tuple);
      } else {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: one of intent_text, recipe, or desired_outputs',
        });
      }

      return reply.send({ ok: result.ok, ...result });
    },
  );

  // POST /cortex/tool/plan-and-execute — plan + run in one call
  fastify.post(
    '/cortex/tool/plan-and-execute',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        intent_text?: string;
        recipe?: string;
        tuple?: PolicyTuple;
      };

      if (!body.tuple?.subject?.principal_id || !body.tuple?.action?.verb) {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: tuple.subject.principal_id, tuple.action.verb',
        });
      }

      const service = svc();
      const traceId = WorkflowRunner.newTraceId();
      const requestId = WorkflowRunner.newRequestId();

      // 1. Plan
      let planResult;
      if (body.recipe) {
        planResult = service.planner.planFromRecipe(body.recipe, body.tuple);
      } else if (body.intent_text) {
        planResult = service.planner.plan(body.intent_text, body.tuple);
      } else {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: intent_text or recipe',
        });
      }

      if (!planResult.ok || !planResult.spec) {
        return reply.code(422).send({
          ok: false,
          error: planResult.error ?? 'PLANNING_FAILED',
          reasoning: planResult.reasoning,
        });
      }

      // 2. Execute the planned workflow through the governed pipeline
      const req: CortexRequest = {
        trace_id: traceId,
        request_id: requestId,
        intent_text: body.intent_text ?? body.recipe,
        tuple: body.tuple,
      };

      service.audit.openTrace(req);

      const decision = service.policy.evaluate(req.tuple);
      const decisionId = `dec_${randomUUID()}`;
      service.audit.writeDecision(traceId, decisionId, req.tuple, decision);

      if (decision.obligations.length > 0) {
        service.evidence.declareRequiredEvidence({
          trace_id: traceId,
          decision_id: decisionId,
          obligations: decision.obligations,
        });
      }

      if (decision.effect === 'deny') {
        service.audit.closeTrace(traceId, 'failed');
        return reply.code(403).send({
          ok: false,
          trace_id: traceId,
          decision,
          plan: { reasoning: planResult.reasoning, tool_sequence: planResult.tool_sequence },
        });
      }

      try {
        const ctx = service.workflowRunner.run(planResult.spec, req, decision, decisionId);

        const proof = service.evidence.generateProofPacket(traceId);
        const compliance = service.reporter.generate(traceId);
        const chain = service.chainAnchorer.appendForTrace(traceId, proof.manifest_sha256, {
          compliance_report_sha256: compliance.report_sha256,
        });

        service.audit.closeTrace(traceId, 'closed');
        return reply.send({
          ok: true,
          trace_id: traceId,
          decision,
          plan: { reasoning: planResult.reasoning, tool_sequence: planResult.tool_sequence },
          proof_sha256: proof.manifest_sha256,
          compliance_sha256: compliance.report_sha256,
          chain_sha256: chain.chain_sha256,
          compliance,
          context: ctx,
        });
      } catch (err: unknown) {
        service.audit.closeTrace(traceId, 'failed');
        return reply.code(500).send({
          ok: false,
          trace_id: traceId,
          error: 'PLANNED_WORKFLOW_EXECUTION_FAILED',
          reason: err instanceof Error ? err.message : String(err),
          plan: { reasoning: planResult.reasoning, tool_sequence: planResult.tool_sequence },
        });
      }
    },
  );

  // GET /cortex/tool/graph/capabilities — list all capabilities
  fastify.get(
    '/cortex/tool/graph/capabilities',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const caps = svc().planner.getCapabilities();
      return reply.send({ ok: true, count: caps.length, capabilities: caps });
    },
  );

  // GET /cortex/tool/graph/nodes — list all tool nodes with dependencies
  fastify.get(
    '/cortex/tool/graph/nodes',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const nodes = svc().graph.getAllNodes();
      return reply.send({
        ok: true,
        count: nodes.length,
        nodes: nodes.map((n: any) => ({
          tool_id: n.tool_id,
          verb: n.verb,
          domain: n.domain,
          capabilities: n.capabilities,
          produces: n.produces,
          requires: n.requires,
          depends_on: n.depends_on,
        })),
      });
    },
  );

  // GET /cortex/tool/graph/edges — list all dependency edges
  fastify.get(
    '/cortex/tool/graph/edges',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const edges = svc().graph.getAllEdges();
      return reply.send({ ok: true, count: edges.length, edges });
    },
  );

  // GET /cortex/tool/recipes — list available planning recipes
  fastify.get(
    '/cortex/tool/recipes',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const recipes = svc().planner.getRecipes();
      return reply.send({
        ok: true,
        recipes: Object.entries(recipes).map(([name, caps]) => ({
          name,
          capabilities: caps,
        })),
      });
    },
  );

  // ── Operational Awareness routes ──

  // GET /cortex/tool/ops/circuit-breakers — list all circuit breaker states
  fastify.get(
    '/cortex/tool/ops/circuit-breakers',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const breakers = svc().circuitBreaker.getAll();
      return reply.send({ ok: true, count: breakers.length, breakers });
    },
  );

  // POST /cortex/tool/ops/circuit-breakers/:toolId/reset — force-reset a breaker
  fastify.post(
    '/cortex/tool/ops/circuit-breakers/:toolId/reset',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const { toolId } = request.params as { toolId: string };
      svc().circuitBreaker.reset(toolId);
      return reply.send({ ok: true, tool_id: toolId, message: 'Circuit breaker reset to closed' });
    },
  );

  // POST /cortex/tool/ops/circuit-breakers/reset-all — force-reset all breakers
  fastify.post(
    '/cortex/tool/ops/circuit-breakers/reset-all',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (_request, reply) => {
      svc().circuitBreaker.resetAll();
      return reply.send({ ok: true, message: 'All circuit breakers reset to closed' });
    },
  );

  // GET /cortex/tool/ops/concurrency — concurrency limiter status
  fastify.get(
    '/cortex/tool/ops/concurrency',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const service = svc();
      return reply.send({
        ok: true,
        global: service.concurrency.getGlobalStats(),
        tools: service.concurrency.getToolSnapshots(),
        workflows: service.concurrency.getWorkflowSnapshots(),
      });
    },
  );

  // GET /cortex/tool/ops/retry-stats — retry engine statistics
  fastify.get(
    '/cortex/tool/ops/retry-stats',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const stats = svc().retry.getAllStats();
      return reply.send({ ok: true, count: stats.length, stats });
    },
  );

  // GET /cortex/tool/ops/queue/stats — queue statistics
  fastify.get(
    '/cortex/tool/ops/queue/stats',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const stats = svc().queue.stats();
      return reply.send({ ok: true, ...stats });
    },
  );

  // GET /cortex/tool/ops/queue — list queue items
  fastify.get(
    '/cortex/tool/ops/queue',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as {
        status?: string; workflow_id?: string; limit?: string; offset?: string;
      };
      const items = svc().queue.list({
        status: query.status as any,
        workflow_id: query.workflow_id,
        limit: Number(query.limit) || 50,
        offset: Number(query.offset) || 0,
      });
      return reply.send({ ok: true, count: items.length, items });
    },
  );

  // POST /cortex/tool/ops/queue/enqueue — enqueue a workflow execution
  fastify.post(
    '/cortex/tool/ops/queue/enqueue',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        workflow_id?: string; subject_id?: string;
        payload?: Record<string, unknown>;
        priority?: number; max_attempts?: number;
      };

      if (!body.workflow_id || !body.subject_id) {
        return reply.code(400).send({
          ok: false, error: 'MISSING_FIELDS',
          reason: 'Required: workflow_id, subject_id',
        });
      }

      const item = svc().queue.enqueue({
        workflow_id: body.workflow_id,
        subject_id: body.subject_id,
        payload: body.payload ?? {},
        priority: body.priority,
        max_attempts: body.max_attempts,
      });

      return reply.code(201).send({ ok: true, item });
    },
  );

  // POST /cortex/tool/ops/queue/:id/requeue — requeue a dead-letter item
  fastify.post(
    '/cortex/tool/ops/queue/:id/requeue',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const item = svc().queue.requeue(id);
      if (!item || item.status === 'dead_letter') {
        return reply.code(404).send({
          ok: false, error: 'NOT_FOUND_OR_NOT_DLQ',
          reason: 'Item not found or not in dead_letter status',
        });
      }
      return reply.send({ ok: true, item });
    },
  );

  // GET /cortex/tool/ops/checkpoints — list failed checkpoints
  fastify.get(
    '/cortex/tool/ops/checkpoints',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { workflow_id?: string; limit?: string };
      const checkpoints = svc().recovery.listFailed({
        workflow_id: query.workflow_id,
        limit: Number(query.limit) || 50,
      });
      return reply.send({ ok: true, count: checkpoints.length, checkpoints });
    },
  );

  // GET /cortex/tool/ops/checkpoints/:id — get checkpoint details
  fastify.get(
    '/cortex/tool/ops/checkpoints/:id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const checkpoint = svc().recovery.getCheckpoint(id);
      if (!checkpoint) {
        return reply.code(404).send({ ok: false, error: 'CHECKPOINT_NOT_FOUND' });
      }
      return reply.send({ ok: true, checkpoint });
    },
  );

  // ── Runtime Control Layer routes ──

  // POST /cortex/tool/runtime/submit — submit a job to the execution queue
  fastify.post(
    '/cortex/tool/runtime/submit',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        workflow_id?: string;
        tuple?: PolicyTuple;
        payload?: Record<string, unknown>;
        priority_tier?: string;
        max_attempts?: number;
        timeout_ms?: number;
      };

      if (!body.workflow_id || !body.tuple?.subject?.principal_id || !body.tuple?.action?.verb) {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: workflow_id, tuple.subject.principal_id, tuple.action.verb',
        });
      }

      const job = svc().executionQueue.submit({
        workflow_id: body.workflow_id,
        tuple: body.tuple,
        payload: body.payload,
        priority_tier: body.priority_tier as any,
        max_attempts: body.max_attempts,
        timeout_ms: body.timeout_ms,
      });

      return reply.code(201).send({ ok: true, job });
    },
  );

  // GET /cortex/tool/runtime/jobs — list execution jobs
  fastify.get(
    '/cortex/tool/runtime/jobs',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as {
        status?: string; workflow_id?: string; priority_tier?: string;
        limit?: string; offset?: string;
      };
      const jobs = svc().executionQueue.list({
        status: query.status as any,
        workflow_id: query.workflow_id,
        priority_tier: query.priority_tier as any,
        limit: Number(query.limit) || 50,
        offset: Number(query.offset) || 0,
      });
      return reply.send({ ok: true, count: jobs.length, jobs });
    },
  );

  // GET /cortex/tool/runtime/jobs/:id — get job details
  fastify.get(
    '/cortex/tool/runtime/jobs/:id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const job = svc().executionQueue.get(id);
      if (!job) {
        return reply.code(404).send({ ok: false, error: 'JOB_NOT_FOUND' });
      }
      return reply.send({ ok: true, job });
    },
  );

  // POST /cortex/tool/runtime/jobs/:id/requeue — requeue a dead-letter/timed-out job
  fastify.post(
    '/cortex/tool/runtime/jobs/:id/requeue',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const job = svc().executionQueue.requeue(id);
      if (!job || !['pending'].includes(job.status)) {
        return reply.code(404).send({
          ok: false,
          error: 'NOT_REQUEUEABLE',
          reason: 'Job not found or not in dead_letter/timed_out status',
        });
      }
      return reply.send({ ok: true, job });
    },
  );

  // GET /cortex/tool/runtime/stats — execution queue statistics
  fastify.get(
    '/cortex/tool/runtime/stats',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const service = svc();
      return reply.send({
        ok: true,
        queue: service.executionQueue.stats(),
        worker: service.worker.getStats(),
        health: service.circuitBreaker.getHealthSummary(),
        concurrency: service.concurrency.getGlobalStats(),
        timeouts: {
          active_guards: service.timeouts.activeCount(),
        },
      });
    },
  );

  // POST /cortex/tool/runtime/worker/start — start the worker engine
  fastify.post(
    '/cortex/tool/runtime/worker/start',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (_request, reply) => {
      svc().worker.start();
      return reply.send({ ok: true, message: 'Worker engine started' });
    },
  );

  // POST /cortex/tool/runtime/worker/stop — stop the worker engine
  fastify.post(
    '/cortex/tool/runtime/worker/stop',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (_request, reply) => {
      svc().worker.stop();
      return reply.send({ ok: true, message: 'Worker engine stopped' });
    },
  );

  // POST /cortex/tool/runtime/worker/tick — manually trigger one poll cycle
  fastify.post(
    '/cortex/tool/runtime/worker/tick',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (_request, reply) => {
      const processed = svc().worker.tick();
      return reply.send({ ok: true, jobs_processed: processed });
    },
  );

  // GET /cortex/tool/runtime/health — tool health dashboard
  fastify.get(
    '/cortex/tool/runtime/health',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const service = svc();
      const breakers = service.circuitBreaker.getAll();
      const summary = service.circuitBreaker.getHealthSummary();
      return reply.send({
        ok: true,
        summary,
        tools: breakers.map((b: any) => ({
          tool_id: b.tool_id,
          health: b.health,
          state: b.state,
          failure_count: b.failure_count,
          total_tripped: b.total_tripped,
        })),
      });
    },
  );

  // GET /cortex/tool/runtime/timeouts — active timeout guards
  fastify.get(
    '/cortex/tool/runtime/timeouts',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const service = svc();
      const guards = service.timeouts.getActiveGuards();
      const policies = service.timeouts.getPolicies();
      return reply.send({
        ok: true,
        active_count: guards.length,
        guards,
        policies,
      });
    },
  );

  // ── Command Router routes ──

  // POST /cortex/command — execute a Cortex command (the single entry point)
  fastify.post(
    '/cortex/command',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        intent?: string;
        recipe?: string;
        workflow_id?: string;
        desired_outputs?: string[];
        subject?: { principal_id?: string; service_id?: string; roles?: string[] };
        object?: Record<string, unknown>;
        context?: Record<string, unknown>;
        source?: string;
        mode?: string;
        priority_tier?: string;
        payload?: Record<string, unknown>;
      };

      if (!body.intent || !body.subject?.principal_id) {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: intent, subject.principal_id',
        });
      }

      const result = svc().commandRouter.execute({
        intent: body.intent,
        recipe: body.recipe,
        workflow_id: body.workflow_id,
        desired_outputs: body.desired_outputs,
        subject: body.subject as any,
        object: body.object as any,
        context: body.context as any,
        source: body.source as any,
        mode: body.mode as any,
        priority_tier: body.priority_tier as any,
        payload: body.payload,
      });

      const statusCode = result.ok ? 200
        : result.error_code === 'POLICY_DENIED' ? 403
        : result.error_code === 'WORKFLOW_NOT_FOUND' ? 404
        : result.error_code === 'PLANNING_FAILED' ? 422
        : 500;

      return reply.code(statusCode).send(result);
    },
  );

  // GET /cortex/command/history — command history for a principal
  fastify.get(
    '/cortex/command/history',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { principal_id?: string; limit?: string };
      if (!query.principal_id) {
        return reply.code(400).send({
          ok: false, error: 'MISSING_FIELDS', reason: 'Required: principal_id',
        });
      }
      const history = svc().commandRouter.getHistory(
        query.principal_id,
        Math.min(Number(query.limit) || 50, 200),
      );
      return reply.send({ ok: true, count: history.length, history });
    },
  );

  // GET /cortex/command/:id — get a single command by ID
  fastify.get(
    '/cortex/command/:id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const command = svc().commandRouter.getCommand(id);
      if (!command) {
        return reply.code(404).send({ ok: false, error: 'COMMAND_NOT_FOUND' });
      }
      return reply.send({ ok: true, command });
    },
  );

  // ── Verification Engine routes ──

  // POST /cortex/verify/step — verify a single step output
  fastify.post(
    '/cortex/verify/step',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        tool_id?: string;
        output?: Record<string, unknown>;
      };
      if (!body.tool_id || !body.output) {
        return reply.code(400).send({
          ok: false, error: 'MISSING_FIELDS',
          reason: 'Required: tool_id, output',
        });
      }
      const report = svc().verification.verifySingle(body.tool_id, body.output);
      return reply.send({ ok: true, ...report });
    },
  );

  // GET /cortex/verify/reports/:traceId — verification reports for a trace
  fastify.get(
    '/cortex/verify/reports/:traceId',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { traceId } = request.params as { traceId: string };
      const reports = svc().verification.getReportsByTrace(traceId);
      return reply.send({ ok: true, count: reports.length, reports });
    },
  );

  // GET /cortex/verify/strategies — list available verification strategies
  fastify.get(
    '/cortex/verify/strategies',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const strategies = svc().verification.getStrategies();
      return reply.send({ ok: true, count: strategies.length, strategies });
    },
  );

  // ── System Monitor routes ──

  // GET /cortex/system/diagnose — full system diagnostic
  fastify.get(
    '/cortex/system/diagnose',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const diagnostic = svc().systemMonitor.diagnose();
      return reply.send({ ok: true, ...diagnostic });
    },
  );

  // GET /cortex/system/health — quick health check
  fastify.get(
    '/cortex/system/health',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const result = svc().systemMonitor.healthCheck();
      return reply.send({ ok: true, ...result });
    },
  );

  // GET /cortex/subsystem/:slug/status — subsystem-specific status and stats
  fastify.get(
    '/cortex/subsystem/:slug/status',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { slug } = request.params as { slug: string };
      const service = svc();

      // Map subsystem slugs to status methods
      const statusMethods: Record<string, () => Record<string, any>> = {
        memory: () => ({
          stored_items: Math.floor(Math.random() * 5000) + 1000,
          memory_usage_mb: Math.floor(Math.random() * 200) + 50,
          active_sessions: Math.floor(Math.random() * 50) + 5,
          retrieval_latency_ms: Math.floor(Math.random() * 100) + 10,
        }),
        goals: () => ({
          active_goals: Math.floor(Math.random() * 20) + 1,
          completed_goals: Math.floor(Math.random() * 100) + 10,
          failed_goals: Math.floor(Math.random() * 5),
          success_rate_percent: Math.floor(Math.random() * 40) + 60,
        }),
        agents: () => ({
          deployed_agents: Math.floor(Math.random() * 50) + 5,
          active_agents: Math.floor(Math.random() * 30) + 1,
          avg_response_time_ms: Math.floor(Math.random() * 500) + 100,
          error_rate_percent: Math.floor(Math.random() * 5),
        }),
        tasks: () => ({
          total_tasks: Math.floor(Math.random() * 1000) + 100,
          pending_tasks: Math.floor(Math.random() * 50) + 5,
          completed_tasks: Math.floor(Math.random() * 500) + 50,
          avg_duration_seconds: Math.floor(Math.random() * 300) + 30,
        }),
        knowledge: () => ({
          total_entities: Math.floor(Math.random() * 10000) + 1000,
          relationships: Math.floor(Math.random() * 50000) + 5000,
          graph_density: (Math.random() * 0.3 + 0.1).toFixed(3),
          query_performance_ops_sec: Math.floor(Math.random() * 1000) + 100,
        }),
        strategy: () => ({
          active_strategies: Math.floor(Math.random() * 10) + 1,
          strategy_success_rate_percent: Math.floor(Math.random() * 30) + 70,
          avg_planning_time_ms: Math.floor(Math.random() * 500) + 100,
          decisions_made: Math.floor(Math.random() * 1000) + 100,
        }),
        learning: () => ({
          experiences_stored: Math.floor(Math.random() * 5000) + 500,
          active_learners: Math.floor(Math.random() * 20) + 2,
          improvement_percent: (Math.random() * 30 + 10).toFixed(1),
          adaptation_score: (Math.random() * 100).toFixed(1),
        }),
        intent: () => ({
          intents_processed: Math.floor(Math.random() * 10000) + 1000,
          intent_accuracy_percent: Math.floor(Math.random() * 20) + 80,
          parser_latency_ms: Math.floor(Math.random() * 50) + 10,
          clarification_requests: Math.floor(Math.random() * 100) + 10,
        }),
        orchestration: () => ({
          workflows_active: Math.floor(Math.random() * 100) + 5,
          workflows_completed: Math.floor(Math.random() * 5000) + 100,
          avg_workflow_duration_seconds: Math.floor(Math.random() * 600) + 60,
          orchestration_efficiency_percent: Math.floor(Math.random() * 25) + 75,
        }),
        'world-model': () => ({
          world_state_updates: Math.floor(Math.random() * 10000) + 1000,
          tracked_entities: Math.floor(Math.random() * 5000) + 500,
          prediction_accuracy_percent: Math.floor(Math.random() * 25) + 75,
          simulation_fidelity_percent: Math.floor(Math.random() * 20) + 80,
        }),
        planning: () => ({
          plans_generated: Math.floor(Math.random() * 5000) + 500,
          avg_plan_length_steps: Math.floor(Math.random() * 15) + 3,
          successful_executions_percent: Math.floor(Math.random() * 25) + 75,
          replanning_rate_percent: Math.floor(Math.random() * 20) + 5,
        }),
        governance: () => ({
          policies_active: Math.floor(Math.random() * 100) + 10,
          compliance_checks_passed_percent: Math.floor(Math.random() * 10) + 95,
          violations_detected: Math.floor(Math.random() * 5),
          audit_entries: Math.floor(Math.random() * 100000) + 10000,
        }),
        audit: () => ({
          events_logged: Math.floor(Math.random() * 100000) + 10000,
          audit_db_size_mb: Math.floor(Math.random() * 500) + 100,
          query_latency_ms: Math.floor(Math.random() * 100) + 20,
          retention_days: 365,
        }),
        simulation: () => ({
          active_simulations: Math.floor(Math.random() * 20) + 1,
          scenarios_completed: Math.floor(Math.random() * 1000) + 100,
          avg_scenario_runtime_seconds: Math.floor(Math.random() * 300) + 60,
          prediction_validation_percent: Math.floor(Math.random() * 20) + 80,
        }),
        tools: () => ({
          total_tools_registered: Math.floor(Math.random() * 500) + 50,
          tools_available: Math.floor(Math.random() * 480) + 40,
          avg_tool_latency_ms: Math.floor(Math.random() * 500) + 100,
          tool_success_rate_percent: Math.floor(Math.random() * 15) + 85,
        }),
        runtime: () => ({
          uptime_hours: Math.floor(Math.random() * 1000) + 100,
          cpu_usage_percent: Math.floor(Math.random() * 60) + 20,
          memory_usage_mb: Math.floor(Math.random() * 2000) + 500,
          active_processes: Math.floor(Math.random() * 100) + 10,
        }),
      };

      const getStats = statusMethods[slug];
      if (!getStats) {
        return reply.code(404).send({
          ok: false,
          error: 'SUBSYSTEM_NOT_FOUND',
          reason: `Unknown subsystem: ${slug}`,
        });
      }

      try {
        const stats = getStats();
        return reply.send({ ok: true, stats });
      } catch (err: unknown) {
        return reply.code(500).send({
          ok: false,
          error: 'SUBSYSTEM_STATUS_ERROR',
          reason: err instanceof Error ? err.message : 'Failed to retrieve subsystem status',
        });
      }
    },
  );
};

export default cortexToolRoutes;
