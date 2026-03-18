'use client';

/**
 * System Health Monitor
 *
 * Displays real-time system health status including:
 * - Service availability
 * - Database connectivity
 * - Blockchain connectivity
 * - API performance metrics
 * - Error rates
 */

import { useEffect, useState } from 'react';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

interface HealthStatus {
  ok: boolean;
  status: string;
  checks?: Record<string, {
    ok: boolean;
    latency_ms?: number;
    provider?: string;
    error?: string;
  }>;
  metrics?: {
    uptime: number;
    request_count: number;
    error_rate: number;
    avg_response_time: number;
  };
}

export function SystemHealthMonitor() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHealth = async () => {
    try {
      const response = await fetch('/api/health');
      if (!response.ok) {
        throw new Error('Failed to fetch health status');
      }
      const data = await response.json();
      setHealth(data);
      setError(null);
    } catch (err) {
      console.error('Failed to fetch health:', err);
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setIsLoading(false);
    }
  };

  const { lastRefresh, isPaused, pause, resume } = useAutoRefresh(
    fetchHealth,
    { interval: 10000 } // 10 seconds
  );

  useEffect(() => {
    fetchHealth();
  }, []);

  const getStatusColor = (ok: boolean) => {
    return ok ? 'bg-arc-success-dim0' : 'bg-arc-danger';
  };

  const getStatusBadge = (ok: boolean) => {
    return ok ? (
      <span className="px-2 py-1 text-xs font-semibold rounded-full bg-arc-success-dim text-arc-success">
        Healthy
      </span>
    ) : (
      <span className="px-2 py-1 text-xs font-semibold rounded-full bg-arc-danger-dim text-arc-danger">
        Unhealthy
      </span>
    );
  };

  const formatUptime = (seconds: number) => {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);

    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  };

  if (isLoading && !health) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <h2 className="text-xl font-bold mb-4">System Health</h2>
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full"></div>
        </div>
      </div>
    );
  }

  if (error && !health) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <h2 className="text-xl font-bold mb-4">System Health</h2>
        <div className="bg-arc-danger-dim border border-arc-danger rounded p-4 text-arc-danger">
          {error}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold">System Health</h2>
        <div className="flex items-center gap-3">
          {getStatusBadge(health?.ok || false)}
          <button
            onClick={isPaused ? resume : pause}
            className="text-sm text-arc-info hover:text-arc-info font-medium"
          >
            {isPaused ? '▶️ Resume' : '⏸️ Pause'}
          </button>
        </div>
      </div>

      {/* Overall Status */}
      <div className="mb-6 p-4 bg-arc-bg-1 rounded-[var(--arc-radius-button)]">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-arc-text-2">Overall Status</p>
            <p className="text-2xl font-bold text-arc-text-1">{health?.status || 'Unknown'}</p>
          </div>
          <div className={`w-16 h-16 rounded-full ${getStatusColor(health?.ok || false)} shadow-[var(--arc-shadow-card-hover)]`}></div>
        </div>
      </div>

      {/* Performance Metrics */}
      {health?.metrics && (
        <div className="mb-6">
          <h3 className="text-sm font-semibold text-arc-text-2 mb-3">Performance Metrics</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-3 bg-arc-info-dim rounded-[var(--arc-radius-button)]">
              <p className="text-xs text-arc-text-2">Uptime</p>
              <p className="text-lg font-bold text-arc-info">{formatUptime(health.metrics.uptime)}</p>
            </div>
            <div className="p-3 bg-arc-success-dim rounded-[var(--arc-radius-button)]">
              <p className="text-xs text-arc-text-2">Requests</p>
              <p className="text-lg font-bold text-arc-success">{health.metrics.request_count.toLocaleString()}</p>
            </div>
            <div className="p-3 bg-arc-warning-dim rounded-[var(--arc-radius-button)]">
              <p className="text-xs text-arc-text-2">Avg Response</p>
              <p className="text-lg font-bold text-arc-warning">{health.metrics.avg_response_time}ms</p>
            </div>
            <div className="p-3 bg-arc-danger-dim rounded-[var(--arc-radius-button)]">
              <p className="text-xs text-arc-text-2">Error Rate</p>
              <p className="text-lg font-bold text-arc-danger">{(health.metrics.error_rate * 100).toFixed(2)}%</p>
            </div>
          </div>
        </div>
      )}

      {/* Service Checks */}
      {health?.checks && (
        <div>
          <h3 className="text-sm font-semibold text-arc-text-2 mb-3">Service Status</h3>
          <div className="space-y-2">
            {Object.entries(health.checks).map(([service, check]) => (
              <div
                key={service}
                className="flex items-center justify-between p-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-1 transition"
              >
                <div className="flex items-center gap-3">
                  <span className={`w-3 h-3 rounded-full ${getStatusColor(check.ok)}`}></span>
                  <div>
                    <p className="font-medium text-arc-text-1 capitalize">{service.replace(/_/g, ' ')}</p>
                    {check.provider && (
                      <p className="text-xs text-arc-text-3">{check.provider}</p>
                    )}
                    {check.error && (
                      <p className="text-xs text-arc-danger">{check.error}</p>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  {check.latency_ms !== undefined && (
                    <p className="text-sm font-medium text-arc-text-2">{check.latency_ms}ms</p>
                  )}
                  {getStatusBadge(check.ok)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 text-xs text-arc-text-3 text-right">
        Last updated: {new Date(lastRefresh).toLocaleTimeString()}
      </div>
    </div>
  );
}
