'use client';

import Link from 'next/link';
import { ShareFundingBar } from './ShareFundingBar';

interface ArtworkCardProps {
  listingId: string;
  title: string;
  artistName?: string;
  sharePrice: number;
  soldShares: number;
  totalShares: number;
  fundingRaisedUsd: number;
  fundingGoalUsd: number;
  shareholderCount: number;
  status: string;
}

export function ArtworkCard({
  listingId,
  title,
  artistName,
  sharePrice,
  soldShares,
  totalShares,
  fundingRaisedUsd,
  fundingGoalUsd,
  shareholderCount,
  status,
}: ArtworkCardProps) {
  const marketCap = sharePrice * totalShares;
  const fmtCap = marketCap >= 1_000_000
    ? `$${(marketCap / 1_000_000).toFixed(2)}M`
    : marketCap >= 1_000
      ? `$${(marketCap / 1_000).toFixed(1)}K`
      : `$${marketCap.toFixed(0)}`;
  const soldPct = totalShares > 0 ? (soldShares / totalShares) * 100 : 0;
  const highDemand = soldPct >= 80;

  return (
    <Link
      href={`/artwork/${listingId}`}
      className="block bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4 hover:border-[var(--exchange-accent-border)] transition-colors group"
    >
      {/* Placeholder art area */}
      <div className="relative aspect-[4/3] bg-arc-bg-3 rounded-[var(--arc-radius-small)] mb-3 flex items-center justify-center overflow-hidden">
        <span className="text-arc-text-3 text-xs uppercase tracking-wider">Artwork</span>
        {/* Market cap badge */}
        <span className="absolute top-2 right-2 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums bg-arc-bg-1/80 backdrop-blur-sm border border-arc-border-1 rounded-full text-arc-text-2">
          {fmtCap}
        </span>
        {/* High demand badge */}
        {highDemand && (
          <span className="absolute top-2 left-2 px-1.5 py-0.5 text-[10px] font-semibold bg-[var(--exchange-accent-dim)] border border-[var(--exchange-accent-border)] rounded-full text-[var(--exchange-accent)]">
            High Demand
          </span>
        )}
      </div>

      <h3 className="text-sm font-semibold text-arc-text-1 group-hover:text-[var(--exchange-accent)] transition-colors truncate">
        {title}
      </h3>
      {artistName && (
        <p className="text-xs text-arc-text-3 mt-0.5 truncate">{artistName}</p>
      )}

      <div className="flex items-center justify-between mt-2 mb-3">
        <span className="text-xs font-medium text-[var(--exchange-accent)] tabular-nums">${sharePrice.toFixed(2)} / share</span>
        <span className={`text-[10px] px-1.5 py-0.5 rounded-full uppercase tracking-wider ${
          status === 'active'
            ? 'bg-[var(--exchange-accent-dim)] text-[var(--exchange-accent)]'
            : status === 'fully_funded'
              ? 'bg-blue-500/10 text-blue-400'
              : 'bg-arc-bg-3 text-arc-text-3'
        }`}>
          {status.replace(/_/g, ' ')}
        </span>
      </div>

      <ShareFundingBar
        soldShares={soldShares}
        totalShares={totalShares}
        fundingRaisedUsd={fundingRaisedUsd}
        fundingGoalUsd={fundingGoalUsd}
      />

      <div className="flex items-center justify-between mt-2">
        <p className="text-[10px] text-arc-text-3">
          {shareholderCount} shareholder{shareholderCount !== 1 ? 's' : ''}
        </p>
        {totalShares - soldShares > 0 && status === 'active' && (
          <p className="text-[10px] text-arc-text-3 tabular-nums">
            {(totalShares - soldShares).toLocaleString()} shares left
          </p>
        )}
      </div>
    </Link>
  );
}
