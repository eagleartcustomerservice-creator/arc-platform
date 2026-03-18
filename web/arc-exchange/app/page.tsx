'use client';

import Link from 'next/link';
import { useMarketData } from '../hooks/useMarketData';
import { MarketStats } from '../components/MarketStats';
import { ArtworkCard } from '../components/ArtworkCard';
import { SectionHeader } from '../components/SectionHeader';
import { TrustBadges } from '../components/TrustBadges';
import { SkeletonKpiRow, SkeletonCard } from '@arc/shared/components/Skeleton';

export default function LandingPage() {
  const { stats, listings, loading } = useMarketData();

  const fmt = (v?: number) => {
    if (v === undefined || v === null) return '--';
    if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
    if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
    return v.toLocaleString();
  };

  return (
    <div className="max-w-[1440px] mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)]">
      {/* ── Hero ── */}
      <section className="relative text-center lg:text-left py-20 lg:py-28 mb-16 overflow-hidden">
        {/* Gradient backdrop */}
        <div className="absolute inset-0 -z-10">
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[400px] bg-[var(--exchange-accent)] opacity-[0.06] rounded-full blur-[120px]" />
        </div>

        {/* Logo — positioned right, hidden on mobile */}
        <div className="absolute right-16 top-16 hidden lg:flex items-center justify-center xl:right-24 xl:top-20">
          <img
            src="/arc-exchange-logo.png"
            alt=""
            aria-hidden="true"
            className="h-[300px] w-auto drop-shadow-[0_0_40px_rgba(16,185,129,0.15)]"
            style={{ clipPath: 'inset(2px 0 0 0)' }}
          />
        </div>

        <div className="max-w-2xl mx-auto lg:mx-0">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--exchange-accent)] mb-4">
          ARC Exchange
        </p>
        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-arc-text-1 font-display mb-5 leading-tight">
          The Art Stock Exchange
        </h1>
        <p className="text-lg text-arc-text-2 max-w-2xl mx-auto lg:mx-0 mb-6">
          Buy, sell, and trade fractional shares in museum-grade fine art.
          Access the art market with the transparency and liquidity of a stock exchange.
        </p>

        {/* Market-scale stat line */}
        <div className="flex items-center justify-center lg:justify-start gap-6 text-sm text-arc-text-3 mb-8 flex-wrap">
          <span><strong className="text-arc-text-1 tabular-nums">{stats?.active_listings ?? '--'}</strong> Listed Artworks</span>
          <span className="hidden sm:inline text-arc-border-2">|</span>
          <span><strong className="text-arc-text-1 tabular-nums">{fmt(stats?.total_market_cap_usd)}</strong> Market Cap</span>
          <span className="hidden sm:inline text-arc-border-2">|</span>
          <span><strong className="text-arc-text-1 tabular-nums">{fmt(stats?.volume_24h_usd)}</strong> 24h Volume</span>
        </div>

        <div className="flex items-center justify-center lg:justify-start gap-4">
          <Link
            href="/discover"
            className="px-8 py-3 text-sm font-semibold rounded-[var(--arc-radius-button)] bg-[var(--exchange-accent)] text-white hover:bg-[var(--exchange-accent-hover)] transition-colors"
          >
            Explore Artworks
          </Link>
          <Link
            href="/about"
            className="px-8 py-3 text-sm font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1 text-arc-text-2 hover:text-arc-text-1 hover:border-arc-border-2 transition-colors"
          >
            How It Works
          </Link>
        </div>
        </div>
      </section>

      {/* ── Market Overview ── */}
      <section className="mb-16">
        <SectionHeader
          title="Market Overview"
          subtitle="Real-time metrics across all listed artworks on the exchange."
          viewAllHref="/market"
          viewAllLabel="Full Market"
        />
        {loading ? (
          <SkeletonKpiRow count={4} />
        ) : (
          <MarketStats
            totalVolume={stats?.volume_24h_usd}
            activeListings={stats?.active_listings}
            totalMarketCap={stats?.total_market_cap_usd}
            trades24h={stats?.total_trades_24h}
          />
        )}
      </section>

      {/* ── How It Works ── */}
      <section className="mb-16">
        <SectionHeader
          title="How It Works"
          subtitle="From discovery to dividends in four steps."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { step: '1', title: 'Discover', desc: 'Browse optically certified, museum-grade artworks curated by experts and authenticated through Chroma Master Studio.' },
            { step: '2', title: 'Invest', desc: 'Purchase fractional shares during an initial offering or on the secondary market. Start with as little as one share.' },
            { step: '3', title: 'Trade', desc: 'Place limit or market orders on the exchange. Track real-time prices, depth charts, and portfolio performance.' },
            { step: '4', title: 'Earn', desc: 'Receive dividend distributions from exhibition loans, licensing deals, and print sales. Vote on governance proposals.' },
          ].map((s) => (
            <div key={s.step} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--exchange-accent-dim)] text-[var(--exchange-accent)] text-sm font-bold border border-[var(--exchange-accent-border)] mb-3">
                {s.step}
              </span>
              <h3 className="text-sm font-semibold text-arc-text-1 mb-1.5">{s.title}</h3>
              <p className="text-xs text-arc-text-2 leading-relaxed">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Value Proposition ── */}
      <section className="mb-16">
        <SectionHeader
          title="Why ARC Exchange"
          subtitle="Art investing, redefined."
        />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
            <h3 className="text-sm font-semibold text-arc-text-1 mb-1.5">Low Minimum Investment</h3>
            <p className="text-xs text-arc-text-2 leading-relaxed">
              Own a stake in a $500,000 painting for the price of a single share. Fractional ownership removes the capital barrier to fine art investing.
            </p>
          </div>
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
            <h3 className="text-sm font-semibold text-arc-text-1 mb-1.5">Liquid Market</h3>
            <p className="text-xs text-arc-text-2 leading-relaxed">
              Trade shares during market hours with real-time order matching. No more waiting years for a private sale — exit your position when you choose.
            </p>
          </div>
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
            <h3 className="text-sm font-semibold text-arc-text-1 mb-1.5">Real Yield</h3>
            <p className="text-xs text-arc-text-2 leading-relaxed">
              Earn dividends from exhibition loans, licensing agreements, and premium print sales. Your art generates revenue while it appreciates.
            </p>
          </div>
        </div>
      </section>

      {/* ── Trust Badges ── */}
      <section className="mb-16">
        <SectionHeader
          title="Built on Trust"
          subtitle="Every layer of the exchange is designed for security, transparency, and regulatory compliance."
        />
        <TrustBadges />
      </section>

      {/* ── Featured Listings ── */}
      <section className="mb-16">
        <SectionHeader
          title="Featured Listings"
          subtitle="Top-performing artworks currently trading on the exchange."
          viewAllHref="/discover"
        />
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {listings.slice(0, 8).map((l) => (
              <ArtworkCard
                key={l.listing_id}
                listingId={l.listing_id}
                title={l.title ?? 'Untitled'}
                artistName={l.artist_name}
                sharePrice={l.share_price ?? l.price_per_share ?? 0}
                soldShares={l.sold_shares ?? 0}
                totalShares={l.total_shares ?? 100}
                fundingRaisedUsd={l.funding_raised_usd}
                fundingGoalUsd={l.funding_goal_usd}
                shareholderCount={l.shareholder_count}
                status={l.status ?? 'active'}
                change24h={l.change_24h}
              />
            ))}
          </div>
        )}
        {!loading && listings.length === 0 && (
          <div className="text-center py-12">
            <p className="text-sm text-arc-text-3">No active listings yet. Check back soon.</p>
          </div>
        )}
      </section>

      {/* ── CTA Footer ── */}
      <section className="mb-16">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] text-center py-12 px-6">
          <h2 className="text-2xl font-bold text-arc-text-1 font-display mb-3">Ready to invest in fine art?</h2>
          <p className="text-sm text-arc-text-2 max-w-lg mx-auto mb-6">
            Join thousands of collectors and investors building diversified art portfolios on the ARC Exchange.
          </p>
          <div className="flex items-center justify-center gap-4">
            <Link
              href="/discover"
              className="px-8 py-3 text-sm font-semibold rounded-[var(--arc-radius-button)] bg-[var(--exchange-accent)] text-white hover:bg-[var(--exchange-accent-hover)] transition-colors"
            >
              Start Investing
            </Link>
            <Link
              href="/ipo"
              className="px-8 py-3 text-sm font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1 text-arc-text-2 hover:text-arc-text-1 hover:border-arc-border-2 transition-colors"
            >
              View Active IPOs
            </Link>
          </div>
        </div>
      </section>

      {/* ── Risk Disclosure ── */}
      <section className="mb-12">
        <p className="text-[10px] text-arc-text-3 leading-relaxed max-w-4xl mx-auto text-center">
          Investing in fractional art shares involves risk, including the potential loss of principal.
          Past performance does not guarantee future results. Share prices are determined by market supply and demand
          and may not reflect the appraised value of the underlying artwork. Liquidity is not guaranteed.
          ARC Exchange does not provide investment advice. Please review the full{' '}
          <Link href="/about" className="underline hover:text-arc-text-2">risk disclosures</Link>{' '}
          before investing.
        </p>
      </section>
    </div>
  );
}
