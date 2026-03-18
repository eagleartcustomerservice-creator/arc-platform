/**
 * Active Loans Panel Component
 *
 * Displays currently active exhibition loans with tracking.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

interface ActiveLoan {
  loan_id: string;
  master_id: string;
  master_title: string;
  borrower_institution: string;
  exhibition_name: string;
  loan_status: string;
  loan_start_date: string;
  loan_end_date: string;
  days_remaining: number;
  shipment_status: string;
  last_condition_report_date: string;
}

interface ActiveLoansPanelProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function ActiveLoansPanel({ autoRefresh = false, refreshInterval = 30000 }: ActiveLoansPanelProps) {
  const [loans, setLoans] = useState<ActiveLoan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLoans = async () => {
    try {
      const response = await request<{ ok: boolean; data: { loans: ActiveLoan[] } }>(
        '/ops/exhibition-loans?status=approved,shipped_to_venue,on_display&limit=30'
      );
      if (response.ok && response.data) {
        setLoans(response.data.loans || []);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch active loans');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLoans();

    if (autoRefresh) {
      const interval = setInterval(fetchLoans, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  const getStatusBadge = (status: string) => {
    const badges: Record<string, { color: string; label: string }> = {
      shipped_to_venue: { color: 'bg-arc-info-dim text-arc-info', label: 'In Transit' },
      on_display: { color: 'bg-arc-success-dim text-arc-success', label: 'On Display' },
      shipped_to_owner: { color: 'bg-arc-warning-dim text-arc-warning', label: 'Returning' },
      approved: { color: 'bg-arc-gold-dim text-arc-gold-3', label: 'Approved' },
    };
    const badge = badges[status] || { color: 'bg-arc-bg-2 text-arc-text-1', label: status };
    return (
      <span className={`px-2 py-1 ${badge.color} text-xs font-semibold rounded`}>
        {badge.label}
      </span>
    );
  };

  const getDaysRemainingColor = (days: number) => {
    if (days < 7) return 'text-arc-danger font-bold';
    if (days < 30) return 'text-arc-gold-1 font-semibold';
    return 'text-arc-success';
  };

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1 p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-arc-bg-3 rounded w-1/4"></div>
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-24 bg-arc-bg-2 rounded"></div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-6">
        <p className="text-arc-danger font-semibold">⚠️ Error loading active loans</p>
        <p className="text-arc-danger text-sm mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Active Loans</h2>
          <p className="text-sm text-arc-text-2 mt-1">Currently loaned artworks and shipping status</p>
        </div>
        <span className="px-3 py-1 bg-arc-success-dim text-arc-success text-sm font-semibold rounded-full">
          {loans.length} active
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-arc-bg-1">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Artwork</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Institution</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Exhibition</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Status</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Days Left</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Condition</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Actions</th>
            </tr>
          </thead>
          <tbody className="bg-arc-bg-2 divide-y divide-arc-border-1">
            {loans.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center">
                  <div className="text-4xl mb-3">🏛️</div>
                  <p className="text-arc-text-2">No active loans</p>
                  <p className="text-arc-text-3 text-sm mt-1">Approved loans will appear here</p>
                </td>
              </tr>
            ) : (
              loans.map((loan) => (
                <tr key={loan.loan_id} className="hover:bg-arc-bg-1">
                  <td className="px-6 py-4">
                    <div className="text-sm font-medium text-arc-text-1">{loan.master_title}</div>
                    <div className="text-xs text-arc-text-3 font-mono">{loan.master_id}</div>
                  </td>
                  <td className="px-6 py-4 text-sm text-arc-text-2">{loan.borrower_institution}</td>
                  <td className="px-6 py-4 text-sm text-arc-text-2">{loan.exhibition_name}</td>
                  <td className="px-6 py-4">{getStatusBadge(loan.loan_status)}</td>
                  <td className="px-6 py-4">
                    <span className={`text-sm ${getDaysRemainingColor(loan.days_remaining)}`}>
                      {loan.days_remaining} days
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    {loan.last_condition_report_date ? (
                      <div className="text-xs text-arc-text-2">
                        {new Date(loan.last_condition_report_date).toLocaleDateString()}
                      </div>
                    ) : (
                      <span className="text-xs text-arc-text-3">No report</span>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    <button className="text-arc-info hover:text-arc-info text-sm font-medium">Track →</button>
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
