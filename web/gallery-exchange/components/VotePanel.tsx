'use client';

import { useState } from 'react';

interface VotePanelProps {
  proposalId: string;
  hasVoted: boolean;
  onVote: (proposalId: string, vote: 'approve' | 'reject' | 'abstain', notes?: string) => Promise<void>;
}

export function VotePanel({ proposalId, hasVoted, onVote }: VotePanelProps) {
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voted, setVoted] = useState(hasVoted);

  const handleVote = async (vote: 'approve' | 'reject' | 'abstain') => {
    setSubmitting(true);
    setError(null);
    try {
      await onVote(proposalId, vote, notes || undefined);
      setVoted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vote failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (voted) {
    return (
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
        <div className="flex items-center gap-2">
          <svg className="w-4 h-4 text-[var(--exchange-accent)]" viewBox="0 0 16 16" fill="none">
            <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <p className="text-sm text-[var(--exchange-accent)] font-medium">Vote recorded</p>
        </div>
        <p className="text-xs text-arc-text-3 mt-1">Your vote has been submitted and counted toward the final tally.</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-1">Cast Your Vote</h3>
      <p className="text-xs text-arc-text-3 mb-3">Your voting power is proportional to the number of shares you hold in this artwork.</p>

      <div className="mb-3">
        <label className="block text-[11px] font-medium text-arc-text-3 mb-1">Notes (optional)</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-[var(--exchange-accent)] focus:outline-none resize-none"
          placeholder="Optional reasoning..."
        />
      </div>

      {error && (
        <div className="px-3 py-2 rounded-[var(--arc-radius-small)] bg-arc-danger-dim border border-arc-danger/30 text-[11px] text-arc-danger mb-3">
          {error}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        <button
          onClick={() => handleVote('approve')}
          disabled={submitting}
          className="py-2 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-[var(--exchange-accent)] text-white hover:bg-[var(--exchange-accent-hover)] disabled:opacity-40 transition-colors"
        >
          Approve
        </button>
        <button
          onClick={() => handleVote('reject')}
          disabled={submitting}
          className="py-2 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-red-500 text-white hover:bg-red-600 disabled:opacity-40 transition-colors"
        >
          Reject
        </button>
        <button
          onClick={() => handleVote('abstain')}
          disabled={submitting}
          className="py-2 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1 text-arc-text-2 hover:text-arc-text-1 disabled:opacity-40 transition-colors"
        >
          Abstain
        </button>
      </div>
    </div>
  );
}
