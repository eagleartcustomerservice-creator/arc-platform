'use client';

import Link from 'next/link';

interface FundingCardProps {
  listingId: string;
  title: string;
  artistName?: string;
  sharePrice: number;
  fundingRaisedUsd: number;
  fundingGoalUsd: number;
  totalShares: number;
  soldShares: number;
  daysRemaining?: number;
  investorCount?: number;
}

export function FundingCard({
  listingId,
  title,
  artistName,
  sharePrice,
  fundingRaisedUsd,
  fundingGoalUsd,
  totalShares,
  soldShares,
  daysRemaining,
  investorCount,
}: FundingCardProps) {
  const pct = fundingGoalUsd > 0 ? Math.min((fundingRaisedUsd / fundingGoalUsd) * 100, 100) : 0;
  const sharesRemaining = totalShares - soldShares;
  const minInvestment = sharePrice;

  // Time urgency colors
  const timeColor = daysRemaining !== undefined
    ? daysRemaining <= 3
      ? 'text-red-400'
      : daysRemaining <= 7
        ? 'text-amber-400'
        : 'text-arc-text-1'
    : 'text-arc-text-1';

  // Progress bar color — amber when nearly funded
  const barColor = pct >= 90 ? 'bg-amber-400' : 'bg-[var(--exchange-accent)]';

  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
      <div className="aspect-[16/9] bg-arc-bg-3 rounded-[var(--arc-radius-small)] mb-3 flex items-center justify-center relative">
        <span className="text-arc-text-3 text-xs uppercase tracking-wider">Artwork</span>
        {sharesRemaining > 0 && sharesRemaining <= 50 && (
          <span className="absolute top-2 right-2 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-400 text-arc-black">
            {sharesRemaining} shares left
          </span>
        )}
      </div>

      <h3 className="text-sm font-semibold text-arc-text-1 truncate">{title}</h3>
      {artistName && <p className="text-xs text-arc-text-3 mt-0.5">{artistName}</p>}

      <div className="mt-3 space-y-2">
        <div className="flex justify-between text-xs">
          <span className="text-arc-text-3">Raised</span>
          <span className="text-arc-text-1 font-medium tabular-nums">
            ${fundingRaisedUsd.toLocaleString()} / ${fundingGoalUsd.toLocaleString()}
          </span>
        </div>

        <div className="h-2 bg-arc-bg-3 rounded-full overflow-hidden">
          <div
            className={`h-full ${barColor} rounded-full transition-all`}
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="flex justify-between text-xs text-arc-text-3">
          <span>{pct.toFixed(0)}% funded</span>
          <span>{soldShares} / {totalShares} shares</span>
        </div>

        {/* Investor count + minimum investment */}
        <div className="flex justify-between text-xs text-arc-text-3">
          {investorCount !== undefined && (
            <span>{investorCount} investor{investorCount !== 1 ? 's' : ''}</span>
          )}
          <span className="ml-auto">Min. ${minInvestment.toFixed(2)}</span>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-arc-border-1">
          <div>
            <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Share Price</p>
            <p className="text-sm font-semibold text-[var(--exchange-accent)] tabular-nums">${sharePrice.toFixed(2)}</p>
          </div>
          {daysRemaining !== undefined && (
            <div className="text-right">
              <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Time Left</p>
              <p className={`text-sm font-semibold tabular-nums ${timeColor}`}>{daysRemaining}d</p>
            </div>
          )}
        </div>

        <Link
          href={`/artwork/${listingId}`}
          className="block w-full py-2 text-center text-sm font-semibold rounded-[var(--arc-radius-button)] bg-[var(--exchange-accent)] text-white hover:bg-[var(--exchange-accent-hover)] transition-colors"
        >
          Invest
        </Link>
      </div>
    </div>
  );
}
