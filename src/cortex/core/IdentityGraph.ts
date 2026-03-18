import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';

/* ────────────────────────── types ────────────────────────── */

export type EntityType =
  | 'person' | 'institution' | 'master_asset' | 'token'
  | 'passport' | 'collection' | 'exhibition' | 'contract';

export type RelationType =
  | 'CREATED' | 'OWNS' | 'COLLECTED' | 'EXHIBITED_AT' | 'SOLD_TO'
  | 'DERIVATIVE_OF' | 'CERTIFIED_BY' | 'LICENSED_TO' | 'COLLABORATED_WITH'
  | 'APPRAISED_BY' | 'PRINTED_BY' | 'CURATED_BY';

export interface GraphEdge {
  edge_id: string;
  subject_id: string;
  subject_type: EntityType;
  relation: RelationType;
  object_id: string;
  object_type: EntityType;
  weight: number;
  metadata_json: string;
  source: string;
  created_at: string;
  expired_at: string | null;
}

export interface GraphNode {
  entity_id: string;
  entity_type: EntityType;
  depth: number;
}

export interface Subgraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface EntityDegree {
  in_degree: number;
  out_degree: number;
}

/* ────────────────────────── IdentityGraph ────────────────────────── */

export class IdentityGraph {
  constructor(private readonly db: Database) {}

  /* ── write ── */

  addRelation(
    subjectId: string,
    subjectType: EntityType,
    relation: RelationType,
    objectId: string,
    objectType: EntityType,
    metadata?: Record<string, unknown>,
  ): GraphEdge {
    const edgeId = randomUUID();
    const now = new Date().toISOString();
    const metaJson = JSON.stringify(metadata ?? {});

    this.db.prepare(`
      INSERT INTO cortex_identity_graph
        (edge_id, subject_id, subject_type, relation, object_id, object_type,
         weight, metadata_json, source, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1.0, ?, 'system', ?)
    `).run(edgeId, subjectId, subjectType, relation, objectId, objectType, metaJson, now);

    return {
      edge_id: edgeId,
      subject_id: subjectId,
      subject_type: subjectType,
      relation,
      object_id: objectId,
      object_type: objectType,
      weight: 1.0,
      metadata_json: metaJson,
      source: 'system',
      created_at: now,
      expired_at: null,
    };
  }

  expireRelation(edgeId: string): void {
    this.db.prepare(`
      UPDATE cortex_identity_graph SET expired_at = datetime('now') WHERE edge_id = ?
    `).run(edgeId);
  }

  /* ── read ── */

  getRelations(
    entityId: string,
    opts?: { direction?: 'outgoing' | 'incoming' | 'both'; relation?: RelationType },
  ): GraphEdge[] {
    const direction = opts?.direction ?? 'both';
    const parts: string[] = [];
    const params: unknown[] = [];

    if (direction === 'outgoing' || direction === 'both') {
      let q = 'SELECT * FROM cortex_identity_graph WHERE subject_id = ? AND expired_at IS NULL';
      const p: unknown[] = [entityId];
      if (opts?.relation) { q += ' AND relation = ?'; p.push(opts.relation); }
      parts.push(q);
      params.push(...p);
    }
    if (direction === 'incoming' || direction === 'both') {
      let q = 'SELECT * FROM cortex_identity_graph WHERE object_id = ? AND expired_at IS NULL';
      const p: unknown[] = [entityId];
      if (opts?.relation) { q += ' AND relation = ?'; p.push(opts.relation); }
      parts.push(q);
      params.push(...p);
    }

    const sql = parts.join(' UNION ');
    return this.db.prepare(sql).all(...params) as GraphEdge[];
  }

  getNeighbors(entityId: string, maxDepth: number = 2): GraphNode[] {
    if (maxDepth > 6) maxDepth = 6;
    const visited = new Map<string, GraphNode>();
    const queue: Array<{ id: string; depth: number }> = [{ id: entityId, depth: 0 }];

    while (queue.length > 0) {
      const { id, depth } = queue.shift()!;
      if (visited.has(id)) continue;
      if (depth > maxDepth) continue;

      // Determine entity type from edges
      const edges = this.db.prepare(`
        SELECT subject_id, subject_type, object_id, object_type
        FROM cortex_identity_graph
        WHERE (subject_id = ? OR object_id = ?) AND expired_at IS NULL
      `).all(id, id) as Array<{ subject_id: string; subject_type: EntityType; object_id: string; object_type: EntityType }>;

      let entityType: EntityType = 'person';
      for (const e of edges) {
        if (e.subject_id === id) entityType = e.subject_type;
        else if (e.object_id === id) entityType = e.object_type;
      }

      visited.set(id, { entity_id: id, entity_type: entityType, depth });

      if (depth < maxDepth) {
        for (const e of edges) {
          const neighborId = e.subject_id === id ? e.object_id : e.subject_id;
          if (!visited.has(neighborId)) {
            queue.push({ id: neighborId, depth: depth + 1 });
          }
        }
      }
    }

    // Remove the starting node
    visited.delete(entityId);
    return Array.from(visited.values());
  }

  getPath(fromId: string, toId: string, maxDepth: number = 6): GraphEdge[][] | null {
    if (fromId === toId) return [[]];

    const visited = new Set<string>([fromId]);
    const queue: Array<{ id: string; path: GraphEdge[] }> = [{ id: fromId, path: [] }];

    while (queue.length > 0) {
      const { id, path } = queue.shift()!;
      if (path.length >= maxDepth) continue;

      const edges = this.db.prepare(`
        SELECT * FROM cortex_identity_graph
        WHERE (subject_id = ? OR object_id = ?) AND expired_at IS NULL
      `).all(id, id) as GraphEdge[];

      for (const edge of edges) {
        const neighborId = edge.subject_id === id ? edge.object_id : edge.subject_id;
        if (neighborId === toId) return [[...path, edge]];
        if (!visited.has(neighborId)) {
          visited.add(neighborId);
          queue.push({ id: neighborId, path: [...path, edge] });
        }
      }
    }

    return null;
  }

  getSubgraph(entityId: string, depth: number): Subgraph {
    const nodes = this.getNeighbors(entityId, depth);
    // Add root node
    const rootEdges = this.db.prepare(`
      SELECT subject_type FROM cortex_identity_graph
      WHERE subject_id = ? AND expired_at IS NULL LIMIT 1
    `).get(entityId) as { subject_type: EntityType } | undefined;
    const rootType = rootEdges?.subject_type ?? 'person';
    nodes.unshift({ entity_id: entityId, entity_type: rootType, depth: 0 });

    const nodeIds = new Set(nodes.map(n => n.entity_id));
    const edges: GraphEdge[] = [];
    for (const nodeId of nodeIds) {
      const outgoing = this.db.prepare(`
        SELECT * FROM cortex_identity_graph
        WHERE subject_id = ? AND expired_at IS NULL
      `).all(nodeId) as GraphEdge[];
      for (const e of outgoing) {
        if (nodeIds.has(e.object_id)) edges.push(e);
      }
    }

    return { nodes, edges };
  }

  getEntityDegree(entityId: string): EntityDegree {
    const outRow = this.db.prepare(`
      SELECT COUNT(*) as cnt FROM cortex_identity_graph WHERE subject_id = ? AND expired_at IS NULL
    `).get(entityId) as { cnt: number };
    const inRow = this.db.prepare(`
      SELECT COUNT(*) as cnt FROM cortex_identity_graph WHERE object_id = ? AND expired_at IS NULL
    `).get(entityId) as { cnt: number };
    return { out_degree: outRow.cnt, in_degree: inRow.cnt };
  }

  /* ── hydration ── */

  hydrateFromOwnership(): number {
    const rows = this.db.prepare(`
      SELECT owner_person_id, master_id FROM asset_ownership
      WHERE transferred_at IS NULL
    `).all() as Array<{ owner_person_id: string; master_id: string }>;

    let count = 0;
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO cortex_identity_graph
        (edge_id, subject_id, subject_type, relation, object_id, object_type,
         weight, metadata_json, source, created_at)
      VALUES (?, ?, 'person', 'OWNS', ?, 'master_asset', 1.0, '{}', 'hydration', datetime('now'))
    `);
    for (const row of rows) {
      const r = stmt.run(randomUUID(), row.owner_person_id, row.master_id);
      if (r.changes > 0) count++;
    }
    return count;
  }

  hydrateFromPassports(): number {
    const rows = this.db.prepare(`
      SELECT passport_id, master_id FROM passports
    `).all() as Array<{ passport_id: string; master_id: string }>;

    let count = 0;
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO cortex_identity_graph
        (edge_id, subject_id, subject_type, relation, object_id, object_type,
         weight, metadata_json, source, created_at)
      VALUES (?, ?, 'master_asset', 'CERTIFIED_BY', ?, 'passport', 1.0, '{}', 'hydration', datetime('now'))
    `);
    for (const row of rows) {
      const r = stmt.run(randomUUID(), row.master_id, row.passport_id);
      if (r.changes > 0) count++;
    }
    return count;
  }

  hydrateFromTokens(): number {
    const rows = this.db.prepare(`
      SELECT owner_person_id, token_id FROM tokens
      WHERE owner_person_id IS NOT NULL AND status != 'burned'
    `).all() as Array<{ owner_person_id: string; token_id: string }>;

    let count = 0;
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO cortex_identity_graph
        (edge_id, subject_id, subject_type, relation, object_id, object_type,
         weight, metadata_json, source, created_at)
      VALUES (?, ?, 'person', 'OWNS', ?, 'token', 1.0, '{}', 'hydration', datetime('now'))
    `);
    for (const row of rows) {
      const r = stmt.run(randomUUID(), row.owner_person_id, row.token_id);
      if (r.changes > 0) count++;
    }
    return count;
  }

  hydrateAll(): { ownership: number; passports: number; tokens: number } {
    return {
      ownership: this.hydrateFromOwnership(),
      passports: this.hydrateFromPassports(),
      tokens: this.hydrateFromTokens(),
    };
  }
}
