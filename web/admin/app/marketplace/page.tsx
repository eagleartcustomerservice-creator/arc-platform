/**
 * Secondary Marketplace Page
 *
 * Peer-to-peer trading interface for fractional shares with real-time order book.
 */

import {
  MarketplaceMetrics,
  TradingInterface,
  OrderBookPanel,
  RecentTradesPanel,
  UserOrdersPanel,
} from '../../components/marketplace';

export const metadata = {
  title: 'Secondary Marketplace | ARC Admin',
  description: 'Peer-to-peer fractional share trading with real-time order matching',
};

export default function SecondaryMarketplacePage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            Secondary Marketplace
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Buy and sell fractional art shares peer-to-peer. Real-time order matching with
            automatic settlement. Platform fee: 2.5% per trade. Create limit orders or execute
            market orders instantly.
          </p>
        </div>
      </div>

      {/* Dashboard Grid */}
      <div className="max-w-7xl mx-auto px-6 py-12 space-y-12">
        {/* Marketplace Metrics */}
        <section>
          <MarketplaceMetrics autoRefresh={true} refreshInterval={30000} />
        </section>

        {/* Trading Interface */}
        <section>
          <TradingInterface />
        </section>

        {/* Order Book & Recent Trades (2-column) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <OrderBookPanel autoRefresh={true} refreshInterval={5000} />
          <RecentTradesPanel autoRefresh={true} refreshInterval={10000} />
        </div>

        {/* User Orders */}
        <section>
          <UserOrdersPanel autoRefresh={true} refreshInterval={15000} />
        </section>
      </div>

      {/* System Info Footer */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-info-dim border border-arc-info rounded-[var(--arc-radius-button)] p-6">
          <h3 className="font-semibold text-arc-info mb-3">📊 How Trading Works</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-arc-info font-medium">1. Place Order</div>
              <div className="text-arc-info">Create buy/sell limit or market order</div>
              <div className="text-xs text-arc-info mt-1">Set price and quantity</div>
            </div>
            <div>
              <div className="text-arc-info font-medium">2. Order Matching</div>
              <div className="text-arc-info">Automatic price-time priority matching</div>
              <div className="text-xs text-arc-info mt-1">Best price gets filled first</div>
            </div>
            <div>
              <div className="text-arc-info font-medium">3. Settlement</div>
              <div className="text-arc-info">Instant share transfer + payment</div>
              <div className="text-xs text-arc-info mt-1">Automatic escrow & release</div>
            </div>
          </div>
        </div>

        <div className="mt-6 bg-arc-success-dim border border-arc-success rounded-[var(--arc-radius-button)] p-4">
          <h4 className="font-semibold text-arc-success text-sm mb-2">💰 Fee Structure</h4>
          <div className="text-xs text-arc-success space-y-1">
            <div><strong>Platform Fee:</strong> 2.5% per trade (split between buyer and seller)</div>
            <div><strong>Minimum Order:</strong> $100 USD equivalent</div>
            <div><strong>Settlement:</strong> Instant (shares transferred immediately)</div>
            <div><strong>Order Expiry:</strong> 30 days default (or good-til-cancelled)</div>
          </div>
        </div>

        <div className="mt-6 bg-arc-gold-dim border border-arc-gold-border rounded-[var(--arc-radius-button)] p-4">
          <h4 className="font-semibold text-arc-gold-3 text-sm mb-2">🎯 Order Types</h4>
          <div className="text-xs text-arc-gold-3 space-y-1">
            <div><strong>Limit Order:</strong> Buy/sell at specific price or better (may not fill immediately)</div>
            <div><strong>Market Order:</strong> Buy/sell at best available price (fills immediately)</div>
            <div><strong>Partial Fill:</strong> Orders can be filled in multiple trades</div>
            <div><strong>Minimum Fill:</strong> Optional minimum shares per fill (all-or-nothing protection)</div>
          </div>
        </div>
      </div>
    </div>
  );
}
