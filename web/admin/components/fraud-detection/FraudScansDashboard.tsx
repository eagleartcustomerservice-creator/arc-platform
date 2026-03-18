/**
 * Fraud Scans Dashboard Component
 *
 * Real-time feed of recent fraud detection scans.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

interface FraudScan {
  scan_id: string;
  master_id: string;
  master_title: string;
  scan_type: string;
  risk_score: number;
  confidence: number;
  status: string;
  scanned_at: string;
  scan_duration_ms: number | null;
  recommended_action: string;
}

interface FraudScansDashboardProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
  refreshKey?: number;
  onSelectMasterId?: (masterId: string) => void;
}

export function FraudScansDashboard({
  autoRefresh = false,
  refreshInterval = 15000,
  refreshKey = 0,
  onSelectMasterId,
}: FraudScansDashboardProps) {
  const [scans, setScans] = useState<FraudScan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchScans = async () => {
    try {
      const response = await request<{ ok: boolean; data: { scans: FraudScan[] } }>(
        '/ops/fraud-detection/scans?limit=30'
      );
      if (response.ok && response.data) {
        setScans(response.data.scans || []);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch scans');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchScans();

    if (autoRefresh) {
      const interval = setInterval(fetchScans, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval, refreshKey]);

  const getRiskBadge = (score: number) => {
    if (score >= 0.7) {
      return <span className="px-2 py-1 bg-arc-danger-dim text-arc-danger text-xs font-semibold rounded">HIGH</span>;
    } else if (score >= 0.4) {
      return <span className="px-2 py-1 bg-arc-warning-dim text-arc-warning text-xs font-semibold rounded">MEDIUM</span>;
    } else {
      return <span className="px-2 py-1 bg-arc-success-dim text-arc-success text-xs font-semibold rounded">LOW</span>;
    }
  };

  const getStatusBadge = (status: string) => {
    const colors: Record<string, string> = {
      completed: 'bg-arc-success-dim text-arc-success',
      processing: 'bg-arc-info-dim text-arc-info',
      pending: 'bg-arc-bg-2 text-arc-text-1',
      failed: 'bg-arc-danger-dim text-arc-danger',
    };
    return (
      <span className={`px-2 py-1 ${colors[status] || colors.pending} text-xs font-semibold rounded uppercase`}>
        {status}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1 p-8">
        <div className="animate-pulse space-y-3">
          <div className="h-4 bg-arc-bg-3 rounded w-1/4"></div>
          {[...Array(10)].map((_, i) => (
            <div key={i} className="h-16 bg-arc-bg-2 rounded"></div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-6">
        <p className="text-arc-danger font-semibold">⚠️ Error loading scan history</p>
        <p className="text-arc-danger text-sm mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Recent Scans</h2>
          <p className="text-sm text-arc-text-2 mt-1">Real-time fraud detection scan feed</p>
        </div>
        {autoRefresh && (
          <span className="px-3 py-1 bg-arc-info-dim text-arc-info text-xs font-semibold rounded-full animate-pulse">
            ● Live
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-arc-bg-1">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                Artwork
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                Scan Type
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                Risk Score
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                Confidence
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                Status
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                Time
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                Action
              </th>
            </tr>
          </thead>
          <tbody className="bg-arc-bg-2 divide-y divide-arc-border-1">
            {scans.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center">
                  <div className="text-4xl mb-3">🔍</div>
                  <p className="text-arc-text-2">No scans yet</p>
                  <p className="text-arc-text-3 text-sm mt-1">Start scanning artworks to see results here</p>
                </td>
              </tr>
            ) : (
              scans.map((scan) => (
                <tr key={scan.scan_id} className="hover:bg-arc-bg-1">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm font-medium text-arc-text-1">{scan.master_title}</div>
                    <div className="text-xs text-arc-text-3 font-mono">{scan.master_id}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className="text-sm text-arc-text-2 capitalize">{scan.scan_type}</span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      {getRiskBadge(scan.risk_score)}
                      <span className="text-sm text-arc-text-2">{(scan.risk_score * 100).toFixed(0)}%</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className="text-sm text-arc-text-2">{(scan.confidence * 100).toFixed(0)}%</span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">{getStatusBadge(scan.status)}</td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-arc-text-2">{new Date(scan.scanned_at).toLocaleTimeString()}</div>
                    <div className="text-xs text-arc-text-3">
                      {typeof scan.scan_duration_ms === 'number' ? `${scan.scan_duration_ms}ms` : '—'}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <button
                      type="button"
                      className="text-arc-info hover:text-arc-info text-sm font-medium"
                      onClick={() => onSelectMasterId?.(scan.master_id)}
                    >
                      Inspect →
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
