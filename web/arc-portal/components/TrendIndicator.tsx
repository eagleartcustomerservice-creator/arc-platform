'use client';

/**
 * Trend Indicator Component
 *
 * Displays a visual indicator for metric trends (up, down, stable)
 * with percentage change and directional arrow.
 *
 * Usage:
 * ```tsx
 * <TrendIndicator
 *   value={42}
 *   previousValue={35}
 *   label="Total Orders"
 *   format="number"
 * />
 * ```
 */

import React from 'react';

export interface TrendIndicatorProps {
  value: number;
  previousValue?: number;
  label: string;
  format?: 'number' | 'currency' | 'percentage';
  threshold?: number; // Percentage threshold for "stable" (default: 5)
}

export function TrendIndicator({
  value,
  previousValue,
  label,
  format = 'number',
  threshold = 5,
}: TrendIndicatorProps) {
  // Calculate trend
  const hasPrevious = previousValue !== undefined && previousValue !== null;
  const change = hasPrevious ? value - previousValue! : 0;
  const changePercent = hasPrevious && previousValue !== 0
    ? (change / previousValue!) * 100
    : 0;

  const isSignificant = Math.abs(changePercent) > threshold;
  const direction = !isSignificant ? 'stable' : change > 0 ? 'up' : 'down';

  // Format value
  const formatValue = (val: number): string => {
    switch (format) {
      case 'currency':
        return `$${val.toFixed(2)}`;
      case 'percentage':
        return `${val.toFixed(1)}%`;
      case 'number':
      default:
        return val.toLocaleString();
    }
  };

  // Colors
  const colorClasses = {
    up: 'text-arc-success',
    down: 'text-arc-danger',
    stable: 'text-arc-text-3',
  };

  // Icons
  const icons = {
    up: '↑',
    down: '↓',
    stable: '→',
  };

  return (
    <div className="flex flex-col">
      <div className="text-sm font-medium text-arc-text-2 mb-1">{label}</div>
      <div className="flex items-baseline gap-2">
        <div className="text-2xl font-bold">{formatValue(value)}</div>
        {hasPrevious && (
          <div className={`flex items-center text-sm font-medium ${colorClasses[direction]}`}>
            <span className="text-lg mr-1">{icons[direction]}</span>
            <span>{Math.abs(changePercent).toFixed(1)}%</span>
          </div>
        )}
      </div>
      {hasPrevious && (
        <div className="text-xs text-arc-text-3 mt-1">
          vs previous: {formatValue(previousValue!)}
        </div>
      )}
    </div>
  );
}

/**
 * Trend Summary Card Component
 *
 * Displays a summary of all trends with color-coded indicators.
 */

export interface TrendSummaryProps {
  improving: number;
  declining: number;
  stable: number;
  highlights?: string[];
}

export function TrendSummary({ improving, declining, stable, highlights }: TrendSummaryProps) {
  const total = improving + declining + stable;

  if (total === 0) {
    return (
      <div className="bg-arc-bg-1 rounded-[var(--arc-radius-button)] p-6 border border-arc-border-1">
        <h3 className="text-lg font-semibold mb-2">Trend Analysis</h3>
        <p className="text-sm text-arc-text-2">
          No historical data available. Run another simulation to see trends.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6 border-l-4 border-arc-info">
      <h3 className="text-lg font-semibold mb-4">Trend Summary</h3>

      {/* Trend Counts */}
      <div className="grid grid-cols-3 gap-4 mb-4">
        <div className="text-center">
          <div className="text-2xl font-bold text-arc-success">{improving}</div>
          <div className="text-sm text-arc-text-2">Improving</div>
        </div>
        <div className="text-center">
          <div className="text-2xl font-bold text-arc-text-3">{stable}</div>
          <div className="text-sm text-arc-text-2">Stable</div>
        </div>
        <div className="text-center">
          <div className="text-2xl font-bold text-arc-danger">{declining}</div>
          <div className="text-sm text-arc-text-2">Declining</div>
        </div>
      </div>

      {/* Highlights */}
      {highlights && highlights.length > 0 && (
        <div className="border-t pt-4">
          <div className="text-sm font-medium text-arc-text-2 mb-2">Key Changes:</div>
          <ul className="space-y-1">
            {highlights.map((highlight, idx) => (
              <li key={idx} className="text-sm text-arc-text-2 flex items-start">
                <span className="text-arc-info mr-2">•</span>
                <span>{highlight}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Progress Bar Component
 *
 * Visual progress indicator for simulation execution.
 */

export interface ProgressBarProps {
  progress: number; // 0-100
  stage?: string;
  message?: string;
}

export function ProgressBar({ progress, stage, message }: ProgressBarProps) {
  return (
    <div className="bg-arc-info-dim border border-arc-info rounded-[var(--arc-radius-button)] p-4">
      <div className="flex items-center justify-between mb-2">
        <div className="text-sm font-medium text-arc-info">
          {stage || 'Processing...'}
        </div>
        <div className="text-sm font-semibold text-arc-info">
          {progress}%
        </div>
      </div>

      <div className="w-full bg-arc-info-dim rounded-full h-3 overflow-hidden">
        <div
          className="bg-arc-info h-3 rounded-full transition-all duration-500 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      {message && (
        <div className="text-xs text-arc-info mt-2">{message}</div>
      )}
    </div>
  );
}
