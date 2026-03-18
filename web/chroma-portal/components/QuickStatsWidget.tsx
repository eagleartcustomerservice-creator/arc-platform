'use client';

/**
 * Quick Stats Widget
 *
 * Reusable dashboard statistics cards
 */

import { useState, useEffect } from 'react';

interface Stat {
  label: string;
  value: string | number;
  change?: number; // Percentage change
  trend?: 'up' | 'down' | 'neutral';
  icon?: string;
}

interface QuickStatsWidgetProps {
  title?: string;
  stats: Stat[];
  loading?: boolean;
}

export function QuickStatsWidget({ title, stats, loading = false }: QuickStatsWidgetProps) {
  const getTrendColor = (trend?: 'up' | 'down' | 'neutral') => {
    if (!trend) return '';
    return {
      up: 'text-arc-success',
      down: 'text-arc-danger',
      neutral: 'text-arc-text-2',
    }[trend];
  };

  const getTrendIcon = (trend?: 'up' | 'down' | 'neutral') => {
    if (!trend) return null;
    return {
      up: '↑',
      down: '↓',
      neutral: '→',
    }[trend];
  };

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        {title && <h2 className="text-lg font-semibold mb-4">{title}</h2>}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="animate-pulse">
              <div className="h-4 bg-arc-bg-3 rounded w-20 mb-2"></div>
              <div className="h-8 bg-arc-bg-3 rounded w-32"></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
      {title && <h2 className="text-lg font-semibold mb-4">{title}</h2>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, index) => (
          <div
            key={index}
            className="bg-gradient-to-br from-arc-bg-1 to-arc-bg-2 rounded-[var(--arc-radius-button)] p-4 border border-arc-border-1"
          >
            <div className="flex items-start justify-between mb-2">
              <p className="text-sm font-medium text-arc-text-2">{stat.label}</p>
              {stat.icon && <span className="text-2xl">{stat.icon}</span>}
            </div>

            <div className="flex items-end justify-between">
              <p className="text-3xl font-bold text-arc-text-1">{stat.value}</p>

              {stat.change !== undefined && (
                <div className={`flex items-center text-sm font-semibold ${getTrendColor(stat.trend)}`}>
                  <span>{getTrendIcon(stat.trend)}</span>
                  <span className="ml-1">{Math.abs(stat.change)}%</span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Preset stat configurations for common use cases
export const PRESET_STATS = {
  platform: (): Stat[] => [
    { label: 'Total Users', value: '12,450', change: 8.2, trend: 'up', icon: '👥' },
    { label: 'Active Orders', value: '342', change: 12.5, trend: 'up', icon: '📦' },
    { label: 'Revenue (30d)', value: '$125K', change: 15.3, trend: 'up', icon: '💰' },
    { label: 'NFTs Minted', value: '8,234', change: 5.7, trend: 'up', icon: '🎨' },
  ],

  content: (): Stat[] => [
    { label: 'Pending Approvals', value: '23', icon: '⏳' },
    { label: 'Featured Items', value: '12', icon: '⭐' },
    { label: 'Total Masters', value: '1,456', change: 6.2, trend: 'up', icon: '🎨' },
    { label: 'Certifications', value: '892', change: 4.1, trend: 'up', icon: '✓' },
  ],

  blockchain: (): Stat[] => [
    { label: 'Pending Mints', value: '15', icon: '⏳' },
    { label: 'Gas Price', value: '45 Gwei', change: -12.3, trend: 'down', icon: '⛽' },
    { label: 'Confirmed Txns', value: '1,234', change: 8.7, trend: 'up', icon: '✓' },
    { label: 'Failed Jobs', value: '3', change: -25.0, trend: 'down', icon: '❌' },
  ],

  financial: (): Stat[] => [
    { label: 'Total Revenue', value: '$452K', change: 18.5, trend: 'up', icon: '💰' },
    { label: 'Pending Refunds', value: '$2,340', icon: '↩️' },
    { label: 'Artist Payouts', value: '$128K', change: 12.3, trend: 'up', icon: '💸' },
    { label: 'Transactions', value: '3,567', change: 9.2, trend: 'up', icon: '📊' },
  ],
};
