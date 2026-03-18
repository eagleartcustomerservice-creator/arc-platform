/**
 * Blockchain Monitoring Page
 *
 * Comprehensive dashboard for blockchain operations monitoring.
 */

import {
  EventMonitoringDashboard,
  WalletBalanceDashboard,
  BlockchainHealthMonitor,
} from '../../components/blockchain';

export const metadata = {
  title: 'Blockchain Monitor | ARC Admin',
  description: 'Real-time blockchain operations monitoring and health tracking',
};

export default function BlockchainPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            Blockchain Operations Monitor
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Real-time monitoring of blockchain events, wallet balances, RPC health, and gas prices.
            All dashboards auto-refresh to provide live operational visibility.
          </p>
        </div>
      </div>

      {/* Dashboard Grid */}
      <div className="max-w-7xl mx-auto px-6 py-12 space-y-12">
        {/* Blockchain Health Monitor */}
        <section>
          <BlockchainHealthMonitor autoRefresh={true} refreshInterval={30000} />
        </section>

        {/* Wallet Balance Dashboard */}
        <section>
          <WalletBalanceDashboard autoRefresh={true} refreshInterval={60000} />
        </section>

        {/* Event Monitoring Dashboard */}
        <section>
          <EventMonitoringDashboard autoRefresh={true} refreshInterval={15000} />
        </section>
      </div>

      {/* System Info Footer */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-info-dim border border-arc-info rounded-[var(--arc-radius-button)] p-6">
          <h3 className="font-semibold text-arc-info mb-3">📊 Dashboard Information</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-arc-info font-medium">Blockchain Health</div>
              <div className="text-arc-info">Updates every 30 seconds</div>
              <div className="text-xs text-arc-info mt-1">RPC status, event lag, gas prices</div>
            </div>
            <div>
              <div className="text-arc-info font-medium">Wallet Balance</div>
              <div className="text-arc-info">Updates every 60 seconds</div>
              <div className="text-xs text-arc-info mt-1">Balance, burn rate, runway estimation</div>
            </div>
            <div>
              <div className="text-arc-info font-medium">Event Monitor</div>
              <div className="text-arc-info">Updates every 15 seconds</div>
              <div className="text-xs text-arc-info mt-1">Real-time blockchain event feed</div>
            </div>
          </div>
        </div>

        <div className="mt-6 bg-arc-warning-dim border border-arc-warning rounded-[var(--arc-radius-button)] p-4">
          <h4 className="font-semibold text-arc-warning text-sm mb-2">⚠️ Alert Thresholds</h4>
          <div className="text-xs text-arc-warning space-y-1">
            <div><strong>Warning (0.5 MATIC):</strong> Operator wallet balance below 0.5 MATIC triggers warning alert</div>
            <div><strong>Critical (0.1 MATIC):</strong> Operator wallet balance below 0.1 MATIC triggers critical alert</div>
            <div><strong>Event Lag:</strong> Processing lag &gt; 15 minutes triggers alert</div>
            <div><strong>RPC Failure:</strong> All RPC endpoints down triggers critical alert</div>
          </div>
        </div>
      </div>
    </div>
  );
}
