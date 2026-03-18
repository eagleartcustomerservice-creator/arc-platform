'use client';

import { useState } from 'react';
import { useEventStream } from '@arc/shared/hooks/useEventStream';
import { useWorldData } from './useWorldData';
import { WorldHeader } from './WorldHeader';
import { ScoreDashboard } from './ScoreDashboard';
import { MomentumPanel } from './MomentumPanel';
import { LiquidityPanel } from './LiquidityPanel';
import { TrendExplorer } from './TrendExplorer';
import { EntityInspector } from './EntityInspector';
import { ScoreCompare } from './ScoreCompare';

export function WorldModel() {
  const [timeWindow, setTimeWindow] = useState('30d');
  const [selectedEntity, setSelectedEntity] = useState<string | null>(null);
  const [inspectEntity, setInspectEntity] = useState<string | null>(null);

  const { topArtists, mostLiquid } = useWorldData();
  const { connected } = useEventStream();

  const handleEntitySelect = (entityId: string) => {
    setSelectedEntity(entityId);
    setInspectEntity(entityId);
  };

  return (
    <div className="flex flex-col h-full w-full bg-arc-bg-1 overflow-hidden relative">
      <WorldHeader
        sseConnected={connected}
        timeWindow={timeWindow}
        onTimeWindowChange={setTimeWindow}
      />

      {/* Score Dashboard */}
      <div className="px-3 pt-3 shrink-0">
        <ScoreDashboard entityId={selectedEntity} />
      </div>

      {/* Main content: leaderboards + trend explorer */}
      <div className="flex-1 flex gap-3 px-3 py-3 min-h-0 overflow-hidden">
        {/* Left: Leaderboards */}
        <div className="w-72 shrink-0 flex flex-col gap-3 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto">
            <MomentumPanel artists={topArtists} onSelect={handleEntitySelect} />
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            <LiquidityPanel artworks={mostLiquid} onSelect={handleEntitySelect} />
          </div>
        </div>

        {/* Center: Trend explorer + Score compare */}
        <div className="flex-1 flex flex-col gap-3 min-w-0 min-h-0">
          <div className="flex-[2] min-h-0">
            <TrendExplorer defaultEntityId={selectedEntity ?? undefined} timeWindow={timeWindow} />
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            <ScoreCompare initialEntityA={selectedEntity ?? undefined} />
          </div>
        </div>
      </div>

      {/* Entity Inspector slide-out */}
      <EntityInspector entityId={inspectEntity} onClose={() => setInspectEntity(null)} />
    </div>
  );
}
