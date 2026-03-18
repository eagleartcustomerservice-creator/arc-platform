'use client';

/**
 * Minting Queue Component
 *
 * Displays and manages pending NFT minting operations
 */

import { useState, useEffect } from 'react';

interface MintJob {
  id: string;
  master_id: string;
  token_id?: number;
  artwork_title: string;
  artist_name: string;
  status: 'pending' | 'minting' | 'completed' | 'failed';
  created_at: string;
  completed_at?: string;
  transaction_hash?: string;
  error_message?: string;
  retry_count: number;
  gas_price?: string;
}

interface MintingQueueProps {
  onAction?: (jobId: string, action: 'retry' | 'cancel') => void;
}

export function MintingQueue({ onAction }: MintingQueueProps) {
  const [jobs, setJobs] = useState<MintJob[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | MintJob['status']>('pending');
  const [selectedJob, setSelectedJob] = useState<MintJob | null>(null);

  useEffect(() => {
    fetchJobs();
    // Auto-refresh every 10 seconds
    const interval = setInterval(fetchJobs, 10000);
    return () => clearInterval(interval);
  }, [statusFilter]);

  const fetchJobs = async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.append('status', statusFilter);

      const response = await fetch(`/api/blockchain/minting?${params}`);
      if (!response.ok) throw new Error('Failed to fetch minting jobs');

      const data = await response.json();
      setJobs(data.jobs || []);
    } catch (error) {
      console.error('Failed to fetch minting jobs:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const getStatusBadge = (status: MintJob['status']) => {
    const colors = {
      pending: 'bg-arc-warning-dim text-arc-warning',
      minting: 'bg-arc-info-dim text-arc-info animate-pulse',
      completed: 'bg-arc-success-dim text-arc-success',
      failed: 'bg-arc-danger-dim text-arc-danger',
    };
    return (
      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${colors[status]}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const pendingCount = jobs.filter(j => j.status === 'pending').length;
  const mintingCount = jobs.filter(j => j.status === 'minting').length;
  const failedCount = jobs.filter(j => j.status === 'failed').length;

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold">Minting Queue</h2>

          {/* Stats */}
          <div className="flex gap-3 text-sm">
            <span className="text-arc-gold-1 font-semibold">{pendingCount} Pending</span>
            <span className="text-arc-info font-semibold">{mintingCount} Minting</span>
            <span className="text-arc-danger font-semibold">{failedCount} Failed</span>
          </div>
        </div>

        {/* Filters */}
        <div className="flex gap-4">
          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-2">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
            >
              <option value="all">All Jobs</option>
              <option value="pending">Pending</option>
              <option value="minting">Minting</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              onClick={fetchJobs}
              className="px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium text-sm"
            >
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Jobs Table */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full"></div>
        </div>
      ) : jobs.length === 0 ? (
        <div className="text-center py-12 text-arc-text-3">
          No minting jobs found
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
                  Status
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Created
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-arc-bg-2 divide-y divide-arc-border-1">
              {jobs.map((job) => (
                <tr key={job.id} className="hover:bg-arc-bg-1">
                  <td className="px-4 py-4 whitespace-nowrap">
                    <div className="text-sm font-medium text-arc-text-1">{job.artwork_title}</div>
                    {job.token_id && (
                      <div className="text-sm text-arc-text-3">Token #{job.token_id}</div>
                    )}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-arc-text-1">
                    {job.artist_name}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap">
                    {getStatusBadge(job.status)}
                    {job.retry_count > 0 && (
                      <span className="ml-2 text-xs text-arc-text-3">(retry {job.retry_count})</span>
                    )}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-arc-text-3">
                    {new Date(job.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm">
                    <button
                      onClick={() => setSelectedJob(job)}
                      className="text-arc-info hover:text-arc-info font-medium"
                    >
                      Details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Job Details Modal */}
      {selectedJob && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedJob(null)}
        >
          <div
            className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] max-w-2xl w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Minting Job Details</h3>
              <button
                onClick={() => setSelectedJob(null)}
                className="text-arc-text-3 hover:text-arc-text-2"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm font-medium text-arc-text-2">Job ID</p>
                  <p className="text-sm text-arc-text-1 font-mono">{selectedJob.id}</p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Status</p>
                  {getStatusBadge(selectedJob.status)}
                </div>

                <div className="col-span-2">
                  <p className="text-sm font-medium text-arc-text-2">Artwork</p>
                  <p className="text-sm text-arc-text-1">{selectedJob.artwork_title}</p>
                  <p className="text-sm text-arc-text-3">by {selectedJob.artist_name}</p>
                </div>

                {selectedJob.token_id && (
                  <div>
                    <p className="text-sm font-medium text-arc-text-2">Token ID</p>
                    <p className="text-sm text-arc-text-1">#{selectedJob.token_id}</p>
                  </div>
                )}

                {selectedJob.transaction_hash && (
                  <div className="col-span-2">
                    <p className="text-sm font-medium text-arc-text-2">Transaction Hash</p>
                    <p className="text-sm text-arc-text-1 font-mono break-all">{selectedJob.transaction_hash}</p>
                  </div>
                )}

                {selectedJob.gas_price && (
                  <div>
                    <p className="text-sm font-medium text-arc-text-2">Gas Price</p>
                    <p className="text-sm text-arc-text-1">{selectedJob.gas_price} Gwei</p>
                  </div>
                )}

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Retry Count</p>
                  <p className="text-sm text-arc-text-1">{selectedJob.retry_count}</p>
                </div>

                {selectedJob.error_message && (
                  <div className="col-span-2">
                    <p className="text-sm font-medium text-arc-text-2">Error Message</p>
                    <p className="text-sm text-arc-danger bg-arc-danger-dim p-2 rounded">{selectedJob.error_message}</p>
                  </div>
                )}
              </div>

              {/* Actions */}
              {(selectedJob.status === 'failed' || selectedJob.status === 'pending') && (
                <div className="pt-4 border-t border-arc-border-1">
                  <p className="text-sm font-medium text-arc-text-2 mb-3">Actions</p>
                  <div className="flex gap-3">
                    {selectedJob.status === 'failed' && (
                      <button
                        onClick={() => {
                          onAction?.(selectedJob.id, 'retry');
                          setSelectedJob(null);
                          fetchJobs();
                        }}
                        className="px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium text-sm"
                      >
                        Retry Minting
                      </button>
                    )}
                    {selectedJob.status === 'pending' && (
                      <button
                        onClick={() => {
                          if (confirm('Cancel this minting job?')) {
                            onAction?.(selectedJob.id, 'cancel');
                            setSelectedJob(null);
                            fetchJobs();
                          }
                        }}
                        className="px-4 py-2 bg-arc-danger text-white rounded-[var(--arc-radius-button)] hover:bg-arc-danger font-medium text-sm"
                      >
                        Cancel Job
                      </button>
                    )}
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
