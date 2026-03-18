/**
 * Module Registrar — registers capabilities from all Cortex subsystems.
 *
 * Each module exposes its public API as capabilities.
 * The kernel becomes the sole interaction surface between modules.
 */

import type { CortexMemoryEngine } from '../core/MemoryEngine.js';
import type { KnowledgeEngine } from '../knowledge/knowledgeEngine.js';
import type { WorkflowEngine } from '../workflows/workflowEngine.js';
import type { GoalManager } from '../goals/GoalManager.js';
import type { SimulationEngine } from '../simulation/index.js';
import type { CommunicationLayer } from '../core/CommunicationLayer.js';
import type { IdentityGraph } from '../core/IdentityGraph.js';
import type { AuthenticityEngine } from '../core/AuthenticityEngine.js';
import type { MarketIntelligence } from '../core/MarketIntelligence.js';
import type { PerceptionOrchestrator } from '../core/PerceptionOrchestrator.js';
import type { IntakeOrchestrator } from '../core/IntakeOrchestrator.js';
import type { MemoryService } from '../memory/memoryService.js';
import type { GoalEvaluator } from '../goals/GoalEvaluator.js';
import type { CapabilityRegistry } from './CapabilityRegistry.js';

export interface ModuleRegistrarDeps {
  memoryEngine?: CortexMemoryEngine;
  memoryService?: MemoryService;
  knowledgeEngine?: KnowledgeEngine;
  workflowEngine?: WorkflowEngine;
  goalManager?: GoalManager;
  goalEvaluator?: GoalEvaluator;
  simulationEngine?: SimulationEngine;
  communicationLayer?: CommunicationLayer;
  identityGraph?: IdentityGraph;
  authenticityEngine?: AuthenticityEngine;
  marketIntelligence?: MarketIntelligence;
  perceptionOrchestrator?: PerceptionOrchestrator;
  intakeOrchestrator?: IntakeOrchestrator;
}

/**
 * Register all available module capabilities on the kernel's CapabilityRegistry.
 */
export function registerModuleCapabilities(
  registry: CapabilityRegistry,
  deps: ModuleRegistrarDeps,
): void {
  // ── Memory Module ──
  if (deps.memoryEngine) {
    const me = deps.memoryEngine;
    registry.registerModule('memory', [
      {
        name: 'memory.store',
        description: 'Store a short-term memory with optional TTL',
        risk_tier: 0,
        governance_verb: 'system.memory.write',
        handler: (input) => {
          const mem = me.remember(
            input.context_key as string,
            input.type as string ?? 'general',
            input.payload,
            input.ttl_seconds as number | undefined,
          );
          return { memory_id: mem.memory_id, context_key: mem.context_key };
        },
      },
      {
        name: 'memory.recall',
        description: 'Recall short-term memories by context key',
        risk_tier: 0,
        governance_verb: 'system.memory.read',
        handler: (input) => {
          const memories = me.recall(
            input.context_key as string,
            { type: input.type as string | undefined, limit: input.limit as number | undefined },
          );
          return { memories, count: memories.length };
        },
      },
      {
        name: 'memory.memorize',
        description: 'Store a long-term memory with importance scoring',
        risk_tier: 0,
        governance_verb: 'system.memory.write',
        handler: (input) => {
          const mem = me.memorize(
            input.category as string,
            input.summary as string,
            input.detail,
            {
              entity_id: input.entity_id as string | undefined,
              entity_type: input.entity_type as string | undefined,
              importance: input.importance as number | undefined,
            },
          );
          return { memory_id: mem.memory_id, category: mem.category };
        },
      },
      {
        name: 'memory.recall_long',
        description: 'Recall long-term memories by category',
        risk_tier: 0,
        governance_verb: 'system.memory.read',
        handler: (input) => {
          const memories = me.recallLong(
            input.category as string,
            {
              entity_id: input.entity_id as string | undefined,
              limit: input.limit as number | undefined,
              min_importance: input.min_importance as number | undefined,
            },
          );
          return { memories, count: memories.length };
        },
      },
      {
        name: 'memory.patterns',
        description: 'Find behavioral patterns from observations',
        risk_tier: 0,
        governance_verb: 'system.memory.read',
        handler: (input) => {
          const patterns = me.findPatterns({
            type: input.type as string | undefined,
            min_confidence: input.min_confidence as number | undefined,
            active_only: input.active_only as boolean | undefined,
          });
          return { patterns, count: patterns.length };
        },
      },
      {
        name: 'memory.context',
        description: 'Get full memory context for a key',
        risk_tier: 0,
        governance_verb: 'system.memory.read',
        handler: (input) => {
          const ctx = me.getContext(
            input.context_key as string,
            {
              categories: input.categories as string[] | undefined,
              pattern_types: input.pattern_types as string[] | undefined,
            },
          );
          return ctx as unknown as Record<string, unknown>;
        },
      },
    ]);
  }

  // ── Knowledge Module ──
  if (deps.knowledgeEngine) {
    const ke = deps.knowledgeEngine;
    registry.registerModule('knowledge', [
      {
        name: 'knowledge.query',
        description: 'Retrieve knowledge across graph, memory, and events',
        risk_tier: 0,
        handler: (input) => {
          const result = ke.retrieve(input as any);
          return result as unknown as Record<string, unknown>;
        },
      },
      {
        name: 'knowledge.lookup',
        description: 'Look up a single entity in the knowledge base',
        risk_tier: 0,
        handler: (input) => {
          const result = ke.lookup(input.entity_id as string);
          return (result ?? { found: false }) as unknown as Record<string, unknown>;
        },
      },
      {
        name: 'knowledge.path',
        description: 'Find relationship path between two entities',
        risk_tier: 0,
        handler: (input) => {
          const paths = ke.findPath(
            input.from_id as string,
            input.to_id as string,
            input.max_depth as number | undefined,
          );
          return { paths, found: paths !== null };
        },
      },
      {
        name: 'knowledge.stats',
        description: 'Get knowledge engine statistics',
        risk_tier: 0,
        handler: () => ke.getStats() as unknown as Record<string, unknown>,
      },
    ]);
  }

  // ── Workflow Module ──
  if (deps.workflowEngine) {
    const wf = deps.workflowEngine;
    registry.registerModule('workflow', [
      {
        name: 'workflow.execute',
        description: 'Execute a registered workflow pipeline',
        risk_tier: 1,
        handler: async (input) => {
          const result = await wf.run(
            input.workflow_name as string,
            input.params as Record<string, unknown> | undefined,
          );
          return result as unknown as Record<string, unknown>;
        },
      },
    ]);
  }

  // ── Goals Module ──
  if (deps.goalManager) {
    const gm = deps.goalManager;
    registry.registerModule('goals', [
      {
        name: 'goals.create',
        description: 'Create a new persistent goal',
        risk_tier: 1,
        handler: (input) => {
          const goal = gm.create(input as any);
          return { goal_id: goal.goal_id, status: goal.status };
        },
      },
      {
        name: 'goals.list',
        description: 'List goals by status',
        risk_tier: 0,
        handler: (input) => {
          const statuses = input.statuses as string[] | undefined;
          const goals = statuses?.length
            ? gm.getByStatus(...statuses as any[])
            : gm.getActive();
          return { goals: goals.map((g) => ({ goal_id: g.goal_id, title: g.title, status: g.status })), count: goals.length };
        },
      },
      {
        name: 'goals.summary',
        description: 'Get goal management summary',
        risk_tier: 0,
        handler: () => gm.getSummary() as unknown as Record<string, unknown>,
      },
      {
        name: 'goals.executable',
        description: 'Get goals ready for execution',
        risk_tier: 0,
        handler: (input) => {
          const goals = gm.getExecutable(input.limit as number | undefined);
          return { goals: goals.map((g) => ({ goal_id: g.goal_id, title: g.title, priority: g.priority })), count: goals.length };
        },
      },
      {
        name: 'goals.overdue',
        description: 'Get overdue goals',
        risk_tier: 0,
        handler: () => {
          const goals = gm.getOverdue();
          return { goals: goals.map((g) => ({ goal_id: g.goal_id, title: g.title, deadline_at: g.deadline_at })), count: goals.length };
        },
      },
    ]);
  }

  // ── Goal Evaluation Module ──
  if (deps.goalEvaluator) {
    const ge = deps.goalEvaluator;
    registry.registerModule('goals', [
      {
        name: 'goals.evaluate',
        description: 'Run a goal evaluation cycle — detect stalled, at-risk, and ready goals',
        risk_tier: 1,
        handler: () => {
          const result = ge.tick();
          return result as unknown as Record<string, unknown>;
        },
      },
      {
        name: 'goals.context',
        description: 'Get goal context snapshot for reasoning enrichment',
        risk_tier: 0,
        handler: () => ge.getGoalContext() as unknown as Record<string, unknown>,
      },
    ]);
  }

  // ── Simulation Module ──
  if (deps.simulationEngine) {
    const sim = deps.simulationEngine;
    registry.registerModule('simulation', [
      {
        name: 'simulation.run',
        description: 'Simulate an event through the Cortex pipeline (dry-run)',
        risk_tier: 0,
        handler: (input) => {
          const result = sim.simulate(input as any);
          return result as unknown as Record<string, unknown>;
        },
      },
      {
        name: 'simulation.batch',
        description: 'Simulate a batch of events',
        risk_tier: 0,
        handler: (input) => {
          const result = sim.simulateBatch(input.events as any[]);
          return result as unknown as Record<string, unknown>;
        },
      },
      {
        name: 'simulation.coverage',
        description: 'Profile event type coverage across the intent classifier',
        risk_tier: 0,
        handler: (input) => {
          const result = sim.profileCoverage(input.event_types as string[]);
          return result as unknown as Record<string, unknown>;
        },
      },
    ]);
  }

  // ── Communication Module ──
  if (deps.communicationLayer) {
    const cl = deps.communicationLayer;
    registry.registerModule('communication', [
      {
        name: 'communication.compose',
        description: 'Compose a response using persona system',
        risk_tier: 0,
        governance_verb: 'system.communication.compose',
        handler: (input) => {
          const response = cl.composeResponse(input as any);
          return response as unknown as Record<string, unknown>;
        },
      },
    ]);
  }

  // ── Identity Module ──
  if (deps.identityGraph) {
    const ig = deps.identityGraph;
    registry.registerModule('identity', [
      {
        name: 'identity.query',
        description: 'Query identity graph relationships',
        risk_tier: 0,
        governance_verb: 'identity.graph.read',
        handler: (input) => {
          const relations = ig.getRelations(
            input.entity_id as string,
            {
              direction: input.direction as 'outgoing' | 'incoming' | 'both' | undefined,
              relation: input.relation as any,
            },
          );
          return { relations, count: relations.length };
        },
      },
      {
        name: 'identity.neighbors',
        description: 'Get graph neighbors for an entity',
        risk_tier: 0,
        governance_verb: 'identity.graph.read',
        handler: (input) => {
          const neighbors = ig.getNeighbors(
            input.entity_id as string,
            input.max_depth as number | undefined,
          );
          return { neighbors, count: neighbors.length };
        },
      },
      {
        name: 'identity.relate',
        description: 'Add a relationship to the identity graph',
        risk_tier: 1,
        governance_verb: 'identity.graph.write',
        handler: (input) => {
          const edge = ig.addRelation(
            input.subject_id as string,
            input.subject_type as any,
            input.relation as any,
            input.object_id as string,
            input.object_type as any,
            input.metadata as Record<string, unknown> | undefined,
          );
          return { edge_id: edge.edge_id };
        },
      },
      {
        name: 'identity.subgraph',
        description: 'Get identity subgraph around an entity',
        risk_tier: 0,
        governance_verb: 'identity.graph.read',
        handler: (input) => {
          const subgraph = ig.getSubgraph(
            input.entity_id as string,
            (input.depth as number) ?? 2,
          );
          return subgraph as unknown as Record<string, unknown>;
        },
      },
    ]);
  }

  // ── Authenticity Module ──
  if (deps.authenticityEngine) {
    const ae = deps.authenticityEngine;
    registry.registerModule('authenticity', [
      {
        name: 'authenticity.compute',
        description: 'Compute AIx authenticity score for a master asset',
        risk_tier: 1,
        governance_verb: 'analytics.authenticity.compute',
        handler: (input) => {
          const score = ae.computeAIx(input.master_id as string);
          return score as unknown as Record<string, unknown>;
        },
      },
      {
        name: 'authenticity.read',
        description: 'Read authenticity score for a master asset',
        risk_tier: 0,
        governance_verb: 'analytics.authenticity.read',
        handler: (input) => {
          const score = ae.getScore(input.master_id as string);
          return (score ?? { found: false }) as unknown as Record<string, unknown>;
        },
      },
      {
        name: 'authenticity.history',
        description: 'Get authenticity score history for a master asset',
        risk_tier: 0,
        governance_verb: 'analytics.authenticity.read',
        handler: (input) => {
          const history = ae.getScoreHistory(
            input.master_id as string,
            input.limit as number | undefined,
          );
          return { history, count: history.length };
        },
      },
      {
        name: 'authenticity.compare',
        description: 'Compare authenticity scores between two assets',
        risk_tier: 0,
        governance_verb: 'analytics.authenticity.read',
        handler: (input) => {
          const comparison = ae.compareScores(
            input.master_id_a as string,
            input.master_id_b as string,
          );
          return comparison as unknown as Record<string, unknown>;
        },
      },
    ]);
  }

  // ── Market Intelligence Module ──
  if (deps.marketIntelligence) {
    const mi = deps.marketIntelligence;
    registry.registerModule('market', [
      {
        name: 'market.compute',
        description: 'Compute market intelligence score',
        risk_tier: 1,
        governance_verb: 'analytics.market.compute',
        handler: (input) => {
          const scoreType = input.score_type as string;
          let score;
          switch (scoreType) {
            case 'artist_momentum':
              score = mi.computeArtistMomentum(input.entity_id as string);
              break;
            case 'artwork_liquidity':
              score = mi.computeArtworkLiquidity(input.entity_id as string);
              break;
            case 'demand_index':
              score = mi.computeDemandIndex(input.entity_id as string);
              break;
            case 'market_confidence':
              score = mi.computeMarketConfidence();
              break;
            default:
              throw new Error(`Unknown score type: ${scoreType}`);
          }
          return score as unknown as Record<string, unknown>;
        },
      },
      {
        name: 'market.read',
        description: 'Read market intelligence score',
        risk_tier: 0,
        governance_verb: 'analytics.market.read',
        handler: (input) => {
          const score = mi.getScore(
            input.entity_id as string,
            input.score_type as string,
          );
          return (score ?? { found: false }) as unknown as Record<string, unknown>;
        },
      },
      {
        name: 'market.trends',
        description: 'Get market score trends over time',
        risk_tier: 0,
        governance_verb: 'analytics.market.read',
        handler: (input) => {
          const trends = mi.getTrends(
            input.entity_id as string,
            input.score_type as string,
            input.days as number | undefined,
          );
          return trends as unknown as Record<string, unknown>;
        },
      },
    ]);
  }

  // ── Perception Module ──
  if (deps.perceptionOrchestrator) {
    const po = deps.perceptionOrchestrator;
    registry.registerModule('perception', [
      {
        name: 'perception.analyze',
        description: 'Run perception pipeline on artwork image',
        risk_tier: 1,
        governance_verb: 'analytics.perception.compute',
        handler: async (input) => {
          const result = await po.perceive(
            input.master_id as string,
            input.image_path as string,
          );
          return result as unknown as Record<string, unknown>;
        },
      },
      {
        name: 'perception.features',
        description: 'Get extracted perception features for an asset',
        risk_tier: 0,
        governance_verb: 'analytics.perception.read',
        handler: (input) => {
          const result = po.getFeatures(input.master_id as string);
          return (result ?? { found: false }) as unknown as Record<string, unknown>;
        },
      },
      {
        name: 'perception.similar',
        description: 'Find visually similar artworks',
        risk_tier: 0,
        governance_verb: 'analytics.perception.read',
        handler: (input) => {
          const similar = po.findSimilar(
            input.master_id as string,
            input.limit as number | undefined,
          );
          return { similar, count: similar.length };
        },
      },
    ]);
  }

  // ── Intake Module ──
  if (deps.intakeOrchestrator) {
    const io = deps.intakeOrchestrator;
    registry.registerModule('intake', [
      {
        name: 'intake.run',
        description: 'Run autonomous artwork intake pipeline',
        risk_tier: 1,
        governance_verb: 'asset.intake.run',
        handler: async (input) => {
          const result = await io.runIntake(input as any);
          return result as unknown as Record<string, unknown>;
        },
      },
      {
        name: 'intake.review',
        description: 'Approve or reject an intake requiring human review',
        risk_tier: 1,
        governance_verb: 'asset.intake.review',
        handler: (input) => {
          const action = input.action as string;
          let result;
          if (action === 'approve') {
            result = io.approveReview(input.intake_id as string, input.approved_by as string);
          } else {
            result = io.rejectReview(input.intake_id as string, input.rejected_by as string, input.reason as string);
          }
          return result as unknown as Record<string, unknown>;
        },
      },
      {
        name: 'intake.pending',
        description: 'List pending intake runs',
        risk_tier: 0,
        handler: () => {
          const pending = io.listPending();
          return { intakes: pending, count: pending.length };
        },
      },
      {
        name: 'intake.needs_review',
        description: 'List intake runs awaiting human review',
        risk_tier: 0,
        handler: () => {
          const review = io.listNeedsReview();
          return { intakes: review, count: review.length };
        },
      },
    ]);
  }
}
