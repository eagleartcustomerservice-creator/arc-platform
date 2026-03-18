'use client';

import Link from 'next/link';
import { STATE_COLORS, type DiscoveryAsset } from '../../lib/discoveryTypes';

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function AssetCard({ asset }: { asset: DiscoveryAsset }) {
  const stateColor = STATE_COLORS[asset.state] ?? 'text-arc-text-3';

  return (
    <Link
      href={`/asset/${asset.master_id}`}
      className="group block rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-card-hover)] transition-all"
    >
      {/* Placeholder thumbnail */}
      <div className="aspect-[4/3] bg-arc-bg-3 flex items-center justify-center">
        <svg className="w-10 h-10 text-arc-text-3/30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5a1.5 1.5 0 001.5-1.5V5.25a1.5 1.5 0 00-1.5-1.5H3.75a1.5 1.5 0 00-1.5 1.5v14.25c0 .828.672 1.5 1.5 1.5z" />
        </svg>
      </div>

      <div className="p-3">
        <h3 className="text-sm font-semibold text-arc-text-1 truncate group-hover:text-arc-gold-1 transition-colors">
          {asset.title}
        </h3>
        <p className="text-xs text-arc-text-3 truncate mt-0.5">
          {asset.creator_name ?? asset.creator_person_id}
        </p>
        <div className="flex items-center justify-between mt-2">
          <span className={`text-[0.625rem] font-semibold uppercase tracking-wider ${stateColor}`}>
            {asset.state}
          </span>
          {asset.quality_score != null && (
            <span className="text-[0.625rem] text-arc-text-3">
              Q: {(asset.quality_score * 100).toFixed(0)}%
            </span>
          )}
        </div>
        <div className="flex items-center justify-between mt-1">
          <span className="text-[0.625rem] text-arc-text-3">{timeAgo(asset.created_at)}</span>
          {asset.event_count != null && (
            <span className="text-[0.625rem] text-arc-gold-1">{asset.event_count} events</span>
          )}
        </div>
      </div>
    </Link>
  );
}
