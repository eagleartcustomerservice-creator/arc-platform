import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';
import type { PolicyRequest, GovernanceVerb, PolicySubject } from '../governance/types.js';

const cortexGovernanceRoutes: FastifyPluginAsync = async (fastify) => {
  const gov = () => fastify.cortexGovernance;

  // GET /cortex/governance/summary — governance layer status
  fastify.get(
    '/cortex/governance/summary',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      return reply.send({ ok: true, ...gov().getSummary() });
    },
  );

  // GET /cortex/governance/tools — list all registered tools
  fastify.get(
    '/cortex/governance/tools',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { provider?: string; risk_tier?: string; domain?: string };
      let tools = gov().registry.getAll();

      if (query.provider) {
        tools = tools.filter((t) => t.provider === query.provider);
      }
      if (query.risk_tier !== undefined) {
        const tier = Number(query.risk_tier) as 0 | 1 | 2;
        tools = tools.filter((t) => t.risk_tier === tier);
      }
      if (query.domain) {
        tools = tools.filter((t) => t.domain === query.domain);
      }

      return reply.send({
        ok: true,
        count: tools.length,
        tools: tools.map((t) => ({
          tool_id: t.tool_id,
          verb: t.verb,
          provider: t.provider,
          domain: t.domain,
          description: t.description,
          risk_tier: t.risk_tier,
          reversible: t.reversible,
          idempotent: t.idempotent,
          required_capabilities: t.required_capabilities,
          default_obligations: t.default_obligations,
        })),
      });
    },
  );

  // GET /cortex/governance/tools/:id — single tool detail
  fastify.get(
    '/cortex/governance/tools/:id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tool = gov().getTool(id);
      if (!tool) {
        return reply.code(404).send({ ok: false, error: 'TOOL_NOT_FOUND', reason: `Unknown tool: ${id}` });
      }
      return reply.send({ ok: true, tool });
    },
  );

  // POST /cortex/governance/evaluate — evaluate a policy request (dry-run by default)
  fastify.post(
    '/cortex/governance/evaluate',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        subject?: { kind?: string; id?: string; roles?: string[]; capabilities?: string[]; org_id?: string };
        object?: { kind?: string; id?: string; classification?: string; license_ids?: string[]; provenance?: string };
        action?: string;
        context?: { channel?: string; destination?: string; license_id?: string; purpose?: string; risk_level?: string };
        record?: boolean;
      };

      if (!body.action || !body.subject?.id || !body.object?.id) {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: subject.id, object.id, action',
        });
      }

      const policyRequest: PolicyRequest = {
        subject: {
          kind: (body.subject.kind as 'user' | 'agent' | 'service') ?? 'user',
          id: body.subject.id,
          roles: body.subject.roles ?? [],
          capabilities: body.subject.capabilities ?? [],
          org_id: body.subject.org_id,
        },
        object: {
          kind: (body.object.kind as any) ?? 'asset',
          id: body.object.id,
          classification: body.object.classification as any,
          license_ids: body.object.license_ids,
          provenance: body.object.provenance as any,
        },
        action: body.action as GovernanceVerb,
        context: {
          channel: body.context?.channel ?? 'api',
          destination: body.context?.destination,
          license_id: body.context?.license_id,
          purpose: body.context?.purpose,
          timestamp: new Date().toISOString(),
          risk_level: body.context?.risk_level as any,
        },
      };

      const decision = body.record
        ? gov().evaluateAndRecord(policyRequest)
        : gov().evaluate(policyRequest);

      return reply.send({ ok: true, decision });
    },
  );

  // GET /cortex/governance/audit — recent audit events
  fastify.get(
    '/cortex/governance/audit',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { limit?: string; subject_id?: string; object_id?: string };
      const limit = Math.min(Number(query.limit) || 50, 200);

      let events;
      if (query.subject_id) {
        events = gov().audit.getEventsBySubject(query.subject_id, limit);
      } else if (query.object_id) {
        events = gov().audit.getEventsByObject(query.object_id, limit);
      } else {
        events = gov().audit.getRecentEvents(limit);
      }

      return reply.send({ ok: true, count: events.length, events });
    },
  );

  // GET /cortex/governance/audit/verify — verify chain integrity
  fastify.get(
    '/cortex/governance/audit/verify',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { depth?: string };
      const depth = Math.min(Number(query.depth) || 100, 1000);
      const result = gov().audit.verifyChainIntegrity(depth);

      return reply.send({
        ok: true,
        chain_valid: result.valid,
        chain_head: gov().audit.getChainHead(),
        broken_at: result.broken_at ?? null,
        depth_checked: depth,
      });
    },
  );

  // ══════════════════════════════════════════════════════════════
  //  v2 — Policy Rules + Workflow Endpoints
  // ══════════════════════════════════════════════════════════════

  // GET /cortex/governance/rules — list policy rules
  fastify.get(
    '/cortex/governance/rules',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const rules = gov().rules.getRules();
      return reply.send({
        ok: true,
        count: rules.length,
        rules: rules.map((r) => ({
          rule_id: r.rule_id,
          priority: r.priority,
          description: r.description,
        })),
      });
    },
  );

  // POST /cortex/governance/rules/:id/toggle — enable/disable a policy rule
  fastify.post(
    '/cortex/governance/rules/:id/toggle',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = (request.body ?? {}) as { enabled: boolean };
      const rules = gov().rules.getRules();
      const rule = rules.find((r) => r.rule_id === id);

      if (!rule) {
        return reply.code(404).send({ ok: false, error: 'RULE_NOT_FOUND', reason: `Unknown rule: ${id}` });
      }

      if (body.enabled === false) {
        gov().rules.removeRule(id);
      }

      return reply.send({ ok: true, rule_id: id, enabled: body.enabled !== false });
    },
  );

  // GET /cortex/governance/workflows — list workflow definitions
  fastify.get(
    '/cortex/governance/workflows',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const defs = gov().workflows.getDefinitions();
      return reply.send({
        ok: true,
        count: defs.length,
        workflows: defs.map((d) => ({
          id: d.id,
          name: d.name,
          version: d.version,
          description: d.description,
          step_count: d.steps.length,
          gate_count: d.gates.length,
        })),
      });
    },
  );

  // GET /cortex/governance/workflows/:id — single workflow detail
  fastify.get(
    '/cortex/governance/workflows/:id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const def = gov().workflows.getDefinition(id);
      if (!def) {
        return reply.code(404).send({ ok: false, error: 'WORKFLOW_NOT_FOUND', reason: `Unknown workflow: ${id}` });
      }
      return reply.send({ ok: true, workflow: def });
    },
  );

  // POST /cortex/governance/workflows/:id/execute — start a workflow
  fastify.post(
    '/cortex/governance/workflows/:id/execute',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = (request.body ?? {}) as {
        subject?: { kind?: string; id?: string; roles?: string[]; capabilities?: string[] };
        context?: Record<string, unknown>;
      };

      if (!body.subject?.id) {
        return reply.code(400).send({ ok: false, error: 'MISSING_FIELDS', reason: 'Required: subject.id' });
      }

      const subject: PolicySubject = {
        kind: (body.subject.kind as 'user' | 'agent' | 'service') ?? 'user',
        id: body.subject.id,
        roles: body.subject.roles ?? [],
        capabilities: body.subject.capabilities ?? [],
      };

      try {
        const execution = gov().startWorkflow(id, subject, body.context ?? {});
        return reply.send({ ok: true, execution });
      } catch (err: any) {
        return reply.code(400).send({ ok: false, error: 'WORKFLOW_ERROR', reason: err.message });
      }
    },
  );

  // GET /cortex/governance/executions — list executions
  fastify.get(
    '/cortex/governance/executions',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { workflow_id?: string; status?: string; limit?: string };
      const executions = gov().listWorkflowExecutions({
        workflow_id: query.workflow_id,
        status: query.status as any,
        limit: Math.min(Number(query.limit) || 50, 200),
      });

      return reply.send({ ok: true, count: executions.length, executions });
    },
  );

  // GET /cortex/governance/executions/:id — single execution detail
  fastify.get(
    '/cortex/governance/executions/:id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const execution = gov().getWorkflowExecution(id);
      if (!execution) {
        return reply.code(404).send({ ok: false, error: 'EXECUTION_NOT_FOUND', reason: `Unknown execution: ${id}` });
      }
      return reply.send({ ok: true, execution });
    },
  );

  // ══════════════════════════════════════════════════════════════
  //  v2 — Trace + Invocation Queries (Audit Spine v2)
  // ══════════════════════════════════════════════════════════════

  // GET /cortex/governance/traces — list traces by principal
  fastify.get(
    '/cortex/governance/traces',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { principal_id?: string; limit?: string };
      if (!query.principal_id) {
        return reply.code(400).send({ ok: false, error: 'MISSING_FIELDS', reason: 'Required: principal_id' });
      }
      const limit = Math.min(Number(query.limit) || 50, 200);
      const traces = gov().getTracesByPrincipal(query.principal_id, limit);
      return reply.send({ ok: true, count: traces.length, traces });
    },
  );

  // GET /cortex/governance/traces/:id — single trace detail with decisions
  fastify.get(
    '/cortex/governance/traces/:id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const detail = gov().getTraceDetail(id);
      if (!detail) {
        return reply.code(404).send({ ok: false, error: 'TRACE_NOT_FOUND', reason: `Unknown trace: ${id}` });
      }
      return reply.send({ ok: true, ...detail });
    },
  );

  // GET /cortex/governance/traces/:id/invocations — tool invocations for a trace
  fastify.get(
    '/cortex/governance/traces/:id/invocations',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const invocations = gov().getInvocationsByTrace(id);
      return reply.send({ ok: true, count: invocations.length, invocations });
    },
  );

  // POST /cortex/governance/executions/:id/resume — resume an awaiting_gate execution
  fastify.post(
    '/cortex/governance/executions/:id/resume',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = (request.body ?? {}) as {
        gate_id?: string;
        approved?: boolean;
        evidence_refs?: string[];
      };

      if (!body.gate_id) {
        return reply.code(400).send({ ok: false, error: 'MISSING_FIELDS', reason: 'Required: gate_id' });
      }

      try {
        const execution = gov().resumeWorkflow(id, {
          gate_id: body.gate_id,
          approved: body.approved !== false,
          evidence_refs: body.evidence_refs,
        });
        return reply.send({ ok: true, execution });
      } catch (err: any) {
        return reply.code(400).send({ ok: false, error: 'RESUME_ERROR', reason: err.message });
      }
    },
  );
};

export default cortexGovernanceRoutes;
