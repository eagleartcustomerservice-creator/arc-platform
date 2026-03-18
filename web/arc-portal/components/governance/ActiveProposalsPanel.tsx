/**
 * Active Proposals Panel Component
 *
 * Displays active shareholder proposals with detailed voting information.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

interface Proposal {
  proposal_id: string;
  listing_id: string;
  master_title?: string;
  proposal_type?: 'exhibition_loan' | 'licensing_deal' | 'derivative_creation' | 'forced_buyout' | 'governance_change';
  proposal_title: string;
  proposal_description: string;
  proposed_by_person_id?: string;
  proposer_shares_owned?: number;
  voting_start?: string;
  voting_end?: string;
  quorum_required?: number;
  votes_for: number;
  votes_against: number;
  votes_abstain: number;
  total_votes_cast?: number;
  total_shares?: number;
  participation_pct?: number;
  status: string;
}

interface ActiveProposalsPanelProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function ActiveProposalsPanel({ autoRefresh = false, refreshInterval = 20000 }: ActiveProposalsPanelProps) {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProposals = async () => {
    try {
      const res = await request<{ ok: boolean; data: { proposals: Proposal[] } }>(
        '/ops/fractional-governance/proposals?status=active'
      );
      if (res.ok && res.data) {
        setProposals(res.data.proposals || []);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch proposals');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProposals();
    if (autoRefresh) {
      const interval = setInterval(fetchProposals, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  const getProposalTypeBadge = (type: string) => {
    const badges: Record<string, { color: string; icon: string }> = {
      exhibition_loan: { color: 'bg-arc-info-dim text-arc-info', icon: '🏛️' },
      licensing_deal: { color: 'bg-arc-success-dim text-arc-success', icon: '📄' },
      derivative_creation: { color: 'bg-arc-gold-dim text-arc-gold-3', icon: '🎨' },
      forced_buyout: { color: 'bg-arc-danger-dim text-arc-danger', icon: '💰' },
      governance_change: { color: 'bg-arc-warning-dim text-arc-warning', icon: '⚙️' },
    };
    const badge = badges[type] || { color: 'bg-arc-bg-2 text-arc-text-1', icon: '📋' };
    return (
      <span className={`px-2 py-1 ${badge.color} text-xs font-semibold rounded flex items-center gap-1`}>
        <span>{badge.icon}</span>
        {type.replace(/_/g, ' ')}
      </span>
    );
  };

  const getTimeRemaining = (endDate?: string) => {
    if (!endDate) return 'Open';
    const now = new Date();
    const end = new Date(endDate);
    const hours = Math.max(0, Math.floor((end.getTime() - now.getTime()) / (1000 * 60 * 60)));
    const days = Math.floor(hours / 24);
    if (days > 0) return `${days}d ${hours % 24}h`;
    return `${hours}h`;
  };

  const getTimeRemainingColor = (endDate?: string) => {
    if (!endDate) return 'text-arc-text-2';
    const hours = Math.floor((new Date(endDate).getTime() - Date.now()) / (1000 * 60 * 60));
    if (hours < 24) return 'text-arc-danger font-bold';
    if (hours < 72) return 'text-arc-gold-1 font-semibold';
    return 'text-arc-success';
  };

  const getApprovalPct = (p: Proposal) => {
    const totalVotes = p.total_votes_cast ?? p.votes_for + p.votes_against + p.votes_abstain;
    if (totalVotes <= 0) return '0.0';
    return ((p.votes_for / totalVotes) * 100).toFixed(1);
  };

  const isQuorumMet = (p: Proposal) => {
    if (p.participation_pct == null || p.quorum_required == null) return false;
    return p.participation_pct >= p.quorum_required;
  };

  const getParticipationPct = (p: Proposal): string | null => {
    if (typeof p.participation_pct === 'number') return p.participation_pct.toFixed(1);
    const totalVotes = p.total_votes_cast ?? p.votes_for + p.votes_against + p.votes_abstain;
    if (p.total_shares && p.total_shares > 0) {
      return ((totalVotes / p.total_shares) * 100).toFixed(1);
    }
    return null;
  };

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border p-8 animate-pulse">
        <div className="space-y-4">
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
        <p className="text-arc-danger font-semibold">⚠️ Error loading proposals</p>
        <p className="text-arc-danger text-sm mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold">Active Proposals</h2>
          <p className="text-sm text-arc-text-2 mt-1">Shareholder votes currently open</p>
        </div>
        <span className="px-3 py-1 bg-arc-gold-dim text-arc-gold-3 text-sm font-semibold rounded-full">
          {proposals.length} active
        </span>
      </div>

      <div className="divide-y divide-arc-border-1">
        {proposals.length === 0 ? (
          <div className="text-center py-12">
            <div className="text-6xl mb-4">🗳️</div>
            <p className="text-arc-text-2 text-lg">No active proposals</p>
            <p className="text-arc-text-3 text-sm mt-2">Shareholders can create proposals for fractional artworks</p>
          </div>
        ) : (
          proposals.map((p) => (
            <div key={p.proposal_id} className="p-6 hover:bg-arc-bg-1 transition-colors">
              {/* Header */}
              <div className="flex items-start justify-between mb-4">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    {getProposalTypeBadge(p.proposal_type || 'proposal')}
                    <h3 className="text-lg font-semibold text-arc-text-1">{p.proposal_title}</h3>
                  </div>
                  <p className="text-sm text-arc-text-2 mb-3">{p.proposal_description}</p>
                  <div className="flex items-center gap-4 text-sm">
                    <span className="text-arc-text-3">
                      Artwork: <strong>{p.master_title || p.listing_id}</strong>
                    </span>
                    <span className={getTimeRemainingColor(p.voting_end)}>
                      <strong>{getTimeRemaining(p.voting_end)}</strong> remaining
                    </span>
                    {typeof p.quorum_required === 'number' ? (
                      <span className={isQuorumMet(p) ? 'text-arc-success font-semibold' : 'text-arc-gold-1'}>
                        Quorum: {isQuorumMet(p) ? '✓ Met' : `${p.quorum_required}% required`}
                      </span>
                    ) : (
                      <span className="text-arc-text-3">Quorum: N/A</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Voting Stats */}
              <div className="bg-arc-bg-1 rounded-[var(--arc-radius-button)] p-4 mb-4">
                <div className="grid grid-cols-4 gap-4 text-center">
                  <div>
                    <div className="text-2xl font-bold text-arc-success">{p.votes_for.toLocaleString()}</div>
                    <div className="text-xs text-arc-text-2">In Favor</div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-arc-danger">{p.votes_against.toLocaleString()}</div>
                    <div className="text-xs text-arc-text-2">Against</div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-arc-text-2">{p.votes_abstain.toLocaleString()}</div>
                    <div className="text-xs text-arc-text-2">Abstain</div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-arc-gold-1">
                      {getParticipationPct(p) ? `${getParticipationPct(p)}%` : 'N/A'}
                    </div>
                    <div className="text-xs text-arc-text-2">Participation</div>
                  </div>
                </div>
              </div>

              {/* Progress Bars */}
              <div className="space-y-2 mb-4">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-arc-success">In Favor ({getApprovalPct(p)}%)</span>
                    <span className="text-arc-text-2">{p.votes_for.toLocaleString()} shares</span>
                  </div>
                  <div className="w-full bg-arc-bg-3 rounded-full h-2">
                    <div
                      className="bg-arc-success-dim0 h-2 rounded-full transition-all"
                      style={{ width: `${getApprovalPct(p)}%` }}
                    ></div>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-2">
                <button className="px-4 py-2 bg-arc-gold-3 hover:bg-arc-gold-3 text-white rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors">
                  View Full Proposal
                </button>
                <button className="px-4 py-2 bg-arc-info hover:bg-arc-info text-white rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors">
                  Cast Vote
                </button>
                <button className="px-4 py-2 bg-arc-bg-2 hover:bg-arc-bg-3 text-arc-text-2 rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors">
                  View Voters
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
