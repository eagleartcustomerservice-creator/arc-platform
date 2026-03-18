'use client';

import { memo } from 'react';
import { BaseEdge, getStraightPath, type EdgeProps } from '@xyflow/react';

function WorkflowEdgeComponent(props: EdgeProps) {
  const { sourceX, sourceY, targetX, targetY, animated } = props;

  const [edgePath] = getStraightPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
  });

  return (
    <>
      <BaseEdge
        {...props}
        path={edgePath}
        style={{
          stroke: animated ? 'var(--arc-gold-border)' : 'var(--arc-border-1)',
          strokeWidth: 1.5,
        }}
      />
      {animated && (
        <circle r="2.5" fill="var(--arc-gold-1)">
          <animateMotion dur="1.2s" repeatCount="indefinite" path={edgePath} />
        </circle>
      )}
    </>
  );
}

export const WorkflowEdge = memo(WorkflowEdgeComponent);
