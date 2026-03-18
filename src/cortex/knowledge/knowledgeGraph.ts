// knowledgeGraph.ts — In-memory knowledge graph for relationship reasoning.
// Lightweight adjacency-list graph supporting BFS traversal, neighbor lookup,
// and subgraph extraction. Designed to complement the SQLite-backed IdentityGraph
// with fast, transient relationship queries for agents and workflows.

import { randomUUID } from 'node:crypto';
import type {
  KGNode, KGNodeType, KGEdge, KGEdgeRelation,
  KGQueryFilter, KGSubgraph,
} from './graphTypes.js';

export class KnowledgeGraph {
  private nodes = new Map<string, KGNode>();
  private edges = new Map<string, KGEdge>();
  /** adjacency: nodeId → Set<edgeId> */
  private adjacency = new Map<string, Set<string>>();

  /* ── Nodes ──────────────────────────────────────────── */

  addNode(id: string, type: KGNodeType, label: string, metadata: Record<string, unknown> = {}): KGNode {
    const existing = this.nodes.get(id);
    if (existing) return existing;
    const node: KGNode = { id, type, label, metadata, created_at: new Date().toISOString() };
    this.nodes.set(id, node);
    this.adjacency.set(id, new Set());
    return node;
  }

  getNode(id: string): KGNode | undefined {
    return this.nodes.get(id);
  }

  removeNode(id: string): boolean {
    if (!this.nodes.has(id)) return false;
    // Remove all edges touching this node
    const edgeIds = this.adjacency.get(id);
    if (edgeIds) {
      for (const eid of edgeIds) {
        const edge = this.edges.get(eid);
        if (edge) {
          const otherId = edge.source_id === id ? edge.target_id : edge.source_id;
          this.adjacency.get(otherId)?.delete(eid);
          this.edges.delete(eid);
        }
      }
    }
    this.adjacency.delete(id);
    this.nodes.delete(id);
    return true;
  }

  /* ── Edges ──────────────────────────────────────────── */

  addEdge(
    sourceId: string,
    targetId: string,
    relation: KGEdgeRelation,
    weight = 1.0,
    metadata: Record<string, unknown> = {},
  ): KGEdge | null {
    if (!this.nodes.has(sourceId) || !this.nodes.has(targetId)) return null;
    const id = randomUUID();
    const edge: KGEdge = {
      id, source_id: sourceId, target_id: targetId,
      relation, weight, metadata, created_at: new Date().toISOString(),
    };
    this.edges.set(id, edge);
    this.adjacency.get(sourceId)!.add(id);
    this.adjacency.get(targetId)!.add(id);
    return edge;
  }

  removeEdge(edgeId: string): boolean {
    const edge = this.edges.get(edgeId);
    if (!edge) return false;
    this.adjacency.get(edge.source_id)?.delete(edgeId);
    this.adjacency.get(edge.target_id)?.delete(edgeId);
    this.edges.delete(edgeId);
    return true;
  }

  /* ── Queries ────────────────────────────────────────── */

  getNeighbors(nodeId: string, filter?: KGQueryFilter): KGNode[] {
    const edgeIds = this.adjacency.get(nodeId);
    if (!edgeIds) return [];
    const result: KGNode[] = [];
    for (const eid of edgeIds) {
      const edge = this.edges.get(eid)!;
      if (filter?.relation && edge.relation !== filter.relation) continue;
      const neighborId = edge.source_id === nodeId ? edge.target_id : edge.source_id;
      const neighbor = this.nodes.get(neighborId);
      if (!neighbor) continue;
      if (filter?.node_type && neighbor.type !== filter.node_type) continue;
      result.push(neighbor);
    }
    return result;
  }

  getEdgesFor(nodeId: string, relation?: KGEdgeRelation): KGEdge[] {
    const edgeIds = this.adjacency.get(nodeId);
    if (!edgeIds) return [];
    const result: KGEdge[] = [];
    for (const eid of edgeIds) {
      const edge = this.edges.get(eid)!;
      if (relation && edge.relation !== relation) continue;
      result.push(edge);
    }
    return result;
  }

  /** BFS subgraph extraction rooted at nodeId up to maxDepth. */
  getSubgraph(nodeId: string, maxDepth = 2): KGSubgraph {
    const visited = new Map<string, KGNode>();
    const collectedEdges = new Map<string, KGEdge>();
    const queue: Array<{ id: string; depth: number }> = [{ id: nodeId, depth: 0 }];

    while (queue.length > 0) {
      const { id, depth } = queue.shift()!;
      if (visited.has(id)) continue;
      const node = this.nodes.get(id);
      if (!node) continue;
      visited.set(id, node);

      if (depth >= maxDepth) continue;
      const edgeIds = this.adjacency.get(id);
      if (!edgeIds) continue;
      for (const eid of edgeIds) {
        const edge = this.edges.get(eid)!;
        collectedEdges.set(eid, edge);
        const neighborId = edge.source_id === id ? edge.target_id : edge.source_id;
        if (!visited.has(neighborId)) {
          queue.push({ id: neighborId, depth: depth + 1 });
        }
      }
    }

    // Only include edges where both endpoints are in the visited set
    const finalEdges: KGEdge[] = [];
    for (const edge of collectedEdges.values()) {
      if (visited.has(edge.source_id) && visited.has(edge.target_id)) {
        finalEdges.push(edge);
      }
    }

    return { nodes: Array.from(visited.values()), edges: finalEdges };
  }

  /** Find all nodes of a given type. */
  findByType(type: KGNodeType): KGNode[] {
    const result: KGNode[] = [];
    for (const node of this.nodes.values()) {
      if (node.type === type) result.push(node);
    }
    return result;
  }

  /* ── Stats ──────────────────────────────────────────── */

  get nodeCount(): number { return this.nodes.size; }
  get edgeCount(): number { return this.edges.size; }

  clear(): void {
    this.nodes.clear();
    this.edges.clear();
    this.adjacency.clear();
  }
}
