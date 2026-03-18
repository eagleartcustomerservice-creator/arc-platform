'use client';

/**
 * Bulk Action Bar Component
 *
 * Provides multi-select and bulk operations for tables
 */

import { useState } from 'react';

interface BulkActionBarProps {
  selectedCount: number;
  onClearSelection: () => void;
  actions: {
    label: string;
    icon?: string;
    variant?: 'default' | 'danger' | 'success';
    onClick: () => void;
  }[];
}

export function BulkActionBar({ selectedCount, onClearSelection, actions }: BulkActionBarProps) {
  if (selectedCount === 0) return null;

  const getButtonClass = (variant?: 'default' | 'danger' | 'success') => {
    const baseClass = 'px-4 py-2 rounded-[var(--arc-radius-button)] font-medium text-sm transition-colors';

    switch (variant) {
      case 'danger':
        return `${baseClass} bg-arc-danger text-white hover:bg-arc-danger`;
      case 'success':
        return `${baseClass} bg-arc-success text-white hover:bg-arc-success`;
      default:
        return `${baseClass} bg-arc-info text-white hover:bg-arc-info`;
    }
  };

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 animate-slide-up">
      <div className="bg-arc-bg-1 text-white rounded-[var(--arc-radius-button)] shadow-2xl px-6 py-4 flex items-center gap-4">
        {/* Selection Count */}
        <div className="flex items-center gap-3">
          <div className="bg-arc-info-dim0 text-white rounded-full w-8 h-8 flex items-center justify-center font-bold text-sm">
            {selectedCount}
          </div>
          <span className="font-medium">
            {selectedCount} item{selectedCount !== 1 ? 's' : ''} selected
          </span>
        </div>

        {/* Divider */}
        <div className="h-8 w-px bg-arc-border-1" />

        {/* Actions */}
        <div className="flex items-center gap-2">
          {actions.map((action, index) => (
            <button
              key={index}
              onClick={action.onClick}
              className={getButtonClass(action.variant)}
            >
              {action.icon && <span className="mr-2">{action.icon}</span>}
              {action.label}
            </button>
          ))}
        </div>

        {/* Clear Selection */}
        <button
          onClick={onClearSelection}
          className="ml-2 text-arc-text-3 hover:text-white transition-colors"
          aria-label="Clear selection"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

// Hook for managing bulk selection
export function useBulkSelection<T extends { id: string }>(items: T[]) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const toggleSelection = (id: string) => {
    setSelectedIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  };

  const toggleAll = () => {
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map(item => item.id)));
    }
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const isSelected = (id: string) => selectedIds.has(id);

  const selectedItems = items.filter(item => selectedIds.has(item.id));

  return {
    selectedIds,
    selectedCount: selectedIds.size,
    selectedItems,
    toggleSelection,
    toggleAll,
    clearSelection,
    isSelected,
    isAllSelected: selectedIds.size === items.length && items.length > 0,
  };
}
