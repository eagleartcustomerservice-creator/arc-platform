/**
 * Loan Applications Dashboard Component
 *
 * Displays pending loan applications with approval workflow.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

interface LoanApplication {
  loan_id: string;
  master_id: string;
  master_title: string;
  borrower_institution: string;
  exhibition_name: string;
  exhibition_fee_usd: number;
  insurance_value_usd: number;
  exhibition_start_date: string;
  exhibition_end_date: string;
  requires_shareholder_approval: boolean;
  loan_status: string;
  created_at: string;
}

interface LoanApplicationsDashboardProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function LoanApplicationsDashboard({ autoRefresh = false, refreshInterval = 30000 }: LoanApplicationsDashboardProps) {
  const [applications, setApplications] = useState<LoanApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchApplications = async () => {
    try {
      const response = await request<{ ok: boolean; data: { loans: LoanApplication[] } }>(
        '/ops/exhibition-loans?status=pending_approval&limit=20'
      );
      if (response.ok && response.data) {
        setApplications(response.data.loans || []);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch applications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApplications();

    if (autoRefresh) {
      const interval = setInterval(fetchApplications, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  const handleApprove = async (loanId: string) => {
    try {
      await request(`/ops/exhibition-loans/${loanId}/approve`, { method: 'POST' });
      await fetchApplications();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to approve loan');
    }
  };

  const handleReject = async (loanId: string) => {
    try {
      await request(`/ops/exhibition-loans/${loanId}/status`, {
        method: 'POST',
        body: { status: 'cancelled' },
      });
      await fetchApplications();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to reject loan');
    }
  };

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1 p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-arc-bg-3 rounded w-1/4"></div>
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-32 bg-arc-bg-2 rounded"></div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-6">
        <p className="text-arc-danger font-semibold">⚠️ Error loading applications</p>
        <p className="text-arc-danger text-sm mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Pending Loan Applications</h2>
          <p className="text-sm text-arc-text-2 mt-1">Review and approve exhibition loan requests</p>
        </div>
        <span className="px-3 py-1 bg-arc-warning-dim text-arc-warning text-sm font-semibold rounded-full">
          {applications.length} pending
        </span>
      </div>

      <div className="divide-y divide-arc-border-1">
        {applications.length === 0 ? (
          <div className="p-12 text-center">
            <div className="text-6xl mb-4">📋</div>
            <p className="text-arc-text-2 text-lg">No pending applications</p>
            <p className="text-arc-text-3 text-sm mt-2">All loan requests have been reviewed</p>
          </div>
        ) : (
          applications.map((app) => (
            <div key={app.loan_id} className="p-6 hover:bg-arc-bg-1 transition-colors">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="text-lg font-semibold text-arc-text-1">{app.master_title}</h3>
                    {app.requires_shareholder_approval && (
                      <span className="px-2 py-1 bg-arc-gold-dim text-arc-gold-3 text-xs font-semibold rounded">
                        DAO Vote Required
                      </span>
                    )}
                  </div>

                  <p className="text-sm text-arc-text-2 mb-3">Loan ID: {app.loan_id}</p>

                  <div className="bg-arc-bg-1 rounded-[var(--arc-radius-button)] p-4 mb-4 border border-arc-border-1">
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="text-arc-text-3 font-medium">Institution:</span>
                        <span className="ml-2 text-arc-text-1">{app.borrower_institution}</span>
                      </div>
                      <div>
                        <span className="text-arc-text-3 font-medium">Exhibition:</span>
                        <span className="ml-2 text-arc-text-1">{app.exhibition_name}</span>
                      </div>
                      <div>
                        <span className="text-arc-text-3 font-medium">Fee:</span>
                        <span className="ml-2 text-arc-success font-semibold">
                          ${app.exhibition_fee_usd.toLocaleString()}
                        </span>
                      </div>
                      <div>
                        <span className="text-arc-text-3 font-medium">Insurance:</span>
                        <span className="ml-2 text-arc-info font-semibold">
                          ${app.insurance_value_usd.toLocaleString()}
                        </span>
                      </div>
                      <div>
                        <span className="text-arc-text-3 font-medium">Start Date:</span>
                        <span className="ml-2 text-arc-text-1">
                          {new Date(app.exhibition_start_date).toLocaleDateString()}
                        </span>
                      </div>
                      <div>
                        <span className="text-arc-text-3 font-medium">End Date:</span>
                        <span className="ml-2 text-arc-text-1">
                          {new Date(app.exhibition_end_date).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-xs text-arc-text-3">
                    Applied: {new Date(app.created_at).toLocaleString()}
                  </div>
                </div>

                <div className="ml-6 flex flex-col gap-2">
                  {!app.requires_shareholder_approval ? (
                    <>
                      <button
                        onClick={() => handleApprove(app.loan_id)}
                        className="px-4 py-2 bg-arc-success hover:bg-arc-success text-white rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors"
                      >
                        ✓ Approve
                      </button>
                      <button
                        onClick={() => handleReject(app.loan_id)}
                        className="px-4 py-2 bg-arc-danger hover:bg-arc-danger text-white rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors"
                      >
                        ✗ Reject
                      </button>
                    </>
                  ) : (
                    <button className="px-4 py-2 bg-arc-gold-3 hover:bg-arc-gold-3 text-white rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors">
                      🗳️ Create Vote
                    </button>
                  )}
                  <button className="px-4 py-2 bg-arc-bg-2 hover:bg-arc-bg-3 text-arc-text-2 rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors">
                    View Details
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
