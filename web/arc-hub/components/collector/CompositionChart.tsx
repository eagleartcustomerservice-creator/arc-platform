'use client';

import { DonutChart } from '@arc/shared/components';
import type { CompositionEntry } from '../../lib/collectorTypes';

const EDITION_LABELS: Record<string, string> = {
  open: 'Open',
  limited: 'Limited',
  master: 'Master',
};

export function CompositionChart({ composition }: { composition: CompositionEntry[] }) {
  const data = composition.map((c) => ({
    label: EDITION_LABELS[c.edition_type] ?? c.edition_type,
    value: c.count,
  }));

  const total = data.reduce((s, d) => s + d.value, 0);

  if (data.length === 0) {
    return <p className="text-xs text-arc-text-3 py-8 text-center">No tokens in portfolio.</p>;
  }

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
      <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Collection Composition</h3>
      <div className="flex items-center justify-center">
        <DonutChart data={data} size={180} centerLabel="Tokens" centerValue={total.toString()} />
      </div>
    </div>
  );
}
