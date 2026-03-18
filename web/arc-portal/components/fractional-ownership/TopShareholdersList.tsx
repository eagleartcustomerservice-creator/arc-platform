/**
 * Top Shareholders List Component
 *
 * Displays top shareholders by portfolio value.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

interface TopShareholder {
  person_id: string;
  shareholder_name: string;
  total_shares_owned: number;
  unique_listings: number;
  total_invested_usd: number;
  portfolio_value_usd: number;
  total_roi_pct: number;
}

interface TopShareholdersListProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function TopShareholdersList({ autoRefresh = false, refreshInterval = 60000 }: TopShareholdersListProps) {
  const [shareholders, setShareholders] = useState<TopShareholder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchShareholders = async () => {
    try {
      const response = await request<{ ok: boolean; data: { shareholders: TopShareholder[] } }>(
        '/ops/fractional-ownership/top-shareholders?limit=20'
      );
      if (response.ok && response.data) {
        setShareholders(response.data.shareholders || []);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch shareholders');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShareholders();

    if (autoRefresh) {
      const interval = setInterval(fetchShareholders, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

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
        <p className="text-arc-danger font-semibold">⚠️ Error loading shareholders</p>
        <p className="text-arc-danger text-sm mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1">
        <h2 className="text-xl font-semibold text-arc-text-1">Top Shareholders</h2>
        <p className="text-sm text-arc-text-2 mt-1">Ranked by total portfolio value</p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-arc-bg-1">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Rank</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Shareholder</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Shares</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Artworks</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Invested</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Portfolio Value</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">ROI</th>
            </tr>
          </thead>
          <tbody className="bg-arc-bg-2 divide-y divide-arc-border-1">
            {shareholders.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center">
                  <div className="text-4xl mb-3">👥</div>
                  <p className="text-arc-text-2">No shareholders yet</p>
                  <p className="text-arc-text-3 text-sm mt-1">First shareholders will appear here</p>
                </td>
              </tr>
            ) : (
              shareholders.map((sh, index) => (
                <tr key={sh.person_id} className="hover:bg-arc-bg-1">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div
                      className={`text-lg font-bold ${
                        index === 0
                          ? 'text-arc-gold-1'
                          : index === 1
                          ? 'text-arc-text-3'
                          : index === 2
                          ? 'text-arc-warning'
                          : 'text-arc-text-2'
                      }`}
                    >
                      #{index + 1}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="text-sm font-medium text-arc-text-1">{sh.shareholder_name}</div>
                    <div className="text-xs text-arc-text-3 font-mono">{sh.person_id}</div>
                  </td>
                  <td className="px-6 py-4 text-sm text-arc-text-1 font-semibold">
                    {sh.total_shares_owned.toLocaleString()}
                  </td>
                  <td className="px-6 py-4 text-sm text-arc-text-2">{sh.unique_listings}</td>
                  <td className="px-6 py-4 text-sm text-arc-text-1">
                    ${sh.total_invested_usd.toLocaleString()}
                  </td>
                  <td className="px-6 py-4 text-sm text-arc-info font-semibold">
                    ${sh.portfolio_value_usd.toLocaleString()}
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`text-sm font-semibold ${
                        sh.total_roi_pct >= 0 ? 'text-arc-success' : 'text-arc-danger'
                      }`}
                    >
                      {sh.total_roi_pct >= 0 ? '+' : ''}
                      {sh.total_roi_pct.toFixed(1)}%
                    </span>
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
