'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import { ProposalCard } from '../../components/ProposalCard';
import { SectionHeader } from '../../components/SectionHeader';

interface Proposal {
  proposal_id: string;
  title: string;
  proposal_type: string;
  artwork_title?: string;
  listing_id?: string;
  votes_for: number;
  votes_against: number;
  votes_abstain: number;
  quorum_required: number;
  total_voting_power: number;
  status: string;
  expires_at?: string;
}

type FilterTab = 'all' | 'active' | 'passed' | 'rejected';

const tabDescriptions: Record<FilterTab, string> = {
  all: 'All governance proposals across every artwork on the exchange.',
  active: 'Proposals currently open for shareholder voting. Cast your votes before the deadline.',
  passed: 'Proposals that received majority approval and met quorum requirements.',
  rejected: 'Proposals that did not receive sufficient votes or failed to meet quorum.',
};

export default function GovernancePage() {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [filter, setFilter] = useState<FilterTab>('all');

  useEffect(() => {
    request<any>('/ops/fractional-governance/proposals', { unwrapData: false })
      .then((r) => setProposals(r?.data ?? r?.proposals ?? []))
      .catch(() => {});
  }, []);

  const filtered = proposals.filter((p) => filter === 'all' || p.status === filter);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Governance Proposals"
        subtitle="Vote on proposals that affect the artworks you own. Your voting power is proportional to your share holdings."
      />

      {/* Governance explanation */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-2">How Governance Works</h3>
        <p className="text-xs text-arc-text-2 leading-relaxed mb-3">
          As a shareholder, you have the right to vote on proposals affecting artworks in your portfolio.
          Each share equals one vote. Proposals require a minimum quorum to be valid.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <p className="text-arc-text-3 text-[10px] uppercase tracking-wider mb-0.5">Proposal Types</p>
            <p className="text-arc-text-2">Exhibition loans, licensing, derivatives, buyouts, governance changes</p>
          </div>
          <div>
            <p className="text-arc-text-3 text-[10px] uppercase tracking-wider mb-0.5">Voting Power</p>
            <p className="text-arc-text-2">1 share = 1 vote, proportional to your holdings in each artwork</p>
          </div>
          <div>
            <p className="text-arc-text-3 text-[10px] uppercase tracking-wider mb-0.5">Execution</p>
            <p className="text-arc-text-2">Passed proposals are executed automatically; revenue is distributed as dividends</p>
          </div>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-1.5">
        {(['all', 'active', 'passed', 'rejected'] as FilterTab[]).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 text-xs rounded-full border transition-colors ${
              filter === f
                ? 'bg-[var(--exchange-accent-dim)] border-[var(--exchange-accent-border)] text-[var(--exchange-accent)]'
                : 'border-arc-border-1 text-arc-text-3 hover:text-arc-text-2 hover:border-arc-border-2'
            }`}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      <p className="text-xs text-arc-text-3">{tabDescriptions[filter]}</p>

      {filtered.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-sm text-arc-text-2">No {filter === 'all' ? '' : filter + ' '}proposals found.</p>
          {filter === 'active' && (
            <p className="text-xs text-arc-text-3 mt-1">New proposals are submitted by shareholders when governance decisions arise.</p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((p) => (
            <ProposalCard
              key={p.proposal_id}
              proposalId={p.proposal_id}
              title={p.title}
              proposalType={p.proposal_type}
              artworkTitle={p.artwork_title}
              votesFor={p.votes_for}
              votesAgainst={p.votes_against}
              votesAbstain={p.votes_abstain}
              quorumRequired={p.quorum_required}
              totalVotingPower={p.total_voting_power}
              status={p.status}
              expiresAt={p.expires_at}
            />
          ))}
        </div>
      )}
    </div>
  );
}
