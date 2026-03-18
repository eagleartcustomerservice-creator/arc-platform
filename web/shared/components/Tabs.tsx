'use client';

import { useState, useRef, useEffect, useId, type ReactNode, type KeyboardEvent } from 'react';

/**
 * ARC Tabs — Gold-accented tab strip on dark backgrounds
 *
 * Features:
 *   - Animated gold underline on selected tab
 *   - WCAG compliant keyboard navigation (Arrow Left/Right)
 *   - Supports controlled + uncontrolled modes
 *   - Variant: underline (default) | pills
 */

export interface TabItem {
  id: string;
  label: string;
  /** Optional icon rendered before label */
  icon?: ReactNode;
  disabled?: boolean;
  /** Optional badge count */
  badge?: number;
}

export interface TabsProps {
  tabs: TabItem[];
  /** Controlled value */
  value?: string;
  /** Default tab (uncontrolled) */
  defaultValue?: string;
  onChange?: (tabId: string) => void;
  variant?: 'underline' | 'pills';
  size?: 'sm' | 'md';
  className?: string;
}

export interface TabPanelProps {
  tabId: string;
  activeTab: string;
  children: ReactNode;
  className?: string;
}

const sizeClasses: Record<string, string> = {
  sm: 'text-[0.8125rem] px-3 py-2',
  md: 'text-sm px-4 py-2.5',
};

export function Tabs({
  tabs,
  value,
  defaultValue,
  onChange,
  variant = 'underline',
  size = 'md',
  className = '',
}: TabsProps) {
  const generatedId = useId();
  const [internalValue, setInternalValue] = useState(defaultValue || tabs[0]?.id || '');
  const activeTab = value ?? internalValue;
  const tabListRef = useRef<HTMLDivElement>(null);
  const [indicatorStyle, setIndicatorStyle] = useState<{ left: number; width: number }>({ left: 0, width: 0 });

  const handleSelect = (tabId: string) => {
    if (!value) setInternalValue(tabId);
    onChange?.(tabId);
  };

  // Keyboard navigation (Arrow Left/Right + Home/End)
  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const enabledTabs = tabs.filter((t) => !t.disabled);
    const currentEnabledIndex = enabledTabs.findIndex((t) => t.id === tabs[index].id);

    let targetIndex = -1;

    switch (e.key) {
      case 'ArrowRight':
        targetIndex = (currentEnabledIndex + 1) % enabledTabs.length;
        break;
      case 'ArrowLeft':
        targetIndex = (currentEnabledIndex - 1 + enabledTabs.length) % enabledTabs.length;
        break;
      case 'Home':
        targetIndex = 0;
        break;
      case 'End':
        targetIndex = enabledTabs.length - 1;
        break;
      default:
        return;
    }

    e.preventDefault();
    const targetTab = enabledTabs[targetIndex];
    if (targetTab) {
      handleSelect(targetTab.id);
      // Focus the button
      const btn = tabListRef.current?.querySelector(`[data-tab-id="${targetTab.id}"]`) as HTMLButtonElement;
      btn?.focus();
    }
  };

  // Animated underline indicator
  useEffect(() => {
    if (variant !== 'underline' || !tabListRef.current) return;
    const activeBtn = tabListRef.current.querySelector(`[data-tab-id="${activeTab}"]`) as HTMLElement;
    if (activeBtn) {
      const listRect = tabListRef.current.getBoundingClientRect();
      const btnRect = activeBtn.getBoundingClientRect();
      setIndicatorStyle({
        left: btnRect.left - listRect.left,
        width: btnRect.width,
      });
    }
  }, [activeTab, variant, tabs]);

  if (variant === 'pills') {
    return (
      <div
        ref={tabListRef}
        role="tablist"
        aria-label="Tab navigation"
        className={`inline-flex gap-1 p-1 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] ${className}`}
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            role="tab"
            id={`${generatedId}-tab-${tab.id}`}
            aria-selected={activeTab === tab.id}
            aria-controls={`${generatedId}-panel-${tab.id}`}
            aria-disabled={tab.disabled}
            tabIndex={activeTab === tab.id ? 0 : -1}
            data-tab-id={tab.id}
            disabled={tab.disabled}
            onClick={() => handleSelect(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={[
              'inline-flex items-center gap-1.5 font-medium rounded-[var(--arc-radius-small)]',
              'transition-all duration-[var(--arc-transition-fast)]',
              'focus-visible:outline-2 focus-visible:outline-arc-gold-1 focus-visible:outline-offset-1',
              'disabled:opacity-40 disabled:cursor-not-allowed',
              sizeClasses[size],
              activeTab === tab.id
                ? 'bg-arc-bg-3 text-arc-gold-1 shadow-[var(--arc-shadow-card)]'
                : 'text-arc-text-3 hover:text-arc-text-1',
            ].join(' ')}
          >
            {tab.icon}
            {tab.label}
            {tab.badge !== undefined && (
              <span className={[
                'ml-1 min-w-[1.25rem] h-5 px-1.5 text-[0.6875rem] font-semibold rounded-full',
                'inline-flex items-center justify-center',
                activeTab === tab.id
                  ? 'bg-arc-gold-dim text-arc-gold-1'
                  : 'bg-arc-bg-3 text-arc-text-3',
              ].join(' ')}>
                {tab.badge}
              </span>
            )}
          </button>
        ))}
      </div>
    );
  }

  // Underline variant (default)
  return (
    <div className={`relative ${className}`}>
      <div
        ref={tabListRef}
        role="tablist"
        aria-label="Tab navigation"
        className="flex gap-0 border-b border-arc-border-1"
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            role="tab"
            id={`${generatedId}-tab-${tab.id}`}
            aria-selected={activeTab === tab.id}
            aria-controls={`${generatedId}-panel-${tab.id}`}
            aria-disabled={tab.disabled}
            tabIndex={activeTab === tab.id ? 0 : -1}
            data-tab-id={tab.id}
            disabled={tab.disabled}
            onClick={() => handleSelect(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={[
              'relative inline-flex items-center gap-1.5 font-medium -mb-px',
              'transition-colors duration-[var(--arc-transition-fast)]',
              'focus-visible:outline-2 focus-visible:outline-arc-gold-1 focus-visible:outline-offset-2',
              'disabled:opacity-40 disabled:cursor-not-allowed',
              sizeClasses[size],
              activeTab === tab.id
                ? 'text-arc-gold-1'
                : 'text-arc-text-3 hover:text-arc-text-1',
            ].join(' ')}
          >
            {tab.icon}
            {tab.label}
            {tab.badge !== undefined && (
              <span className={[
                'ml-1 min-w-[1.25rem] h-5 px-1.5 text-[0.6875rem] font-semibold rounded-full',
                'inline-flex items-center justify-center',
                activeTab === tab.id
                  ? 'bg-arc-gold-dim text-arc-gold-1'
                  : 'bg-arc-bg-3 text-arc-text-3',
              ].join(' ')}>
                {tab.badge}
              </span>
            )}
          </button>
        ))}
      </div>
      {/* Animated gold indicator */}
      <div
        className="absolute bottom-0 h-[2px] bg-arc-gold-1 transition-all duration-[var(--arc-transition-base)]"
        style={{ left: indicatorStyle.left, width: indicatorStyle.width }}
        aria-hidden="true"
      />
    </div>
  );
}

export function TabPanel({ tabId, activeTab, children, className = '' }: TabPanelProps) {
  if (tabId !== activeTab) return null;

  return (
    <div
      role="tabpanel"
      aria-labelledby={`tab-${tabId}`}
      tabIndex={0}
      className={className}
    >
      {children}
    </div>
  );
}

export default Tabs;
