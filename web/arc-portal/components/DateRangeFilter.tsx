'use client';

/**
 * Date Range Filter Component
 *
 * Advanced date filtering with presets and custom ranges
 */

import { useState } from 'react';

interface DateRange {
  start: string;
  end: string;
}

interface DateRangeFilterProps {
  onChange: (range: DateRange) => void;
  label?: string;
}

export function DateRangeFilter({ onChange, label = 'Date Range' }: DateRangeFilterProps) {
  const [preset, setPreset] = useState<string>('all');
  const [customRange, setCustomRange] = useState<DateRange>({
    start: '',
    end: '',
  });
  const [showCustom, setShowCustom] = useState(false);

  const presets = [
    { value: 'all', label: 'All Time' },
    { value: 'today', label: 'Today' },
    { value: 'yesterday', label: 'Yesterday' },
    { value: 'last7days', label: 'Last 7 Days' },
    { value: 'last30days', label: 'Last 30 Days' },
    { value: 'last90days', label: 'Last 90 Days' },
    { value: 'thisMonth', label: 'This Month' },
    { value: 'lastMonth', label: 'Last Month' },
    { value: 'thisYear', label: 'This Year' },
    { value: 'custom', label: 'Custom Range' },
  ];

  const getPresetRange = (presetValue: string): DateRange => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (presetValue) {
      case 'today':
        return {
          start: today.toISOString(),
          end: new Date(today.getTime() + 24 * 60 * 60 * 1000).toISOString(),
        };

      case 'yesterday':
        const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
        return {
          start: yesterday.toISOString(),
          end: today.toISOString(),
        };

      case 'last7days':
        return {
          start: new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
          end: now.toISOString(),
        };

      case 'last30days':
        return {
          start: new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString(),
          end: now.toISOString(),
        };

      case 'last90days':
        return {
          start: new Date(today.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString(),
          end: now.toISOString(),
        };

      case 'thisMonth':
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        return {
          start: monthStart.toISOString(),
          end: now.toISOString(),
        };

      case 'lastMonth':
        const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
        return {
          start: lastMonthStart.toISOString(),
          end: lastMonthEnd.toISOString(),
        };

      case 'thisYear':
        const yearStart = new Date(now.getFullYear(), 0, 1);
        return {
          start: yearStart.toISOString(),
          end: now.toISOString(),
        };

      default:
        return { start: '', end: '' };
    }
  };

  const handlePresetChange = (value: string) => {
    setPreset(value);
    if (value === 'custom') {
      setShowCustom(true);
    } else {
      setShowCustom(false);
      const range = getPresetRange(value);
      onChange(range);
    }
  };

  const handleCustomRangeChange = (field: 'start' | 'end', value: string) => {
    const newRange = { ...customRange, [field]: value };
    setCustomRange(newRange);

    if (newRange.start && newRange.end) {
      onChange({
        start: new Date(newRange.start).toISOString(),
        end: new Date(newRange.end).toISOString(),
      });
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <label className="block text-sm font-medium text-arc-text-2 mb-2">
          {label}
        </label>
        <select
          value={preset}
          onChange={(e) => handlePresetChange(e.target.value)}
          className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
        >
          {presets.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      {showCustom && (
        <div className="grid grid-cols-2 gap-3 p-3 bg-arc-bg-1 rounded-[var(--arc-radius-button)] border border-arc-border-1">
          <div>
            <label className="block text-xs font-medium text-arc-text-2 mb-1">
              Start Date
            </label>
            <input
              type="date"
              value={customRange.start}
              onChange={(e) => handleCustomRangeChange('start', e.target.value)}
              className="w-full px-2 py-1.5 text-sm border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-arc-text-2 mb-1">
              End Date
            </label>
            <input
              type="date"
              value={customRange.end}
              onChange={(e) => handleCustomRangeChange('end', e.target.value)}
              className="w-full px-2 py-1.5 text-sm border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
            />
          </div>
        </div>
      )}
    </div>
  );
}
