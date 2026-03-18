'use client';

import { useState, useMemo } from 'react';
import { Tabs } from '@arc/shared/components';
import { useMarketData } from '../../hooks/useMarketData';
import { LeaderboardTable } from '../../components/LeaderboardTable';
import { SectionHeader } from '../../components/SectionHeader';

const tabDescriptions: Record<string, string> = {
  artworks: 'Ranked by 24-hour price change. Share price shown as the primary metric.',
  artists: 'Ranked by total portfolio value (sum of market capitalization across all listed works).',
};

export default function LeaderboardPage() {
  const { listings, loading } = useMarketData();
  const [tab, setTab] = useState('artworks');

  const artworkEntries = useMemo(() => {
    return [...listings]
      .sort((a, b) => (b.change_24h ?? 0) - (a.change_24h ?? 0))
      .slice(0, 20)
      .map((l, i) => ({
        rank: i + 1,
        name: l.title ?? 'Untitled',
        metric: l.artist_name ?? 'Unknown Artist',
        value: l.share_price ?? l.price_per_share ?? 0,
        change: l.change_24h,
      }));
  }, [listings]);

  const artistEntries = useMemo(() => {
    const byArtist = new Map<string, { totalValue: number; count: number; avgChange: number }>();
    for (const l of listings) {
      const name = l.artist_name ?? 'Unknown';
      const existing = byArtist.get(name) ?? { totalValue: 0, count: 0, avgChange: 0 };
      existing.totalValue += (l.share_price ?? 0) * (l.total_shares ?? 0);
      existing.count += 1;
      existing.avgChange += l.change_24h ?? 0;
      byArtist.set(name, existing);
    }
    return Array.from(byArtist.entries())
      .map(([name, data]) => ({
        rank: 0,
        name,
        metric: `${data.count} listing${data.count !== 1 ? 's' : ''}`,
        value: data.totalValue,
        change: data.count > 0 ? data.avgChange / data.count : 0,
      }))
      .sort((a, b) => b.value - a.value)
      .map((e, i) => ({ ...e, rank: i + 1 }));
  }, [listings]);

  return (
    <div className="max-w-[1440px] mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-8">
      <SectionHeader
        title="Leaderboard"
        subtitle="Top-performing artworks and artists on the ARC Exchange, ranked by market performance."
      />

      <Tabs
        tabs={[
          { id: 'artworks', label: 'Top Artworks' },
          { id: 'artists', label: 'Top Artists' },
        ]}
        value={tab}
        onChange={setTab}
      />

      <p className="text-xs text-arc-text-3 mt-3 mb-4">{tabDescriptions[tab]}</p>

      <div>
        {loading ? (
          <p className="text-sm text-arc-text-3 text-center py-12">Loading...</p>
        ) : tab === 'artworks' ? (
          <LeaderboardTable entries={artworkEntries} metricLabel="Share Price" />
        ) : (
          <LeaderboardTable entries={artistEntries} metricLabel="Total Value" />
        )}
      </div>
    </div>
  );
}
