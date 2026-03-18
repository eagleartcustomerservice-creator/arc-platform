'use client';

import { useState, useCallback } from 'react';
import type { Node, Edge } from '@xyflow/react';
import { api } from '@arc/shared/lib/api-client';

export interface GraphNodeData {
  entityId: string;
  type: string;
  label: string;
  degree?: number;
  [key: string]: unknown;
}

export interface GraphEdgeData {
  relation: string;
  type: string;
}

const TYPE_COLORS: Record<string, string> = {
  artist: '#D4A843',
  artwork: '#4A9EBF',
  institution: '#4ABF7A',
  gallery: '#4ABF7A',
  score: '#BF8F4A',
  person: '#A34ABF',
  default: '#888888',
};

export function useGraphData() {
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [loading, setLoading] = useState(false);
  const [highlightedPath, setHighlightedPath] = useState<Set<string>>(new Set());

  // Deduplicate helper
  const addNodesAndEdges = useCallback((
    newNodes: Array<{ id: string; type: string; label: string }>,
    newEdges: Array<{ source: string; target: string; relation: string; type?: string }>,
    centerX: number,
    centerY: number,
  ) => {
    setNodes((prev) => {
      const existing = new Set(prev.map((n) => n.id));
      const toAdd = newNodes.filter((n) => !existing.has(n.id));

      // Position new nodes radially
      const positioned = toAdd.map((n, i) => {
        const angle = (i / toAdd.length) * Math.PI * 2;
        const radius = 160 + Math.random() * 40;
        return {
          id: n.id,
          type: 'entity',
          position: {
            x: centerX + Math.cos(angle) * radius,
            y: centerY + Math.sin(angle) * radius,
          },
          data: {
            entityId: n.id,
            type: n.type,
            label: n.label,
          },
        } as Node;
      });

      return [...prev, ...positioned];
    });

    setEdges((prev) => {
      const existingEdgeIds = new Set(prev.map((e) => e.id));
      const toAdd = newEdges
        .map((e) => ({
          id: `${e.source}-${e.relation}-${e.target}`,
          source: e.source,
          target: e.target,
          type: 'relation',
          label: e.relation,
          data: { relation: e.relation, type: e.type ?? '' },
          animated: false,
        }))
        .filter((e) => !existingEdgeIds.has(e.id));

      return [...prev, ...toAdd];
    });
  }, []);

  const loadSubgraph = useCallback(async (entityId: string, depth = 2) => {
    setLoading(true);
    try {
      const result = await api.cortex.identitySubgraph(entityId, depth);
      const data = result as Record<string, unknown>;
      const entities = (data?.nodes ?? data?.entities ?? []) as Array<Record<string, unknown>>;
      const relations = (data?.edges ?? data?.relations ?? []) as Array<Record<string, unknown>>;

      // Clear existing and set fresh
      const newNodes: Node[] = entities.map((e, i) => {
        const angle = (i / entities.length) * Math.PI * 2;
        const radius = i === 0 ? 0 : 160 + Math.random() * 40;
        return {
          id: (e.entity_id ?? e.id) as string,
          type: 'entity',
          position: {
            x: 400 + Math.cos(angle) * radius,
            y: 300 + Math.sin(angle) * radius,
          },
          data: {
            entityId: (e.entity_id ?? e.id) as string,
            type: (e.type ?? e.entity_type ?? 'default') as string,
            label: (e.name ?? e.label ?? (e.entity_id as string)?.slice(0, 12) ?? '') as string,
          },
        };
      });

      const newEdges: Edge[] = relations.map((r, i) => ({
        id: `edge-${i}-${r.source}-${r.target}`,
        source: (r.source ?? r.from_id) as string,
        target: (r.target ?? r.to_id) as string,
        type: 'relation',
        label: (r.relation ?? r.type ?? '') as string,
        data: { relation: (r.relation ?? r.type ?? '') as string, type: '' },
      }));

      setNodes(newNodes);
      setEdges(newEdges);
      setHighlightedPath(new Set());
    } catch { /* ignore */ }
    setLoading(false);
  }, []);

  const expandNode = useCallback(async (entityId: string) => {
    setLoading(true);
    try {
      const result = await api.cortex.identityNeighbors(entityId, 1);
      const data = result as Record<string, unknown>;
      const neighbors = (data?.neighbors ?? data?.nodes ?? []) as Array<Record<string, unknown>>;
      const relations = (data?.edges ?? data?.relations ?? []) as Array<Record<string, unknown>>;

      // Find the position of the source node
      const sourceNode = nodes.find((n) => n.id === entityId);
      const cx = sourceNode?.position.x ?? 400;
      const cy = sourceNode?.position.y ?? 300;

      const newNodes = neighbors.map((n) => ({
        id: (n.entity_id ?? n.id) as string,
        type: (n.type ?? n.entity_type ?? 'default') as string,
        label: (n.name ?? n.label ?? (n.entity_id as string)?.slice(0, 12) ?? '') as string,
      }));

      const newEdges = relations.map((r) => ({
        source: (r.source ?? r.from_id ?? entityId) as string,
        target: (r.target ?? r.to_id) as string,
        relation: (r.relation ?? r.type ?? '') as string,
      }));

      addNodesAndEdges(newNodes, newEdges, cx, cy);
    } catch { /* ignore */ }
    setLoading(false);
  }, [nodes, addNodesAndEdges]);

  const highlightPath = useCallback(async (fromId: string, toId: string) => {
    try {
      const result = await api.cortex.identityPath(fromId, toId);
      const data = result as Record<string, unknown>;
      const pathNodes = (data?.path ?? data?.nodes ?? []) as string[];
      setHighlightedPath(new Set(pathNodes));

      // Highlight edges on the path
      setEdges((prev) =>
        prev.map((e) => ({
          ...e,
          animated: pathNodes.includes(e.source) && pathNodes.includes(e.target),
          style: pathNodes.includes(e.source) && pathNodes.includes(e.target)
            ? { stroke: '#D4A843', strokeWidth: 3 }
            : undefined,
        })),
      );
    } catch { /* ignore */ }
  }, []);

  const clearHighlight = useCallback(() => {
    setHighlightedPath(new Set());
    setEdges((prev) => prev.map((e) => ({ ...e, animated: false, style: undefined })));
  }, []);

  return {
    nodes,
    edges,
    loading,
    highlightedPath,
    loadSubgraph,
    expandNode,
    highlightPath,
    clearHighlight,
    setNodes,
    setEdges,
  };
}

export { TYPE_COLORS };
