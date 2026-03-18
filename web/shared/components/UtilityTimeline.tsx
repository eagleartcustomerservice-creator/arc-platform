'use client';

/**
 * UtilityTimeline — Countdown clock + milestone timeline + action CTAs
 *
 * Renders the passport's time-based utility section with a live countdown
 * to the next unlock, active-now badges, a vertical milestone timeline, and
 * entitlement-aware action buttons (Buy Print / License / Mint).
 *
 * Three variants:
 *  - full    — passport page: countdown card + now badges + full timeline + actions
 *  - compact — dashboard card: countdown + active count + single CTA
 *  - mini    — collection grid: countdown text or "X unlocked" badge
 */

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { AssetPassportDTO } from '../lib/types';

/* ── Types ────────────────────────────────────────────────────── */

type UtilitySection = AssetPassportDTO['utility'];
type RightsSection = AssetPassportDTO['rights'];

export interface UtilityTimelineProps {
  utility: UtilitySection;
  rights?: RightsSection;
  variant?: 'full' | 'compact' | 'mini';
  showActions?: boolean;
  assetId?: string;
  className?: string;
}

/* ── Utility Code Labels ──────────────────────────────────────── */

const CODE_LABELS: Record<string, string> = {
  PRINT_BUY: 'Print Purchasing',
  HIRES_VIEW: 'High-Res Viewing',
  LICENSE_TIER_A: 'License Tier A',
  LICENSE_TIER_B: 'License Tier B',
  COLLECTOR_PERKS: 'Collector Perks',
  MINT_ELIGIBLE: 'Minting',
  CUSTOM: 'Custom Milestone',
};

function codeLabel(code: string): string {
  return CODE_LABELS[code] || code.replace(/_/g, ' ');
}

/* ── Countdown helpers ────────────────────────────────────────── */

interface Countdown {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  total: number;
}

function secondsToCountdown(totalSeconds: number): Countdown {
  const total = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return { days, hours, minutes, seconds, total };
}

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}

function formatCountdownText(cd: Countdown): string {
  if (cd.total <= 0) return 'Now';
  if (cd.days > 0) return `${cd.days}d ${pad(cd.hours)}h ${pad(cd.minutes)}m`;
  if (cd.hours > 0) return `${pad(cd.hours)}h ${pad(cd.minutes)}m ${pad(cd.seconds)}s`;
  return `${pad(cd.minutes)}m ${pad(cd.seconds)}s`;
}

function formatRelative(milestoneAt: string): string {
  const diff = (new Date(milestoneAt).getTime() - Date.now()) / 1000;
  if (diff <= 0) return 'Passed';
  const days = Math.ceil(diff / 86400);
  if (days > 30) return `in ${Math.floor(days / 30)} months`;
  return `in ${days} day${days === 1 ? '' : 's'}`;
}

/* ── useCountdown hook ────────────────────────────────────────── */

function useCountdown(initialSeconds: number | null): Countdown | null {
  const [remaining, setRemaining] = useState(initialSeconds);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (initialSeconds === null || initialSeconds <= 0) {
      setRemaining(initialSeconds);
      return;
    }
    setRemaining(initialSeconds);

    intervalRef.current = setInterval(() => {
      setRemaining((prev) => {
        if (prev === null || prev <= 0) {
          if (intervalRef.current) clearInterval(intervalRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [initialSeconds]);

  if (remaining === null) return null;
  return secondsToCountdown(remaining);
}

/* ── Sub-components ───────────────────────────────────────────── */

/** Live countdown card — gold border, pulsing dot */
function CountdownCard({
  nextUnlock,
  compact,
}: {
  nextUnlock: NonNullable<UtilitySection['next_unlock']>;
  compact?: boolean;
}) {
  const cd = useCountdown(nextUnlock.in_seconds);
  const isUnlocked = cd !== null && cd.total <= 0;

  return (
    <div
      className={[
        'rounded-[var(--arc-radius-card)] border p-4',
        isUnlocked
          ? 'bg-arc-success-dim border-arc-success/25'
          : 'bg-arc-bg-2 border-arc-gold-border',
      ].join(' ')}
    >
      <div className="flex items-center gap-2 mb-2">
        {/* Pulsing dot */}
        <span
          className={[
            'w-2 h-2 rounded-full',
            isUnlocked ? 'bg-arc-success' : 'bg-arc-gold-1 animate-pulse',
          ].join(' ')}
        />
        <span className={`text-xs font-bold uppercase tracking-wider ${isUnlocked ? 'text-arc-success' : 'text-arc-gold-1'}`}>
          {isUnlocked ? 'Unlocked!' : 'Next Unlock'}
        </span>
      </div>

      {!isUnlocked && cd && (
        <div className={`font-mono tabular-nums font-bold text-arc-text-1 ${compact ? 'text-xl' : 'text-3xl'}`}>
          {cd.days > 0 && (
            <span>
              <span className="text-arc-gold-1">{cd.days}</span>
              <span className="text-arc-text-3 text-xs ml-0.5 mr-2">d</span>
            </span>
          )}
          <span className="text-arc-gold-1">{pad(cd.hours)}</span>
          <span className="text-arc-text-3 text-xs mx-0.5">h</span>
          <span className="text-arc-gold-1">{pad(cd.minutes)}</span>
          <span className="text-arc-text-3 text-xs mx-0.5">m</span>
          <span className="text-arc-gold-1">{pad(cd.seconds)}</span>
          <span className="text-arc-text-3 text-xs ml-0.5">s</span>
        </div>
      )}

      <div className="mt-2 text-sm text-arc-text-2">
        {nextUnlock.items.map((item) => codeLabel(item)).join(', ')}
      </div>

      {!compact && (
        <div className="text-xs text-arc-text-3 mt-1">
          {new Date(nextUnlock.at).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </div>
      )}
    </div>
  );
}

/** Active-now badges */
function ActiveBadges({ items }: { items: UtilitySection['now'] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <span
          key={item.utility_code}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[var(--arc-radius-pill)] bg-arc-success-dim border border-arc-success/20 text-xs font-semibold text-arc-success"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-arc-success" />
          {item.label || codeLabel(item.utility_code)}
        </span>
      ))}
    </div>
  );
}

/** Entitlement action buttons */
function ActionButtons({
  rights,
  assetId,
}: {
  rights: RightsSection;
  assetId: string;
}) {
  const actions = [
    {
      label: 'Buy Print',
      href: `/prints?asset_id=${assetId}`,
      available: rights.availability.can_print,
    },
    {
      label: 'License',
      href: `/passport?asset_id=${assetId}#rights`,
      available: rights.availability.can_license,
    },
    {
      label: 'Mint Edition',
      href: `/editions?asset_id=${assetId}`,
      available: rights.availability.can_mint,
    },
  ];

  return (
    <div className="flex flex-wrap gap-3">
      {actions.map((action) =>
        action.available ? (
          <Link
            key={action.label}
            href={action.href}
            className="inline-flex items-center px-4 py-2 rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-black text-sm font-semibold hover:bg-arc-gold-2 transition-colors shadow-gold-glow"
          >
            {action.label}
          </Link>
        ) : (
          <span
            key={action.label}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[var(--arc-radius-button)] bg-arc-bg-3 border border-arc-border-1 text-sm font-medium text-arc-text-3 cursor-not-allowed"
            title="Not yet available"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
            {action.label}
          </span>
        ),
      )}
    </div>
  );
}

/* ── Full Variant ─────────────────────────────────────────────── */

function FullTimeline({ utility, rights, showActions, assetId }: UtilityTimelineProps) {
  return (
    <div className="space-y-6">
      {/* Next Unlock Countdown */}
      {utility.next_unlock && (
        <CountdownCard nextUnlock={utility.next_unlock} />
      )}

      {/* Active Now */}
      {utility.now.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-arc-text-3 mb-3">
            Active Now
          </h3>
          <ActiveBadges items={utility.now} />
        </div>
      )}

      {/* Milestone Timeline */}
      {utility.timeline.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-arc-text-3 mb-3">
            Milestones
          </h3>
          <div className="relative">
            {/* Vertical line */}
            <div className="absolute left-[5px] top-3 bottom-3 w-px bg-arc-border-1" />

            <div className="space-y-3">
              {utility.timeline.map((m) => {
                const isPast = m.is_past;
                const isCurrent = !isPast && utility.now.some(
                  (n) => n.utility_code === m.utility_code,
                );

                return (
                  <div key={m.schedule_id} className="relative flex items-start gap-3 pl-0">
                    {/* Dot */}
                    <div className="relative z-10 mt-1.5 shrink-0">
                      <div
                        className={[
                          'w-[11px] h-[11px] rounded-full border-2 border-arc-bg-1',
                          isPast
                            ? 'bg-arc-success'
                            : isCurrent
                              ? 'bg-arc-gold-1 animate-pulse'
                              : 'bg-arc-border-2',
                        ].join(' ')}
                      />
                    </div>

                    {/* Content */}
                    <div
                      className={[
                        'flex-1 p-3 rounded-[var(--arc-radius-small)] border',
                        isPast
                          ? 'bg-arc-success-dim/30 border-arc-success/15'
                          : isCurrent
                            ? 'bg-arc-gold-dim border-arc-gold-border'
                            : 'bg-arc-bg-2 border-arc-border-1',
                      ].join(' ')}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-sm font-semibold ${isPast ? 'text-arc-text-2 line-through' : 'text-arc-text-1'}`}>
                          {m.label || codeLabel(m.utility_code)}
                        </span>
                        <span className="text-xs text-arc-text-3 font-mono tabular-nums">
                          {isPast
                            ? new Date(m.milestone_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                            : formatRelative(m.milestone_at)}
                        </span>
                      </div>
                      {m.description && (
                        <p className="text-xs text-arc-text-3 mt-1">{m.description}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Action Buttons */}
      {showActions && rights && assetId && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-arc-text-3 mb-3">
            Available Actions
          </h3>
          <ActionButtons rights={rights} assetId={assetId} />
        </div>
      )}
    </div>
  );
}

/* ── Compact Variant ──────────────────────────────────────────── */

function CompactTimeline({ utility, rights, showActions, assetId }: UtilityTimelineProps) {
  const activeCount = utility.now.length;

  return (
    <div className="space-y-3">
      {/* Countdown */}
      {utility.next_unlock && (
        <CountdownCard nextUnlock={utility.next_unlock} compact />
      )}

      {/* Summary row */}
      <div className="flex items-center justify-between">
        {activeCount > 0 && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--arc-radius-pill)] bg-arc-success-dim text-xs font-semibold text-arc-success">
            <span className="w-1.5 h-1.5 rounded-full bg-arc-success" />
            {activeCount} Active
          </span>
        )}
        {utility.timeline.length > 0 && (
          <span className="text-xs text-arc-text-3">
            {utility.timeline.filter((m) => !m.is_past).length} upcoming
          </span>
        )}
      </div>

      {/* Single CTA */}
      {showActions && rights && assetId && rights.availability.can_print && (
        <Link
          href={`/prints?asset_id=${assetId}`}
          className="block w-full text-center px-4 py-2 rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-black text-sm font-semibold hover:bg-arc-gold-2 transition-colors"
        >
          Buy Print
        </Link>
      )}
    </div>
  );
}

/* ── Mini Variant ─────────────────────────────────────────────── */

function MiniTimeline({ utility }: UtilityTimelineProps) {
  const activeCount = utility.now.length;
  const cd = useCountdown(utility.next_unlock?.in_seconds ?? null);

  if (activeCount > 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--arc-radius-pill)] bg-arc-success-dim text-[10px] font-bold text-arc-success">
        <span className="w-1 h-1 rounded-full bg-arc-success" />
        {activeCount} Unlocked
      </span>
    );
  }

  if (cd && cd.total > 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--arc-radius-pill)] bg-arc-gold-dim text-[10px] font-bold text-arc-gold-1 font-mono tabular-nums">
        <span className="w-1 h-1 rounded-full bg-arc-gold-1 animate-pulse" />
        {formatCountdownText(cd)}
      </span>
    );
  }

  return null;
}

/* ── Main Export ───────────────────────────────────────────────── */

export function UtilityTimeline(props: UtilityTimelineProps) {
  const { variant = 'full', className = '' } = props;

  // Nothing to render if utility is empty
  if (
    props.utility.now.length === 0 &&
    !props.utility.next_unlock &&
    props.utility.timeline.length === 0
  ) {
    if (variant === 'mini') return null;
    return (
      <div className={`text-sm text-arc-text-3 ${className}`}>
        No utility schedule configured.
      </div>
    );
  }

  return (
    <div className={className}>
      {variant === 'full' && <FullTimeline {...props} />}
      {variant === 'compact' && <CompactTimeline {...props} />}
      {variant === 'mini' && <MiniTimeline {...props} />}
    </div>
  );
}

export type { UtilityTimelineProps as UtilityTimelineComponentProps };
export default UtilityTimeline;
