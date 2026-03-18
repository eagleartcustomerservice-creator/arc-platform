/**
 * Document Status Badge Component
 *
 * Reusable badge mapping doc/signature status to color.
 */

'use client';

const DOC_STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-arc-bg-3 text-arc-text-2',
  IN_REVIEW: 'bg-arc-warning-dim text-arc-warning',
  APPROVED: 'bg-arc-success-dim text-arc-success',
  SENT_FOR_SIGNATURE: 'bg-arc-info-dim text-arc-info',
  SIGNED: 'bg-arc-gold-dim text-arc-gold-1',
  VOID: 'bg-arc-danger-dim text-arc-danger',
  // Signature statuses
  CREATED: 'bg-arc-bg-3 text-arc-text-2',
  SENT: 'bg-arc-info-dim text-arc-info',
  VIEWED: 'bg-arc-info-dim text-arc-info',
  DECLINED: 'bg-arc-danger-dim text-arc-danger',
  EXPIRED: 'bg-arc-warning-dim text-arc-warning',
  SIGNED_REDUCED: 'bg-arc-success-dim text-arc-success',
  // Approval statuses
  PENDING: 'bg-arc-warning-dim text-arc-warning',
  REJECTED: 'bg-arc-danger-dim text-arc-danger',
};

interface DocumentStatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
}

export function DocumentStatusBadge({ status, size = 'sm' }: DocumentStatusBadgeProps) {
  const style = DOC_STATUS_STYLES[status] || 'bg-arc-bg-3 text-arc-text-2';
  const sizeClass = size === 'md' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs';
  return (
    <span className={`${style} ${sizeClass} font-semibold rounded-[var(--arc-radius-pill)] inline-block`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}
