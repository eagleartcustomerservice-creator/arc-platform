'use client';

import { useCallback } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  type NodeTypes,
  type EdgeTypes,
  type Node,
  type Edge,
  type OnNodesChange,
  type OnEdgesChange,
  applyNodeChanges,
  applyEdgeChanges,
} from '@xyflow/react';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import '@xyflow/react/dist/style.css';
import { EntityNode } from './nodes/EntityNode';
import { RelationEdge } from './nodes/RelationEdge';
import type { GraphNodeData } from './useGraphData';

const nodeTypes: NodeTypes = { entity: EntityNode };
const edgeTypes: EdgeTypes = { relation: RelationEdge };

interface GraphCanvasProps {
  nodes: Node[];
  edges: Edge[];
  onNodeDoubleClick: (entityId: string) => void;
  onNodeSelect: (entityId: string | null) => void;
  setNodes: React.Dispatch<React.SetStateAction<Node[]>>;
  setEdges: React.Dispatch<React.SetStateAction<Edge[]>>;
}

export function GraphCanvas({ nodes, edges, onNodeDoubleClick, onNodeSelect, setNodes, setEdges }: GraphCanvasProps) {
  const onNodesChange: OnNodesChange = useCallback(
    (changes) => setNodes((nds) => applyNodeChanges(changes, nds)),
    [setNodes],
  );

  const onEdgesChange: OnEdgesChange = useCallback(
    (changes) => setEdges((eds) => applyEdgeChanges(changes, eds)),
    [setEdges],
  );

  const handleNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    onNodeSelect(node.id);
  }, [onNodeSelect]);

  const handleNodeDblClick = useCallback((_: React.MouseEvent, node: Node) => {
    onNodeDoubleClick(node.id);
  }, [onNodeDoubleClick]);

  const handlePaneClick = useCallback(() => {
    onNodeSelect(null);
  }, [onNodeSelect]);

  return (
    <div className="h-full w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={handleNodeClick}
        onNodeDoubleClick={handleNodeDblClick}
        onPaneClick={handlePaneClick}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        panOnDrag
        zoomOnScroll
        zoomOnDoubleClick={false}
        nodesDraggable
        nodesConnectable={false}
        proOptions={{ hideAttribution: true }}
        style={{ background: 'transparent' }}
      >
        <Background color="var(--arc-border-1)" gap={24} size={0.5} />
        <Controls
          showInteractive={false}
          className="!bg-arc-bg-2 !border-arc-border-1 !rounded-[var(--arc-radius-button)] !shadow-none [&>button]:!bg-arc-bg-3 [&>button]:!border-arc-border-1 [&>button]:!text-arc-text-2 [&>button:hover]:!bg-arc-bg-1"
        />
      </ReactFlow>
    </div>
  );
}
