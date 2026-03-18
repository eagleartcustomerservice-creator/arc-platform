import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });
export const dynamic = 'force-dynamic';

const COMMUNITY_FEATURES = [
  {
    id: 'collect',
    title: 'Collect',
    description: 'Build your vault of authenticated artworks. Every piece carries an ARC certificate of authenticity.',
    icon: 'M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z',
  },
  {
    id: 'earn',
    title: 'Earn ARCCoin',
    description: 'Earn rewards through collecting, community participation, and artist engagement.',
    icon: 'M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  },
  {
    id: 'verify',
    title: 'Verify',
    description: 'Every ARC token can be independently verified through certificate and provenance data.',
    icon: 'M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z',
  },
  {
    id: 'trade',
    title: 'Trade',
    description: 'Transfer ownership with provenance continuity and transparent listing activity.',
    icon: 'M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5',
  },
];

const DEFAULT_TIERS = [
  { tier: 'original', count: 0 },
  { tier: 'limited', count: 0 },
  { tier: 'open', count: 0 },
  { tier: 'digital', count: 0 },
];

function formatCount(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString('en-US');
}

function formatTier(tier: string): string {
  const code = (tier || '').toLowerCase();
  if (code === 'oe-d') return 'Open';
  if (code === 'le-d') return 'Limited';
  if (code === 'me-d') return 'Master';
  if (code === 'original') return 'Original';
  if (code === 'limited') return 'Limited';
  if (code === 'open') return 'Open';
  if (code === 'digital') return 'Digital';
  return tier || 'Unknown';
}

async function fetchCommunityOverview() {
  try {
    return await api.marketplace.communityOverview(24);
  } catch {
    return null;
  }
}

export default async function UniversePage() {
  const community = await fetchCommunityOverview();
  const error = community ? null : 'Live community data is temporarily unavailable.';

  const metrics = community?.metrics;
  const tiers = (community?.tiers?.length ? community.tiers : DEFAULT_TIERS).slice(0, 4);
  const topArtists = community?.top_artists ?? [];

  return (
    <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
      <header className="text-center mb-16">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-arc-gold-1 mb-3">
          Welcome to
        </p>
        <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold text-arc-text-1 tracking-tight mb-4">
          The ARC Universe
        </h1>
        <p className="text-lg text-arc-text-2 max-w-2xl mx-auto">
          A global community of artists and collectors united by authenticity.
        </p>
      </header>

      {error && (
        <div className="mb-8 px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-16">
        {[
          { label: 'Active Listings', value: formatCount(metrics?.active_listings ?? 0) },
          { label: 'Active Artists', value: formatCount(metrics?.artists_with_active_listings ?? 0) },
          { label: 'Tokens Minted', value: formatCount(metrics?.total_tokens_minted ?? 0) },
          { label: 'Sales (30d)', value: formatCount(metrics?.recent_sales_30d ?? 0) },
        ].map((stat) => (
          <div
            key={stat.label}
            className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 text-center"
          >
            <p className="text-2xl sm:text-3xl font-display font-bold text-arc-text-1 mb-1">
              {stat.value}
            </p>
            <p className="text-[0.75rem] text-arc-text-3 uppercase tracking-wider">{stat.label}</p>
          </div>
        ))}
      </div>

      <section className="mb-16">
        <div className="text-center mb-10">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-arc-gold-1 mb-2">
            Ecosystem
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-arc-text-1 tracking-tight">
            How ARC Works
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {COMMUNITY_FEATURES.map((feature) => (
            <div
              key={feature.id}
              className="group bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 hover:border-arc-border-2 hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)]"
            >
              <div className="w-12 h-12 rounded-full bg-arc-gold-dim border border-arc-gold-border flex items-center justify-center mb-4 group-hover:scale-110 transition-transform duration-[var(--arc-transition-base)]">
                <svg className="w-6 h-6 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={feature.icon} />
                </svg>
              </div>
              <h3 className="text-[0.9375rem] font-semibold text-arc-text-1 mb-2">{feature.title}</h3>
              <p className="text-[0.8125rem] text-arc-text-2 leading-relaxed">{feature.description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-16">
        <div className="text-center mb-10">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-arc-gold-1 mb-2">
            Edition Activity
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-arc-text-1 tracking-tight">
            Active Listings by Tier
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {tiers.map((tier) => (
            <div
              key={`${tier.tier}-${tier.count}`}
              className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 hover:border-arc-border-2 hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)]"
            >
              <div className="inline-block px-3 py-1 text-[0.6875rem] font-semibold uppercase tracking-wider rounded-[var(--arc-radius-small)] mb-4 text-arc-gold-1 bg-arc-gold-dim border border-arc-gold-border">
                {formatTier(tier.tier)}
              </div>
              <p className="text-3xl font-display font-bold text-arc-text-1 mb-1">{formatCount(tier.count)}</p>
              <p className="text-[0.8125rem] text-arc-text-2">Active listings</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-16">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] overflow-hidden">
          <div className="px-5 py-4 border-b border-arc-border-1">
            <h2 className="text-sm font-semibold text-arc-text-1 font-display">Featured Artists (Live)</h2>
          </div>
          <div className="divide-y divide-arc-border-1">
            {(topArtists.length ? topArtists : [{ artist_id: 'none', artist_name: 'No data yet', active_listings: 0 }]).map((artist) => (
              <div key={artist.artist_id} className="px-5 py-3 flex items-center justify-between">
                <p className="text-sm text-arc-text-1">{artist.artist_name}</p>
                <p className="text-xs text-arc-text-3">{formatCount(artist.active_listings)} listings</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="text-center rounded-[var(--arc-radius-card)] bg-gradient-to-br from-arc-bg-2 via-arc-bg-3 to-arc-bg-2 border border-arc-border-1 p-10 sm:p-14">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-arc-text-1 tracking-tight mb-3">
          Join the Universe
        </h2>
        <p className="text-sm text-arc-text-2 max-w-md mx-auto mb-8">
          Whether you create, collect, or simply appreciate, there is a place for you in ARC.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link
            href="/discover"
            className="inline-flex items-center gap-2 px-6 py-3 bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border rounded-[var(--arc-radius-button)] text-sm font-semibold hover:bg-arc-gold-1 hover:text-arc-black transition-all duration-[var(--arc-transition-fast)]"
          >
            Explore Artworks
          </Link>
          <Link
            href="/artists"
            className="inline-flex items-center gap-2 px-6 py-3 text-arc-text-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm font-medium hover:text-arc-text-1 hover:border-arc-border-2 transition-all duration-[var(--arc-transition-fast)]"
          >
            Meet the Artists
          </Link>
        </div>
      </section>
    </div>
  );
}
