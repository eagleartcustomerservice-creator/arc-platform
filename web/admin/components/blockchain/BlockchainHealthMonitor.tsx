'use client';

/**
 * Blockchain Health Monitor Component
 *
 * Monitors RPC connectivity, event processing lag, and gas prices.
 */

import { useState, useEffect } from 'react';
import api from '../../../shared/lib/api-client';

interface RPCStatus {
  endpoint: string;
  status: 'healthy' | 'degraded' | 'down';
  latency_ms: number;
  last_checked: string;
  error_message?: string;
}

interface EventProcessingStats {
  pending_events: number;
  processing_lag_seconds: number;
  last_event_time: string;
  events_per_minute: number;
}

interface GasStats {
  base_fee_gwei: number;
  priority_fee_gwei: number;
  estimated_cost_usd: number;
  network: string;
  timestamp: string;
}

interface BlockchainHealthMonitorProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
  className?: string;
}

export default function BlockchainHealthMonitor({
  autoRefresh = true,
  refreshInterval = 30000, // 30 seconds
  className = '',
}: BlockchainHealthMonitorProps) {
  const [rpcStatus, setRpcStatus] = useState<RPCStatus[]>([]);
  const [eventStats, setEventStats] = useState<EventProcessingStats | null>(null);
  const [gasStats, setGasStats] = useState<GasStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Load health data
  const loadHealthData = async () => {
    try {
      const [rpcData, eventsData, gasData] = await Promise.all([
        api.blockchain.getRPCStatus(),
        api.blockchain.getEventProcessingStats(),
        api.blockchain.getGasStats(),
      ]);

      setRpcStatus(rpcData);
      setEventStats(eventsData);
      setGasStats(gasData);
      setError(null);
    } catch (err: any) {
      console.error('Failed to load blockchain health data:', err);
      setError(err.message || 'Failed to load health data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHealthData();

    if (autoRefresh) {
      const interval = setInterval(loadHealthData, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  const getRPCStatusColor = (status: string): string => {
    switch (status) {
      case 'healthy':
        return 'green';
      case 'degraded':
        return 'yellow';
      case 'down':
        return 'red';
      default:
        return 'gray';
    }
  };

  const getLatencyStatus = (latencyMs: number): { color: string; label: string } => {
    if (latencyMs < 100) return { color: 'green', label: 'Excellent' };
    if (latencyMs < 300) return { color: 'yellow', label: 'Good' };
    if (latencyMs < 1000) return { color: 'orange', label: 'Slow' };
    return { color: 'red', label: 'Very Slow' };
  };

  const getProcessingLagStatus = (lagSeconds: number): { color: string; label: string } => {
    if (lagSeconds < 60) return { color: 'green', label: 'Real-time' };
    if (lagSeconds < 300) return { color: 'yellow', label: 'Minor Lag' };
    if (lagSeconds < 900) return { color: 'orange', label: 'Delayed' };
    return { color: 'red', label: 'Severe Lag' };
  };

  const getGasPriceStatus = (baseFeeGwei: number): { color: string; label: string } => {
    if (baseFeeGwei < 30) return { color: 'green', label: 'Low' };
    if (baseFeeGwei < 100) return { color: 'yellow', label: 'Normal' };
    if (baseFeeGwei < 300) return { color: 'orange', label: 'High' };
    return { color: 'red', label: 'Very High' };
  };

  const healthyRPCs = rpcStatus.filter((r) => r.status === 'healthy').length;
  const totalRPCs = rpcStatus.length;
  const overallRPCHealth = healthyRPCs === totalRPCs ? 'healthy' : healthyRPCs > 0 ? 'degraded' : 'down';

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-arc-text-1">Blockchain Health Monitor</h2>
          <p className="text-arc-text-2 mt-1">RPC connectivity, event processing, and gas tracking</p>
        </div>
        <button
          onClick={loadHealthData}
          disabled={loading}
          className="px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info disabled:opacity-50 transition-colors"
        >
          {loading ? 'Loading...' : 'Refresh Now'}
        </button>
      </div>

      {/* Overall Health Status */}
      <div className={`bg-gradient-to-br from-${getRPCStatusColor(overallRPCHealth)}-50 to-${getRPCStatusColor(overallRPCHealth)}-100 rounded-[var(--arc-radius-card)] shadow-[var(--arc-shadow-card-hover)] p-6 border-2 border-${getRPCStatusColor(overallRPCHealth)}-300`}>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-arc-text-2 mb-2">Overall System Health</h3>
            <div className="text-4xl font-bold text-arc-text-1 capitalize">{overallRPCHealth}</div>
          </div>
          <div className="text-6xl">
            {overallRPCHealth === 'healthy' ? '✅' : overallRPCHealth === 'degraded' ? '⚠️' : '🔴'}
          </div>
        </div>
        <div className="mt-4 text-sm text-arc-text-2">
          {healthyRPCs} of {totalRPCs} RPC endpoints operational
        </div>
      </div>

      {/* RPC Status Grid */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] border border-arc-border-1 overflow-hidden">
        <div className="px-6 py-4 bg-arc-bg-1 border-b border-arc-border-1">
          <h3 className="font-semibold text-arc-text-1">RPC Endpoints Status</h3>
        </div>

        {loading && rpcStatus.length === 0 ? (
          <div className="p-8 text-center text-arc-text-3">Loading RPC status...</div>
        ) : rpcStatus.length === 0 ? (
          <div className="p-8 text-center text-arc-text-3">No RPC endpoints configured</div>
        ) : (
          <div className="divide-y divide-arc-border-1">
            {rpcStatus.map((rpc, idx) => {
              const color = getRPCStatusColor(rpc.status);
              const latencyStatus = getLatencyStatus(rpc.latency_ms);

              return (
                <div key={idx} className="p-4 hover:bg-arc-bg-1 transition-colors">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center space-x-3 mb-2">
                        <span className={`w-3 h-3 rounded-full bg-${color}-500`}></span>
                        <span className="font-mono text-sm text-arc-text-1">{rpc.endpoint}</span>
                        <span className={`px-2 py-1 rounded text-xs font-semibold bg-${color}-100 text-${color}-800`}>
                          {rpc.status.toUpperCase()}
                        </span>
                      </div>

                      <div className="ml-6 space-y-1">
                        <div className="flex items-center space-x-4 text-sm">
                          <div>
                            <span className="text-arc-text-2">Latency:</span>{' '}
                            <span className={`font-semibold text-${latencyStatus.color}-600`}>
                              {rpc.latency_ms}ms
                            </span>
                            <span className="text-arc-text-3 ml-1">({latencyStatus.label})</span>
                          </div>
                          <div>
                            <span className="text-arc-text-2">Last Checked:</span>{' '}
                            <span className="text-arc-text-1">
                              {new Date(rpc.last_checked).toLocaleString()}
                            </span>
                          </div>
                        </div>

                        {rpc.error_message && (
                          <div className="p-2 bg-arc-danger-dim border border-arc-danger rounded text-xs">
                            <span className="font-semibold text-arc-danger">Error:</span>{' '}
                            <span className="text-arc-danger">{rpc.error_message}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Gas Tracker */}
      {gasStats && (
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] border border-arc-border-1 overflow-hidden">
          <div className="px-6 py-4 bg-arc-bg-1 border-b border-arc-border-1">
            <h3 className="font-semibold text-arc-text-1">Gas Price Tracker ({gasStats.network})</h3>
          </div>

          <div className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <div className="text-sm text-arc-text-2 mb-2">Base Fee</div>
                <div className="text-3xl font-bold text-arc-text-1">{gasStats.base_fee_gwei.toFixed(2)}</div>
                <div className="text-sm text-arc-text-2">Gwei</div>
                <div className="text-xs mt-2">
                  <span className={`px-2 py-1 rounded bg-${getGasPriceStatus(gasStats.base_fee_gwei).color}-100 text-${getGasPriceStatus(gasStats.base_fee_gwei).color}-800 font-semibold`}>
                    {getGasPriceStatus(gasStats.base_fee_gwei).label}
                  </span>
                </div>
              </div>

              <div>
                <div className="text-sm text-arc-text-2 mb-2">Priority Fee</div>
                <div className="text-3xl font-bold text-arc-text-1">{gasStats.priority_fee_gwei.toFixed(2)}</div>
                <div className="text-sm text-arc-text-2">Gwei</div>
              </div>

              <div>
                <div className="text-sm text-arc-text-2 mb-2">Est. Mint Cost</div>
                <div className="text-3xl font-bold text-arc-text-1">${gasStats.estimated_cost_usd.toFixed(3)}</div>
                <div className="text-sm text-arc-text-2">USD per tx</div>
              </div>
            </div>

            <div className="mt-4 text-xs text-arc-text-3">
              Last updated: {new Date(gasStats.timestamp).toLocaleString()}
            </div>
          </div>
        </div>
      )}

      {/* Event Processing Stats */}
      {eventStats && (
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] border border-arc-border-1 overflow-hidden">
          <div className="px-6 py-4 bg-arc-bg-1 border-b border-arc-border-1">
            <h3 className="font-semibold text-arc-text-1">Event Processing Pipeline</h3>
          </div>

          <div className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              <div>
                <div className="text-sm text-arc-text-2 mb-2">Pending Events</div>
                <div className="text-3xl font-bold text-arc-text-1">{eventStats.pending_events}</div>
              </div>

              <div>
                <div className="text-sm text-arc-text-2 mb-2">Processing Lag</div>
                <div className="text-3xl font-bold text-arc-text-1">
                  {eventStats.processing_lag_seconds < 60
                    ? `${eventStats.processing_lag_seconds}s`
                    : `${Math.floor(eventStats.processing_lag_seconds / 60)}m`}
                </div>
                <div className="text-xs mt-1">
                  <span className={`px-2 py-1 rounded bg-${getProcessingLagStatus(eventStats.processing_lag_seconds).color}-100 text-${getProcessingLagStatus(eventStats.processing_lag_seconds).color}-800 font-semibold`}>
                    {getProcessingLagStatus(eventStats.processing_lag_seconds).label}
                  </span>
                </div>
              </div>

              <div>
                <div className="text-sm text-arc-text-2 mb-2">Events/Minute</div>
                <div className="text-3xl font-bold text-arc-text-1">
                  {eventStats.events_per_minute.toFixed(1)}
                </div>
              </div>

              <div>
                <div className="text-sm text-arc-text-2 mb-2">Last Event</div>
                <div className="text-lg font-semibold text-arc-text-1">
                  {new Date(eventStats.last_event_time).toLocaleString()}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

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
