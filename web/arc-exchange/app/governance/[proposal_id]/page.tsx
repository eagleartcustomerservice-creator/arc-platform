'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { api } from '@arc/shared/lib/api-client';
import { VotePanel } from '../../../components/VotePanel';
import { LoadingSpinner } from '@arc/shared/components/LoadingSpinner';

interface Proposal {
  proposal_id: string;
  title: string;
  description?: string;
  proposal_type: string;
  artwork_title?: string;
  votes_for: number;
  votes_against: number;
  votes_abstain: number;
  quorum_required: number;
  total_voting_power: number;
  status: string;
  expires_at?: string;
  has_voted?: boolean;
  [key: string]: unknown;
}

export default function ProposalDetailPage() {
  const params = useParams();
  const proposalId = params.proposal_id as string;
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace('/login');
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    if (!isAuthenticated) return;
    async function load() {
      try {
        const res = await api.exchange.getProposal(proposalId);
        setProposal(res as Proposal);
      } catch {
        // Silent
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [isAuthenticated, proposalId]);

  if (isLoading || !isAuthenticated) return null;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]"><LoadingSpinner size="lg" /></div>
    );
  }

  if (!proposal) {
    return (
      <div className="max-w-3xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-12 text-center">
        <p className="text-sm text-arc-text-3">Proposal not found.</p>
      </div>
    );
  }

  const totalVotes = proposal.votes_for + proposal.votes_against + proposal.votes_abstain;
  const forPct = totalVotes > 0 ? (proposal.votes_for / totalVotes * 100) : 0;
  const againstPct = totalVotes > 0 ? (proposal.votes_against / totalVotes * 100) : 0;
  const abstainPct = totalVotes > 0 ? (proposal.votes_abstain / totalVotes * 100) : 0;
  const quorumPct = proposal.total_voting_power > 0 ? (totalVotes / proposal.total_voting_power * 100) : 0;

  const handleVote = async (_proposalId: string, vote: 'approve' | 'reject' | 'abstain', notes?: string) => {
    await api.exchange.castVote(proposalId, vote, notes);
  };

  return (
    <div className="max-w-3xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-8">
      <button onClick={() => router.back()} className="text-xs text-arc-text-3 hover:text-arc-text-1 mb-4">
        &larr; Back to Governance
      </button>

      <h1 className="text-2xl font-bold text-arc-text-1 font-display mb-2">{proposal.title}</h1>

      <div className="flex items-center gap-3 mb-6">
        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-arc-bg-3 text-arc-text-3 uppercase tracking-wider">
          {proposal.proposal_type.replace(/_/g, ' ')}
        </span>
        <span className={`text-[10px] px-1.5 py-0.5 rounded-full uppercase tracking-wider font-semibold ${
          proposal.status === 'active' ? 'bg-[var(--exchange-accent-dim)] text-[var(--exchange-accent)]' : 'bg-arc-bg-3 text-arc-text-3'
        }`}>
          {proposal.status}
        </span>
        {proposal.artwork_title && <span className="text-xs text-arc-text-3">{proposal.artwork_title}</span>}
      </div>

      {proposal.description && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4 mb-6">
          <p className="text-sm text-arc-text-2 leading-relaxed">{proposal.description}</p>
        </div>
      )}

      {/* Vote results */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4 mb-6">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Votes</h3>

        <div className="space-y-3">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-[var(--exchange-accent)]">Approve</span>
              <span className="text-arc-text-2 tabular-nums">{proposal.votes_for} ({forPct.toFixed(0)}%)</span>
            </div>
            <div className="h-2 bg-arc-bg-3 rounded-full overflow-hidden">
              <div className="h-full bg-[var(--exchange-accent)] rounded-full" style={{ width: `${forPct}%` }} />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-red-400">Reject</span>
              <span className="text-arc-text-2 tabular-nums">{proposal.votes_against} ({againstPct.toFixed(0)}%)</span>
            </div>
            <div className="h-2 bg-arc-bg-3 rounded-full overflow-hidden">
              <div className="h-full bg-red-400 rounded-full" style={{ width: `${againstPct}%` }} />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-arc-text-3">Abstain</span>
              <span className="text-arc-text-2 tabular-nums">{proposal.votes_abstain} ({abstainPct.toFixed(0)}%)</span>
            </div>
            <div className="h-2 bg-arc-bg-3 rounded-full overflow-hidden">
              <div className="h-full bg-arc-bg-3 rounded-full" style={{ width: `${abstainPct}%` }} />
            </div>
          </div>
        </div>

        <div className="flex justify-between text-[10px] text-arc-text-3 mt-3 pt-3 border-t border-arc-border-1">
          <span>Total Votes: {totalVotes}</span>
          <span className={quorumPct >= proposal.quorum_required ? 'text-[var(--exchange-accent)]' : ''}>
            Quorum: {quorumPct.toFixed(0)}% / {proposal.quorum_required}%
          </span>
        </div>
      </div>

      {proposal.status === 'active' && (
        <VotePanel
          proposalId={proposalId}
          hasVoted={proposal.has_voted ?? false}
          onVote={handleVote}
        />
      )}
    </div>
  );
}
