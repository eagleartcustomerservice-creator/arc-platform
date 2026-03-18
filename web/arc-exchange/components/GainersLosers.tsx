'use client';

interface Mover {
  title: string;
  price: number;
  change: number;
}

interface GainersLosersProps {
  gainers: Mover[];
  losers: Mover[];
}

export function GainersLosers({ gainers, losers }: GainersLosersProps) {
  const renderList = (items: Mover[], isGainer: boolean) => (
    <div className="space-y-1">
      {items.map((item, i) => (
        <div key={i} className="flex items-center justify-between text-xs py-1 px-2 rounded-[var(--arc-radius-small)] hover:bg-arc-bg-3 transition-colors">
          <span className="text-arc-text-1 truncate flex-1">{item.title}</span>
          <span className="text-arc-text-2 tabular-nums mx-3">${item.price.toFixed(2)}</span>
          <span className={`tabular-nums font-medium ${isGainer ? 'text-[var(--exchange-accent)]' : 'text-red-400'}`}>
            {item.change > 0 ? '+' : ''}{item.change.toFixed(1)}%
          </span>
        </div>
      ))}
      {items.length === 0 && <p className="text-xs text-arc-text-3 text-center py-4">No data</p>}
    </div>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--exchange-accent)] mb-3">Top Gainers</h3>
        {renderList(gainers, true)}
      </div>
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-red-400 mb-3">Top Losers</h3>
        {renderList(losers, false)}
      </div>
    </div>
  );
}
