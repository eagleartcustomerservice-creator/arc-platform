'use client';

/**
 * Audit Log Component
 *
 * Tracks and displays all admin actions for accountability
 */

import { useState, useEffect } from 'react';

interface AuditEntry {
  id: string;
  timestamp: string;
  admin_user: string;
  action: string;
  resource_type: string;
  resource_id: string;
  details: string;
  ip_address: string;
  user_agent: string;
}

export function AuditLog() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | string>('all');
  const [selectedEntry, setSelectedEntry] = useState<AuditEntry | null>(null);

  useEffect(() => {
    fetchEntries();
  }, [filter]);

  const fetchEntries = async () => {
    setIsLoading(true);
    try {
      // TODO: Replace with actual API call
      const mockEntries = generateMockEntries();
      setEntries(mockEntries);
    } catch (error) {
      console.error('Failed to fetch audit log:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const generateMockEntries = (): AuditEntry[] => {
    const actions = [
      { action: 'user_suspended', resource_type: 'user', details: 'Suspended user for violating terms' },
      { action: 'certification_approved', resource_type: 'certification', details: 'Approved master certification request' },
      { action: 'refund_processed', resource_type: 'transaction', details: 'Processed refund for order #1234' },
      { action: 'settings_updated', resource_type: 'settings', details: 'Updated platform fee to 2.5%' },
      { action: 'minting_retried', resource_type: 'mint_job', details: 'Retried failed minting job' },
      { action: 'content_featured', resource_type: 'master', details: 'Added artwork to featured content' },
      { action: 'user_password_reset', resource_type: 'user', details: 'Triggered password reset email' },
    ];

    const admins = ['admin@arc.io', 'moderator@arc.io', 'super-admin@arc.io'];
    const now = Date.now();

    return Array.from({ length: 50 }, (_, i) => {
      const action = actions[Math.floor(Math.random() * actions.length)];
      return {
        id: `audit_${Date.now()}_${i}`,
        timestamp: new Date(now - Math.random() * 7 * 24 * 60 * 60 * 1000).toISOString(),
        admin_user: admins[Math.floor(Math.random() * admins.length)],
        action: action.action,
        resource_type: action.resource_type,
        resource_id: `${action.resource_type}_${Math.floor(Math.random() * 1000)}`,
        details: action.details,
        ip_address: `192.168.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`,
        user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      };
    }).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  };

  const getActionBadge = (action: string) => {
    const colors: Record<string, string> = {
      user_suspended: 'bg-arc-danger-dim text-arc-danger',
      certification_approved: 'bg-arc-success-dim text-arc-success',
      refund_processed: 'bg-arc-warning-dim text-arc-warning',
      settings_updated: 'bg-arc-info-dim text-arc-info',
      minting_retried: 'bg-arc-gold-dim text-arc-gold-3',
      content_featured: 'bg-arc-danger-dim text-arc-danger',
      user_password_reset: 'bg-arc-warning-dim text-arc-warning',
    };

    return (
      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${colors[action] || 'bg-arc-bg-2 text-arc-text-1'}`}>
        {action.replace(/_/g, ' ')}
      </span>
    );
  };

  const filteredEntries = filter === 'all'
    ? entries
    : entries.filter(e => e.action === filter);

  const uniqueActions = Array.from(new Set(entries.map(e => e.action)));

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold">Activity Audit Log</h2>

          <button
            onClick={() => alert('Export audit log to CSV (TODO)')}
            className="px-4 py-2 bg-arc-bg-2 text-arc-text-2 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-3 font-medium text-sm"
          >
            Export CSV
          </button>
        </div>

        {/* Filters */}
        <div className="flex gap-4">
          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-2">Action Type</label>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
            >
              <option value="all">All Actions</option>
              {uniqueActions.map(action => (
                <option key={action} value={action}>
                  {action.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button
              onClick={fetchEntries}
              className="px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium text-sm"
            >
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Audit Log Table */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full"></div>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="text-center py-12 text-arc-text-3">
          No audit log entries found
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-arc-border-1">
            <thead className="bg-arc-bg-1">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Timestamp
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Admin User
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Action
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Resource
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Details
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-arc-bg-2 divide-y divide-arc-border-1">
              {filteredEntries.slice(0, 100).map((entry) => (
                <tr key={entry.id} className="hover:bg-arc-bg-1">
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-arc-text-3">
                    {new Date(entry.timestamp).toLocaleString()}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-arc-text-1">
                    {entry.admin_user}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap">
                    {getActionBadge(entry.action)}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-arc-text-1">
                    <div className="text-sm font-mono">{entry.resource_type}</div>
                    <div className="text-xs text-arc-text-3">{entry.resource_id}</div>
                  </td>
                  <td className="px-4 py-4 text-sm text-arc-text-2 max-w-xs truncate">
                    {entry.details}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm">
                    <button
                      onClick={() => setSelectedEntry(entry)}
                      className="text-arc-info hover:text-arc-info font-medium"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Entry Details Modal */}
      {selectedEntry && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedEntry(null)}
        >
          <div
            className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] max-w-2xl w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Audit Log Entry</h3>
              <button
                onClick={() => setSelectedEntry(null)}
                className="text-arc-text-3 hover:text-arc-text-2"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm font-medium text-arc-text-2">Timestamp</p>
                  <p className="text-sm text-arc-text-1">{new Date(selectedEntry.timestamp).toLocaleString()}</p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Admin User</p>
                  <p className="text-sm text-arc-text-1">{selectedEntry.admin_user}</p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Action</p>
                  {getActionBadge(selectedEntry.action)}
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">Resource Type</p>
                  <p className="text-sm text-arc-text-1">{selectedEntry.resource_type}</p>
                </div>

                <div className="col-span-2">
                  <p className="text-sm font-medium text-arc-text-2">Resource ID</p>
                  <p className="text-sm text-arc-text-1 font-mono">{selectedEntry.resource_id}</p>
                </div>

                <div className="col-span-2">
                  <p className="text-sm font-medium text-arc-text-2">Details</p>
                  <p className="text-sm text-arc-text-1">{selectedEntry.details}</p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">IP Address</p>
                  <p className="text-sm text-arc-text-1 font-mono">{selectedEntry.ip_address}</p>
                </div>

                <div>
                  <p className="text-sm font-medium text-arc-text-2">User Agent</p>
                  <p className="text-sm text-arc-text-1 truncate">{selectedEntry.user_agent}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
