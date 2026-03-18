'use client';

/**
 * System Monitoring Page
 *
 * Comprehensive system monitoring and diagnostics dashboard
 * including health checks, error logs, and performance metrics
 */

import { SystemHealthMonitor } from '../../components/SystemHealthMonitor';
import { ErrorLogViewer } from '../../components/ErrorLogViewer';

export default function MonitoringPage() {
  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-arc-text-1">System Monitoring</h1>
        <p className="mt-2 text-arc-text-2">
          Real-time health status, error tracking, and performance metrics
        </p>
      </div>

      <div className="space-y-8">
        {/* System Health */}
        <SystemHealthMonitor />

        {/* Error Logs */}
        <ErrorLogViewer />

        {/* TODO: Add more monitoring components */}
        {/* - Performance Metrics Chart */}
        {/* - Request Rate Chart */}
        {/* - Database Query Performance */}
        {/* - Blockchain Transaction Status */}
        {/* - Alert Configuration */}
      </div>
    </div>
  );
}
