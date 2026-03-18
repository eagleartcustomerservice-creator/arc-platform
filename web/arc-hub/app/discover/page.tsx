'use client';

import { useState } from 'react';
import { useDiscovery } from '../../hooks/useDiscovery';
import { DiscoveryFilters } from '../../components/discover/DiscoveryFilters';
import { DiscoveryGrid } from '../../components/discover/DiscoveryGrid';
import type { DiscoveryTab } from '../../lib/discoveryTypes';

export default function DiscoverPage() {
  const [tab, setTab] = useState<DiscoveryTab>('trending');
  const { assets, isLoading, error, refresh } = useDiscovery(tab, 40);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1">Cultural Discovery</h1>
          <p className="text-sm text-arc-text-3 mt-1">Explore the ARC cultural collection.</p>
        </div>
        <button
          onClick={refresh}
          disabled={isLoading}
          className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors disabled:opacity-40 px-3 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 hover:border-arc-gold-border"
        >
          Refresh
        </button>
      </div>

      <DiscoveryFilters active={tab} onChange={setTab} />

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      <DiscoveryGrid assets={assets} isLoading={isLoading} />
    </div>
  );
}
