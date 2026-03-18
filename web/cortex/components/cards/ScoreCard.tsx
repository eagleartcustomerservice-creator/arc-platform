'use client';

interface ScoreCardProps {
  data: Record<string, unknown>;
}

export function ScoreCard({ data }: ScoreCardProps) {
  const entries = Object.entries(data).filter(
    ([, v]) => v !== null && v !== undefined && typeof v !== 'object'
  );

  if (entries.length === 0) return null;

  return (
    <div className="rounded-xl border border-arc-border-2 bg-arc-bg-1 p-3">
      <span className="mb-2 block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Details</span>
      <div className="space-y-1.5">
        {entries.map(([key, value]) => (
          <div key={key} className="flex items-center justify-between">
            <span className="text-xs text-arc-text-3">{key.replace(/_/g, ' ')}</span>
            <span className="text-sm font-medium text-arc-text-1">{String(value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
