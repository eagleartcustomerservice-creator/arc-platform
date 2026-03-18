'use client';

/**
 * ARC StatusBadge — Color-coded status pills
 *
 * Semantic colors on dark backgrounds. Gold is reserved for
 * high-trust states: certified, minted, active, shipped.
 */

export interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
  className?: string;
}

const statusStyles: Record<string, { bg: string; text: string; dot?: string }> = {
  // Gold tier (high-trust signals)
  certified: { bg: 'bg-arc-gold-dim', text: 'text-arc-gold-1', dot: 'bg-arc-gold-1' },
  minted: { bg: 'bg-arc-gold-dim', text: 'text-arc-gold-1', dot: 'bg-arc-gold-1' },
  active: { bg: 'bg-arc-gold-dim', text: 'text-arc-gold-1', dot: 'bg-arc-gold-1' },
  active_circulation: { bg: 'bg-arc-gold-dim', text: 'text-arc-gold-1', dot: 'bg-arc-gold-1' },
  shipped: { bg: 'bg-arc-gold-dim', text: 'text-arc-gold-1', dot: 'bg-arc-gold-1' },
  locked: { bg: 'bg-arc-gold-dim', text: 'text-arc-gold-1', dot: 'bg-arc-gold-1' },

  // Success
  completed: { bg: 'bg-arc-success-dim', text: 'text-arc-success' },
  approved: { bg: 'bg-arc-success-dim', text: 'text-arc-success' },
  paid: { bg: 'bg-arc-success-dim', text: 'text-arc-success' },
  healthy: { bg: 'bg-arc-success-dim', text: 'text-arc-success' },
  delivered: { bg: 'bg-arc-success-dim', text: 'text-arc-success' },
  qc_pass: { bg: 'bg-arc-success-dim', text: 'text-arc-success' },

  // Warning
  pending: { bg: 'bg-arc-warning-dim', text: 'text-arc-warning' },
  processing: { bg: 'bg-arc-warning-dim', text: 'text-arc-warning' },
  minting: { bg: 'bg-arc-warning-dim', text: 'text-arc-warning' },
  in_progress: { bg: 'bg-arc-warning-dim', text: 'text-arc-warning' },
  pending_qc: { bg: 'bg-arc-warning-dim', text: 'text-arc-warning' },
  printing: { bg: 'bg-arc-warning-dim', text: 'text-arc-warning' },
  claimed: { bg: 'bg-arc-warning-dim', text: 'text-arc-warning' },

  // Danger
  failed: { bg: 'bg-arc-danger-dim', text: 'text-arc-danger' },
  rejected: { bg: 'bg-arc-danger-dim', text: 'text-arc-danger' },
  unhealthy: { bg: 'bg-arc-danger-dim', text: 'text-arc-danger' },
  cancelled: { bg: 'bg-arc-danger-dim', text: 'text-arc-danger' },
  refunded: { bg: 'bg-arc-danger-dim', text: 'text-arc-danger' },
  qc_fail: { bg: 'bg-arc-danger-dim', text: 'text-arc-danger' },

  // Info
  degraded: { bg: 'bg-arc-info-dim', text: 'text-arc-info' },

  // Neutral
  inactive: { bg: 'bg-arc-bg-3', text: 'text-arc-text-3' },
  archived: { bg: 'bg-arc-bg-3', text: 'text-arc-text-3' },
  unminted: { bg: 'bg-arc-bg-3', text: 'text-arc-text-3' },
  captured: { bg: 'bg-arc-bg-3', text: 'text-arc-text-2' },
  distributed: { bg: 'bg-arc-bg-3', text: 'text-arc-text-2' },
  queued: { bg: 'bg-arc-bg-3', text: 'text-arc-text-2' },
};

const defaultStyle = { bg: 'bg-arc-bg-3', text: 'text-arc-text-3' };

const sizeClasses: Record<string, string> = {
  sm: 'px-2 py-0.5 text-[0.6875rem]',
  md: 'px-2.5 py-1 text-[0.75rem]',
};

export function StatusBadge({ status, size = 'sm', className = '' }: StatusBadgeProps) {
  const style = statusStyles[status] || defaultStyle;
  const label = status.replace(/_/g, ' ');

  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 font-medium capitalize',
        'rounded-[var(--arc-radius-pill)]',
        style.bg,
        style.text,
        sizeClasses[size],
        className,
      ].join(' ')}
      role="status"
      aria-label={`Status: ${label}`}
    >
      {style.dot && (
        <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      )}
      {label}
    </span>
  );
}

export default StatusBadge;
