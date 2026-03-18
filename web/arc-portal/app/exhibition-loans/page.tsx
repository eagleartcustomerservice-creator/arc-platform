/**
 * Exhibition Loan Management Page
 *
 * Comprehensive dashboard for managing museum and gallery loans.
 */

import {
  LoanApplicationsDashboard,
  ActiveLoansPanel,
  LoanRevenueMetrics,
  ShareholderVotingPanel,
} from '../../components/exhibition-loans';

export const metadata = {
  title: 'Exhibition Loans | ARC Admin',
  description: 'Museum and gallery loan management with DAO governance',
};

export default function ExhibitionLoansPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            Museum & Gallery Loan Program
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Manage exhibition loans with automatic shareholder governance, insurance tracking,
            and condition reporting. Track loans from application through return with complete
            lifecycle visibility.
          </p>
        </div>
      </div>

      {/* Dashboard Grid */}
      <div className="max-w-7xl mx-auto px-6 py-12 space-y-12">
        {/* Revenue Metrics */}
        <section>
          <LoanRevenueMetrics autoRefresh={true} refreshInterval={60000} />
        </section>

        {/* Loan Applications */}
        <section>
          <LoanApplicationsDashboard autoRefresh={true} refreshInterval={30000} />
        </section>

        {/* Active Loans */}
        <section>
          <ActiveLoansPanel autoRefresh={true} refreshInterval={30000} />
        </section>

        {/* Shareholder Voting */}
        <section>
          <ShareholderVotingPanel autoRefresh={true} refreshInterval={20000} />
        </section>
      </div>

      {/* System Info Footer */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-info-dim border border-arc-info rounded-[var(--arc-radius-button)] p-6">
          <h3 className="font-semibold text-arc-info mb-3">🏛️ Loan Workflow</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
            <div>
              <div className="text-arc-info font-medium">1. Application</div>
              <div className="text-arc-info">Museum submits loan request</div>
              <div className="text-xs text-arc-info mt-1">Exhibition details, dates, insurance</div>
            </div>
            <div>
              <div className="text-arc-info font-medium">2. Approval</div>
              <div className="text-arc-info">Shareholder vote (if fractional)</div>
              <div className="text-xs text-arc-info mt-1">50% quorum, simple majority</div>
            </div>
            <div>
              <div className="text-arc-info font-medium">3. Exhibition</div>
              <div className="text-arc-info">Shipping, display, monitoring</div>
              <div className="text-xs text-arc-info mt-1">Condition reports, insurance tracking</div>
            </div>
            <div>
              <div className="text-arc-info font-medium">4. Return</div>
              <div className="text-arc-info">Return shipment, inspection</div>
              <div className="text-xs text-arc-info mt-1">Fee distribution to shareholders</div>
            </div>
          </div>
        </div>

        <div className="mt-6 bg-arc-success-dim border border-arc-success rounded-[var(--arc-radius-button)] p-4">
          <h4 className="font-semibold text-arc-success text-sm mb-2">💰 Revenue Model</h4>
          <div className="text-xs text-arc-success space-y-1">
            <div><strong>Exhibition Fees:</strong> $10K-$100K per loan depending on artwork value and duration</div>
            <div><strong>Insurance Requirements:</strong> Venue must provide wall-to-wall insurance at 125% replacement value</div>
            <div><strong>Fee Distribution:</strong> Fees automatically distributed to shareholders as dividends</div>
            <div><strong>Artist Approval:</strong> Artists retain right to deny loans for brand protection</div>
          </div>
        </div>

        <div className="mt-6 bg-arc-warning-dim border border-arc-warning rounded-[var(--arc-radius-button)] p-4">
          <h4 className="font-semibold text-arc-warning text-sm mb-2">⚠️ Governance Rules</h4>
          <div className="text-xs text-arc-warning space-y-1">
            <div><strong>Fractional Artworks:</strong> Require shareholder approval vote before loan can proceed</div>
            <div><strong>Voting Period:</strong> 7 days for shareholders to cast votes</div>
            <div><strong>Quorum:</strong> 50% of shares must vote for proposal to be valid</div>
            <div><strong>Approval Threshold:</strong> Simple majority (50%+1) required to approve loan</div>
          </div>
        </div>
      </div>
    </div>
  );
}
