/**
 * Fractional Ownership Marketplace Page
 *
 * Browse and manage fractional ownership listings with share trading.
 */

import {
  FractionalListingsGrid,
  FractionalMetrics,
  RecentShareTransactions,
  TopShareholdersList,
} from '../../components/fractional-ownership';

export const metadata = {
  title: 'Fractional Ownership | ARC Admin',
  description: 'Fractional art ownership marketplace with DAO governance',
};

export default function FractionalOwnershipPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            Fractional Ownership Marketplace
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Democratize art investment through fractional ownership. Split artworks into 100-1M shares
            starting at $1-$100 per share. Shareholders gain voting rights, dividend income, and
            participate in DAO governance decisions.
          </p>
        </div>
      </div>

      {/* Dashboard Grid */}
      <div className="max-w-7xl mx-auto px-6 py-12 space-y-12">
        {/* Metrics Overview */}
        <section>
          <FractionalMetrics autoRefresh={true} refreshInterval={60000} />
        </section>

        {/* Active Listings */}
        <section>
          <FractionalListingsGrid autoRefresh={true} refreshInterval={30000} />
        </section>

        {/* Recent Transactions */}
        <section>
          <RecentShareTransactions autoRefresh={true} refreshInterval={15000} />
        </section>

        {/* Top Shareholders */}
        <section>
          <TopShareholdersList autoRefresh={true} refreshInterval={60000} />
        </section>
      </div>

      {/* System Info Footer */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-info-dim border border-arc-info rounded-[var(--arc-radius-button)] p-6">
          <h3 className="font-semibold text-arc-info mb-3">💎 Fractional Ownership Model</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-arc-info font-medium">Share Structure</div>
              <div className="text-arc-info">100-1M shares per artwork</div>
              <div className="text-xs text-arc-info mt-1">Price per share: $1-$100 typical range</div>
            </div>
            <div>
              <div className="text-arc-info font-medium">Blockchain Integration</div>
              <div className="text-arc-info">ERC-1155 tokens on Polygon</div>
              <div className="text-xs text-arc-info mt-1">Shares: Token IDs 1-999,999</div>
            </div>
            <div>
              <div className="text-arc-info font-medium">DAO Governance</div>
              <div className="text-arc-info">Weighted voting by shares owned</div>
              <div className="text-xs text-arc-info mt-1">50% quorum, simple majority</div>
            </div>
          </div>
        </div>

        <div className="mt-6 bg-arc-success-dim border border-arc-success rounded-[var(--arc-radius-button)] p-4">
          <h4 className="font-semibold text-arc-success text-sm mb-2">💰 Revenue Streams</h4>
          <div className="text-xs text-arc-success space-y-1">
            <div><strong>Initial Proceeds:</strong> Artist receives full proceeds when listing fully funded</div>
            <div><strong>Secondary Royalties:</strong> 10% artist royalty on NFT resales, split among shareholders</div>
            <div><strong>Exhibition Fees:</strong> Museum loan fees distributed as dividends</div>
            <div><strong>Licensing Revenue:</strong> Commercial licensing revenue shared proportionally</div>
            <div><strong>Print Sales:</strong> Revenue from limited edition prints distributed to shareholders</div>
          </div>
        </div>

        <div className="mt-6 bg-arc-gold-dim border border-arc-gold-border rounded-[var(--arc-radius-button)] p-4">
          <h4 className="font-semibold text-arc-gold-3 text-sm mb-2">🗳️ Governance Powers</h4>
          <div className="text-xs text-arc-gold-3 space-y-1">
            <div><strong>Exhibition Loans:</strong> Vote to approve/reject museum loan requests</div>
            <div><strong>Licensing Deals:</strong> Vote on commercial licensing opportunities</div>
            <div><strong>Derivative Works:</strong> Approve creation of derivative artworks</div>
            <div><strong>Forced Buyout:</strong> Vote on offers to purchase entire artwork</div>
            <div><strong>Governance Changes:</strong> Modify voting rules, quorum thresholds</div>
          </div>
        </div>

        <div className="mt-6 bg-arc-warning-dim border border-arc-warning rounded-[var(--arc-radius-button)] p-4">
          <h4 className="font-semibold text-arc-warning text-sm mb-2">⚠️ Important Notes</h4>
          <div className="text-xs text-arc-warning space-y-1">
            <div><strong>Platform Fee:</strong> 2.5% fee on all share purchases (250 bps)</div>
            <div><strong>Artist Royalty:</strong> 10% default, up to 50% max (artist sets at listing creation)</div>
            <div><strong>Minimum Investment:</strong> $100 minimum purchase (varies by listing)</div>
            <div><strong>Voting Period:</strong> 7 days default for all shareholder proposals</div>
            <div><strong>Original NFT:</strong> Artist receives unique NFT (Token ID 1,000,000+) when fully funded</div>
          </div>
        </div>
      </div>
    </div>
  );
}
