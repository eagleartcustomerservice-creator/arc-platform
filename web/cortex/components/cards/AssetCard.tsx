'use client';

interface AssetCardProps {
  data: Record<string, unknown>;
}

const STATE_COLORS: Record<string, string> = {
  captured: 'border-blue-500/30 bg-blue-500/10 text-blue-400',
  mastered: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  activated: 'border-purple-500/30 bg-purple-500/10 text-purple-400',
  distributed: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-400',
  archived: 'border-arc-border-2 bg-arc-bg-3 text-arc-text-3',
};

export function AssetCard({ data }: AssetCardProps) {
  const state = String(data.state ?? 'unknown');
  const colorCls = STATE_COLORS[state] ?? 'border-arc-border-2 bg-arc-bg-3 text-arc-text-2';

  return (
    <div className="rounded-xl border border-arc-border-2 bg-arc-bg-1 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Master Asset</span>
        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${colorCls}`}>
          {state}
        </span>
      </div>
      <p className="text-sm font-medium text-arc-text-1">{String(data.title ?? data.master_id ?? '—')}</p>
      {data.aix_score !== undefined && (
        <div className="mt-2 flex items-center gap-2">
          <span className="text-[11px] text-arc-text-3">AIx Score</span>
          <span className="text-sm font-semibold text-cyan-400">{String(data.aix_score)}</span>
        </div>
      )}
      {data.creator != null && (
        <p className="mt-1 text-[11px] text-arc-text-3">by {String(data.creator)}</p>
      )}
    </div>
  );
}
