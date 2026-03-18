'use client';

import { useState } from 'react';
import { useInvitations } from '../../hooks/useInvitations';
import { InvitationList } from '../../components/invitations/InvitationList';
import { InviteStatsCard } from '../../components/invitations/InviteStatsCard';
import { SendInviteDialog } from '../../components/invitations/SendInviteDialog';

type Tab = 'sent' | 'received';

export default function InvitationsPage() {
  const [tab, setTab] = useState<Tab>('sent');
  const [dialogOpen, setDialogOpen] = useState(false);
  const { sent, received, stats, isLoading, error, sendInvitation, revokeInvitation } = useInvitations();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1">Invitations</h1>
          <p className="text-sm text-arc-text-3 mt-1">Invite artists to join the ARC Hub community.</p>
        </div>
        <button
          onClick={() => setDialogOpen(true)}
          className="px-4 py-2 rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 text-sm font-medium hover:bg-arc-gold-1/20 transition-colors"
        >
          + Send Invitation
        </button>
      </div>

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      <div className="flex gap-1 p-1 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 w-fit">
        {(['sent', 'received'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={[
              'px-4 py-1.5 rounded-[var(--arc-radius-small)] text-xs font-medium transition-all capitalize',
              tab === t
                ? 'bg-arc-gold-dim text-arc-gold-1 shadow-sm'
                : 'text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3',
            ].join(' ')}
          >
            {t} ({t === 'sent' ? sent.length : received.length})
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          {tab === 'sent' ? (
            <InvitationList invitations={sent} isLoading={isLoading} variant="sent" onRevoke={revokeInvitation} />
          ) : (
            <InvitationList invitations={received} isLoading={isLoading} variant="received" />
          )}
        </div>
        <div>
          <InviteStatsCard stats={stats} />
        </div>
      </div>

      <SendInviteDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onSend={sendInvitation} />
    </div>
  );
}
