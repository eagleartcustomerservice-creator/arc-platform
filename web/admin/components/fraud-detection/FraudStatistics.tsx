/**
 * Fraud Statistics Component
 *
 * Displays aggregated fraud detection statistics and trends.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

interface FraudStats {
  total_scans: number;
  scans_last_24h: number;
  high_risk_count: number;
  medium_risk_count: number;
  low_risk_count: number;
  duplicate_flags: number;
  manipulation_flags: number;
  copyright_flags: number;
  avg_risk_score: number;
  approval_rate: number;
}

interface FraudStatisticsProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
  refreshKey?: number;
}

export function FraudStatistics({ autoRefresh = false, refreshInterval = 60000, refreshKey = 0 }: FraudStatisticsProps) {
  const [stats, setStats] = useState<FraudStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = async () => {
    try {
      const response = await request<{ ok: boolean; data: FraudStats }>('/ops/fraud-detection/stats');
      if (response.ok && response.data) {
        setStats(response.data);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch fraud statistics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();

    if (autoRefresh) {
      const interval = setInterval(fetchStats, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval, refreshKey]);

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1 p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-arc-bg-3 rounded w-1/4"></div>
          <div className="grid grid-cols-4 gap-4">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="h-24 bg-arc-bg-2 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-6">
        <p className="text-arc-danger font-semibold">⚠️ Error loading fraud statistics</p>
        <p className="text-arc-danger text-sm mt-1">{error}</p>
      </div>
    );
  }

  if (!stats) return null;

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1">
        <h2 className="text-xl font-semibold text-arc-text-1">Fraud Detection Statistics</h2>
        <p className="text-sm text-arc-text-2 mt-1">Real-time fraud detection metrics and trends</p>
      </div>

      <div className="p-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          {/* Total Scans */}
          <div className="bg-arc-info-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-info">
            <div className="text-sm font-medium text-arc-info mb-1">Total Scans</div>
            <div className="text-3xl font-bold text-arc-info">{stats.total_scans.toLocaleString()}</div>
            <div className="text-xs text-arc-info mt-1">{stats.scans_last_24h} in last 24h</div>
          </div>

          {/* High Risk */}
          <div className="bg-arc-danger-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-danger">
            <div className="text-sm font-medium text-arc-danger mb-1">High Risk</div>
            <div className="text-3xl font-bold text-arc-danger">{stats.high_risk_count}</div>
            <div className="text-xs text-arc-danger mt-1">
              {stats.total_scans > 0 ? ((stats.high_risk_count / stats.total_scans) * 100).toFixed(1) : 0}% of total
            </div>
          </div>

          {/* Medium Risk */}
          <div className="bg-arc-warning-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-warning">
            <div className="text-sm font-medium text-arc-warning mb-1">Medium Risk</div>
            <div className="text-3xl font-bold text-arc-warning">{stats.medium_risk_count}</div>
            <div className="text-xs text-arc-gold-1 mt-1">
              {stats.total_scans > 0 ? ((stats.medium_risk_count / stats.total_scans) * 100).toFixed(1) : 0}% of total
            </div>
          </div>

          {/* Low Risk */}
          <div className="bg-arc-success-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-success">
            <div className="text-sm font-medium text-arc-success mb-1">Low Risk</div>
            <div className="text-3xl font-bold text-arc-success">{stats.low_risk_count}</div>
            <div className="text-xs text-arc-success mt-1">
              {stats.total_scans > 0 ? ((stats.low_risk_count / stats.total_scans) * 100).toFixed(1) : 0}% of total
            </div>
          </div>

          {/* Duplicate Flags */}
          <div className="bg-arc-gold-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-gold-border">
            <div className="text-sm font-medium text-arc-gold-1 mb-1">Duplicates</div>
            <div className="text-3xl font-bold text-arc-gold-3">{stats.duplicate_flags}</div>
            <div className="text-xs text-arc-gold-1 mt-1">Perceptual hash matches</div>
          </div>

          {/* Manipulation Flags */}
          <div className="bg-arc-warning-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-warning">
            <div className="text-sm font-medium text-arc-warning mb-1">Manipulated</div>
            <div className="text-3xl font-bold text-arc-warning">{stats.manipulation_flags}</div>
            <div className="text-xs text-arc-warning mt-1">AI detected edits</div>
          </div>

          {/* Copyright Flags */}
          <div className="bg-arc-danger-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-danger">
            <div className="text-sm font-medium text-arc-danger mb-1">Copyright</div>
            <div className="text-3xl font-bold text-arc-danger">{stats.copyright_flags}</div>
            <div className="text-xs text-arc-danger mt-1">Reference matches</div>
          </div>

          {/* Approval Rate */}
          <div className="bg-arc-success-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-success">
            <div className="text-sm font-medium text-arc-success mb-1">Approval Rate</div>
            <div className="text-3xl font-bold text-arc-success">{(stats.approval_rate * 100).toFixed(1)}%</div>
            <div className="text-xs text-arc-success mt-1">Avg risk: {stats.avg_risk_score.toFixed(2)}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
