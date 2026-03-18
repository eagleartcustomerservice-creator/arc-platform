'use client';

import Link from 'next/link';
import { useMarketData } from '../../hooks/useMarketData';
import { FundingCard } from '../../components/FundingCard';
import { SectionHeader } from '../../components/SectionHeader';
import { SkeletonCard } from '@arc/shared/components/Skeleton';

export default function IpoPage() {
  const { listings, loading } = useMarketData();

  const fundingListings = listings.filter(
    (l) => l.status === 'funding' || l.status === 'active' && (l.sold_shares ?? 0) < (l.total_shares ?? 1),
  );

  return (
    <div className="max-w-[1440px] mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-8">
      <SectionHeader
        title="Active Funding Rounds"
        subtitle="Invest early in fractionalized artworks during their initial public offering. Purchase shares at the set IPO price before secondary market trading begins."
      />

      {/* Educational panel */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5 mb-8">
        <h3 className="text-sm font-semibold text-arc-text-1 mb-3">What is an Art IPO?</h3>
        <p className="text-xs text-arc-text-2 leading-relaxed mb-4">
          An Art IPO (Initial Public Offering) is the first time an artwork&apos;s fractional shares are offered to investors.
          The artwork is divided into a fixed number of shares at a set price per share. Investors purchase shares directly
          during the funding round. Once the funding goal is reached, shares become tradeable on the secondary market.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <p className="text-[10px] text-arc-text-3 uppercase tracking-wider mb-1">Investor Protections</p>
            <p className="text-xs text-arc-text-2">If the minimum funding threshold is not met, all investments are returned in full.</p>
          </div>
          <div>
            <p className="text-[10px] text-arc-text-3 uppercase tracking-wider mb-1">No IPO Fees</p>
            <p className="text-xs text-arc-text-2">Shares purchased during an IPO incur no transaction fees. The 2.5% fee applies only to secondary trades.</p>
          </div>
          <div>
            <p className="text-[10px] text-arc-text-3 uppercase tracking-wider mb-1">How to Participate</p>
            <p className="text-xs text-arc-text-2">Select a funding round below, review the artwork details, and purchase shares at the listed price.</p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 3 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {fundingListings.map((l) => (
            <FundingCard
              key={l.listing_id}
              listingId={l.listing_id}
              title={l.title ?? 'Untitled'}
              artistName={l.artist_name}
              sharePrice={l.share_price ?? l.price_per_share ?? 0}
              fundingRaisedUsd={l.funding_raised_usd ?? 0}
              fundingGoalUsd={l.funding_goal_usd ?? 0}
              totalShares={l.total_shares ?? 100}
              soldShares={l.sold_shares ?? 0}
              investorCount={l.shareholder_count}
            />
          ))}
        </div>
      )}
      {!loading && fundingListings.length === 0 && (
        <div className="text-center py-16">
          <p className="text-sm text-arc-text-2 mb-2">No active funding rounds at this time.</p>
          <p className="text-xs text-arc-text-3 mb-4">New Art IPOs are announced regularly. Browse the secondary market for currently tradeable artworks.</p>
          <Link href="/discover" className="text-xs text-[var(--exchange-accent)] hover:underline">
            Browse Secondary Market
          </Link>
        </div>
      )}
    </div>
  );
}
