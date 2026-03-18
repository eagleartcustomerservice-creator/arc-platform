'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { api } from '@arc/shared/lib/api-client';

interface TickerItem {
  label: string;
  price: number;
  change: number;
}

export function MarketTicker() {
  const pathname = usePathname();
  const [items, setItems] = useState<TickerItem[]>([]);

  useEffect(() => {
    let mounted = true;

    async function fetchStats() {
      try {
        const stats = await api.exchange.getMarketStatistics();
        if (!mounted) return;
        const listings = await api.exchange.getActiveListings();
        if (!mounted) return;

        const tickerItems: TickerItem[] = [
          { label: 'Market Cap', price: stats.total_market_cap_usd ?? 0, change: 0 },
          { label: '24h Volume', price: stats.volume_24h_usd ?? 0, change: 0 },
          { label: 'Active Listings', price: stats.active_listings ?? 0, change: 0 },
        ];

        const arr = Array.isArray(listings) ? listings : listings?.items ?? [];
        for (const l of arr.slice(0, 6)) {
          tickerItems.push({
            label: l.title ?? l.listing_id?.slice(0, 8) ?? 'Unknown',
            price: l.share_price ?? l.price_per_share ?? 0,
            change: l.change_24h ?? 0,
          });
        }
        setItems(tickerItems);
      } catch {
        // Silently fail — ticker is non-essential
      }
    }

    fetchStats();
    const interval = setInterval(fetchStats, 30_000);
    return () => { mounted = false; clearInterval(interval); };
  }, []);

  if (pathname === '/login' || items.length === 0) return null;

  const formatVal = (v: number) => {
    if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
    if (v >= 1_000) return `$${(v / 1_000).toFixed(1)}K`;
    if (v === Math.floor(v) && v < 1000) return String(v);
    return `$${v.toFixed(2)}`;
  };

  return (
    <div className="border-b border-arc-border-1 bg-arc-bg-1/60 overflow-hidden">
      <div className="flex items-center gap-6 px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] h-8 max-w-[1440px] mx-auto animate-[ticker_30s_linear_infinite] whitespace-nowrap">
        {[...items, ...items].map((item, i) => (
          <span key={i} className="flex items-center gap-1.5 text-xs shrink-0">
            <span className="text-arc-text-3 font-medium">{item.label}</span>
            <span className="text-arc-text-1 tabular-nums font-medium">{formatVal(item.price)}</span>
            {item.change !== 0 && (
              <span className={`tabular-nums font-medium ${item.change > 0 ? 'text-[var(--exchange-accent)]' : 'text-red-400'}`}>
                {item.change > 0 ? '+' : ''}{item.change.toFixed(1)}%
              </span>
            )}
          </span>
        ))}
      </div>
      <style jsx>{`
        @keyframes ticker {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
      `}</style>
    </div>
  );
}
