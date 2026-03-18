'use client';

import type { Invitation } from '../../lib/invitationTypes';
import { TIER_LABELS, TIER_COLORS, STATUS_COLORS } from '../../lib/invitationTypes';

interface Props {
  invitations: Invitation[];
  isLoading: boolean;
  variant: 'sent' | 'received';
  onRevoke?: (id: string) => void;
}

export function InvitationList({ invitations, isLoading, variant, onRevoke }: Props) {
  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 animate-pulse">
            <div className="flex items-center gap-3">
              <div className="h-4 w-24 bg-arc-bg-3 rounded" />
              <div className="h-5 w-16 bg-arc-bg-3 rounded-full" />
              <div className="ml-auto h-5 w-16 bg-arc-bg-3 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (invitations.length === 0) {
    return (
      <div className="py-12 text-center">
        <p className="text-sm text-arc-text-3">
          {variant === 'sent' ? 'No invitations sent yet.' : 'No invitations received.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {invitations.map((inv) => (
        <div
          key={inv.invitation_id}
          className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 hover:border-arc-gold-border transition-colors"
        >
          <div className="flex items-center gap-3 flex-wrap">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium text-arc-text-1">
                  {variant === 'sent'
                    ? (inv.invitee_name ?? inv.invitee_email ?? 'Pending')
                    : (inv.inviter_name ?? 'Unknown')}
                </p>
                <span className={`inline-flex items-center px-2 py-0.5 text-[0.625rem] font-semibold rounded-full ${TIER_COLORS[inv.tier]}`}>
                  {TIER_LABELS[inv.tier]}
                </span>
              </div>
              {inv.message && (
                <p className="text-xs text-arc-text-3 mt-1 line-clamp-1">{inv.message}</p>
              )}
              <p className="text-[0.625rem] text-arc-text-3 mt-1">
                {new Date(inv.created_at).toLocaleDateString()}
                {inv.expires_at && ` \u00b7 Expires ${new Date(inv.expires_at).toLocaleDateString()}`}
              </p>
            </div>
            <span className={`inline-flex items-center px-2 py-0.5 text-[0.625rem] font-semibold rounded-full ${STATUS_COLORS[inv.status]}`}>
              {inv.status}
            </span>
            {variant === 'sent' && inv.status === 'pending' && onRevoke && (
              <button
                onClick={() => onRevoke(inv.invitation_id)}
                className="text-xs text-arc-text-3 hover:text-arc-danger transition-colors"
              >
                Revoke
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
