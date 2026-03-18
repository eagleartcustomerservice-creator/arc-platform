'use client';

import { AssetCard } from './AssetCard';
import { TaskCard } from './TaskCard';
import { FleetCard } from './FleetCard';
import { ScoreCard } from './ScoreCard';

interface ToolCardProps {
  data: Record<string, unknown>;
}

/** Duck-type data keys to pick the right card */
export function ToolCard({ data }: ToolCardProps) {
  // Asset card: has master_id or title + state
  if (data.master_id || (data.title && data.state)) {
    return <AssetCard data={data} />;
  }

  // Task card: has task_id or execution_id + status
  if (data.task_id || data.execution_id || (data.status && data.agent)) {
    return <TaskCard data={data} />;
  }

  // Fleet card: has printer_id or risk_grade or drift_de
  if (data.printer_id || data.risk_grade || data.drift_de !== undefined) {
    return <FleetCard data={data} />;
  }

  // Fallback: generic key-value
  return <ScoreCard data={data} />;
}
