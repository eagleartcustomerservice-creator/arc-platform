'use client';

import { useState } from 'react';
import type { InviteTier } from '../../lib/invitationTypes';
import { TIER_LABELS, TIER_COLORS } from '../../lib/invitationTypes';

const TIERS: InviteTier[] = ['founding', 'pioneer', 'early', 'standard'];

interface Props {
  open: boolean;
  onClose: () => void;
  onSend: (tier: string, email?: string, message?: string) => Promise<unknown>;
}

export function SendInviteDialog({ open, onClose, onSend }: Props) {
  const [tier, setTier] = useState<InviteTier>('standard');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  if (!open) return null;

  const handleSend = async () => {
    setSending(true);
    await onSend(tier, email || undefined, message || undefined);
    setSending(false);
    setEmail('');
    setMessage('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-6 shadow-xl">
        <h2 className="text-lg font-semibold text-arc-text-1 mb-4">Send Invitation</h2>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Tier</label>
            <div className="flex gap-1.5 flex-wrap">
              {TIERS.map((t) => (
                <button
                  key={t}
                  onClick={() => setTier(t)}
                  className={[
                    'px-3 py-1.5 rounded-[var(--arc-radius-small)] text-xs font-medium transition-all',
                    tier === t ? TIER_COLORS[t] : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1',
                  ].join(' ')}
                >
                  {TIER_LABELS[t]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Email (optional)</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="artist@example.com"
              className="w-full px-3 py-2 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Message (optional)</label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              placeholder="Personal message to include..."
              className="w-full px-3 py-2 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none resize-none"
            />
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-6">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-arc-text-3 hover:text-arc-text-1 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSend}
            disabled={sending}
            className="px-4 py-2 rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 text-sm font-medium hover:bg-arc-gold-1/20 transition-colors disabled:opacity-50"
          >
            {sending ? 'Sending...' : 'Send Invitation'}
          </button>
        </div>
      </div>
    </div>
  );
}
