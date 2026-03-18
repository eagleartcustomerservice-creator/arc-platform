'use client';

/**
 * Certification Queue Component
 *
 * Displays pending certification requests with approval workflow
 */

import { useState, useEffect } from 'react';

interface CertificationRequest {
  id: string;
  master_id: string;
  artist_name: string;
  artwork_title: string;
  submitted_at: string;
  status: 'pending' | 'approved' | 'rejected';
  metadata: {
    dimensions?: string;
    medium?: string;
    year?: string;
  };
  images: string[];
}

interface CertificationQueueProps {
  onAction?: (requestId: string, action: 'approve' | 'reject') => void;
}

export function CertificationQueue({ onAction }: CertificationQueueProps) {
  const [requests, setRequests] = useState<CertificationRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [selectedRequest, setSelectedRequest] = useState<CertificationRequest | null>(null);

  useEffect(() => {
    fetchRequests();
  }, [filter]);

  const fetchRequests = async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (filter !== 'all') params.append('status', filter);

      const response = await fetch(`/api/certifications/requests?${params}`);
      if (!response.ok) throw new Error('Failed to fetch requests');

      const data = await response.json();
      setRequests(data.requests || []);
    } catch (error) {
      console.error('Failed to fetch certification requests:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const getStatusBadge = (status: CertificationRequest['status']) => {
    const colors = {
      pending: 'bg-arc-warning/15 text-arc-warning border border-arc-warning/30',
      approved: 'bg-arc-success/15 text-arc-success border border-arc-success/30',
      rejected: 'bg-arc-danger/15 text-arc-danger border border-arc-danger/30',
    };
    return (
      <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${colors[status]}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const filteredRequests = requests;

  return (
    <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
      <div className="mb-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#00b4d8] mb-4">Certification Queue</h2>

        {/* Filters */}
        <div className="flex gap-4 mb-4">
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-1.5">Status</label>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as any)}
              className="px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1 focus:border-[#00b4d8] focus:outline-none transition-colors"
            >
              <option value="all">All Requests</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              onClick={fetchRequests}
              className="px-4 py-2 bg-[#00b4d8]/15 text-[#00b4d8] border border-[#00b4d8]/30 rounded-[var(--arc-radius-button)] hover:bg-[#00b4d8]/25 font-semibold text-sm transition-colors"
            >
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Requests Table */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-8 w-8 border-4 border-[#00b4d8] border-t-transparent rounded-full"></div>
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="text-center py-12 text-arc-text-3 text-sm">
          No certification requests found
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead>
              <tr className="border-b border-arc-border-1">
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                  Artwork
                </th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                  Artist
                </th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                  Submitted
                </th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                  Status
                </th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredRequests.map((request) => (
                <tr key={request.id} className="border-b border-arc-border-1 last:border-b-0 hover:bg-arc-bg-3/50 transition-colors">
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="text-sm font-medium text-arc-text-1">{request.artwork_title}</div>
                    <div className="text-xs text-arc-text-3">
                      {request.metadata.medium} • {request.metadata.year}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-sm text-arc-text-2">
                    {request.artist_name}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-sm text-arc-text-3">
                    {new Date(request.submitted_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    {getStatusBadge(request.status)}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-sm">
                    <button
                      onClick={() => setSelectedRequest(request)}
                      className="text-[#00b4d8] hover:text-[#0096b7] font-medium transition-colors"
                    >
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Review Modal */}
      {selectedRequest && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedRequest(null)}
        >
          <div
            className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] max-w-4xl w-full p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-arc-text-1">Review Certification Request</h3>
              <button
                onClick={() => setSelectedRequest(null)}
                className="text-arc-text-3 hover:text-arc-text-1 transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="space-y-6">
              {/* Images */}
              {selectedRequest.images.length > 0 && (
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-2">Images</p>
                  <div className="grid grid-cols-2 gap-4">
                    {selectedRequest.images.map((img, idx) => (
                      <div key={idx} className="bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] h-48 flex items-center justify-center">
                        <span className="text-arc-text-3 text-sm">Image {idx + 1}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Details */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Artwork Title</p>
                  <p className="text-sm text-arc-text-1">{selectedRequest.artwork_title}</p>
                </div>

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Artist</p>
                  <p className="text-sm text-arc-text-1">{selectedRequest.artist_name}</p>
                </div>

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Medium</p>
                  <p className="text-sm text-arc-text-1">{selectedRequest.metadata.medium}</p>
                </div>

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Year</p>
                  <p className="text-sm text-arc-text-1">{selectedRequest.metadata.year}</p>
                </div>

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Dimensions</p>
                  <p className="text-sm text-arc-text-1">{selectedRequest.metadata.dimensions}</p>
                </div>

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Status</p>
                  {getStatusBadge(selectedRequest.status)}
                </div>
              </div>

              {/* Actions */}
              {selectedRequest.status === 'pending' && (
                <div className="pt-4 border-t border-arc-border-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Review Actions</p>
                  <div className="flex gap-3">
                    <button
                      onClick={() => {
                        onAction?.(selectedRequest.id, 'approve');
                        setSelectedRequest(null);
                        fetchRequests();
                      }}
                      className="px-6 py-2 bg-arc-success/15 text-arc-success border border-arc-success/30 rounded-[var(--arc-radius-button)] hover:bg-arc-success/25 font-semibold text-sm transition-colors"
                    >
                      Approve Certification
                    </button>
                    <button
                      onClick={() => {
                        onAction?.(selectedRequest.id, 'reject');
                        setSelectedRequest(null);
                        fetchRequests();
                      }}
                      className="px-6 py-2 bg-arc-danger/15 text-arc-danger border border-arc-danger/30 rounded-[var(--arc-radius-button)] hover:bg-arc-danger/25 font-semibold text-sm transition-colors"
                    >
                      Reject Request
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
