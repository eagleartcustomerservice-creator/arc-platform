'use client';

import { useMemo } from 'react';
import { ReactFlow, Background, type Node, type Edge, type NodeTypes, type EdgeTypes } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { WorkflowStepNode, type WorkflowStepData } from './nodes/WorkflowStepNode';
import { WorkflowEdge } from './nodes/WorkflowEdge';
import type { WorkflowExecution } from './useGridData';

const nodeTypes: NodeTypes = { workflowStep: WorkflowStepNode };
const edgeTypes: EdgeTypes = { workflow: WorkflowEdge };

interface WorkflowPipelineProps {
  executions: WorkflowExecution[];
}

const STEP_W = 100;
const STEP_GAP = 30;
const ROW_H = 70;
const LEFT_MARGIN = 120;
const TOP_MARGIN = 40;

export function WorkflowPipeline({ executions }: WorkflowPipelineProps) {
  const { nodes, edges } = useMemo(() => {
    const ns: Node<WorkflowStepData>[] = [];
    const es: Edge[] = [];

    const visible = executions.slice(0, 8);

    visible.forEach((exec, row) => {
      // Row label node (workflow name)
      ns.push({
        id: `label-${exec.id}`,
        type: 'workflowStep',
        position: { x: 0, y: TOP_MARGIN + row * ROW_H },
        data: {
          label: exec.workflow_name || `WF-${exec.id.slice(0, 6)}`,
          status: exec.status === 'completed' ? 'complete' : exec.status === 'failed' ? 'failed' : 'active',
        },
        draggable: false,
        selectable: false,
      });

      const steps = exec.steps ?? [];
      steps.forEach((step, col) => {
        const nodeId = `${exec.id}-step-${col}`;
        const stepStatus = step.status === 'completed' ? 'complete'
          : step.status === 'running' || step.status === 'active' ? 'active'
          : step.status === 'failed' ? 'failed'
          : 'pending';

        ns.push({
          id: nodeId,
          type: 'workflowStep',
          position: { x: LEFT_MARGIN + col * (STEP_W + STEP_GAP), y: TOP_MARGIN + row * ROW_H },
          data: {
            label: step.name,
            status: stepStatus,
            agent: step.agent,
            duration: step.duration_ms ? `${(step.duration_ms / 1000).toFixed(1)}s` : undefined,
          },
          draggable: false,
        });

        // Edge from previous step
        if (col === 0) {
          es.push({
            id: `e-${exec.id}-label-0`,
            source: `label-${exec.id}`,
            target: nodeId,
            type: 'workflow',
            animated: stepStatus === 'active',
          });
        } else {
          const prevId = `${exec.id}-step-${col - 1}`;
          es.push({
            id: `e-${exec.id}-${col - 1}-${col}`,
            source: prevId,
            target: nodeId,
            type: 'workflow',
            animated: stepStatus === 'active',
          });
        }
      });
    });

    return { nodes: ns, edges: es };
  }, [executions]);

  if (nodes.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <p className="text-xs text-arc-text-3">No active workflows</p>
          <p className="text-[10px] text-arc-text-3 mt-1">Launch a workflow from the catalog</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full" style={{ minHeight: 200 }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        fitViewOptions={{ padding: 0.15 }}
        panOnDrag
        zoomOnScroll={false}
        zoomOnDoubleClick={false}
        nodesDraggable={false}
        nodesConnectable={false}
        proOptions={{ hideAttribution: true }}
        style={{ background: 'transparent' }}
      >
        <Background color="var(--arc-border-1)" gap={20} size={0.5} />
      </ReactFlow>
    </div>
  );
}
