'use client';

import type { ExhibitionRecord } from '../../lib/assetIntelTypes';

const STATUS_COLORS: Record<string, string> = {
  on_display: 'text-arc-success',
  approved: 'text-arc-gold-1',
  pending_approval: 'text-arc-warning',
  returned: 'text-arc-text-3',
  shipped_to_venue: 'text-arc-info',
  cancelled: 'text-arc-danger',
};

function formatUsd(n: number | null): string {
  if (n == null) return '\u2014';
  return `$${n.toLocaleString()}`;
}

export function ExhibitionList({ exhibitions }: { exhibitions: ExhibitionRecord[] }) {
  if (exhibitions.length === 0) {
    return <p className="text-xs text-arc-text-3 py-8 text-center">No exhibition history.</p>;
  }

  return (
    <div className="space-y-3">
      {exhibitions.map((ex) => {
        const statusColor = STATUS_COLORS[ex.loan_status] ?? 'text-arc-text-3';
        return (
          <div key={ex.loan_id} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-medium text-arc-text-1 truncate">{ex.exhibition_name ?? 'Untitled Exhibition'}</h4>
                <p className="text-xs text-arc-text-3 mt-0.5">{ex.borrower_institution ?? 'Unknown institution'}</p>
              </div>
              <span className={`text-[0.625rem] font-semibold uppercase tracking-wider ${statusColor} shrink-0`}>
                {ex.loan_status.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="flex items-center gap-4 mt-2 text-[0.625rem] text-arc-text-3">
              {ex.exhibition_start_date && <span>{ex.exhibition_start_date.slice(0, 10)}</span>}
              {ex.exhibition_end_date && <span>to {ex.exhibition_end_date.slice(0, 10)}</span>}
              <span className="text-arc-gold-1">{formatUsd(ex.exhibition_fee_usd)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
