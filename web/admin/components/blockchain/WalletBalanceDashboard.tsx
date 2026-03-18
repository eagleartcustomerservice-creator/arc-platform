'use client';

/**
 * Wallet Balance Monitoring Dashboard
 *
 * Displays operator wallet balance, history, and alert indicators.
 */

import { useState, useEffect } from 'react';
import api from '../../../shared/lib/api-client';

interface WalletBalance {
  address: string;
  balance_matic: number;
  balance_usd: number;
  last_checked: string;
  network: string;
}

interface BalanceHistory {
  timestamp: string;
  balance_matic: number;
  balance_usd: number;
}

interface WalletAlert {
  alert_id: string;
  severity: 'warning' | 'critical';
  threshold_matic: number;
  triggered_at: string;
  resolved_at?: string;
}

interface WalletBalanceDashboardProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
  className?: string;
}

export default function WalletBalanceDashboard({
  autoRefresh = true,
  refreshInterval = 60000, // 60 seconds
  className = '',
}: WalletBalanceDashboardProps) {
  const [balance, setBalance] = useState<WalletBalance | null>(null);
  const [history, setHistory] = useState<BalanceHistory[]>([]);
  const [alerts, setAlerts] = useState<WalletAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Load wallet data
  const loadWalletData = async () => {
    try {
      const [balanceData, historyData, alertsData] = await Promise.all([
        api.blockchain.getWalletBalance(),
        api.blockchain.getBalanceHistory({ days: 7 }),
        api.blockchain.getWalletAlerts({ resolved: false }),
      ]);

      setBalance(balanceData);
      setHistory(historyData);
      setAlerts(alertsData);
      setError(null);
    } catch (err: any) {
      console.error('Failed to load wallet data:', err);
      setError(err.message || 'Failed to load wallet data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWalletData();

    if (autoRefresh) {
      const interval = setInterval(loadWalletData, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  const getBalanceStatus = (balanceMatic: number): { color: string; label: string; icon: string } => {
    if (balanceMatic >= 1.0) {
      return { color: 'green', label: 'Healthy', icon: '✅' };
    } else if (balanceMatic >= 0.5) {
      return { color: 'yellow', label: 'Low', icon: '⚠️' };
    } else {
      return { color: 'red', label: 'Critical', icon: '🚨' };
    }
  };

  const calculateBurnRate = (): string => {
    if (history.length < 2) return 'N/A';

    const latest = history[0].balance_matic;
    const oldest = history[history.length - 1].balance_matic;
    const hoursSpan = (new Date(history[0].timestamp).getTime() - new Date(history[history.length - 1].timestamp).getTime()) / (1000 * 60 * 60);

    const burnRate = (oldest - latest) / hoursSpan; // MATIC per hour
    return burnRate > 0 ? `${burnRate.toFixed(4)} MATIC/hour` : '0 MATIC/hour';
  };

  const calculateRunwayHours = (): string => {
    if (history.length < 2 || !balance) return 'N/A';

    const latest = history[0].balance_matic;
    const oldest = history[history.length - 1].balance_matic;
    const hoursSpan = (new Date(history[0].timestamp).getTime() - new Date(history[history.length - 1].timestamp).getTime()) / (1000 * 60 * 60);

    const burnRate = (oldest - latest) / hoursSpan;
    if (burnRate <= 0) return '∞ (no burn)';

    const runwayHours = balance.balance_matic / burnRate;
    if (runwayHours > 720) return '> 30 days';
    if (runwayHours > 168) return `~${Math.floor(runwayHours / 24)} days`;
    return `~${Math.floor(runwayHours)} hours`;
  };

  if (loading && !balance) {
    return (
      <div className={`p-8 text-center ${className}`}>
        <div className="text-arc-text-2">Loading wallet data...</div>
      </div>
    );
  }

  if (!balance) {
    return (
      <div className={`p-8 text-center ${className}`}>
        <div className="text-arc-danger">Failed to load wallet balance</div>
      </div>
    );
  }

  const status = getBalanceStatus(balance.balance_matic);

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-arc-text-1">Operator Wallet Monitor</h2>
          <p className="text-arc-text-2 mt-1">Real-time balance and alert tracking</p>
        </div>
        <button
          onClick={loadWalletData}
          disabled={loading}
          className="px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info disabled:opacity-50 transition-colors"
        >
          {loading ? 'Loading...' : 'Refresh Now'}
        </button>
      </div>

      {/* Active Alerts */}
      {alerts.length > 0 && (
        <div className="bg-arc-danger-dim border-2 border-arc-danger rounded-[var(--arc-radius-button)] p-4">
          <div className="flex items-center space-x-2 mb-3">
            <span className="text-2xl">🚨</span>
            <h3 className="font-bold text-arc-danger text-lg">Active Wallet Alerts</h3>
          </div>
          <div className="space-y-2">
            {alerts.map((alert) => (
              <div key={alert.alert_id} className="bg-arc-bg-2 rounded p-3 border border-arc-danger">
                <div className="flex justify-between items-start">
                  <div>
                    <span className={`px-2 py-1 rounded text-xs font-semibold ${
                      alert.severity === 'critical' ? 'bg-arc-danger text-white' : 'bg-arc-warning-dim0 text-white'
                    }`}>
                      {alert.severity.toUpperCase()}
                    </span>
                    <p className="mt-2 text-sm text-arc-text-1">
                      Balance dropped below {alert.threshold_matic} MATIC
                    </p>
                    <p className="text-xs text-arc-text-2 mt-1">
                      Triggered: {new Date(alert.triggered_at).toLocaleString()}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Balance Card */}
      <div className={`bg-gradient-to-br from-${status.color}-50 to-${status.color}-100 rounded-[var(--arc-radius-card)] shadow-[var(--arc-shadow-card-hover)] p-8 border-2 border-${status.color}-300`}>
        <div className="flex justify-between items-start mb-6">
          <div>
            <div className="flex items-center space-x-2 mb-2">
              <span className="text-3xl">{status.icon}</span>
              <h3 className="text-lg font-semibold text-arc-text-2">Current Balance</h3>
            </div>
            <div className="text-5xl font-bold text-arc-text-1 mb-2">
              {balance.balance_matic.toFixed(4)} MATIC
            </div>
            <div className="text-xl text-arc-text-2">
              ≈ ${balance.balance_usd.toFixed(2)} USD
            </div>
          </div>
          <div className={`px-4 py-2 bg-${status.color}-500 text-white rounded-[var(--arc-radius-button)] font-semibold`}>
            {status.label}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 pt-6 border-t border-arc-border-2">
          <div>
            <div className="text-sm text-arc-text-2">Network</div>
            <div className="text-lg font-semibold text-arc-text-1 mt-1">{balance.network}</div>
          </div>
          <div>
            <div className="text-sm text-arc-text-2">Last Checked</div>
            <div className="text-lg font-semibold text-arc-text-1 mt-1">
              {new Date(balance.last_checked).toLocaleString()}
            </div>
          </div>
        </div>

        <div className="mt-4 p-3 bg-arc-bg-2 bg-opacity-50 rounded-[var(--arc-radius-button)]">
          <div className="text-xs text-arc-text-2">Wallet Address</div>
          <div className="font-mono text-sm text-arc-text-1 mt-1 break-all">{balance.address}</div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] p-6 border border-arc-border-1">
          <div className="text-sm text-arc-text-2 mb-2">Burn Rate</div>
          <div className="text-2xl font-bold text-arc-text-1">{calculateBurnRate()}</div>
          <div className="text-xs text-arc-text-3 mt-1">Average over last 7 days</div>
        </div>

        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] p-6 border border-arc-border-1">
          <div className="text-sm text-arc-text-2 mb-2">Estimated Runway</div>
          <div className="text-2xl font-bold text-arc-text-1">{calculateRunwayHours()}</div>
          <div className="text-xs text-arc-text-3 mt-1">At current burn rate</div>
        </div>

        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] p-6 border border-arc-border-1">
          <div className="text-sm text-arc-text-2 mb-2">Alert Threshold</div>
          <div className="text-2xl font-bold text-arc-gold-1">0.5 MATIC</div>
          <div className="text-xs text-arc-text-3 mt-1">Warning triggered below this</div>
        </div>
      </div>

      {/* Balance History Chart */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] border border-arc-border-1 overflow-hidden">
        <div className="px-6 py-4 bg-arc-bg-1 border-b border-arc-border-1">
          <h3 className="font-semibold text-arc-text-1">Balance History (7 Days)</h3>
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center text-arc-text-3">No history data available</div>
        ) : (
          <div className="p-6">
            {/* Simple ASCII-style chart */}
            <div className="space-y-2">
              {history.slice().reverse().map((entry, idx) => {
                const maxBalance = Math.max(...history.map((h) => h.balance_matic));
                const barWidth = (entry.balance_matic / maxBalance) * 100;

                return (
                  <div key={idx} className="flex items-center space-x-3">
                    <div className="text-xs text-arc-text-2 w-32">
                      {new Date(entry.timestamp).toLocaleDateString()}
                    </div>
                    <div className="flex-1 bg-arc-bg-3 rounded-full h-6 overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-arc-info-dim0 to-arc-info h-full flex items-center px-2 transition-all duration-300"
                        style={{ width: `${barWidth}%` }}
                      >
                        <span className="text-xs text-white font-semibold">
                          {entry.balance_matic.toFixed(4)}
                        </span>
                      </div>
                    </div>
                    <div className="text-xs text-arc-text-2 w-20">
                      ${entry.balance_usd.toFixed(2)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Error Display */}
      {error && (
        <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-4">
          <div className="flex items-center space-x-2">
            <span className="text-arc-danger font-semibold">Error:</span>
            <span className="text-arc-danger">{error}</span>
          </div>
        </div>
      )}

      {/* Auto-refresh Indicator */}
      {autoRefresh && (
        <div className="text-center text-sm text-arc-text-3">
          Auto-refreshing every {refreshInterval / 1000} seconds
        </div>
      )}
    </div>
  );
}
