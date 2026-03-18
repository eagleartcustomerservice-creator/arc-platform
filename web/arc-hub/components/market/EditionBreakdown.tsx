'use client';

import { DonutChart } from '@arc/shared/components';
import type { EditionDistribution } from '../../lib/marketTypes';

const EDITION_LABELS: Record<string, string> = {
  open: 'Open Edition',
  limited: 'Limited Edition',
  master: 'Master Edition',
};

export function EditionBreakdown({ editions }: { editions: EditionDistribution[] }) {
  const data = editions.map((e) => ({
    label: EDITION_LABELS[e.edition_type] ?? e.edition_type,
    value: e.count,
  }));

  const total = data.reduce((s, d) => s + d.value, 0);

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
      <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Edition Distribution</h3>
      {data.length === 0 ? (
        <p className="text-xs text-arc-text-3 py-8 text-center">No token data available.</p>
      ) : (
        <div className="flex items-center justify-center">
          <DonutChart
            data={data}
            size={180}
            centerLabel="Total"
            centerValue={total.toLocaleString()}
          />
        </div>
      )}
    </div>
  );
}
