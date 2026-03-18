'use client';

/**
 * Blockchain Event Monitoring Dashboard
 *
 * Real-time feed of blockchain events with filtering and status indicators.
 */

import { useState, useEffect } from 'react';
import api from '../../../shared/lib/api-client';

interface BlockchainEvent {
  event_id: string;
  event_type: string;
  contract_address: string;
  transaction_hash: string;
  block_number: number;
  event_data: any;
  indexed_at: string;
  processing_status: 'pending' | 'processed' | 'failed';
  error_message?: string;
}

interface EventMonitoringDashboardProps {
  autoRefresh?: boolean;
  refreshInterval?: number; // milliseconds
  className?: string;
}

export default function EventMonitoringDashboard({
  autoRefresh = true,
  refreshInterval = 15000, // 15 seconds
  className = '',
}: EventMonitoringDashboardProps) {
  const [events, setEvents] = useState<BlockchainEvent[]>([]);
  const [filteredEvents, setFilteredEvents] = useState<BlockchainEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [eventTypeFilter, setEventTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [contractFilter, setContractFilter] = useState<string>('all');

  // Stats
  const [stats, setStats] = useState({
    total: 0,
    processed: 0,
    pending: 0,
    failed: 0,
    lastBlockNumber: 0,
  });

  // Load events
  const loadEvents = async () => {
    try {
      const data = await api.blockchain.getEvents({
        limit: 100,
        status: statusFilter === 'all' ? undefined : statusFilter,
      });
      setEvents(data);
      calculateStats(data);
      setError(null);
    } catch (err: any) {
      console.error('Failed to load blockchain events:', err);
      setError(err.message || 'Failed to load events');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEvents();

    if (autoRefresh) {
      const interval = setInterval(loadEvents, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval, statusFilter]);

  // Apply filters
  useEffect(() => {
    let filtered = [...events];

    if (eventTypeFilter !== 'all') {
      filtered = filtered.filter((e) => e.event_type === eventTypeFilter);
    }

    if (statusFilter !== 'all') {
      filtered = filtered.filter((e) => e.processing_status === statusFilter);
    }

    if (contractFilter !== 'all') {
      filtered = filtered.filter((e) => e.contract_address === contractFilter);
    }

    setFilteredEvents(filtered);
  }, [events, eventTypeFilter, statusFilter, contractFilter]);

  const calculateStats = (eventsList: BlockchainEvent[]) => {
    const processed = eventsList.filter((e) => e.processing_status === 'processed').length;
    const pending = eventsList.filter((e) => e.processing_status === 'pending').length;
    const failed = eventsList.filter((e) => e.processing_status === 'failed').length;
    const lastBlock = eventsList.length > 0 ? Math.max(...eventsList.map((e) => e.block_number)) : 0;

    setStats({
      total: eventsList.length,
      processed,
      pending,
      failed,
      lastBlockNumber: lastBlock,
    });
  };

  const getEventTypeColor = (type: string): string => {
    switch (type) {
      case 'MasterworkMinted':
        return 'bg-arc-success-dim text-arc-success border-arc-success';
      case 'Transfer':
        return 'bg-arc-info-dim text-arc-info border-arc-info';
      case 'TokenURIFrozen':
        return 'bg-arc-gold-dim text-arc-gold-3 border-arc-gold-border';
      case 'CertificateAnchored':
        return 'bg-arc-warning-dim text-arc-warning border-arc-warning';
      default:
        return 'bg-arc-bg-2 text-arc-text-1 border-arc-border-2';
    }
  };

  const getStatusColor = (status: string): string => {
    switch (status) {
      case 'processed':
        return 'bg-arc-success-dim0 text-white';
      case 'pending':
        return 'bg-arc-warning-dim0 text-white';
      case 'failed':
        return 'bg-arc-danger text-white';
      default:
        return 'bg-arc-bg-10 text-white';
    }
  };

  const uniqueEventTypes = Array.from(new Set(events.map((e) => e.event_type)));
  const uniqueContracts = Array.from(new Set(events.map((e) => e.contract_address)));

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-arc-text-1">Blockchain Event Monitor</h2>
          <p className="text-arc-text-2 mt-1">Real-time blockchain event processing feed</p>
        </div>
        <button
          onClick={loadEvents}
          disabled={loading}
          className="px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info disabled:opacity-50 transition-colors"
        >
          {loading ? 'Loading...' : 'Refresh Now'}
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] p-4 border border-arc-border-1">
          <div className="text-sm text-arc-text-2">Total Events</div>
          <div className="text-3xl font-bold text-arc-text-1 mt-1">{stats.total}</div>
        </div>

        <div className="bg-arc-success-dim rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] p-4 border border-arc-success">
          <div className="text-sm text-arc-success">Processed</div>
          <div className="text-3xl font-bold text-arc-success mt-1">{stats.processed}</div>
        </div>

        <div className="bg-arc-warning-dim rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] p-4 border border-arc-warning">
          <div className="text-sm text-arc-warning">Pending</div>
          <div className="text-3xl font-bold text-arc-warning mt-1">{stats.pending}</div>
        </div>

        <div className="bg-arc-danger-dim rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] p-4 border border-arc-danger">
          <div className="text-sm text-arc-danger">Failed</div>
          <div className="text-3xl font-bold text-arc-danger mt-1">{stats.failed}</div>
        </div>

        <div className="bg-arc-info-dim rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] p-4 border border-arc-info">
          <div className="text-sm text-arc-info">Latest Block</div>
          <div className="text-3xl font-bold text-arc-info mt-1">
            {stats.lastBlockNumber > 0 ? `#${stats.lastBlockNumber}` : 'N/A'}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] p-4 border border-arc-border-1">
        <h3 className="text-sm font-semibold text-arc-text-2 mb-3">Filters</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm text-arc-text-2 mb-1">Event Type</label>
            <select
              value={eventTypeFilter}
              onChange={(e) => setEventTypeFilter(e.target.value)}
              className="w-full px-3 py-2 border border-arc-border-2 rounded-[var(--arc-radius-button)] focus:ring-2 focus:ring-arc-gold-1"
            >
              <option value="all">All Types</option>
              {uniqueEventTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm text-arc-text-2 mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2 border border-arc-border-2 rounded-[var(--arc-radius-button)] focus:ring-2 focus:ring-arc-gold-1"
            >
              <option value="all">All Statuses</option>
              <option value="processed">Processed</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
            </select>
          </div>

          <div>
            <label className="block text-sm text-arc-text-2 mb-1">Contract</label>
            <select
              value={contractFilter}
              onChange={(e) => setContractFilter(e.target.value)}
              className="w-full px-3 py-2 border border-arc-border-2 rounded-[var(--arc-radius-button)] focus:ring-2 focus:ring-arc-gold-1"
            >
              <option value="all">All Contracts</option>
              {uniqueContracts.map((contract) => (
                <option key={contract} value={contract}>
                  {contract.slice(0, 8)}...{contract.slice(-6)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Error Display */}
      {error && (
        <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-4">
          <div className="flex items-center space-x-2">
            <span className="text-arc-danger font-semibold">Error:</span>
            <span className="text-arc-danger">{error}</span>
          </div>
        </div>
      )}

      {/* Events List */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card)] border border-arc-border-1 overflow-hidden">
        <div className="px-4 py-3 bg-arc-bg-1 border-b border-arc-border-1">
          <h3 className="font-semibold text-arc-text-1">
            Recent Events ({filteredEvents.length})
          </h3>
        </div>

        {loading && events.length === 0 ? (
          <div className="p-8 text-center text-arc-text-3">Loading events...</div>
        ) : filteredEvents.length === 0 ? (
          <div className="p-8 text-center text-arc-text-3">No events found</div>
        ) : (
          <div className="divide-y divide-arc-border-1 max-h-[600px] overflow-y-auto">
            {filteredEvents.map((event) => (
              <div key={event.event_id} className="p-4 hover:bg-arc-bg-1 transition-colors">
                <div className="flex items-start justify-between">
                  <div className="flex-1 space-y-2">
                    {/* Event Type & Status */}
                    <div className="flex items-center space-x-3">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-semibold border ${getEventTypeColor(
                          event.event_type
                        )}`}
                      >
                        {event.event_type}
                      </span>
                      <span
                        className={`px-2 py-1 rounded text-xs font-semibold ${getStatusColor(
                          event.processing_status
                        )}`}
                      >
                        {event.processing_status.toUpperCase()}
                      </span>
                    </div>

                    {/* Transaction & Block */}
                    <div className="flex items-center space-x-4 text-sm">
                      <div>
                        <span className="text-arc-text-2">Tx:</span>{' '}
                        <a
                          href={`https://polygonscan.com/tx/${event.transaction_hash}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-arc-info hover:underline"
                        >
                          {event.transaction_hash.slice(0, 10)}...{event.transaction_hash.slice(-8)}
                        </a>
                      </div>
                      <div>
                        <span className="text-arc-text-2">Block:</span>{' '}
                        <span className="font-mono text-arc-text-1">#{event.block_number}</span>
                      </div>
                      <div>
                        <span className="text-arc-text-2">Indexed:</span>{' '}
                        <span className="text-arc-text-1">
                          {new Date(event.indexed_at).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {/* Event Data */}
                    <details className="text-sm">
                      <summary className="cursor-pointer text-arc-info hover:text-arc-info font-medium">
                        View Event Data
                      </summary>
                      <pre className="mt-2 p-3 bg-arc-bg-2 rounded border border-arc-border-2 overflow-x-auto text-xs">
                        {JSON.stringify(event.event_data, null, 2)}
                      </pre>
                    </details>

                    {/* Error Message */}
                    {event.error_message && (
                      <div className="p-2 bg-arc-danger-dim border border-arc-danger rounded text-sm">
                        <span className="font-semibold text-arc-danger">Error:</span>{' '}
                        <span className="text-arc-danger">{event.error_message}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Auto-refresh Indicator */}
      {autoRefresh && (
        <div className="text-center text-sm text-arc-text-3">
          Auto-refreshing every {refreshInterval / 1000} seconds
        </div>
      )}
    </div>
  );
}
