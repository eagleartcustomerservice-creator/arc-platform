'use client';

import { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { request } from '@arc/shared/lib/api-client';
import { VotePanel } from '../../../components/VotePanel';
import { SectionHeader } from '../../../components/SectionHeader';

interface ProposalDetail {
  proposal_id: string;
  title: string;
  description: string;
  proposal_type: string;
  listing_id: string;
  artwork_title?: string;
  proposer_name?: string;
  votes_for: number;
  votes_against: number;
  votes_abstain: number;
  quorum_required: number;
  total_voting_power: number;
  status: string;
  has_voted: boolean;
  expires_at?: string;
  created_at: string;
}

export default function ProposalDetailPage({ params }: { params: Promise<{ proposal_id: string }> }) {
  const { proposal_id } = use(params);
  const [proposal, setProposal] = useState<ProposalDetail | null>(null);

  useEffect(() => {
    request<any>(`/ops/fractional-governance/proposals/${proposal_id}`, { unwrapData: false })
      .then((r) => setProposal(r?.data ?? r))
      .catch(() => {});
  }, [proposal_id]);

  const handleVote = async (_id: string, vote: string, notes?: string) => {
    await request<any>('/ops/fractional-governance/vote', {
      method: 'POST',
      body: { proposal_id, vote, notes },
      unwrapData: false,
    });
  };

  if (!proposal) {
    return <div className="flex items-center justify-center min-h-[40vh] text-arc-text-3 text-sm">Loading...</div>;
  }

  const totalVotes = proposal.votes_for + proposal.votes_against + proposal.votes_abstain;
  const forPct = totalVotes > 0 ? (proposal.votes_for / totalVotes) * 100 : 0;
  const againstPct = totalVotes > 0 ? (proposal.votes_against / totalVotes) * 100 : 0;
  const abstainPct = totalVotes > 0 ? (proposal.votes_abstain / totalVotes) * 100 : 0;
  const quorumPct = proposal.total_voting_power > 0 ? (totalVotes / proposal.total_voting_power) * 100 : 0;
  const quorumMet = quorumPct >= proposal.quorum_required;

  const timeRemaining = proposal.expires_at ? (() => {
    const ms = new Date(proposal.expires_at!).getTime() - Date.now();
    if (ms <= 0) return 'Expired';
    const hours = Math.floor(ms / 3600000);
    const days = Math.floor(hours / 24);
    if (days > 0) return `${days}d ${hours % 24}h remaining`;
    return `${hours}h remaining`;
  })() : null;

  const statusColors: Record<string, string> = {
    active: 'bg-[var(--exchange-accent-dim)] text-[var(--exchange-accent)] border-[var(--exchange-accent-border)]',
    passed: 'bg-blue-500/10 text-blue-400 border-blue-500',
    rejected: 'bg-red-500/10 text-red-400 border-red-500',
    executed: 'bg-purple-500/10 text-purple-400 border-purple-500',
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2">
        <Link href="/governance" className="text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors">Governance</Link>
        <span className="text-xs text-arc-text-3">/</span>
        <span className="text-xs text-arc-text-2 truncate">{proposal.title}</span>
      </div>

      <div>
        <div className="flex items-start justify-between gap-3 mb-2">
          <h1 className="text-xl font-bold text-arc-text-1">{proposal.title}</h1>
          <span className={`shrink-0 inline-flex px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded-full border ${statusColors[proposal.status] ?? 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1'}`}>
            {proposal.status}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-arc-bg-3 text-arc-text-3 uppercase tracking-wider">
            {proposal.proposal_type.replace(/_/g, ' ')}
          </span>
          {proposal.artwork_title && (
            <Link href={`/artwork/${proposal.listing_id}`} className="text-xs text-arc-text-3 hover:text-[var(--exchange-accent)] transition-colors">
              {proposal.artwork_title}
            </Link>
          )}
          {proposal.proposer_name && (
            <>
              <span className="h-3 w-px bg-arc-border-2" />
              <span className="text-xs text-arc-text-3">Proposed by {proposal.proposer_name}</span>
            </>
          )}
          {timeRemaining && (
            <>
              <span className="h-3 w-px bg-arc-border-2" />
              <span className={`text-xs ${timeRemaining === 'Expired' ? 'text-red-400' : 'text-arc-text-3'}`}>{timeRemaining}</span>
            </>
          )}
        </div>
      </div>

      {/* Description */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-2">Description</h3>
        <p className="text-sm text-arc-text-2 whitespace-pre-wrap leading-relaxed">{proposal.description || 'No description provided.'}</p>
      </div>

      {/* Voting Results */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">Voting Results</h3>
          <span className="text-xs text-arc-text-3 tabular-nums">{totalVotes} total votes</span>
        </div>

        <div className="space-y-3">
          <div>
            <div className="flex justify-between text-xs mb-0.5">
              <span className="text-[var(--exchange-accent)] font-medium">Approve</span>
              <span className="text-arc-text-2 tabular-nums">{forPct.toFixed(1)}% ({proposal.votes_for} votes)</span>
            </div>
            <div className="h-2.5 bg-arc-bg-3 rounded-full overflow-hidden">
              <div className="h-full bg-[var(--exchange-accent)] rounded-full transition-all duration-500" style={{ width: `${forPct}%` }} />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-xs mb-0.5">
              <span className="text-red-400 font-medium">Reject</span>
              <span className="text-arc-text-2 tabular-nums">{againstPct.toFixed(1)}% ({proposal.votes_against} votes)</span>
            </div>
            <div className="h-2.5 bg-arc-bg-3 rounded-full overflow-hidden">
              <div className="h-full bg-red-400 rounded-full transition-all duration-500" style={{ width: `${againstPct}%` }} />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-xs mb-0.5">
              <span className="text-arc-text-3 font-medium">Abstain</span>
              <span className="text-arc-text-2 tabular-nums">{abstainPct.toFixed(1)}% ({proposal.votes_abstain} votes)</span>
            </div>
            <div className="h-2.5 bg-arc-bg-3 rounded-full overflow-hidden">
              <div className="h-full bg-arc-bg-1 rounded-full transition-all duration-500" style={{ width: `${abstainPct}%` }} />
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-arc-border-1">
          <div className="flex justify-between text-xs mb-0.5">
            <span className="text-arc-text-3">Quorum Progress</span>
            <span className={`tabular-nums font-medium ${quorumMet ? 'text-[var(--exchange-accent)]' : 'text-arc-text-3'}`}>
              {quorumPct.toFixed(1)}% / {proposal.quorum_required}% required
              {quorumMet && ' (met)'}
            </span>
          </div>
          <div className="h-1.5 bg-arc-bg-3 rounded-full overflow-hidden">
            <div className={`h-full rounded-full transition-all duration-500 ${quorumMet ? 'bg-[var(--exchange-accent)]' : 'bg-blue-400'}`} style={{ width: `${Math.min(quorumPct, 100)}%` }} />
          </div>
          <p className="text-[10px] text-arc-text-3 mt-1">
            {quorumMet
              ? 'Quorum has been reached. The vote result is binding.'
              : `${(proposal.quorum_required - quorumPct).toFixed(1)}% more participation needed to reach quorum.`
            }
          </p>
        </div>
      </div>

      {/* Proposal Info */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Proposal Details</h3>
        <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
          <div>
            <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Type</p>
            <p className="text-sm font-medium text-arc-text-1 capitalize">{proposal.proposal_type.replace(/_/g, ' ')}</p>
          </div>
          <div>
            <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Status</p>
            <p className="text-sm font-medium text-arc-text-1 capitalize">{proposal.status}</p>
          </div>
          <div>
            <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Total Voting Power</p>
            <p className="text-sm font-medium text-arc-text-1 tabular-nums">{proposal.total_voting_power.toLocaleString()}</p>
          </div>
          <div>
            <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Submitted</p>
            <p className="text-sm font-medium text-arc-text-1">{new Date(proposal.created_at).toLocaleDateString()}</p>
          </div>
        </div>
      </div>

      {/* Vote Panel */}
      {proposal.status === 'active' && (
        <VotePanel
          proposalId={proposal.proposal_id}
          hasVoted={proposal.has_voted}
          onVote={handleVote}
        />
      )}

      {/* How Governance Works */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-2">About Governance Voting</h3>
        <p className="text-xs text-arc-text-2 leading-relaxed">
          Each share you hold in this artwork gives you one vote. Proposals require a minimum quorum of {proposal.quorum_required}%
          participation to be binding. If approved, proposals are executed by the exchange custodian according to the terms described.
          Vote results are final once the voting period ends and quorum is met.
        </p>
      </div>
    </div>
  );
}
