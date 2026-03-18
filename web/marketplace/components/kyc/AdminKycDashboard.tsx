/**
 * Admin KYC Review Dashboard
 *
 * Administrative interface for reviewing and approving KYC verifications.
 */

'use client';

import { useState, useEffect } from 'react';
import { request } from '@arc/shared/lib/api-client';

interface PendingReview {
  verification_id: string;
  person_id: string;
  full_name: string;
  email: string;
  status: string;
  verification_level: string;
  risk_level?: string;
  risk_score?: number;
  submitted_at: string;
  provider: string;
  extracted_full_name?: string;
  extracted_document_type?: string;
  extracted_document_country?: string;
  days_pending: number;
}

interface KycStats {
  total_verifications: { count: number };
  approved: { count: number };
  pending: { count: number };
  rejected: { count: number };
  by_level: Array<{ verification_level: string; count: number }>;
  by_risk: Array<{ risk_level: string; count: number }>;
}

export function AdminKycDashboard() {
  const [pendingReviews, setPendingReviews] = useState<PendingReview[]>([]);
  const [stats, setStats] = useState<KycStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      await Promise.all([fetchPendingReviews(), fetchStats()]);
    } finally {
      setLoading(false);
    }
  };

  const fetchPendingReviews = async () => {
    try {
      const res = await request<any>('/ops/kyc/admin/pending-reviews');
      if (res.ok && res.data) {
        setPendingReviews(res.data.pending_reviews || []);
      }
    } catch (err) {
      console.error('Failed to fetch pending reviews:', err);
    }
  };

  const fetchStats = async () => {
    try {
      const res = await request<any>('/ops/kyc/admin/stats');
      if (res.ok && res.data) {
        setStats(res.data.stats);
      }
    } catch (err) {
      console.error('Failed to fetch stats:', err);
    }
  };

  const handleApprove = async (verification_id: string) => {
    if (!confirm('Approve this KYC verification?')) return;

    setProcessingId(verification_id);
    try {
      const res = await request<any>(`/ops/kyc/admin/verifications/${verification_id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ notes: 'Manually approved by admin' }),
      });

      if (res.ok) {
        alert('Verification approved successfully!');
        await fetchData(); // Reload data
      } else {
        alert(`Failed to approve: ${res.error?.reason || 'Unknown error'}`);
      }
    } catch (err) {
      alert(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (verification_id: string) => {
    const reason = prompt('Enter rejection reason:');
    if (!reason) return;

    setProcessingId(verification_id);
    try {
      const res = await request<any>(`/ops/kyc/admin/verifications/${verification_id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason, notes: 'Manually rejected by admin' }),
      });

      if (res.ok) {
        alert('Verification rejected successfully!');
        await fetchData(); // Reload data
      } else {
        alert(`Failed to reject: ${res.error?.reason || 'Unknown error'}`);
      }
    } catch (err) {
      alert(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setProcessingId(null);
    }
  };

  const getRiskBadge = (risk_level?: string, risk_score?: number) => {
    if (!risk_level) return null;

    const colors: Record<string, string> = {
      low: 'bg-arc-success-dim text-arc-success',
      medium: 'bg-arc-warning-dim text-arc-warning',
      high: 'bg-arc-warning-dim text-arc-warning',
      critical: 'bg-arc-danger-dim text-arc-danger',
    };

    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${colors[risk_level] || 'bg-arc-bg-2 text-arc-text-1'}`}>
        {risk_level.toUpperCase()} {risk_score !== undefined && `(${risk_score})`}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="text-center py-12">
        <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-arc-info border-r-transparent"></div>
        <p className="text-sm text-arc-text-2 mt-2">Loading KYC dashboard...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Stats Overview */}
      {stats && (
        <div className="grid grid-cols-4 gap-4">
          <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border p-4">
            <div className="text-sm text-arc-text-2">Total Verifications</div>
            <div className="text-3xl font-bold text-arc-text-1 mt-1">{stats.total_verifications.count}</div>
          </div>
          <div className="bg-arc-success-dim rounded-[var(--arc-radius-button)] border border-arc-success p-4">
            <div className="text-sm text-arc-success">Approved</div>
            <div className="text-3xl font-bold text-arc-success mt-1">{stats.approved.count}</div>
          </div>
          <div className="bg-arc-warning-dim rounded-[var(--arc-radius-button)] border border-arc-warning p-4">
            <div className="text-sm text-arc-warning">Pending Review</div>
            <div className="text-3xl font-bold text-arc-warning mt-1">{stats.pending.count}</div>
          </div>
          <div className="bg-arc-danger-dim rounded-[var(--arc-radius-button)] border border-arc-danger p-4">
            <div className="text-sm text-arc-danger">Rejected</div>
            <div className="text-3xl font-bold text-arc-danger mt-1">{stats.rejected.count}</div>
          </div>
        </div>
      )}

      {/* Pending Reviews Table */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border">
        <div className="px-6 py-4 border-b">
          <h2 className="text-xl font-semibold text-arc-text-1">Pending KYC Reviews</h2>
          <p className="text-sm text-arc-text-2 mt-1">
            {pendingReviews.length} verification{pendingReviews.length !== 1 ? 's' : ''} awaiting manual review
          </p>
        </div>

        <div className="p-6">
          {pendingReviews.length === 0 ? (
            <div className="text-center py-12">
              <div className="text-4xl mb-3">✅</div>
              <p className="text-arc-text-2 font-medium">No pending reviews</p>
              <p className="text-sm text-arc-text-3 mt-1">All KYC verifications are up to date</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b text-left">
                    <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase">User</th>
                    <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase">Level</th>
                    <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase">Risk</th>
                    <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase">Document</th>
                    <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase">Days Pending</th>
                    <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase">Provider</th>
                    <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {pendingReviews.map((review) => (
                    <tr key={review.verification_id} className="hover:bg-arc-bg-1">
                      <td className="py-4">
                        <div className="font-medium text-arc-text-1">{review.full_name}</div>
                        <div className="text-sm text-arc-text-3">{review.email}</div>
                        {review.extracted_full_name && review.extracted_full_name !== review.full_name && (
                          <div className="text-xs text-arc-warning mt-1">
                            ID: {review.extracted_full_name}
                          </div>
                        )}
                      </td>
                      <td className="py-4">
                        <span className="px-2 py-1 rounded-full text-xs font-medium bg-arc-info-dim text-arc-info">
                          {review.verification_level}
                        </span>
                      </td>
                      <td className="py-4">
                        {getRiskBadge(review.risk_level, review.risk_score)}
                      </td>
                      <td className="py-4 text-sm">
                        {review.extracted_document_type && (
                          <div className="text-arc-text-1">
                            {review.extracted_document_type.replace('_', ' ')}
                          </div>
                        )}
                        {review.extracted_document_country && (
                          <div className="text-arc-text-3">{review.extracted_document_country}</div>
                        )}
                      </td>
                      <td className="py-4">
                        <span className={`font-semibold ${review.days_pending > 3 ? 'text-arc-danger' : 'text-arc-text-1'}`}>
                          {Math.floor(review.days_pending)} days
                        </span>
                      </td>
                      <td className="py-4 text-sm text-arc-text-2">
                        {review.provider}
                      </td>
                      <td className="py-4 text-right">
                        <div className="flex gap-2 justify-end">
                          <button
                            onClick={() => handleApprove(review.verification_id)}
                            disabled={processingId === review.verification_id}
                            className="px-3 py-1 text-xs font-medium text-arc-success bg-arc-success-dim hover:bg-arc-success-dim rounded transition-colors disabled:opacity-50"
                          >
                            {processingId === review.verification_id ? '...' : 'Approve'}
                          </button>
                          <button
                            onClick={() => handleReject(review.verification_id)}
                            disabled={processingId === review.verification_id}
                            className="px-3 py-1 text-xs font-medium text-arc-danger bg-arc-danger-dim hover:bg-arc-danger-dim rounded transition-colors disabled:opacity-50"
                          >
                            {processingId === review.verification_id ? '...' : 'Reject'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Stats Breakdown */}
      {stats && (
        <div className="grid grid-cols-2 gap-6">
          {/* By Level */}
          <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border p-6">
            <h3 className="font-semibold text-arc-text-1 mb-4">Verifications by Level</h3>
            <div className="space-y-2">
              {stats.by_level.map((item: any) => (
                <div key={item.verification_level} className="flex items-center justify-between">
                  <span className="text-sm text-arc-text-2 capitalize">{item.verification_level}</span>
                  <span className="font-semibold text-arc-text-1">{item.count}</span>
                </div>
              ))}
            </div>
          </div>

          {/* By Risk */}
          <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border p-6">
            <h3 className="font-semibold text-arc-text-1 mb-4">Verifications by Risk Level</h3>
            <div className="space-y-2">
              {stats.by_risk.map((item: any) => (
                <div key={item.risk_level} className="flex items-center justify-between">
                  <span className="text-sm text-arc-text-2 capitalize">{item.risk_level}</span>
                  <span className="font-semibold text-arc-text-1">{item.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
