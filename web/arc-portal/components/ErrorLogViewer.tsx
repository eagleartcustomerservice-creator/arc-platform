'use client';

/**
 * Error Log Viewer
 *
 * Displays recent errors and warnings from the platform
 * with filtering and search capabilities
 */

import { useEffect, useState } from 'react';

interface ErrorLog {
  id: string;
  timestamp: string;
  level: 'error' | 'warning' | 'info';
  message: string;
  source?: string;
  stack_trace?: string;
  metadata?: Record<string, any>;
}

export function ErrorLogViewer() {
  const [logs, setLogs] = useState<ErrorLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [selectedLog, setSelectedLog] = useState<ErrorLog | null>(null);

  useEffect(() => {
    fetchLogs();
  }, [filter]);

  const fetchLogs = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`/api/logs/errors?level=${filter}&limit=50`);
      if (!response.ok) {
        throw new Error('Failed to fetch logs');
      }
      const data = await response.json();
      setLogs(data.logs || []);
    } catch (error) {
      console.error('Failed to fetch error logs:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const getLevelColor = (level: ErrorLog['level']) => {
    switch (level) {
      case 'error':
        return 'bg-arc-danger-dim text-arc-danger border-arc-danger';
      case 'warning':
        return 'bg-arc-warning-dim text-arc-warning border-arc-warning';
      case 'info':
        return 'bg-arc-info-dim text-arc-info border-arc-info';
      default:
        return 'bg-arc-bg-2 text-arc-text-1 border-arc-border-1';
    }
  };

  const getLevelIcon = (level: ErrorLog['level']) => {
    switch (level) {
      case 'error':
        return '🔴';
      case 'warning':
        return '⚠️';
      case 'info':
        return 'ℹ️';
      default:
        return '📝';
    }
  };

  const formatTimestamp = (timestamp: string) => {
    const date = new Date(timestamp);
    return date.toLocaleString();
  };

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-bold">Error Logs</h2>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFilter('all')}
            className={`px-3 py-1 rounded-md text-sm font-medium transition ${
              filter === 'all'
                ? 'bg-arc-info text-white'
                : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'
            }`}
          >
            All
          </button>
          <button
            onClick={() => setFilter('error')}
            className={`px-3 py-1 rounded-md text-sm font-medium transition ${
              filter === 'error'
                ? 'bg-arc-danger text-white'
                : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'
            }`}
          >
            Errors
          </button>
          <button
            onClick={() => setFilter('warning')}
            className={`px-3 py-1 rounded-md text-sm font-medium transition ${
              filter === 'warning'
                ? 'bg-arc-warning text-white'
                : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'
            }`}
          >
            Warnings
          </button>
          <button
            onClick={fetchLogs}
            className="px-3 py-1 rounded-md text-sm font-medium bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3 transition"
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full"></div>
        </div>
      ) : logs.length === 0 ? (
        <div className="text-center py-12 text-arc-text-3">
          No logs found
        </div>
      ) : (
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {logs.map((log) => (
            <div
              key={log.id}
              onClick={() => setSelectedLog(log)}
              className={`p-3 border rounded-[var(--arc-radius-button)] cursor-pointer hover:bg-arc-bg-1 transition ${getLevelColor(log.level)}`}
            >
              <div className="flex items-start gap-3">
                <span className="text-xl">{getLevelIcon(log.level)}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <p className="font-medium text-sm truncate">{log.message}</p>
                    <span className="text-xs text-arc-text-2 ml-2">{formatTimestamp(log.timestamp)}</span>
                  </div>
                  {log.source && (
                    <p className="text-xs text-arc-text-2 mt-1">Source: {log.source}</p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Log Detail Modal */}
      {selectedLog && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedLog(null)}
        >
          <div
            className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] max-w-2xl w-full max-h-[80vh] overflow-y-auto p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Error Details</h3>
              <button
                onClick={() => setSelectedLog(null)}
                className="text-arc-text-3 hover:text-arc-text-2"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <p className="text-sm font-medium text-arc-text-2">Level</p>
                <span className={`inline-block px-2 py-1 rounded text-sm font-medium ${getLevelColor(selectedLog.level)}`}>
                  {selectedLog.level.toUpperCase()}
                </span>
              </div>

              <div>
                <p className="text-sm font-medium text-arc-text-2">Timestamp</p>
                <p className="text-sm text-arc-text-1">{formatTimestamp(selectedLog.timestamp)}</p>
              </div>

              <div>
                <p className="text-sm font-medium text-arc-text-2">Message</p>
                <p className="text-sm text-arc-text-1">{selectedLog.message}</p>
              </div>

              {selectedLog.source && (
                <div>
                  <p className="text-sm font-medium text-arc-text-2">Source</p>
                  <p className="text-sm text-arc-text-1 font-mono">{selectedLog.source}</p>
                </div>
              )}

              {selectedLog.stack_trace && (
                <div>
                  <p className="text-sm font-medium text-arc-text-2 mb-2">Stack Trace</p>
                  <pre className="text-xs bg-arc-bg-2 p-3 rounded overflow-x-auto">
                    {selectedLog.stack_trace}
                  </pre>
                </div>
              )}

              {selectedLog.metadata && Object.keys(selectedLog.metadata).length > 0 && (
                <div>
                  <p className="text-sm font-medium text-arc-text-2 mb-2">Metadata</p>
                  <pre className="text-xs bg-arc-bg-2 p-3 rounded overflow-x-auto">
                    {JSON.stringify(selectedLog.metadata, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
