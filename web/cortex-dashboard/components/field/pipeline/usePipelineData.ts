'use client';

import { useMemo } from 'react';
import type { Node, Edge } from '@xyflow/react';

const STAGES = ['classify', 'plan', 'dispatch', 'execute', 'complete'] as const;
type Stage = typeof STAGES[number];

interface TaskExecution {
  execution_id: string;
  status: string;
  plan_id?: string;
  tasks?: Array<{
    task_id: string;
    status: string;
    stage?: string;
  }>;
  summary?: string;
}

export interface StageNodeData {
  label: string;
  stage: Stage;
  progress: number;
  status: 'pending' | 'active' | 'complete' | 'failed';
  executionId: string;
  [key: string]: unknown;
}

function inferStageProgress(execution: TaskExecution, stage: Stage): { progress: number; status: StageNodeData['status'] } {
  const statusMap: Record<string, number> = {
    pending: 0,
    classifying: 1,
    planning: 2,
    dispatching: 3,
    executing: 4,
    completed: 5,
    failed: -1,
  };

  const execStatus = execution.status?.toLowerCase() || 'pending';
  const stageIdx = STAGES.indexOf(stage);
  const execIdx = statusMap[execStatus] ?? 0;

  if (execStatus === 'failed') {
    // Mark the current stage as failed, previous as complete
    if (stageIdx < Math.abs(execIdx)) return { progress: 100, status: 'complete' };
    if (stageIdx === Math.abs(execIdx)) return { progress: 50, status: 'failed' };
    return { progress: 0, status: 'pending' };
  }

  if (stageIdx < execIdx) return { progress: 100, status: 'complete' };
  if (stageIdx === execIdx) return { progress: 50, status: 'active' };
  return { progress: 0, status: 'pending' };
}

export function usePipelineData(executions: TaskExecution[]): { nodes: Node<StageNodeData>[]; edges: Edge[] } {
  return useMemo(() => {
    const nodes: Node<StageNodeData>[] = [];
    const edges: Edge[] = [];

    const ROW_HEIGHT = 70;
    const COL_WIDTH = 80;
    const X_START = 20;
    const Y_START = 20;

    // Limit to 6 most recent executions to avoid overflow
    const visible = executions.slice(0, 6);

    visible.forEach((exec, rowIdx) => {
      const y = Y_START + rowIdx * ROW_HEIGHT;

      STAGES.forEach((stage, colIdx) => {
        const nodeId = `${exec.execution_id}-${stage}`;
        const { progress, status } = inferStageProgress(exec, stage);

        nodes.push({
          id: nodeId,
          type: 'stage',
          position: { x: X_START + colIdx * COL_WIDTH, y },
          data: {
            label: stage.charAt(0).toUpperCase() + stage.slice(1),
            stage,
            progress,
            status,
            executionId: exec.execution_id,
          },
          draggable: false,
          selectable: false,
        });

        // Edge from this stage to the next
        if (colIdx < STAGES.length - 1) {
          const nextId = `${exec.execution_id}-${STAGES[colIdx + 1]}`;
          edges.push({
            id: `e-${nodeId}-${nextId}`,
            source: nodeId,
            target: nextId,
            type: 'pipeline',
            animated: status === 'active',
          });
        }
      });
    });

    return { nodes, edges };
  }, [executions]);
}
