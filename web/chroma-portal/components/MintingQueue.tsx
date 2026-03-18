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
      pending: 'bg-arc-warning/15 text-arc-warning border border-arc-warning/30',
      minting: 'bg-arc-info/15 text-arc-info border border-arc-info/30 animate-pulse',
      completed: 'bg-arc-success/15 text-arc-success border border-arc-success/30',
      failed: 'bg-arc-danger/15 text-arc-danger border border-arc-danger/30',
    };
    return (
      <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${colors[status]}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const pendingCount = jobs.filter(j => j.status === 'pending').length;
  const mintingCount = jobs.filter(j => j.status === 'minting').length;
  const failedCount = jobs.filter(j => j.status === 'failed').length;

  return (
    <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
      <div className="mb-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#00b4d8]">Minting Queue</h2>

          {/* Stats */}
          <div className="flex gap-3 text-xs font-semibold">
            <span className="text-arc-warning">{pendingCount} Pending</span>
            <span className="text-arc-info">{mintingCount} Minting</span>
            <span className="text-arc-danger">{failedCount} Failed</span>
          </div>
        </div>

        {/* Filters */}
        <div className="flex gap-4">
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-1.5">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1 focus:border-[#00b4d8] focus:outline-none transition-colors"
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
              className="px-4 py-2 bg-[#00b4d8]/15 text-[#00b4d8] border border-[#00b4d8]/30 rounded-[var(--arc-radius-button)] hover:bg-[#00b4d8]/25 font-semibold text-sm transition-colors"
            >
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Jobs Table */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-8 w-8 border-4 border-[#00b4d8] border-t-transparent rounded-full"></div>
        </div>
      ) : jobs.length === 0 ? (
        <div className="text-center py-12 text-arc-text-3 text-sm">
          No minting jobs found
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
                  Status
                </th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                  Created
                </th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id} className="border-b border-arc-border-1 last:border-b-0 hover:bg-arc-bg-3/50 transition-colors">
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="text-sm font-medium text-arc-text-1">{job.artwork_title}</div>
                    {job.token_id && (
                      <div className="text-xs text-arc-text-3 font-mono">Token #{job.token_id}</div>
                    )}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-sm text-arc-text-2">
                    {job.artist_name}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    {getStatusBadge(job.status)}
                    {job.retry_count > 0 && (
                      <span className="ml-2 text-xs text-arc-text-3">(retry {job.retry_count})</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-sm text-arc-text-3">
                    {new Date(job.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-sm">
                    <button
                      onClick={() => setSelectedJob(job)}
                      className="text-[#00b4d8] hover:text-[#0096b7] font-medium transition-colors"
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
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedJob(null)}
        >
          <div
            className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] max-w-2xl w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-arc-text-1">Minting Job Details</h3>
              <button
                onClick={() => setSelectedJob(null)}
                className="text-arc-text-3 hover:text-arc-text-1 transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Job ID</p>
                  <p className="text-sm text-arc-text-1 font-mono">{selectedJob.id}</p>
                </div>

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Status</p>
                  {getStatusBadge(selectedJob.status)}
                </div>

                <div className="col-span-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Artwork</p>
                  <p className="text-sm text-arc-text-1">{selectedJob.artwork_title}</p>
                  <p className="text-xs text-arc-text-3">by {selectedJob.artist_name}</p>
                </div>

                {selectedJob.token_id && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Token ID</p>
                    <p className="text-sm text-arc-text-1 font-mono">#{selectedJob.token_id}</p>
                  </div>
                )}

                {selectedJob.transaction_hash && (
                  <div className="col-span-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Transaction Hash</p>
                    <p className="text-sm text-arc-text-1 font-mono break-all">{selectedJob.transaction_hash}</p>
                  </div>
                )}

                {selectedJob.gas_price && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Gas Price</p>
                    <p className="text-sm text-arc-text-1">{selectedJob.gas_price} Gwei</p>
                  </div>
                )}

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Retry Count</p>
                  <p className="text-sm text-arc-text-1">{selectedJob.retry_count}</p>
                </div>

                {selectedJob.error_message && (
                  <div className="col-span-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Error Message</p>
                    <p className="text-sm text-arc-danger bg-arc-danger/10 border border-arc-danger/20 p-2 rounded-[var(--arc-radius-small)]">{selectedJob.error_message}</p>
                  </div>
                )}
              </div>

              {/* Actions */}
              {(selectedJob.status === 'failed' || selectedJob.status === 'pending') && (
                <div className="pt-4 border-t border-arc-border-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Actions</p>
                  <div className="flex gap-3">
                    {selectedJob.status === 'failed' && (
                      <button
                        onClick={() => {
                          onAction?.(selectedJob.id, 'retry');
                          setSelectedJob(null);
                          fetchJobs();
                        }}
                        className="px-4 py-2 bg-[#00b4d8]/15 text-[#00b4d8] border border-[#00b4d8]/30 rounded-[var(--arc-radius-button)] hover:bg-[#00b4d8]/25 font-semibold text-sm transition-colors"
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
                        className="px-4 py-2 bg-arc-danger/15 text-arc-danger border border-arc-danger/30 rounded-[var(--arc-radius-button)] hover:bg-arc-danger/25 font-semibold text-sm transition-colors"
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
    </section>
  );
}
