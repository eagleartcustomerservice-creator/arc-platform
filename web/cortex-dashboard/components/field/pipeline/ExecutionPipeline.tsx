'use client';

import { useCallback } from 'react';
import { ReactFlow, Background, type NodeTypes, type EdgeTypes } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { CortexEvent } from '@arc/shared/hooks/useEventStream';
import { PanelContainer } from '../shared/PanelContainer';
import { StageNode } from './StageNode';
import { PipelineEdge } from './PipelineEdge';
import { usePipelineData } from './usePipelineData';

const nodeTypes: NodeTypes = {
  stage: StageNode,
};

const edgeTypes: EdgeTypes = {
  pipeline: PipelineEdge,
};

interface ExecutionPipelineProps {
  executions: Array<Record<string, unknown>>;
  latestEvent: CortexEvent | null;
}

export function ExecutionPipeline({ executions, latestEvent }: ExecutionPipelineProps) {
  const { nodes, edges } = usePipelineData(executions as never[]);

  const hasExecutions = nodes.length > 0;

  return (
    <PanelContainer title="Execution Pipeline" className="h-full flex flex-col">
      <div className="flex-1 min-h-0 relative" style={{ minHeight: 200 }}>
        {hasExecutions ? (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            panOnDrag={false}
            zoomOnScroll={false}
            zoomOnDoubleClick={false}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            proOptions={{ hideAttribution: true }}
            style={{ background: 'transparent' }}
          >
            <Background color="var(--arc-border-1)" gap={20} size={0.5} />
          </ReactFlow>
        ) : (
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <div className="flex justify-center gap-2 mb-3">
                {['Classify', 'Plan', 'Dispatch', 'Execute', 'Complete'].map((stage) => (
                  <div
                    key={stage}
                    className="w-14 h-10 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 flex items-center justify-center"
                  >
                    <span className="text-[8px] font-semibold uppercase tracking-wider text-arc-text-3">
                      {stage}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-arc-text-3">No active executions</p>
              <p className="text-[10px] text-arc-text-3 mt-1">Tasks will appear here as pipelines when dispatched</p>
            </div>
          </div>
        )}
      </div>
    </PanelContainer>
  );
}
