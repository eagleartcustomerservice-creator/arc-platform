// knowledgeEngine.ts
// Unified knowledge retrieval layer that aggregates context from:
//  - IdentityGraph (entity relationships, graph traversal)
//  - CortexMemoryEngine (short-term, long-term, behavioral patterns)
//  - MemoryService (in-memory event/asset/workflow records)
// Provides a single entry point for the ReasoningEngine and agents to
// ask "what do we know about X?" across all knowledge stores.

import type { Database } from 'better-sqlite3';
import type { IdentityGraph, GraphEdge, Subgraph, EntityType } from '../core/IdentityGraph.js';
import type { CortexMemoryEngine, MemoryContext } from '../core/MemoryEngine.js';
import type { MemoryService } from '../memory/memoryService.js';

// ── Query Types ──

export interface KnowledgeQuery {
  /** The entity to gather knowledge about. */
  entity_id: string;
  /** Type hint for graph lookups. */
  entity_type?: EntityType;
  /** Which knowledge sources to include. Defaults to all. */
  sources?: ('graph' | 'memory' | 'events' | 'patterns')[];
  /** Graph traversal depth (default 2, max 4). */
  graph_depth?: number;
  /** Maximum memory records per tier (default 20). */
  memory_limit?: number;
  /** Optional context key for short-term memory lookups. */
  context_key?: string;
  /** Optional memory categories to filter long-term memory. */
  categories?: string[];
}

export interface KnowledgeResult {
  entity_id: string;
  /** Graph neighborhood: related entities and edges. */
  graph: {
    subgraph: Subgraph | null;
    degree: { in_degree: number; out_degree: number } | null;
  };
  /** DB-backed memory context (short-term, long-term, patterns). */
  memory: MemoryContext | null;
  /** In-memory event history for this entity (asset events). */
  events: {
    asset_history: Array<Record<string, unknown>>;
    recent_events: Array<Record<string, unknown>>;
  } | null;
  /** Behavioral patterns matching this entity. */
  patterns: Array<{
    pattern_type: string;
    description: string;
    confidence: number;
    occurrence_count: number;
  }>;
  /** Metadata about the retrieval. */
  meta: {
    sources_queried: string[];
    total_facts: number;
    retrieved_at: string;
  };
}

export interface EntityLookupResult {
  entity_id: string;
  entity_type: EntityType;
  relations: GraphEdge[];
  memory_count: number;
}

// ── KnowledgeEngine ──

export class KnowledgeEngine {
  private readonly db: Database;
  private readonly identityGraph: IdentityGraph | null;
  private readonly memoryEngine: CortexMemoryEngine | null;
  private readonly memoryService: MemoryService | null;

  constructor(
    db: Database,
    identityGraph?: IdentityGraph | null,
    memoryEngine?: CortexMemoryEngine | null,
    memoryService?: MemoryService | null,
  ) {
    this.db = db;
    this.identityGraph = identityGraph ?? null;
    this.memoryEngine = memoryEngine ?? null;
    this.memoryService = memoryService ?? null;
  }

  /**
   * Retrieve unified knowledge context about an entity from all available stores.
   */
  retrieve(query: KnowledgeQuery): KnowledgeResult {
    const sources = query.sources ?? ['graph', 'memory', 'events', 'patterns'];
    const limit = query.memory_limit ?? 20;
    const depth = Math.min(query.graph_depth ?? 2, 4);
    const sourcesQueried: string[] = [];
    let totalFacts = 0;

    // 1. Graph knowledge
    let graphData: KnowledgeResult['graph'] = { subgraph: null, degree: null };
    if (sources.includes('graph') && this.identityGraph) {
      try {
        const subgraph = this.identityGraph.getSubgraph(query.entity_id, depth);
        const degree = this.identityGraph.getEntityDegree(query.entity_id);
        graphData = { subgraph, degree };
        totalFacts += subgraph.nodes.length + subgraph.edges.length;
        sourcesQueried.push('graph');
      } catch {
        // Graph query failure is non-critical
      }
    }

    // 2. DB-backed memory (short-term + long-term + patterns)
    let memoryData: MemoryContext | null = null;
    if (sources.includes('memory') && this.memoryEngine) {
      try {
        const contextKey = query.context_key ?? `entity:${query.entity_id}`;
        memoryData = this.memoryEngine.getContext(contextKey, {
          categories: query.categories,
        });
        totalFacts += memoryData.short_term.length + memoryData.long_term.length + memoryData.patterns.length;
        sourcesQueried.push('memory');
      } catch {
        // Memory query failure is non-critical
      }
    }

    // 3. In-memory event/asset records
    let eventsData: KnowledgeResult['events'] = null;
    if (sources.includes('events') && this.memoryService) {
      try {
        const assetHistory = this.memoryService.getAssetHistory(query.entity_id);
        const recentEvents = this.memoryService.getRecentEvents(limit);
        eventsData = {
          asset_history: assetHistory.map(r => ({
            id: r.id,
            source: r.source,
            timestamp: r.timestamp,
            ...(typeof r.payload === 'object' ? r.payload : {}),
          })),
          recent_events: recentEvents.map(r => ({
            id: r.id,
            source: r.source,
            timestamp: r.timestamp,
            ...(typeof r.payload === 'object' ? r.payload : {}),
          })),
        };
        totalFacts += eventsData.asset_history.length + eventsData.recent_events.length;
        sourcesQueried.push('events');
      } catch {
        // Event query failure is non-critical
      }
    }

    // 4. Behavioral patterns
    const patterns: KnowledgeResult['patterns'] = [];
    if (sources.includes('patterns') && this.memoryEngine) {
      try {
        const found = this.memoryEngine.findPatterns({ active_only: true });
        for (const p of found) {
          patterns.push({
            pattern_type: p.pattern_type,
            description: p.description,
            confidence: p.confidence,
            occurrence_count: p.occurrence_count,
          });
        }
        totalFacts += patterns.length;
        sourcesQueried.push('patterns');
      } catch {
        // Pattern query failure is non-critical
      }
    }

    return {
      entity_id: query.entity_id,
      graph: graphData,
      memory: memoryData,
      events: eventsData,
      patterns,
      meta: {
        sources_queried: sourcesQueried,
        total_facts: totalFacts,
        retrieved_at: new Date().toISOString(),
      },
    };
  }

  /**
   * Quick lookup: find an entity's type, direct relations, and memory count.
   */
  lookup(entityId: string): EntityLookupResult | null {
    if (!this.identityGraph) return null;

    const relations = this.identityGraph.getRelations(entityId);
    if (relations.length === 0) return null;

    // Determine entity type from edges
    let entityType: EntityType = 'person';
    for (const r of relations) {
      if (r.subject_id === entityId) { entityType = r.subject_type; break; }
      if (r.object_id === entityId) { entityType = r.object_type; break; }
    }

    // Count memory records for this entity
    let memoryCount = 0;
    if (this.memoryEngine) {
      try {
        const ctx = this.memoryEngine.getContext(`entity:${entityId}`);
        memoryCount = ctx.short_term.length + ctx.long_term.length;
      } catch { /* */ }
    }

    return { entity_id: entityId, entity_type: entityType, relations, memory_count: memoryCount };
  }

  /**
   * Find the shortest relationship path between two entities.
   */
  findPath(fromId: string, toId: string, maxDepth = 6): GraphEdge[][] | null {
    if (!this.identityGraph) return null;
    return this.identityGraph.getPath(fromId, toId, maxDepth);
  }

  /**
   * Record a knowledge fact: stores in long-term memory and optionally adds a graph edge.
   */
  recordFact(
    entityId: string,
    category: string,
    summary: string,
    detail: Record<string, unknown>,
    opts?: {
      importance?: number;
      relation?: { subjectType: EntityType; relation: string; objectId: string; objectType: EntityType };
    },
  ): void {
    // Store in long-term memory
    if (this.memoryEngine) {
      try {
        this.memoryEngine.memorize(category, summary, detail, {
          entity_id: entityId,
          importance: opts?.importance ?? 0.5,
        });
      } catch { /* */ }
    }

    // Optionally add graph edge
    if (opts?.relation && this.identityGraph) {
      try {
        this.identityGraph.addRelation(
          entityId,
          opts.relation.subjectType,
          opts.relation.relation as any,
          opts.relation.objectId,
          opts.relation.objectType,
        );
      } catch { /* */ }
    }
  }

  /**
   * Deep investigation of an entity: graph relations, 2-hop neighbors,
   * categorized memories, behavioral patterns, and derived risk factors.
   */
  investigate(entityId: string): {
    entity_id: string;
    relations: import('../core/IdentityGraph.js').GraphEdge[];
    two_hop_neighbors: string[];
    memories: { fraud_risk: number; verification: number; licensing: number; workflow: number };
    patterns: Array<{ pattern_type: string; description: string; confidence: number; occurrence_count: number }>;
    risk_factors: string[];
  } {
    const relations = this.identityGraph?.getRelations(entityId, { direction: 'both' }) ?? [];

    // 2-hop neighbors
    const oneHop = new Set<string>();
    for (const e of relations) {
      oneHop.add(e.subject_id === entityId ? e.object_id : e.subject_id);
    }
    const twoHop = new Set<string>();
    for (const nid of oneHop) {
      if (twoHop.size >= 20) break;
      const nEdges = this.identityGraph?.getRelations(nid, { direction: 'both' }) ?? [];
      for (const e of nEdges) {
        const id = e.subject_id === nid ? e.object_id : e.subject_id;
        if (id !== entityId && !oneHop.has(id)) twoHop.add(id);
        if (twoHop.size >= 20) break;
      }
    }

    // Categorized memories
    const memories = { fraud_risk: 0, verification: 0, licensing: 0, workflow: 0 };
    try {
      const ctx = this.memoryEngine?.getContext(`entity:${entityId}`, {
        categories: ['fraud_risk', 'verification', 'licensing', 'workflow'],
      });
      if (ctx) {
        for (const mem of ctx.long_term) {
          const cat = (mem as any).category as string;
          if (cat in memories) memories[cat as keyof typeof memories]++;
        }
      }
    } catch { /* */ }

    // Behavioral patterns
    const patterns: Array<{ pattern_type: string; description: string; confidence: number; occurrence_count: number }> = [];
    try {
      const found = this.memoryEngine?.findPatterns({ active_only: true }) ?? [];
      for (const p of found) patterns.push({
        pattern_type: p.pattern_type,
        description: p.description,
        confidence: p.confidence,
        occurrence_count: p.occurrence_count,
      });
    } catch { /* */ }

    // Derive risk factors
    const risk_factors: string[] = [];
    if (memories.fraud_risk > 0) risk_factors.push(`${memories.fraud_risk} fraud risk memories`);
    if (relations.length > 10) risk_factors.push(`High connectivity: ${relations.length} relations`);
    if (twoHop.size > 15) risk_factors.push(`Large 2-hop neighborhood: ${twoHop.size} entities`);

    return {
      entity_id: entityId,
      relations,
      two_hop_neighbors: Array.from(twoHop),
      memories,
      patterns,
      risk_factors,
    };
  }

  /**
   * Find 2-hop neighbors with fraud_risk memories. Sorted by memory count desc.
   */
  findRelatedRisk(entityId: string): Array<{ entity_id: string; fraud_memory_count: number; hop: number }> {
    const results: Array<{ entity_id: string; fraud_memory_count: number; hop: number }> = [];
    const edges = this.identityGraph?.getRelations(entityId, { direction: 'both' }) ?? [];
    const oneHop = new Set<string>();
    for (const e of edges) {
      oneHop.add(e.subject_id === entityId ? e.object_id : e.subject_id);
    }

    const checkFraud = (nid: string, hop: number): void => {
      try {
        const ctx = this.memoryEngine?.getContext(`entity:${nid}`, { categories: ['fraud_risk'] });
        const count = ctx?.long_term.length ?? 0;
        if (count > 0) results.push({ entity_id: nid, fraud_memory_count: count, hop });
      } catch { /* */ }
    };

    // 1-hop
    for (const nid of oneHop) checkFraud(nid, 1);

    // 2-hop
    const visited = new Set([entityId, ...oneHop]);
    for (const nid of oneHop) {
      if (results.length >= 20) break;
      const nEdges = this.identityGraph?.getRelations(nid, { direction: 'both' }) ?? [];
      for (const e of nEdges) {
        const id = e.subject_id === nid ? e.object_id : e.subject_id;
        if (!visited.has(id)) {
          visited.add(id);
          checkFraud(id, 2);
          if (results.length >= 20) break;
        }
      }
    }

    return results.sort((a, b) => b.fraud_memory_count - a.fraud_memory_count);
  }

  /**
   * Search for entities by relation type (e.g. find all assets owned by a person).
   */
  findByRelation(entityId: string, relation: string, direction: 'outgoing' | 'incoming' = 'outgoing'): GraphEdge[] {
    if (!this.identityGraph) return [];
    return this.identityGraph.getRelations(entityId, { direction, relation: relation as any });
  }

  /**
   * Get aggregate knowledge stats for system health monitoring.
   */
  getStats(): {
    graph_edges: number;
    short_term_memories: number;
    long_term_memories: number;
    active_patterns: number;
    in_memory_events: number;
  } {
    let graphEdges = 0;
    try {
      const row = this.db.prepare(
        'SELECT COUNT(*) as cnt FROM cortex_identity_graph WHERE expired_at IS NULL',
      ).get() as { cnt: number };
      graphEdges = row.cnt;
    } catch { /* */ }

    let shortTerm = 0;
    let longTerm = 0;
    let activePatterns = 0;
    try {
      shortTerm = (this.db.prepare(
        "SELECT COUNT(*) as cnt FROM cortex_memory_short WHERE expires_at > datetime('now')",
      ).get() as { cnt: number }).cnt;
      longTerm = (this.db.prepare(
        'SELECT COUNT(*) as cnt FROM cortex_memory_long',
      ).get() as { cnt: number }).cnt;
      activePatterns = (this.db.prepare(
        'SELECT COUNT(*) as cnt FROM cortex_memory_patterns WHERE active = 1',
      ).get() as { cnt: number }).cnt;
    } catch { /* */ }

    let inMemory = 0;
    if (this.memoryService) {
      try { inMemory = this.memoryService.getTotalCount(); } catch { /* */ }
    }

    return {
      graph_edges: graphEdges,
      short_term_memories: shortTerm,
      long_term_memories: longTerm,
      active_patterns: activePatterns,
      in_memory_events: inMemory,
    };
  }
}
