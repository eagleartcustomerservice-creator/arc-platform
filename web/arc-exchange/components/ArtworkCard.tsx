'use client';

import Link from 'next/link';

interface ArtworkCardProps {
  listingId: string;
  title: string;
  artistName?: string;
  sharePrice: number;
  soldShares: number;
  totalShares: number;
  fundingRaisedUsd?: number;
  fundingGoalUsd?: number;
  shareholderCount?: number;
  status: string;
  change24h?: number;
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
  change24h,
}: ArtworkCardProps) {
  const fundingPct = fundingGoalUsd && fundingGoalUsd > 0
    ? Math.min((fundingRaisedUsd ?? 0) / fundingGoalUsd * 100, 100)
    : totalShares > 0 ? (soldShares / totalShares) * 100 : 0;

  const marketCap = sharePrice * totalShares;
  const fmtCap = marketCap >= 1_000_000
    ? `$${(marketCap / 1_000_000).toFixed(1)}M`
    : marketCap >= 1_000
      ? `$${(marketCap / 1_000).toFixed(0)}K`
      : `$${marketCap.toFixed(0)}`;

  const highDemand = totalShares > 0 && fundingPct > 80;

  return (
    <Link
      href={`/artwork/${listingId}`}
      className="block bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4 hover:border-[var(--exchange-accent-border)] transition-colors group relative"
    >
      <div className="aspect-[4/3] bg-arc-bg-3 rounded-[var(--arc-radius-small)] mb-3 flex items-center justify-center relative">
        <span className="text-arc-text-3 text-xs uppercase tracking-wider">Artwork</span>
        {/* Market cap badge */}
        <span className="absolute top-2 right-2 text-[10px] font-medium tabular-nums px-2 py-0.5 rounded-full bg-arc-black/70 text-arc-text-1 backdrop-blur-sm">
          {fmtCap}
        </span>
        {/* High demand badge */}
        {highDemand && (
          <span className="absolute top-2 left-2 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--exchange-accent)] text-white">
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
        <span className="text-xs font-medium text-[var(--exchange-accent)] tabular-nums">
          ${sharePrice.toFixed(2)} / share
        </span>
        <div className="flex items-center gap-1.5">
          {change24h !== undefined && change24h !== 0 && (
            <span className={`text-[10px] tabular-nums font-medium ${change24h > 0 ? 'text-[var(--exchange-accent)]' : 'text-red-400'}`}>
              {change24h > 0 ? '+' : ''}{change24h.toFixed(1)}%
            </span>
          )}
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-arc-bg-3 text-arc-text-3 uppercase tracking-wider">
            {status}
          </span>
        </div>
      </div>

      {/* Funding progress bar */}
      <div className="h-1 bg-arc-bg-3 rounded-full overflow-hidden mb-1.5">
        <div
          className="h-full bg-[var(--exchange-accent)] rounded-full transition-all"
          style={{ width: `${fundingPct}%` }}
        />
      </div>
      <div className="flex items-center justify-between text-[10px] text-arc-text-3">
        <span>{soldShares} / {totalShares} shares</span>
        {shareholderCount !== undefined && (
          <span>{shareholderCount} holder{shareholderCount !== 1 ? 's' : ''}</span>
        )}
      </div>
    </Link>
  );
}
