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
      pending: 'bg-arc-warning-dim text-arc-warning',
      approved: 'bg-arc-success-dim text-arc-success',
      rejected: 'bg-arc-danger-dim text-arc-danger',
    };
    return (
      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${colors[status]}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const filteredRequests = requests;

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
      <div className="mb-6">
        <h2 className="text-xl font-bold mb-4">Certification Queue</h2>

        {/* Filters */}
        <div className="flex gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-2">Status</label>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as any)}
              className="px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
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
              className="px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium text-sm"
            >
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Requests Table */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full"></div>
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="text-center py-12 text-arc-text-3">
          No certification requests found
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-arc-border-1">
            <thead className="bg-arc-bg-1">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Artwork
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Artist
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Submitted
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-arc-bg-2 divide-y divide-arc-border-1">
              {filteredRequests.map((request) => (
                <tr key={request.id} className="hover:bg-arc-bg-1">
                  <td className="px-4 py-4 whitespace-nowrap">
                    <div className="text-sm font-medium text-arc-text-1">{request.artwork_title}</div>
                    <div className="text-sm text-arc-text-3">
                      {request.metadata.medium} • {request.metadata.year}
                    </div>
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-arc-text-1">
                    {request.artist_name}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-arc-text-3">
                    {new Date(request.submitted_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap">
                    {getStatusBadge(request.status)}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm">
                    <button
                      onClick={() => setSelectedRequest(request)}
                      className="text-arc-info hover:text-arc-info font-medium"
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
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedRequest(null)}
        >
          <div
            className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] max-w-4xl w-full p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Review Certification Request</h3>
              <button
                onClick={() => setSelectedRequest(null)}
                className="text-arc-text-3 hover:text-arc-text-2"
              >
                ✕
              </button>
            </div>

            <div className="space-y-6">
              {/* Images */}
              {selectedRequest.images.length > 0 && (
                <div>
                  <p className="text-sm font-medium text-arc-text-2 mb-2">Images</p>
                  <div className="grid grid-cols-2 gap-4">
                    {selectedRequest.images.map((img, idx) => (
                      <div key={idx} className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] h-48 flex items-center justify-center">
                        <span className="text-arc-text-3">Image {idx + 1}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Details */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm font-medium text-arc-text-2">Artwork Title</p>
                  <p className="text-sm text-arc-text-1">{selectedRequest.artwork_title}</p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Artist</p>
                  <p className="text-sm text-arc-text-1">{selectedRequest.artist_name}</p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Medium</p>
                  <p className="text-sm text-arc-text-1">{selectedRequest.metadata.medium}</p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Year</p>
                  <p className="text-sm text-arc-text-1">{selectedRequest.metadata.year}</p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Dimensions</p>
                  <p className="text-sm text-arc-text-1">{selectedRequest.metadata.dimensions}</p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Status</p>
                  {getStatusBadge(selectedRequest.status)}
                </div>
              </div>

              {/* Actions */}
              {selectedRequest.status === 'pending' && (
                <div className="pt-4 border-t border-arc-border-1">
                  <p className="text-sm font-medium text-arc-text-2 mb-3">Review Actions</p>
                  <div className="flex gap-3">
                    <button
                      onClick={() => {
                        onAction?.(selectedRequest.id, 'approve');
                        setSelectedRequest(null);
                        fetchRequests();
                      }}
                      className="px-6 py-2 bg-arc-success text-white rounded-[var(--arc-radius-button)] hover:bg-arc-success font-medium text-sm"
                    >
                      Approve Certification
                    </button>
                    <button
                      onClick={() => {
                        onAction?.(selectedRequest.id, 'reject');
                        setSelectedRequest(null);
                        fetchRequests();
                      }}
                      className="px-6 py-2 bg-arc-danger text-white rounded-[var(--arc-radius-button)] hover:bg-arc-danger font-medium text-sm"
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
    </div>
  );
}
