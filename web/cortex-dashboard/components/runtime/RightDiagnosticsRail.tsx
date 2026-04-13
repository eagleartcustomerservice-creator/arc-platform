'use client';

import { useState } from 'react';
import type { RoutingState, ThresholdState, ModeState, NodeState } from '../../../shared/lib/ptt';
import { ModeStateCard } from './ModeStateCard';
import { RoutingWeightsPanel } from './RoutingWeightsPanel';
import { ThresholdStateCard } from './ThresholdStateCard';

// ─── NodeDetailCard ────────────────────────────────────────────────────────────

function NodeDetailCard({ node }: { node: NodeState }) {
  const statusColor =
    node.status === 'healthy' ? 'text-green-400'
    : node.status === 'offline' ? 'text-red-400'
    : 'text-gray-400';

  return (
    <div className="rounded-lg bg-gray-800/70 border border-gray-700/50 p-3">
      <div className="flex items-center justify-between mb-1.5">
        <p className="text-xs font-semibold text-gray-200 truncate">{node.label}</p>
        <span className={`text-[10px] font-mono ${statusColor}`}>
          {node.status ?? (node.active ? 'active' : 'inactive')}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-[10px] text-gray-600 uppercase tracking-wider">{node.category}</span>
        <div
          className="h-1.5 flex-1 rounded-full bg-gray-700 overflow-hidden"
          title={`emphasis: ${node.emphasis.toFixed(2)}`}
        >
          <div
            className="h-full rounded-full bg-blue-500/70 transition-all duration-300"
            style={{ width: `${(node.emphasis * 100).toFixed(0)}%` }}
          />
        </div>
        <span className="text-[10px] font-mono text-gray-500 w-8 text-right">
          {(node.emphasis * 100).toFixed(0)}%
        </span>
      </div>
    </div>
  );
}

// ─── CollapseButton ────────────────────────────────────────────────────────────

function CollapseButton({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      aria-label={collapsed ? 'Expand diagnostics rail' : 'Collapse diagnostics rail'}
      className={`absolute top-1/2 -translate-y-1/2 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-gray-700 bg-gray-900 text-gray-500 hover:text-gray-200 hover:border-gray-500 transition-colors shadow-sm ${
        collapsed ? 'left-1' : '-left-3'
      }`}
    >
      <svg
        className={`h-3 w-3 transition-transform duration-200 ${collapsed ? 'rotate-180' : ''}`}
        fill="none" viewBox="0 0 12 12" stroke="currentColor" strokeWidth={1.5}
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 3L5 6l3 3" />
      </svg>
    </button>
  );
}

// ─── RightDiagnosticsRail ──────────────────────────────────────────────────────

interface RightDiagnosticsRailProps {
  routingState: RoutingState;
  thresholdState: ThresholdState;
  modeState: ModeState;
  selectedNode?: NodeState;
}

export function RightDiagnosticsRail({
  routingState,
  thresholdState,
  modeState,
  selectedNode,
}: RightDiagnosticsRailProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div
      className={[
        'relative shrink-0 flex flex-col border-l border-gray-700/60',
        'bg-gray-900/80 overflow-y-auto transition-[width] duration-200',
        collapsed ? 'w-8 overflow-hidden border-l-0' : 'w-[280px]',
      ].join(' ')}
      aria-label="PTT Diagnostics Rail"
    >
      <CollapseButton collapsed={collapsed} onToggle={() => setCollapsed(c => !c)} />

      {!collapsed && (
        <div className="flex flex-col gap-3 p-3 min-h-0">
          {/* Header */}
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">
              PTT Diagnostics
            </h2>
            <span className="text-[9px] font-mono text-gray-700 uppercase tracking-wider">
              {modeState.regime}
            </span>
          </div>

          {/* Mode state */}
          <ModeStateCard modeState={modeState} />

          {/* Routing weights */}
          <RoutingWeightsPanel routingState={routingState} />

          {/* Threshold state */}
          <ThresholdStateCard thresholdState={thresholdState} />

          {/* Selected node detail (optional) */}
          {selectedNode && <NodeDetailCard node={selectedNode} />}
        </div>
      )}
    </div>
  );
}
