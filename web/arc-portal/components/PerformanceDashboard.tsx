'use client';

/**
 * Performance Dashboard Component
 *
 * Advanced analytics and performance metrics visualization
 */

import { useState, useEffect } from 'react';

interface PerformanceMetrics {
  api_latency: {
    p50: number;
    p95: number;
    p99: number;
  };
  database: {
    query_time_avg: number;
    connection_pool_usage: number;
    slow_queries_count: number;
  };
  cache: {
    hit_rate: number;
    miss_rate: number;
    eviction_rate: number;
  };
  resources: {
    cpu_usage: number;
    memory_usage: number;
    disk_usage: number;
  };
  requests: {
    total_rpm: number;
    error_rate: number;
    success_rate: number;
  };
}

export function PerformanceDashboard() {
  const [metrics, setMetrics] = useState<PerformanceMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [timeRange, setTimeRange] = useState<'1h' | '24h' | '7d'>('1h');

  useEffect(() => {
    fetchMetrics();
    const interval = setInterval(fetchMetrics, 30000); // Refresh every 30s
    return () => clearInterval(interval);
  }, [timeRange]);

  const fetchMetrics = async () => {
    setIsLoading(true);
    try {
      // TODO: Replace with actual API call
      const mockMetrics = generateMockMetrics();
      setMetrics(mockMetrics);
    } catch (error) {
      console.error('Failed to fetch performance metrics:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const generateMockMetrics = (): PerformanceMetrics => {
    return {
      api_latency: {
        p50: 45 + Math.random() * 20,
        p95: 120 + Math.random() * 50,
        p99: 250 + Math.random() * 100,
      },
      database: {
        query_time_avg: 12 + Math.random() * 8,
        connection_pool_usage: 35 + Math.random() * 30,
        slow_queries_count: Math.floor(Math.random() * 10),
      },
      cache: {
        hit_rate: 85 + Math.random() * 10,
        miss_rate: 5 + Math.random() * 5,
        eviction_rate: 2 + Math.random() * 3,
      },
      resources: {
        cpu_usage: 30 + Math.random() * 40,
        memory_usage: 45 + Math.random() * 25,
        disk_usage: 60 + Math.random() * 15,
      },
      requests: {
        total_rpm: 1200 + Math.random() * 800,
        error_rate: 0.5 + Math.random() * 1.5,
        success_rate: 98 + Math.random() * 1.5,
      },
    };
  };

  const getStatusColor = (value: number, thresholds: { good: number; warning: number }) => {
    if (value <= thresholds.good) return 'text-arc-success';
    if (value <= thresholds.warning) return 'text-arc-gold-1';
    return 'text-arc-danger';
  };

  if (isLoading && !metrics) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full"></div>
        </div>
      </div>
    );
  }

  if (!metrics) return null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-arc-text-1">Performance Metrics</h2>

        <select
          value={timeRange}
          onChange={(e) => setTimeRange(e.target.value as any)}
          className="px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
        >
          <option value="1h">Last Hour</option>
          <option value="24h">Last 24 Hours</option>
          <option value="7d">Last 7 Days</option>
        </select>
      </div>

      {/* API Latency */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <h3 className="text-lg font-semibold mb-4">API Latency</h3>
        <div className="grid grid-cols-3 gap-4">
          <div className="text-center p-4 bg-arc-success-dim rounded-[var(--arc-radius-button)]">
            <p className="text-sm text-arc-text-2 mb-1">P50</p>
            <p className="text-3xl font-bold text-arc-success">{metrics.api_latency.p50.toFixed(0)}ms</p>
            <p className="text-xs text-arc-text-3 mt-1">Median</p>
          </div>
          <div className="text-center p-4 bg-arc-warning-dim rounded-[var(--arc-radius-button)]">
            <p className="text-sm text-arc-text-2 mb-1">P95</p>
            <p className="text-3xl font-bold text-arc-gold-1">{metrics.api_latency.p95.toFixed(0)}ms</p>
            <p className="text-xs text-arc-text-3 mt-1">95th Percentile</p>
          </div>
          <div className="text-center p-4 bg-arc-danger-dim rounded-[var(--arc-radius-button)]">
            <p className="text-sm text-arc-text-2 mb-1">P99</p>
            <p className="text-3xl font-bold text-arc-danger">{metrics.api_latency.p99.toFixed(0)}ms</p>
            <p className="text-xs text-arc-text-3 mt-1">99th Percentile</p>
          </div>
        </div>
      </div>

      {/* Database Metrics */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <h3 className="text-lg font-semibold mb-4">Database Performance</h3>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-arc-text-2">Average Query Time</span>
            <span className={`font-semibold ${getStatusColor(metrics.database.query_time_avg, { good: 15, warning: 30 })}`}>
              {metrics.database.query_time_avg.toFixed(1)}ms
            </span>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-arc-text-2">Connection Pool Usage</span>
              <span className="font-semibold">{metrics.database.connection_pool_usage.toFixed(0)}%</span>
            </div>
            <div className="w-full bg-arc-bg-3 rounded-full h-2">
              <div
                className="bg-arc-info h-2 rounded-full transition-all"
                style={{ width: `${metrics.database.connection_pool_usage}%` }}
              ></div>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm text-arc-text-2">Slow Queries (last hour)</span>
            <span className={`font-semibold ${metrics.database.slow_queries_count > 5 ? 'text-arc-danger' : 'text-arc-success'}`}>
              {metrics.database.slow_queries_count}
            </span>
          </div>
        </div>
      </div>

      {/* Cache Performance */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <h3 className="text-lg font-semibold mb-4">Cache Performance</h3>
        <div className="grid grid-cols-3 gap-4">
          <div className="text-center p-4 border border-arc-border-1 rounded-[var(--arc-radius-button)]">
            <p className="text-2xl font-bold text-arc-success">{metrics.cache.hit_rate.toFixed(1)}%</p>
            <p className="text-sm text-arc-text-2 mt-1">Hit Rate</p>
          </div>
          <div className="text-center p-4 border border-arc-border-1 rounded-[var(--arc-radius-button)]">
            <p className="text-2xl font-bold text-arc-gold-1">{metrics.cache.miss_rate.toFixed(1)}%</p>
            <p className="text-sm text-arc-text-2 mt-1">Miss Rate</p>
          </div>
          <div className="text-center p-4 border border-arc-border-1 rounded-[var(--arc-radius-button)]">
            <p className="text-2xl font-bold text-arc-text-2">{metrics.cache.eviction_rate.toFixed(1)}%</p>
            <p className="text-sm text-arc-text-2 mt-1">Eviction Rate</p>
          </div>
        </div>
      </div>

      {/* Resource Usage */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <h3 className="text-lg font-semibold mb-4">Resource Usage</h3>
        <div className="space-y-4">
          {[
            { label: 'CPU Usage', value: metrics.resources.cpu_usage, color: 'bg-arc-info' },
            { label: 'Memory Usage', value: metrics.resources.memory_usage, color: 'bg-arc-gold-3' },
            { label: 'Disk Usage', value: metrics.resources.disk_usage, color: 'bg-arc-warning' },
          ].map((resource) => (
            <div key={resource.label}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-arc-text-2">{resource.label}</span>
                <span className="font-semibold">{resource.value.toFixed(0)}%</span>
              </div>
              <div className="w-full bg-arc-bg-3 rounded-full h-2">
                <div
                  className={`${resource.color} h-2 rounded-full transition-all`}
                  style={{ width: `${resource.value}%` }}
                ></div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Request Metrics */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <h3 className="text-lg font-semibold mb-4">Request Metrics</h3>
        <div className="grid grid-cols-3 gap-4">
          <div className="text-center p-4 bg-arc-info-dim rounded-[var(--arc-radius-button)]">
            <p className="text-3xl font-bold text-arc-info">{metrics.requests.total_rpm.toFixed(0)}</p>
            <p className="text-sm text-arc-text-2 mt-1">Requests/min</p>
          </div>
          <div className="text-center p-4 bg-arc-danger-dim rounded-[var(--arc-radius-button)]">
            <p className="text-3xl font-bold text-arc-danger">{metrics.requests.error_rate.toFixed(2)}%</p>
            <p className="text-sm text-arc-text-2 mt-1">Error Rate</p>
          </div>
          <div className="text-center p-4 bg-arc-success-dim rounded-[var(--arc-radius-button)]">
            <p className="text-3xl font-bold text-arc-success">{metrics.requests.success_rate.toFixed(2)}%</p>
            <p className="text-sm text-arc-text-2 mt-1">Success Rate</p>
          </div>
        </div>
      </div>
    </div>
  );
}
