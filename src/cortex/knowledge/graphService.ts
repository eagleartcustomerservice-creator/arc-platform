// graphService.ts — Integration layer between KnowledgeGraph and the
// Cortex agent/workflow subsystem. Provides high-level operations for
// recording relationships, querying context, and bridging the in-memory
// graph with the persistent KnowledgeEngine.

import { KnowledgeGraph } from './knowledgeGraph.js';
import type { KnowledgeEngine } from './knowledgeEngine.js';
import type { KGNodeType, KGEdgeRelation, KGNode, KGSubgraph } from './graphTypes.js';

export interface GraphServiceOpts {
  knowledgeEngine?: KnowledgeEngine | null;
}

export class GraphService {
  readonly graph: KnowledgeGraph;
  private readonly engine: KnowledgeEngine | null;

  constructor(opts?: GraphServiceOpts) {
    this.graph = new KnowledgeGraph();
    this.engine = opts?.knowledgeEngine ?? null;
  }

  /* ── High-level mutations ───────────────────────────── */

  /** Register an entity in the graph. Idempotent. */
  registerEntity(id: string, type: KGNodeType, label: string, metadata: Record<string, unknown> = {}): KGNode {
    return this.graph.addNode(id, type, label, metadata);
  }

  /** Link two entities with a typed relation. Both must be registered first. */
  link(
    sourceId: string,
    targetId: string,
    relation: KGEdgeRelation,
    weight = 1.0,
    metadata: Record<string, unknown> = {},
  ): boolean {
    const edge = this.graph.addEdge(sourceId, targetId, relation, weight, metadata);
    return edge !== null;
  }

  /** Remove an entity and all its edges. */
  unregister(id: string): boolean {
    return this.graph.removeNode(id);
  }

  /* ── Queries ────────────────────────────────────────── */

  /** Get the local neighborhood of an entity. */
  context(entityId: string, depth = 2): KGSubgraph {
    return this.graph.getSubgraph(entityId, depth);
  }

  /** Find entities related to a node by a specific relation. */
  related(entityId: string, relation: KGEdgeRelation): KGNode[] {
    return this.graph.getNeighbors(entityId, { relation });
  }

  /** Find all entities of a given type. */
  entitiesOfType(type: KGNodeType): KGNode[] {
    return this.graph.findByType(type);
  }

  /* ── Bridge to KnowledgeEngine ──────────────────────── */

  /**
   * Enrich the in-memory graph with facts from the persistent KnowledgeEngine.
   * Pulls graph edges for an entity and mirrors them as in-memory nodes/edges.
   */
  enrichFromEngine(entityId: string): number {
    if (!this.engine) return 0;
    const lookup = this.engine.lookup(entityId);
    if (!lookup) return 0;

    // Ensure root node exists
    this.graph.addNode(entityId, mapEntityType(lookup.entity_type), entityId, {});

    let added = 0;
    for (const rel of lookup.relations) {
      const isSource = rel.subject_id === entityId;
      const otherId = isSource ? rel.object_id : rel.subject_id;
      const otherType = isSource ? rel.object_type : rel.subject_type;
      const mappedRelation = mapRelation(rel.relation);
      if (!mappedRelation) continue;

      this.graph.addNode(otherId, mapEntityType(otherType), otherId, {});
      const edge = isSource
        ? this.graph.addEdge(entityId, otherId, mappedRelation)
        : this.graph.addEdge(otherId, entityId, mappedRelation);
      if (edge) added++;
    }
    return added;
  }

  /* ── Stats ──────────────────────────────────────────── */

  stats(): { nodes: number; edges: number } {
    return { nodes: this.graph.nodeCount, edges: this.graph.edgeCount };
  }
}

/* ── Mapping helpers ──────────────────────────────────── */

/** Map IdentityGraph EntityType → KGNodeType */
function mapEntityType(t: string): KGNodeType {
  switch (t) {
    case 'person': case 'institution': return 'user';
    case 'master_asset': case 'token': case 'passport': return 'asset';
    case 'collection': case 'exhibition': return 'dataset';
    case 'contract': return 'workflow';
    default: return 'asset';
  }
}

/** Map IdentityGraph RelationType → KGEdgeRelation (or null if unmappable) */
function mapRelation(r: string): KGEdgeRelation | null {
  switch (r) {
    case 'CREATED': return 'created_by';
    case 'OWNS': case 'COLLECTED': return 'belongs_to';
    case 'CERTIFIED_BY': case 'APPRAISED_BY': return 'verified_by';
    case 'DERIVATIVE_OF': return 'derived_from';
    case 'LICENSED_TO': case 'SOLD_TO': return 'belongs_to';
    case 'CURATED_BY': case 'PRINTED_BY': return 'created_by';
    case 'COLLABORATED_WITH': return 'similar_to';
    case 'EXHIBITED_AT': return 'belongs_to';
    default: return null;
  }
}
