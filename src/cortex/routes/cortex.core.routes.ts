import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';

const cortexCoreRoutes: FastifyPluginAsync = async (fastify) => {
  const graph = () => fastify.cortexIdentityGraph;
  const memory = () => fastify.cortexMemoryEngine;
  const authenticity = () => fastify.cortexAuthenticityEngine;
  const market = () => fastify.cortexMarketIntelligence;
  const perception = () => fastify.cortexPerceptionOrchestrator;
  const comm = () => fastify.cortexCommunicationLayer;
  const intake = () => fastify.cortexIntakeOrchestrator;

  // ═══════════════════ Memory Stats ═══════════════════

  fastify.get(
    '/cortex/memory/stats',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const short = memory().recall('__all__', { limit: 0 });
      const patterns = memory().findPatterns({});
      return reply.send({
        ok: true,
        stats: {
          short_term_count: short.length,
          pattern_count: patterns.length,
        },
      });
    },
  );

  // ═══════════════════ Knowledge Investigate ═══════════════════

  fastify.get(
    '/cortex/knowledge/investigate/:entityId',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { entityId } = request.params as { entityId: string };
      const knowledge = () => fastify.cortexKnowledgeEngine;
      const bundle = knowledge().investigate(entityId);
      return reply.send({ ok: true, ...bundle });
    },
  );

  // ═══════════════════ Identity Graph ═══════════════════

  fastify.get(
    '/cortex/core/identity/relations',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { entity_id: string; direction?: string; relation?: string };
      if (!q.entity_id) return reply.status(400).send({ ok: false, error: 'MISSING_ENTITY_ID' });
      const edges = graph().getRelations(q.entity_id, {
        direction: (q.direction as 'outgoing' | 'incoming' | 'both') ?? 'both',
        relation: q.relation as any,
      });
      return reply.send({ ok: true, count: edges.length, edges });
    },
  );

  fastify.get(
    '/cortex/core/identity/neighbors',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { entity_id: string; depth?: string };
      if (!q.entity_id) return reply.status(400).send({ ok: false, error: 'MISSING_ENTITY_ID' });
      const nodes = graph().getNeighbors(q.entity_id, q.depth ? Number(q.depth) : 2);
      return reply.send({ ok: true, count: nodes.length, nodes });
    },
  );

  fastify.get(
    '/cortex/core/identity/path',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { from_id: string; to_id: string; max_depth?: string };
      if (!q.from_id || !q.to_id) return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS' });
      const path = graph().getPath(q.from_id, q.to_id, q.max_depth ? Number(q.max_depth) : 6);
      return reply.send({ ok: true, found: path !== null, path });
    },
  );

  fastify.get(
    '/cortex/core/identity/subgraph',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { entity_id: string; depth?: string };
      if (!q.entity_id) return reply.status(400).send({ ok: false, error: 'MISSING_ENTITY_ID' });
      const subgraph = graph().getSubgraph(q.entity_id, q.depth ? Number(q.depth) : 2);
      return reply.send({ ok: true, ...subgraph });
    },
  );

  fastify.get(
    '/cortex/core/identity/degree',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { entity_id: string };
      if (!q.entity_id) return reply.status(400).send({ ok: false, error: 'MISSING_ENTITY_ID' });
      const degree = graph().getEntityDegree(q.entity_id);
      return reply.send({ ok: true, ...degree });
    },
  );

  fastify.post(
    '/cortex/core/identity/relations',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as {
        subject_id: string; subject_type: string; relation: string;
        object_id: string; object_type: string; metadata?: Record<string, unknown>;
      };
      if (!b.subject_id || !b.relation || !b.object_id) {
        return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS' });
      }
      const edge = graph().addRelation(
        b.subject_id, b.subject_type as any, b.relation as any,
        b.object_id, b.object_type as any, b.metadata,
      );
      return reply.status(201).send({ ok: true, edge });
    },
  );

  fastify.post(
    '/cortex/core/identity/hydrate',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (_request, reply) => {
      const result = graph().hydrateAll();
      return reply.send({ ok: true, ...result });
    },
  );

  // ═══════════════════ Memory ═══════════════════

  fastify.post(
    '/cortex/core/memory/remember',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as { context_key: string; type: string; payload: unknown; ttl_seconds?: number };
      if (!b.context_key || !b.type) return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS' });
      const mem = memory().remember(b.context_key, b.type, b.payload, b.ttl_seconds);
      return reply.status(201).send({ ok: true, memory: mem });
    },
  );

  fastify.get(
    '/cortex/core/memory/recall',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { context_key: string; type?: string; limit?: string };
      if (!q.context_key) return reply.status(400).send({ ok: false, error: 'MISSING_CONTEXT_KEY' });
      const memories = memory().recall(q.context_key, { type: q.type, limit: q.limit ? Number(q.limit) : undefined });
      return reply.send({ ok: true, count: memories.length, memories });
    },
  );

  fastify.post(
    '/cortex/core/memory/memorize',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as {
        category: string; summary: string; detail: unknown;
        entity_id?: string; entity_type?: string; importance?: number;
      };
      if (!b.category || !b.summary) return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS' });
      const mem = memory().memorize(b.category, b.summary, b.detail, {
        entity_id: b.entity_id, entity_type: b.entity_type, importance: b.importance,
      });
      return reply.status(201).send({ ok: true, memory: mem });
    },
  );

  fastify.get(
    '/cortex/core/memory/context',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { context_key: string };
      if (!q.context_key) return reply.status(400).send({ ok: false, error: 'MISSING_CONTEXT_KEY' });
      const ctx = memory().getContext(q.context_key);
      return reply.send({ ok: true, ...ctx });
    },
  );

  fastify.get(
    '/cortex/core/memory/patterns',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { type?: string; min_confidence?: string };
      const patterns = memory().findPatterns({
        type: q.type,
        min_confidence: q.min_confidence ? Number(q.min_confidence) : undefined,
      });
      return reply.send({ ok: true, count: patterns.length, patterns });
    },
  );

  fastify.post(
    '/cortex/core/memory/observe',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as { type: string; description: string; evidence: unknown };
      if (!b.type || !b.description) return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS' });
      const pattern = memory().recordObservation(b.type, b.description, b.evidence);
      return reply.send({ ok: true, pattern });
    },
  );

  // ═══════════════════ Authenticity ═══════════════════

  fastify.post(
    '/cortex/core/authenticity/compute',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as { master_id: string };
      if (!b.master_id) return reply.status(400).send({ ok: false, error: 'MISSING_MASTER_ID' });
      const score = authenticity().computeAIx(b.master_id);
      return reply.send({ ok: true, score });
    },
  );

  fastify.post(
    '/cortex/core/authenticity/batch',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as { master_ids: string[] };
      if (!b.master_ids?.length) return reply.status(400).send({ ok: false, error: 'MISSING_MASTER_IDS' });
      const scores = authenticity().batchCompute(b.master_ids);
      return reply.send({ ok: true, count: scores.length, scores });
    },
  );

  fastify.get(
    '/cortex/core/authenticity/score',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { master_id: string };
      if (!q.master_id) return reply.status(400).send({ ok: false, error: 'MISSING_MASTER_ID' });
      const score = authenticity().getScore(q.master_id);
      return reply.send({ ok: true, score });
    },
  );

  fastify.get(
    '/cortex/core/authenticity/history',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { master_id: string; limit?: string };
      if (!q.master_id) return reply.status(400).send({ ok: false, error: 'MISSING_MASTER_ID' });
      const history = authenticity().getScoreHistory(q.master_id, q.limit ? Number(q.limit) : 20);
      return reply.send({ ok: true, count: history.length, history });
    },
  );

  fastify.get(
    '/cortex/core/authenticity/compare',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { master_id_a: string; master_id_b: string };
      if (!q.master_id_a || !q.master_id_b) return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS' });
      const comparison = authenticity().compareScores(q.master_id_a, q.master_id_b);
      return reply.send({ ok: true, ...comparison });
    },
  );

  // ═══════════════════ Market Intelligence ═══════════════════

  fastify.post(
    '/cortex/core/market/momentum',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as { person_id: string };
      if (!b.person_id) return reply.status(400).send({ ok: false, error: 'MISSING_PERSON_ID' });
      const score = market().computeArtistMomentum(b.person_id);
      return reply.send({ ok: true, score });
    },
  );

  fastify.post(
    '/cortex/core/market/liquidity',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as { master_id: string };
      if (!b.master_id) return reply.status(400).send({ ok: false, error: 'MISSING_MASTER_ID' });
      const score = market().computeArtworkLiquidity(b.master_id);
      return reply.send({ ok: true, score });
    },
  );

  fastify.post(
    '/cortex/core/market/confidence',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (_request, reply) => {
      const score = market().computeMarketConfidence();
      return reply.send({ ok: true, score });
    },
  );

  fastify.post(
    '/cortex/core/market/demand',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as { master_id: string };
      if (!b.master_id) return reply.status(400).send({ ok: false, error: 'MISSING_MASTER_ID' });
      const score = market().computeDemandIndex(b.master_id);
      return reply.send({ ok: true, score });
    },
  );

  fastify.get(
    '/cortex/core/market/score',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { entity_id: string; score_type: string };
      if (!q.entity_id || !q.score_type) return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS' });
      const score = market().getScore(q.entity_id, q.score_type);
      return reply.send({ ok: true, score });
    },
  );

  fastify.get(
    '/cortex/core/market/trends',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { entity_id: string; score_type: string; days?: string };
      if (!q.entity_id || !q.score_type) return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS' });
      const trends = market().getTrends(q.entity_id, q.score_type, q.days ? Number(q.days) : 30);
      return reply.send({ ok: true, ...trends });
    },
  );

  fastify.get(
    '/cortex/core/market/top-artists',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { limit?: string };
      const scores = market().getTopArtists(q.limit ? Number(q.limit) : 10);
      return reply.send({ ok: true, count: scores.length, scores });
    },
  );

  fastify.get(
    '/cortex/core/market/most-liquid',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { limit?: string };
      const scores = market().getMostLiquid(q.limit ? Number(q.limit) : 10);
      return reply.send({ ok: true, count: scores.length, scores });
    },
  );

  // ═══════════════════ Perception ═══════════════════

  fastify.post(
    '/cortex/core/perception/perceive',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as { master_id: string; image_path: string };
      if (!b.master_id || !b.image_path) return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS' });
      const result = await perception().perceive(b.master_id, b.image_path);
      return reply.send({ ok: true, result });
    },
  );

  fastify.get(
    '/cortex/core/perception/features',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { master_id: string };
      if (!q.master_id) return reply.status(400).send({ ok: false, error: 'MISSING_MASTER_ID' });
      const features = perception().getFeatures(q.master_id);
      return reply.send({ ok: true, features });
    },
  );

  fastify.get(
    '/cortex/core/perception/similar',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { master_id: string; limit?: string };
      if (!q.master_id) return reply.status(400).send({ ok: false, error: 'MISSING_MASTER_ID' });
      const similar = perception().findSimilar(q.master_id, q.limit ? Number(q.limit) : 10);
      return reply.send({ ok: true, count: similar.length, similar });
    },
  );

  // ═══════════════════ Intake ═══════════════════

  fastify.post(
    '/cortex/core/intake/run',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as {
        master_id: string; creator_person_id: string; creator_name?: string; image_path: string;
      };
      if (!b.master_id || !b.creator_person_id || !b.image_path) {
        return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS' });
      }
      const run = await intake().runIntake({
        master_id: b.master_id,
        creator_person_id: b.creator_person_id,
        creator_name: b.creator_name ?? 'Unknown',
        image_path: b.image_path,
      });
      return reply.send({ ok: true, intake: run });
    },
  );

  fastify.get(
    '/cortex/core/intake/status',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { intake_id?: string; master_id?: string };
      if (q.intake_id) {
        const run = intake().getIntake(q.intake_id);
        return reply.send({ ok: true, intake: run });
      }
      if (q.master_id) {
        const run = intake().getIntakeByMaster(q.master_id);
        return reply.send({ ok: true, intake: run });
      }
      return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS' });
    },
  );

  fastify.get(
    '/cortex/core/intake/pending',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const runs = intake().listPending();
      return reply.send({ ok: true, count: runs.length, runs });
    },
  );

  fastify.get(
    '/cortex/core/intake/needs-review',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const runs = intake().listNeedsReview();
      return reply.send({ ok: true, count: runs.length, runs });
    },
  );

  fastify.post(
    '/cortex/core/intake/approve',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as { intake_id: string; approved_by: string };
      if (!b.intake_id || !b.approved_by) return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS' });
      const run = intake().approveReview(b.intake_id, b.approved_by);
      return reply.send({ ok: true, intake: run });
    },
  );

  fastify.post(
    '/cortex/core/intake/reject',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as { intake_id: string; rejected_by: string; reason: string };
      if (!b.intake_id || !b.rejected_by) return reply.status(400).send({ ok: false, error: 'MISSING_PARAMS' });
      const run = intake().rejectReview(b.intake_id, b.rejected_by, b.reason ?? '');
      return reply.send({ ok: true, intake: run });
    },
  );

  // ═══════════════════ Communication ═══════════════════

  fastify.get(
    '/cortex/core/communication/persona',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const persona = comm().getPersona();
      return reply.send({ ok: true, persona });
    },
  );

  fastify.put(
    '/cortex/core/communication/persona',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const b = request.body as { persona: string };
      if (!b.persona) return reply.status(400).send({ ok: false, error: 'MISSING_PERSONA' });
      comm().setPersona(b.persona as any);
      return reply.send({ ok: true, persona: comm().getPersona() });
    },
  );

  fastify.post(
    '/cortex/core/communication/compose',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const b = request.body as { intent: string; context?: Record<string, unknown>; persona?: string; format?: string };
      if (!b.intent) return reply.status(400).send({ ok: false, error: 'MISSING_INTENT' });
      const response = comm().composeResponse({
        intent: b.intent,
        context: b.context ?? {},
        persona: b.persona as any,
        format: b.format as any,
      });
      return reply.send({ ok: true, ...response });
    },
  );
};

export default cortexCoreRoutes;
