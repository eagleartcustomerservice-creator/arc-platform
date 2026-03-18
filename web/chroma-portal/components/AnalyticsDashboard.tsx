'use client';

/**
 * Analytics Dashboard
 *
 * Interactive analytics with real charts, cohort analysis, and insights
 */

import { useState, useEffect } from 'react';
import { InteractiveChart } from './InteractiveChart';

interface AnalyticsData {
  revenue: { label: string; value: number }[];
  users: { label: string; value: number }[];
  orders: { label: string; value: number }[];
  traffic_sources: { label: string; value: number; color: string }[];
  cohort_retention: { cohort: string; week0: number; week1: number; week2: number; week3: number }[];
}

export function AnalyticsDashboard() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchAnalytics();
  }, [timeRange]);

  const fetchAnalytics = async () => {
    setIsLoading(true);
    try {
      // TODO: Replace with actual API call
      const mockData = generateMockAnalytics(timeRange);
      setData(mockData);
    } catch (error) {
      console.error('Failed to fetch analytics:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const generateMockAnalytics = (range: string): AnalyticsData => {
    const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
    const now = Date.now();

    // Revenue data
    const revenue = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date(now - i * 24 * 60 * 60 * 1000);
      const dayOfWeek = date.getDay();
      const baseRevenue = 5000 + Math.random() * 3000;
      const weekendMultiplier = (dayOfWeek === 0 || dayOfWeek === 6) ? 0.7 : 1.0;
      const trendMultiplier = 1 + (days - i) / days * 0.3; // Upward trend

      revenue.push({
        label: days <= 7 ? date.toLocaleDateString('en-US', { weekday: 'short' }) :
               days <= 30 ? `${date.getMonth() + 1}/${date.getDate()}` :
               date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        value: Math.round(baseRevenue * weekendMultiplier * trendMultiplier),
      });
    }

    // User signups
    const users = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date(now - i * 24 * 60 * 60 * 1000);
      const baseUsers = 50 + Math.random() * 30;

      users.push({
        label: days <= 7 ? date.toLocaleDateString('en-US', { weekday: 'short' }) :
               days <= 30 ? `${date.getMonth() + 1}/${date.getDate()}` :
               date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        value: Math.round(baseUsers),
      });
    }

    // Orders
    const orders = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date(now - i * 24 * 60 * 60 * 1000);
      const baseOrders = 30 + Math.random() * 20;

      orders.push({
        label: days <= 7 ? date.toLocaleDateString('en-US', { weekday: 'short' }) :
               days <= 30 ? `${date.getMonth() + 1}/${date.getDate()}` :
               date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        value: Math.round(baseOrders),
      });
    }

    // Traffic sources (pie chart)
    const traffic_sources = [
      { label: 'Organic Search', value: 4500, color: '#3b82f6' },
      { label: 'Direct', value: 2800, color: '#10b981' },
      { label: 'Social Media', value: 1900, color: '#f59e0b' },
      { label: 'Referral', value: 1200, color: '#8b5cf6' },
      { label: 'Email', value: 600, color: '#ec4899' },
    ];

    // Cohort retention
    const cohort_retention = [
      { cohort: 'Jan 2024', week0: 100, week1: 78, week2: 65, week3: 58 },
      { cohort: 'Feb 2024', week0: 100, week1: 82, week2: 68, week3: 61 },
      { cohort: 'Mar 2024', week0: 100, week1: 85, week2: 72, week3: 65 },
      { cohort: 'Apr 2024', week0: 100, week1: 88, week2: 75, week3: 68 },
    ];

    return { revenue, users, orders, traffic_sources, cohort_retention };
  };

  if (isLoading || !data) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full"></div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-arc-text-1">Analytics Dashboard</h2>
          <p className="text-arc-text-2 mt-1">Interactive insights and trends</p>
        </div>

        <select
          value={timeRange}
          onChange={(e) => setTimeRange(e.target.value as any)}
          className="px-4 py-2 border border-arc-border-2 rounded-[var(--arc-radius-button)] focus:outline-none focus:ring-2 focus:ring-arc-gold-1 bg-arc-bg-2"
        >
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
          <option value="90d">Last 90 Days</option>
        </select>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Revenue', value: `$${(data.revenue.reduce((s, d) => s + d.value, 0) / 1000).toFixed(1)}k`, change: '+15.3%', up: true },
          { label: 'New Users', value: data.users.reduce((s, d) => s + d.value, 0).toLocaleString(), change: '+8.2%', up: true },
          { label: 'Total Orders', value: data.orders.reduce((s, d) => s + d.value, 0).toLocaleString(), change: '+12.5%', up: true },
          { label: 'Avg Order Value', value: `$${(data.revenue.reduce((s, d) => s + d.value, 0) / data.orders.reduce((s, d) => s + d.value, 0)).toFixed(0)}`, change: '+2.8%', up: true },
        ].map((kpi, idx) => (
          <div key={idx} className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6 border border-arc-border-1">
            <p className="text-sm text-arc-text-2 mb-1">{kpi.label}</p>
            <div className="flex items-end justify-between">
              <p className="text-3xl font-bold text-arc-text-1">{kpi.value}</p>
              <span className={`text-sm font-semibold ${kpi.up ? 'text-arc-success' : 'text-arc-danger'}`}>
                {kpi.up ? '↑' : '↓'} {kpi.change}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Revenue Chart */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <InteractiveChart
          data={data.revenue}
          type="area"
          title="Revenue Trend"
          height={300}
          animated
        />
      </div>

      {/* User Signups & Orders */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
          <InteractiveChart
            data={data.users}
            type="bar"
            title="New User Signups"
            height={250}
            animated
          />
        </div>

        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
          <InteractiveChart
            data={data.orders}
            type="line"
            title="Orders"
            height={250}
            animated
          />
        </div>
      </div>

      {/* Traffic Sources */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <InteractiveChart
          data={data.traffic_sources}
          type="pie"
          title="Traffic Sources"
          height={350}
          showGrid={false}
          animated
        />
      </div>

      {/* Cohort Retention Analysis */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <h3 className="text-lg font-semibold mb-4 text-arc-text-1">User Retention (Cohort Analysis)</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead>
              <tr className="border-b border-arc-border-1">
                <th className="text-left py-3 px-4 text-sm font-semibold text-arc-text-2">Cohort</th>
                <th className="text-center py-3 px-4 text-sm font-semibold text-arc-text-2">Week 0</th>
                <th className="text-center py-3 px-4 text-sm font-semibold text-arc-text-2">Week 1</th>
                <th className="text-center py-3 px-4 text-sm font-semibold text-arc-text-2">Week 2</th>
                <th className="text-center py-3 px-4 text-sm font-semibold text-arc-text-2">Week 3</th>
              </tr>
            </thead>
            <tbody>
              {data.cohort_retention.map((cohort, idx) => (
                <tr key={idx} className="border-b border-arc-border-1 hover:bg-arc-bg-1">
                  <td className="py-3 px-4 text-sm font-medium text-arc-text-1">{cohort.cohort}</td>
                  {[cohort.week0, cohort.week1, cohort.week2, cohort.week3].map((value, i) => {
                    const intensity = value / 100;
                    return (
                      <td key={i} className="py-3 px-4 text-center">
                        <div
                          className="inline-block px-3 py-1 rounded text-sm font-semibold"
                          style={{
                            backgroundColor: `rgba(59, 130, 246, ${intensity * 0.8})`,
                            color: intensity > 0.5 ? 'white' : '#1e40af',
                          }}
                        >
                          {value}%
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 p-4 bg-arc-info-dim rounded-[var(--arc-radius-button)] border border-arc-info">
          <p className="text-sm text-arc-info">
            <span className="font-semibold">💡 Insight:</span> Week 1 retention improved from 78% to 88% over recent cohorts.
            Users are finding value faster!
          </p>
        </div>
      </div>

      {/* Key Insights */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            icon: '📈',
            title: 'Revenue Growth',
            metric: '+15.3%',
            description: 'Month-over-month increase',
            color: 'green',
          },
          {
            icon: '👥',
            title: 'User Retention',
            metric: '88%',
            description: 'Week 1 retention rate',
            color: 'blue',
          },
          {
            icon: '⭐',
            title: 'Top Source',
            metric: 'Organic',
            description: '41% of traffic',
            color: 'purple',
          },
        ].map((insight, idx) => (
          <div key={idx} className={`bg-gradient-to-br from-${insight.color}-50 to-${insight.color}-100 rounded-[var(--arc-radius-button)] p-6 border border-${insight.color}-200`}>
            <div className="text-4xl mb-3">{insight.icon}</div>
            <h4 className="font-semibold text-arc-text-1 mb-1">{insight.title}</h4>
            <p className="text-3xl font-bold text-arc-text-1 mb-1">{insight.metric}</p>
            <p className="text-sm text-arc-text-2">{insight.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
