'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { api } from '@arc/shared/lib/api-client';
import { PortfolioChart } from '../../components/PortfolioChart';
import { HoldingsTable } from '../../components/HoldingsTable';
import { SectionHeader } from '../../components/SectionHeader';
import { LoadingSpinner } from '@arc/shared/components/LoadingSpinner';

interface Holding {
  listing_id: string;
  title: string;
  shares: number;
  avg_cost: number;
  current_price: number;
  [key: string]: unknown;
}

export default function PortfolioPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace('/login');
    }
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    if (!isAuthenticated) return;
    async function load() {
      try {
        const res = await api.exchange.getMyHoldings();
        const arr = Array.isArray(res) ? res : (res as { items?: Holding[] })?.items ?? [];
        setHoldings(arr.map((h: Record<string, unknown>) => ({
          listing_id: String(h.listing_id ?? ''),
          title: String(h.title ?? h.artwork_title ?? 'Unknown'),
          shares: Number(h.shares ?? h.quantity ?? 0),
          avg_cost: Number(h.avg_cost ?? h.average_cost ?? 0),
          current_price: Number(h.current_price ?? h.share_price ?? 0),
        })));
      } catch {
        // Silent
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [isAuthenticated]);

  if (isLoading || !isAuthenticated) return null;

  const totalValue = holdings.reduce((s, h) => s + h.current_price * h.shares, 0);
  const totalCost = holdings.reduce((s, h) => s + h.avg_cost * h.shares, 0);
  const totalGain = totalValue - totalCost;
  const gainPct = totalCost > 0 ? (totalGain / totalCost) * 100 : 0;
  const chartHoldings = holdings.map((h) => ({ title: h.title, value: h.current_price * h.shares }));

  return (
    <div className="max-w-[1440px] mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-8">
      <SectionHeader
        title="Portfolio"
        subtitle="Your fractional art holdings, performance, and dividend income."
      />

      {loading ? (
        <div className="flex items-center justify-center min-h-[40vh]"><LoadingSpinner size="lg" /></div>
      ) : holdings.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-sm text-arc-text-2 mb-2">You don&apos;t have any holdings yet.</p>
          <p className="text-xs text-arc-text-3 mb-4">Browse the exchange to discover artworks and purchase your first fractional shares.</p>
          <Link href="/discover" className="text-sm text-[var(--exchange-accent)] hover:underline">Browse artworks to get started</Link>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Portfolio narrative */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
            <div className="flex items-baseline gap-4 flex-wrap">
              <div>
                <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Portfolio Value</p>
                <p className="text-2xl font-bold text-arc-text-1 tabular-nums">${totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              </div>
              <div>
                <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Total Return</p>
                <p className={`text-lg font-semibold tabular-nums ${totalGain >= 0 ? 'text-[var(--exchange-accent)]' : 'text-red-400'}`}>
                  {totalGain >= 0 ? '+' : ''}${totalGain.toFixed(2)} ({gainPct >= 0 ? '+' : ''}{gainPct.toFixed(1)}%)
                </p>
              </div>
              <div>
                <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Holdings</p>
                <p className="text-lg font-semibold text-arc-text-1">{holdings.length} artwork{holdings.length !== 1 ? 's' : ''}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1">
              <PortfolioChart holdings={chartHoldings} totalValue={totalValue} />
            </div>
            <div className="lg:col-span-2">
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Holdings</h3>
                <HoldingsTable holdings={holdings} />
              </div>
            </div>
          </div>

          {/* Dividend income section */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-2">Dividend Income</h3>
            <p className="text-xs text-arc-text-2 leading-relaxed">
              Revenue from exhibition loans, licensing deals, and print sales for your held artworks
              will appear here when distributed. Dividends are paid pro-rata based on your share ownership
              at the time of distribution.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
