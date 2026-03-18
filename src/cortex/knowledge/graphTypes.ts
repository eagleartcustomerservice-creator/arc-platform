// graphTypes.ts — Lightweight knowledge graph type definitions
// Generic node/edge types for relationship reasoning across
// assets, users, datasets, workflows, and events.

/* ── Node Types ─────────────────────────────────────────── */

export type KGNodeType = 'asset' | 'user' | 'dataset' | 'workflow' | 'event';

export interface KGNode {
  id: string;
  type: KGNodeType;
  label: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

/* ── Edge Types ─────────────────────────────────────────── */

export type KGEdgeRelation =
  | 'created_by'
  | 'belongs_to'
  | 'verified_by'
  | 'derived_from'
  | 'similar_to'
  | 'flagged_by';

export interface KGEdge {
  id: string;
  source_id: string;
  target_id: string;
  relation: KGEdgeRelation;
  weight: number;
  metadata: Record<string, unknown>;
  created_at: string;
}

/* ── Query / Result ─────────────────────────────────────── */

export interface KGQueryFilter {
  node_type?: KGNodeType;
  relation?: KGEdgeRelation;
  max_depth?: number;
}

export interface KGSubgraph {
  nodes: KGNode[];
  edges: KGEdge[];
}
