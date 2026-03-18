'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import { SectionHeader } from '../../components/SectionHeader';

interface Trade {
  trade_id: string;
  listing_id: string;
  title?: string;
  side: string;
  shares: number;
  price_per_share: number;
  total_value: number;
  platform_fee: number;
  settled_at: string;
}

export default function TradesPage() {
  const [trades, setTrades] = useState<Trade[]>([]);

  useEffect(() => {
    request<any>('/ops/marketplace/trades', { unwrapData: false })
      .then((r) => setTrades(r?.data ?? r?.trades ?? []))
      .catch(() => {});
  }, []);

  const totalVolume = trades.reduce((s, t) => s + (t.total_value || 0), 0);
  const totalFees = trades.reduce((s, t) => s + (t.platform_fee || 0), 0);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Trade History"
        subtitle="Complete record of all executed trades on your account."
      />

      {/* Summary */}
      {trades.length > 0 && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
          <div className="flex items-baseline gap-6 flex-wrap text-sm">
            <div>
              <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Total Trades</p>
              <p className="text-lg font-bold text-arc-text-1 tabular-nums">{trades.length}</p>
            </div>
            <div>
              <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Total Volume</p>
              <p className="text-lg font-bold text-arc-text-1 tabular-nums">${totalVolume.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            </div>
            <div>
              <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Total Fees Paid</p>
              <p className="text-lg font-bold text-arc-text-1 tabular-nums">${totalFees.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            </div>
          </div>
        </div>
      )}

      {trades.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-sm text-arc-text-2 mb-1">No trades yet.</p>
          <p className="text-xs text-arc-text-3">Your executed trades will appear here once you buy or sell shares on the exchange.</p>
        </div>
      ) : (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-arc-border-1 text-[11px] uppercase tracking-wider text-arc-text-3">
                <th className="text-left px-4 py-2 font-semibold">Artwork</th>
                <th className="text-center px-4 py-2 font-semibold">Side</th>
                <th className="text-right px-4 py-2 font-semibold">Shares</th>
                <th className="text-right px-4 py-2 font-semibold">Price</th>
                <th className="text-right px-4 py-2 font-semibold">Value</th>
                <th className="text-right px-4 py-2 font-semibold">Fee</th>
                <th className="text-right px-4 py-2 font-semibold">Settled</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => (
                <tr key={t.trade_id} className="border-b border-arc-border-1 last:border-0 hover:bg-arc-bg-3/50 transition-colors">
                  <td className="px-4 py-2 text-arc-text-1">{t.title ?? t.listing_id.slice(0, 8)}</td>
                  <td className={`px-4 py-2 text-center text-xs font-semibold ${t.side === 'buy' ? 'text-[var(--exchange-accent)]' : 'text-red-400'}`}>{t.side?.toUpperCase()}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-arc-text-2">{t.shares}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-arc-text-2">${t.price_per_share?.toFixed(2)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-arc-text-1 font-medium">${t.total_value?.toFixed(2)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-arc-text-3">${t.platform_fee?.toFixed(2)}</td>
                  <td className="px-4 py-2 text-right text-xs text-arc-text-3">{t.settled_at ? new Date(t.settled_at).toLocaleDateString() : '--'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
