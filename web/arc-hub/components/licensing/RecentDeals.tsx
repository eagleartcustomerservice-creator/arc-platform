'use client';

import type { LicensingDeal } from '../../lib/licensingTypes';

const STAGE_COLORS: Record<string, string> = {
  inquiry: 'bg-arc-bg-3 text-arc-text-3',
  negotiation: 'bg-amber-500/10 text-amber-400',
  proposal: 'bg-arc-info-dim text-arc-info',
  active: 'bg-arc-success-dim text-arc-success',
  closed_won: 'bg-arc-gold-dim text-arc-gold-1',
  closed_lost: 'bg-arc-danger-dim text-arc-danger',
};

interface Props {
  deals: LicensingDeal[];
}

export function RecentDeals({ deals }: Props) {
  if (deals.length === 0) {
    return (
      <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-6 text-center">
        <p className="text-sm text-arc-text-3">No recent deals.</p>
      </div>
    );
  }

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-5">
      <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Recent Deals</h3>
      <div className="space-y-2">
        {deals.map((deal) => (
          <div key={deal.deal_id} className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-arc-text-1 truncate">{deal.title ?? 'Untitled Deal'}</p>
              <p className="text-[0.625rem] text-arc-text-3">
                {deal.buyer_name ?? 'Unknown'}
                {' \u00b7 '}
                {new Date(deal.created_at).toLocaleDateString()}
              </p>
            </div>
            <span className={`inline-flex items-center px-2 py-0.5 text-[0.625rem] font-semibold rounded-full ${
              STAGE_COLORS[deal.stage] ?? 'bg-arc-bg-3 text-arc-text-3'
            }`}>
              {deal.stage.replace('_', ' ')}
            </span>
            {deal.deal_value_usd != null && (
              <span className="text-xs font-medium text-arc-text-1">${deal.deal_value_usd.toLocaleString()}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
