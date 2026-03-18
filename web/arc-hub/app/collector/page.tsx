'use client';

import { useCollectorIntelligence } from '../../hooks/useCollectorIntelligence';
import { PortfolioSummary } from '../../components/collector/PortfolioSummary';
import { CompositionChart } from '../../components/collector/CompositionChart';
import { HoldingsTable } from '../../components/collector/HoldingsTable';
import { CollectorActivity } from '../../components/collector/CollectorActivity';

export default function CollectorIntelligencePage() {
  const { portfolio, activity, isLoading, error, refresh } = useCollectorIntelligence();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-arc-text-3">Loading your portfolio...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1">Collector Intelligence</h1>
          <p className="text-sm text-arc-text-3 mt-1">Your personal portfolio analytics and insights.</p>
        </div>
        <button
          onClick={refresh}
          disabled={isLoading}
          className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors disabled:opacity-40 px-3 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 hover:border-arc-gold-border"
        >
          Refresh
        </button>
      </div>

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      <PortfolioSummary data={portfolio} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <HoldingsTable holdings={portfolio?.holdings ?? []} />
        </div>
        <CompositionChart composition={portfolio?.composition ?? []} />
      </div>

      <CollectorActivity events={activity} />
    </div>
  );
}
