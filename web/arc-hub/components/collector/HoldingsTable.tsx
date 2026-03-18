'use client';

import Link from 'next/link';
import type { Holding } from '../../lib/collectorTypes';

function formatUsd(n: number | null): string {
  if (n == null) return '\u2014';
  return `$${n.toLocaleString()}`;
}

const EDITION_BADGES: Record<string, string> = {
  open: 'bg-arc-bg-3 text-arc-text-3',
  limited: 'bg-arc-gold-dim text-arc-gold-1',
  master: 'bg-arc-success-dim text-arc-success',
};

export function HoldingsTable({ holdings }: { holdings: Holding[] }) {
  if (holdings.length === 0) {
    return <p className="text-xs text-arc-text-3 py-8 text-center">No tokens in your portfolio.</p>;
  }

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
      <div className="px-4 py-3 border-b border-arc-border-1">
        <h3 className="text-sm font-semibold text-arc-text-1">Holdings ({holdings.length})</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-arc-border-1 text-arc-text-3 text-[0.6875rem] uppercase tracking-wider">
              <th className="px-4 py-2 text-left font-medium">Artwork</th>
              <th className="px-4 py-2 text-left font-medium">Artist</th>
              <th className="px-4 py-2 text-center font-medium">Edition</th>
              <th className="px-4 py-2 text-right font-medium">Value</th>
            </tr>
          </thead>
          <tbody>
            {holdings.map((h) => (
              <tr key={h.token_id} className="border-b border-arc-border-1 hover:bg-arc-bg-2/50 transition-colors">
                <td className="px-4 py-2">
                  <Link href={`/asset/${h.master_id}`} className="text-arc-text-1 hover:text-arc-gold-1 transition-colors font-medium truncate block max-w-[200px]">
                    {h.title}
                  </Link>
                </td>
                <td className="px-4 py-2 text-arc-text-2 truncate max-w-[150px]">{h.creator_name ?? '\u2014'}</td>
                <td className="px-4 py-2 text-center">
                  <span className={`px-2 py-0.5 rounded-full text-[0.5625rem] font-semibold uppercase ${EDITION_BADGES[h.edition_type] ?? 'bg-arc-bg-3 text-arc-text-3'}`}>
                    {h.edition_type}
                    {h.edition_number != null && ` #${h.edition_number}`}
                  </span>
                </td>
                <td className="px-4 py-2 text-right text-arc-gold-1 font-medium tabular-nums">{formatUsd(h.price_usd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
