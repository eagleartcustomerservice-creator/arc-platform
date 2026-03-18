'use client';

import type { DiscoveryAsset } from '../../lib/discoveryTypes';
import { AssetCard } from './AssetCard';

export function DiscoveryGrid({ assets, isLoading }: { assets: DiscoveryAsset[]; isLoading: boolean }) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden animate-pulse">
            <div className="aspect-[4/3] bg-arc-bg-3" />
            <div className="p-3 space-y-2">
              <div className="h-4 bg-arc-bg-3 rounded w-3/4" />
              <div className="h-3 bg-arc-bg-3 rounded w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (assets.length === 0) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-arc-text-3">No artworks found.</p>
        <p className="text-xs text-arc-text-3 mt-1">Try a different filter or check back later.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {assets.map((asset) => (
        <AssetCard key={asset.master_id} asset={asset} />
      ))}
    </div>
  );
}
