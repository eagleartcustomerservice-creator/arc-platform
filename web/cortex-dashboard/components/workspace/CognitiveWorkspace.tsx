'use client';

import { useState, useCallback } from 'react';
import { useEventStream } from '@arc/shared/hooks/useEventStream';
import { useGraphData } from './useGraphData';
import { WorkspaceHeader } from './WorkspaceHeader';
import { GraphCanvas } from './GraphCanvas';
import { EntityDetail } from './panels/EntityDetail';
import { MemoryPanel } from './panels/MemoryPanel';
import { PatternPanel } from './panels/PatternPanel';
import { PathFinder } from './panels/PathFinder';
import { ChatAssistant } from './ChatAssistant';

type SidebarTab = 'entity' | 'memory' | 'path';

export function CognitiveWorkspace() {
  const [selectedEntity, setSelectedEntity] = useState<string | null>(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('entity');

  const {
    nodes, edges, loading,
    loadSubgraph, expandNode, highlightPath, clearHighlight,
    setNodes, setEdges,
  } = useGraphData();

  const { connected } = useEventStream();

  const handleSearch = useCallback((entityId: string) => {
    loadSubgraph(entityId);
    setSelectedEntity(entityId);
  }, [loadSubgraph]);

  const handleNodeDoubleClick = useCallback((entityId: string) => {
    expandNode(entityId);
  }, [expandNode]);

  const handleNodeSelect = useCallback((entityId: string | null) => {
    setSelectedEntity(entityId);
    if (entityId) setSidebarTab('entity');
  }, []);

  const handleFindPath = useCallback((fromId: string, toId: string) => {
    highlightPath(fromId, toId);
  }, [highlightPath]);

  const tabs: { key: SidebarTab; label: string }[] = [
    { key: 'entity', label: 'Entity' },
    { key: 'memory', label: 'Memory' },
    { key: 'path', label: 'Path' },
  ];

  return (
    <div className="flex flex-col h-full w-full bg-arc-bg-1 overflow-hidden">
      <WorkspaceHeader
        sseConnected={connected}
        loading={loading}
        onSearch={handleSearch}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Canvas area (80%) */}
        <div className="flex-[4] min-w-0 min-h-0">
          {nodes.length > 0 ? (
            <GraphCanvas
              nodes={nodes}
              edges={edges}
              onNodeDoubleClick={handleNodeDoubleClick}
              onNodeSelect={handleNodeSelect}
              setNodes={setNodes}
              setEdges={setEdges}
            />
          ) : (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <div className="relative w-32 h-32 mx-auto mb-4">
                  <div className="absolute inset-0 rounded-full border border-arc-border-1 opacity-40" />
                  <div className="absolute inset-[20%] rounded-full border border-arc-border-1 opacity-30" />
                  <div className="absolute inset-[40%] rounded-full border border-arc-gold-border opacity-20" />
                  <div className="absolute inset-[46%] rounded-full bg-arc-gold-dim" />
                </div>
                <p className="text-sm text-arc-text-2">Knowledge Graph</p>
                <p className="text-xs text-arc-text-3 mt-1">Search for an entity ID to visualize its graph</p>
                <p className="text-[10px] text-arc-text-3 mt-0.5">Double-click nodes to expand neighbors</p>
              </div>
            </div>
          )}
        </div>

        {/* Right sidebar (20%) */}
        <div className="w-80 shrink-0 border-l border-arc-border-1 bg-arc-bg-2/40 flex flex-col overflow-hidden">
          {/* Tab bar */}
          <div className="flex border-b border-arc-border-1 shrink-0">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setSidebarTab(tab.key)}
                className={[
                  'flex-1 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider transition-colors',
                  sidebarTab === tab.key
                    ? 'text-arc-gold-1 border-b-2 border-arc-gold-1 bg-arc-gold-dim/20'
                    : 'text-arc-text-3 hover:text-arc-text-2',
                ].join(' ')}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <div className="flex-1 overflow-y-auto min-h-0">
            {sidebarTab === 'entity' && <EntityDetail entityId={selectedEntity} />}
            {sidebarTab === 'memory' && <MemoryPanel contextEntityId={selectedEntity ?? undefined} />}
            {sidebarTab === 'path' && (
              <div className="flex flex-col h-full">
                <PathFinder
                  onFindPath={handleFindPath}
                  onClear={clearHighlight}
                  selectedEntityId={selectedEntity ?? undefined}
                />
                <div className="flex-1 border-t border-arc-border-1 overflow-y-auto">
                  <PatternPanel />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Chat assistant bar */}
      <ChatAssistant contextEntityId={selectedEntity ?? undefined} />
    </div>
  );
}
