'use client';

import type { LicensingRight } from '../../lib/licensingTypes';
import { RIGHT_TYPE_LABELS, RIGHT_TYPE_COLORS, TERRITORY_LABELS } from '../../lib/licensingTypes';

interface Props {
  rights: LicensingRight[];
  isLoading: boolean;
}

export function LicensingRightsTable({ rights, isLoading }: Props) {
  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 animate-pulse">
            <div className="flex items-center gap-4">
              <div className="flex-1 space-y-2">
                <div className="h-4 w-1/3 bg-arc-bg-3 rounded" />
                <div className="h-3 w-1/4 bg-arc-bg-2 rounded" />
              </div>
              <div className="h-5 w-20 bg-arc-bg-3 rounded-full" />
              <div className="h-5 w-16 bg-arc-bg-3 rounded" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (rights.length === 0) {
    return (
      <div className="py-12 text-center">
        <p className="text-sm text-arc-text-3">No licensing rights found matching your filters.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {rights.map((right) => (
        <div
          key={right.right_id}
          className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 hover:border-arc-gold-border transition-colors"
        >
          <div className="flex items-center gap-4 flex-wrap">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-arc-text-1">{right.asset_title}</p>
              <p className="text-xs text-arc-text-3 mt-0.5">
                {right.artist_name ?? 'Unknown Artist'}
                {right.organization_name && ` \u00b7 ${right.organization_name}`}
              </p>
            </div>
            <span className={`inline-flex items-center px-2 py-0.5 text-[0.625rem] font-semibold rounded-full ${
              RIGHT_TYPE_COLORS[right.right_type] ?? 'bg-arc-bg-3 text-arc-text-3'
            }`}>
              {RIGHT_TYPE_LABELS[right.right_type] ?? right.right_type}
            </span>
            {right.territory && (
              <span className="text-xs text-arc-text-3">
                {TERRITORY_LABELS[right.territory] ?? right.territory}
              </span>
            )}
            <span className="text-sm font-semibold text-arc-gold-1">
              ${right.base_fee_usd.toLocaleString()}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
