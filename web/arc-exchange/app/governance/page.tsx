'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { api } from '@arc/shared/lib/api-client';
import { ProposalCard } from '../../components/ProposalCard';
import { SectionHeader } from '../../components/SectionHeader';
import { Tabs } from '@arc/shared/components';
import { LoadingSpinner } from '@arc/shared/components/LoadingSpinner';

interface Proposal {
  proposal_id: string;
  title: string;
  proposal_type: string;
  artwork_title?: string;
  votes_for: number;
  votes_against: number;
  votes_abstain: number;
  quorum_required: number;
  total_voting_power: number;
  status: string;
  expires_at?: string;
  [key: string]: unknown;
}

export default function GovernancePage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('active');

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace('/login');
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    if (!isAuthenticated) return;
    async function load() {
      try {
        const res = await api.exchange.getProposals();
        const arr = Array.isArray(res) ? res : (res as { items?: Proposal[] })?.items ?? [];
        setProposals(arr as Proposal[]);
      } catch {
        // Silent
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [isAuthenticated]);

  if (isLoading || !isAuthenticated) return null;

  const filtered = proposals.filter((p) => {
    if (tab === 'active') return p.status === 'active';
    if (tab === 'passed') return p.status === 'passed' || p.status === 'executed';
    return p.status === 'rejected';
  });

  const tabDescriptions: Record<string, string> = {
    active: 'Proposals currently open for shareholder voting. Cast your votes before the deadline.',
    passed: 'Proposals that received majority approval and met quorum requirements. These are either executed or pending execution.',
    rejected: 'Proposals that did not receive sufficient votes or failed to meet quorum.',
  };

  return (
    <div className="max-w-[1440px] mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-8">
      <SectionHeader
        title="Governance"
        subtitle="Vote on proposals that affect the artworks you own. Your voting power is proportional to your share holdings."
      />

      {/* Governance explanation panel */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4 mb-6">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-2">How Governance Works</h3>
        <p className="text-xs text-arc-text-2 leading-relaxed mb-3">
          As a shareholder, you have the right to vote on proposals that affect the artworks in your portfolio.
          Each share you hold equals one vote. Proposals require a minimum quorum (percentage of total voting power)
          to be valid.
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

      <Tabs
        tabs={[
          { id: 'active', label: 'Active' },
          { id: 'passed', label: 'Passed' },
          { id: 'rejected', label: 'Rejected' },
        ]}
        value={tab}
        onChange={setTab}
      />

      <p className="text-xs text-arc-text-3 mt-3 mb-4">{tabDescriptions[tab]}</p>

      <div>
        {loading ? (
          <div className="flex items-center justify-center min-h-[40vh]"><LoadingSpinner size="lg" /></div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-sm text-arc-text-2">No {tab} proposals</p>
            {tab === 'active' && (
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
                votesFor={p.votes_for ?? 0}
                votesAgainst={p.votes_against ?? 0}
                votesAbstain={p.votes_abstain ?? 0}
                quorumRequired={p.quorum_required ?? 0}
                totalVotingPower={p.total_voting_power ?? 0}
                status={p.status}
                expiresAt={p.expires_at}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
