/**
 * DAO Governance Page
 *
 * Shareholder proposal and voting interface for fractional artworks.
 */

import {
  ActiveProposalsPanel,
  ProposalHistoryPanel,
  GovernanceMetrics,
  VotingPowerDistribution,
} from '../../components/governance';

export const metadata = {
  title: 'DAO Governance | ARC Admin',
  description: 'Shareholder governance and voting for fractional artworks',
};

export default function GovernancePage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            DAO Governance
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Decentralized governance for fractional artworks. Shareholders vote on exhibition loans,
            licensing deals, derivative works, forced buyouts, and governance rule changes. Voting
            power weighted by share ownership with 50% quorum requirement.
          </p>
        </div>
      </div>

      {/* Dashboard Grid */}
      <div className="max-w-7xl mx-auto px-6 py-12 space-y-12">
        {/* Metrics */}
        <section>
          <GovernanceMetrics autoRefresh={true} refreshInterval={60000} />
        </section>

        {/* Active Proposals */}
        <section>
          <ActiveProposalsPanel autoRefresh={true} refreshInterval={20000} />
        </section>

        {/* Voting Power Distribution */}
        <section>
          <VotingPowerDistribution autoRefresh={true} refreshInterval={60000} />
        </section>

        {/* Proposal History */}
        <section>
          <ProposalHistoryPanel autoRefresh={true} refreshInterval={60000} />
        </section>
      </div>

      {/* System Info Footer */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-gold-dim border border-arc-gold-border rounded-[var(--arc-radius-button)] p-6">
          <h3 className="font-semibold text-arc-gold-3 mb-3">🗳️ Governance Model</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
            <div>
              <div className="text-arc-gold-1 font-medium">Voting Power</div>
              <div className="text-arc-gold-3">1 share = 1 vote</div>
              <div className="text-xs text-arc-gold-1 mt-1">Weighted by ownership</div>
            </div>
            <div>
              <div className="text-arc-gold-1 font-medium">Quorum</div>
              <div className="text-arc-gold-3">50% of shares must vote</div>
              <div className="text-xs text-arc-gold-1 mt-1">Required for validity</div>
            </div>
            <div>
              <div className="text-arc-gold-1 font-medium">Approval</div>
              <div className="text-arc-gold-3">Simple majority (50%+1)</div>
              <div className="text-xs text-arc-gold-1 mt-1">Of votes cast</div>
            </div>
            <div>
              <div className="text-arc-gold-1 font-medium">Voting Period</div>
              <div className="text-arc-gold-3">7 days default</div>
              <div className="text-xs text-arc-gold-1 mt-1">Configurable per artwork</div>
            </div>
          </div>
        </div>

        <div className="mt-6 bg-arc-info-dim border border-arc-info rounded-[var(--arc-radius-button)] p-4">
          <h4 className="font-semibold text-arc-info text-sm mb-2">📋 Proposal Types</h4>
          <div className="text-xs text-arc-info space-y-1">
            <div><strong>Exhibition Loan:</strong> Approve museum/gallery loan requests ($10K-$100K fees)</div>
            <div><strong>Licensing Deal:</strong> Approve commercial licensing opportunities</div>
            <div><strong>Derivative Creation:</strong> Allow derivative works or reproductions</div>
            <div><strong>Forced Buyout:</strong> Accept offers to purchase entire artwork</div>
            <div><strong>Governance Change:</strong> Modify voting rules, quorum, or fee structure</div>
          </div>
        </div>
      </div>
    </div>
  );
}
