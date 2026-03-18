/**
 * Shareholder Voting Panel Component
 *
 * Displays pending shareholder votes for loan applications.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

interface PendingVote {
  loan_id: string;
  master_title?: string;
  borrower_institution: string;
  exhibition_name: string;
  total_shares?: number;
  votes_in_favor: number;
  votes_against: number;
  votes_abstain: number;
  total_votes_cast: number;
  voting_ends_at?: string;
  quorum_required: number;
  quorum_met: boolean | number;
  hours_remaining: number;
}

interface ShareholderVotingPanelProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function ShareholderVotingPanel({ autoRefresh = false, refreshInterval = 20000 }: ShareholderVotingPanelProps) {
  const [votes, setVotes] = useState<PendingVote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchVotes = async () => {
    try {
      const response = await request<{ ok: boolean; data: { votes: PendingVote[] } }>(
        '/ops/exhibition-loans/votes/pending?limit=10'
      );
      if (response.ok && response.data) {
        setVotes(response.data.votes || []);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch votes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVotes();

    if (autoRefresh) {
      const interval = setInterval(fetchVotes, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  const getParticipationPct = (vote: PendingVote) => {
    if (!vote.total_shares || vote.total_shares <= 0) return '0.0';
    return ((vote.total_votes_cast / vote.total_shares) * 100).toFixed(1);
  };

  const getApprovalPct = (vote: PendingVote): string => {
    if (vote.total_votes_cast === 0) return '0.0';
    return ((vote.votes_in_favor / vote.total_votes_cast) * 100).toFixed(1);
  };

  const isQuorumMet = (vote: PendingVote) => {
    return vote.quorum_met === true || vote.quorum_met === 1;
  };

  const getTimeRemainingColor = (hours: number) => {
    if (hours < 24) return 'text-arc-danger font-bold';
    if (hours < 72) return 'text-arc-gold-1 font-semibold';
    return 'text-arc-success';
  };

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1 p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-arc-bg-3 rounded w-1/4"></div>
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-32 bg-arc-bg-2 rounded"></div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-6">
        <p className="text-arc-danger font-semibold">⚠️ Error loading votes</p>
        <p className="text-arc-danger text-sm mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Shareholder Voting</h2>
          <p className="text-sm text-arc-text-2 mt-1">DAO governance votes for loan approvals</p>
        </div>
        <span className="px-3 py-1 bg-arc-gold-dim text-arc-gold-3 text-sm font-semibold rounded-full">
          {votes.length} active votes
        </span>
      </div>

      <div className="divide-y divide-arc-border-1">
        {votes.length === 0 ? (
          <div className="p-12 text-center">
            <div className="text-6xl mb-4">🗳️</div>
            <p className="text-arc-text-2 text-lg">No active shareholder votes</p>
            <p className="text-arc-text-3 text-sm mt-2">Fractional artworks requiring approval will appear here</p>
          </div>
        ) : (
          votes.map((vote) => (
            <div key={vote.loan_id} className="p-6 hover:bg-arc-bg-1 transition-colors">
              <div className="flex items-start justify-between mb-4">
                <div className="flex-1">
                  <h3 className="text-lg font-semibold text-arc-text-1 mb-1">
                    {vote.master_title || vote.exhibition_name || vote.loan_id}
                  </h3>
                  <p className="text-sm text-arc-text-2 mb-3">
                    {vote.borrower_institution} • {vote.exhibition_name}
                  </p>

                  <div className="flex items-center gap-4 text-sm mb-4">
                    <span className={getTimeRemainingColor(vote.hours_remaining)}>
                      <strong>{vote.hours_remaining}h</strong> remaining
                    </span>
                    <span className="text-arc-text-3">
                      {vote.total_shares && vote.total_shares > 0 ? (
                        <>Participation: <strong>{getParticipationPct(vote)}%</strong></>
                      ) : (
                        <>Votes cast: <strong>{vote.total_votes_cast.toLocaleString()}</strong></>
                      )}
                    </span>
                    <span className={isQuorumMet(vote) ? 'text-arc-success font-semibold' : 'text-arc-gold-1'}>
                      Quorum: {isQuorumMet(vote) ? '✓ Met' : `${vote.quorum_required}% required`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Vote Progress Bars */}
              <div className="space-y-3 mb-4">
                {/* In Favor */}
                <div>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-arc-success font-medium">In Favor</span>
                      <span className="text-arc-success font-semibold">
                        {vote.votes_in_favor.toLocaleString()} shares ({getApprovalPct(vote)}%)
                      </span>
                  </div>
                  <div className="w-full bg-arc-bg-3 rounded-full h-2">
                    <div
                      className="bg-arc-success-dim0 h-2 rounded-full transition-all"
                      style={{ width: `${getApprovalPct(vote)}%` }}
                    ></div>
                  </div>
                </div>

                {/* Against */}
                <div>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-arc-danger font-medium">Against</span>
                    <span className="text-arc-danger font-semibold">
                      {vote.votes_against.toLocaleString()} shares (
                      {vote.total_votes_cast > 0
                        ? ((vote.votes_against / vote.total_votes_cast) * 100).toFixed(1)
                        : 0}
                      %)
                    </span>
                  </div>
                  <div className="w-full bg-arc-bg-3 rounded-full h-2">
                    <div
                      className="bg-arc-danger h-2 rounded-full transition-all"
                      style={{
                        width: vote.total_votes_cast > 0
                          ? `${(vote.votes_against / vote.total_votes_cast) * 100}%`
                          : '0%'
                      }}
                    ></div>
                  </div>
                </div>

                {/* Abstain */}
                {vote.votes_abstain > 0 && (
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-arc-text-2 font-medium">Abstain</span>
                      <span className="text-arc-text-2 font-semibold">
                        {vote.votes_abstain.toLocaleString()} shares (
                        {((vote.votes_abstain / vote.total_votes_cast) * 100).toFixed(1)}%)
                      </span>
                    </div>
                    <div className="w-full bg-arc-bg-3 rounded-full h-2">
                      <div
                        className="bg-arc-border-2 h-2 rounded-full transition-all"
                        style={{ width: `${(vote.votes_abstain / vote.total_votes_cast) * 100}%` }}
                      ></div>
                    </div>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex gap-2">
                <button className="px-4 py-2 bg-arc-info hover:bg-arc-info text-white rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors">
                  View Details
                </button>
                <button className="px-4 py-2 bg-arc-bg-2 hover:bg-arc-bg-3 text-arc-text-2 rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors">
                  Notify Shareholders
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
