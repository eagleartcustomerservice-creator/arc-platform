// GraphMemoryBridge.ts
// Bridges agent/workflow observations into durable graph edges and long-term memories.
// Converts runtime intelligence into persistent knowledge that feeds back into risk assessment.

import type { Database } from 'better-sqlite3';
import type { IdentityGraph } from '../core/IdentityGraph.js';
import type { CortexMemoryEngine } from '../core/MemoryEngine.js';
import type { RoutedIntent } from '../brain/intentRouter.js';
import type { AgentResult } from '../agents/index.js';

// ── Types ──

export interface GraphMemoryBridgeDeps {
  db: Database;
  identityGraph: IdentityGraph;
  memoryEngine: CortexMemoryEngine;
  logger?: { info: (...args: any[]) => void; warn: (...args: any[]) => void };
}

export interface GraphRiskContext {
  neighbor_count: number;
  flagged_neighbors: number;
  relationship_types: string[];
  fraud_memories: number;
  verification_memories: number;
}

// ── Bridge ──

export class GraphMemoryBridge {
  private readonly db: Database;
  private readonly identityGraph: IdentityGraph;
  private readonly memoryEngine: CortexMemoryEngine;
  private readonly logger: { info: (...args: any[]) => void; warn: (...args: any[]) => void };

  constructor(deps: GraphMemoryBridgeDeps) {
    this.db = deps.db;
    this.identityGraph = deps.identityGraph;
    this.memoryEngine = deps.memoryEngine;
    this.logger = deps.logger ?? { info: () => {}, warn: () => {} };
  }

  /**
   * Convert an agent result into durable graph edges and long-term memories.
   */
  ingestAgentResult(intent: RoutedIntent, result: AgentResult, traceId: string): void {
    const entityId = intent.entities.master_id ?? intent.entities.person_id ?? intent.entities.asset_id;

    switch (result.agent) {
      case 'fraud': {
        // Record fraud observation as long-term memory
        try {
          this.memoryEngine.memorize('fraud_risk', result.summary, {
            trace_id: traceId,
            actions: result.actions,
            data: result.data ?? {},
          }, {
            entity_id: entityId,
            importance: 0.9,
          });
        } catch { /* non-critical */ }

        // Record behavioral pattern for fraud detection
        try {
          this.memoryEngine.recordObservation(
            'fraud_detection',
            result.summary,
            { entity_id: entityId, actions: result.actions, trace_id: traceId },
          );
        } catch { /* non-critical */ }
        break;
      }

      case 'verification': {
        // Record verification as long-term memory
        try {
          this.memoryEngine.memorize('verification', result.summary, {
            trace_id: traceId,
            actions: result.actions,
            success: result.success,
            data: result.data ?? {},
          }, {
            entity_id: entityId,
            importance: 0.7,
          });
        } catch { /* non-critical */ }

        // If both master_id and person_id present, add CREATED edge
        const masterId = intent.entities.master_id ?? intent.entities.asset_id;
        const personId = intent.entities.person_id ?? intent.entities.creator_id;
        if (masterId && personId) {
          this.safeAddEdge(personId, 'person', 'CREATED', masterId, 'asset');
        }
        break;
      }

      case 'licensing': {
        // Record licensing as long-term memory
        try {
          this.memoryEngine.memorize('licensing', result.summary, {
            trace_id: traceId,
            actions: result.actions,
            data: result.data ?? {},
          }, {
            entity_id: entityId,
            importance: 0.6,
          });
        } catch { /* non-critical */ }

        // If licensee info available, add LICENSED_TO edge
        const assetId = intent.entities.master_id ?? intent.entities.asset_id;
        const licenseeId = intent.entities.licensee_id ?? intent.entities.licensee_person_id;
        if (assetId && licenseeId) {
          this.safeAddEdge(assetId, 'asset', 'LICENSED_TO', licenseeId, 'organization');
        }
        break;
      }

      default:
        break;
    }
  }

  /**
   * Convert a workflow result into a long-term memory record.
   */
  ingestWorkflowResult(
    task: { type: string; payload: Record<string, unknown>; goal_id?: string },
    result: { success: boolean; workflow?: string; stepsCompleted?: number } | null,
    intent: RoutedIntent,
  ): void {
    if (!result?.success) return;

    const entityId =
      (task.payload.assetId as string) ??
      (task.payload.master_id as string) ??
      intent.entities.master_id ??
      intent.entities.asset_id;

    try {
      this.memoryEngine.memorize('workflow', `Workflow ${result.workflow ?? task.type} completed`, {
        workflow: result.workflow ?? task.type,
        steps_completed: result.stepsCompleted ?? 0,
        task_type: task.type,
        goal_id: task.goal_id ?? null,
      }, {
        entity_id: entityId,
        importance: 0.5,
      });
    } catch { /* non-critical */ }
  }

  /**
   * Promote mature behavioral patterns to long-term memory.
   * Returns count of patterns promoted.
   */
  consolidateMemories(): number {
    let promoted = 0;
    try {
      const patterns = this.memoryEngine.findPatterns({ active_only: true });
      for (const p of patterns) {
        if (p.confidence < 0.8 || p.occurrence_count < 5) continue;

        // Check for existing long-term memory to avoid duplicates
        const existing = this.checkDuplicateMemory('pattern_promotion', p.pattern_type);
        if (existing) continue;

        this.memoryEngine.memorize('pattern_promotion', `Promoted pattern: ${p.description}`, {
          pattern_id: p.pattern_id,
          pattern_type: p.pattern_type,
          confidence: p.confidence,
          occurrence_count: p.occurrence_count,
          first_seen: p.first_seen,
          last_seen: p.last_seen,
        }, {
          importance: Math.min(p.confidence, 1.0),
        });
        promoted++;
      }
    } catch (err) {
      this.logger.warn({ error: (err as Error).message }, 'Memory consolidation failed');
    }

    if (promoted > 0) {
      this.logger.info({ promoted }, 'Consolidated behavioral patterns to long-term memory');
    }
    return promoted;
  }

  /**
   * Get graph-derived risk context for an entity.
   * Queries 1-hop neighbors and checks each for fraud_risk memories.
   */
  getEntityRiskContext(entityId: string): GraphRiskContext {
    const result: GraphRiskContext = {
      neighbor_count: 0,
      flagged_neighbors: 0,
      relationship_types: [],
      fraud_memories: 0,
      verification_memories: 0,
    };

    try {
      const edges = this.identityGraph.getRelations(entityId, { direction: 'both' });
      const neighborIds = new Set<string>();
      const relTypes = new Set<string>();

      for (const edge of edges) {
        const neighborId = edge.subject_id === entityId ? edge.object_id : edge.subject_id;
        neighborIds.add(neighborId);
        relTypes.add(edge.relation);
        if (neighborIds.size >= 20) break; // cap neighbor scan
      }

      result.neighbor_count = neighborIds.size;
      result.relationship_types = Array.from(relTypes);

      // Check each neighbor for fraud memories
      for (const nid of neighborIds) {
        try {
          const ctx = this.memoryEngine.getContext(`entity:${nid}`, { categories: ['fraud_risk'] });
          if (ctx.long_term.length > 0) {
            result.flagged_neighbors++;
          }
        } catch { /* non-critical */ }
      }

      // Count entity's own fraud and verification memories
      try {
        const entityCtx = this.memoryEngine.getContext(`entity:${entityId}`, {
          categories: ['fraud_risk', 'verification'],
        });
        for (const mem of entityCtx.long_term) {
          const cat = (mem as any).category ?? '';
          if (cat === 'fraud_risk') result.fraud_memories++;
          if (cat === 'verification') result.verification_memories++;
        }
      } catch { /* non-critical */ }
    } catch { /* graph query failure is non-critical */ }

    return result;
  }

  // ── Private Helpers ──

  private safeAddEdge(
    subjectId: string,
    subjectType: string,
    relation: string,
    objectId: string,
    objectType: string,
  ): void {
    try {
      // Check for existing edge to avoid duplicates
      const existing = this.identityGraph.getRelations(subjectId, { direction: 'outgoing' });
      const duplicate = existing.some(
        (e) => e.relation === relation && e.object_id === objectId && !e.expired_at,
      );
      if (duplicate) return;

      this.identityGraph.addRelation(
        subjectId,
        subjectType as any,
        relation as any,
        objectId,
        objectType as any,
      );
    } catch {
      // Edge creation failure is non-critical
    }
  }

  private checkDuplicateMemory(category: string, patternType: string): boolean {
    try {
      const row = this.db.prepare(`
        SELECT COUNT(*) as cnt FROM cortex_memory_long
        WHERE category = ? AND summary LIKE ?
      `).get(category, `%${patternType}%`) as { cnt: number } | undefined;
      return (row?.cnt ?? 0) > 0;
    } catch {
      return false;
    }
  }
}
