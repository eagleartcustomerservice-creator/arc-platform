'use client';

interface ShareFundingBarProps {
  soldShares: number;
  totalShares: number;
  fundingRaisedUsd: number;
  fundingGoalUsd: number;
}

export function ShareFundingBar({ soldShares, totalShares, fundingRaisedUsd, fundingGoalUsd }: ShareFundingBarProps) {
  const pct = totalShares > 0 ? Math.min((soldShares / totalShares) * 100, 100) : 0;
  const nearComplete = pct >= 90;

  return (
    <div>
      <div className="flex items-center justify-between text-xs text-arc-text-3 mb-1">
        <span className="tabular-nums">${fundingRaisedUsd.toLocaleString()} raised</span>
        <span className="tabular-nums">${fundingGoalUsd.toLocaleString()} goal</span>
      </div>
      <div className="h-2 bg-arc-bg-3 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            nearComplete ? 'bg-amber-400' : 'bg-[var(--exchange-accent)]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-xs text-arc-text-3 mt-1 tabular-nums">
        {soldShares.toLocaleString()} / {totalShares.toLocaleString()} shares ({pct.toFixed(1)}%)
      </p>
    </div>
  );
}
