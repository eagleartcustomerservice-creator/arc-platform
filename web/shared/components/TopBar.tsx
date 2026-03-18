'use client';

import type { ReactNode } from 'react';

/**
 * ARC TopBar — Search + notifications + profile + environment badge
 *
 * Sits inside the AppShell header slot. Glassmorphism on dark.
 */

export interface TopBarProps {
  /** Page title or breadcrumb area */
  title?: string;
  /** Right-side actions */
  actions?: ReactNode;
  /** User display name */
  userName?: string;
  /** User avatar URL */
  avatarUrl?: string;
  /** Environment badge: 'production' | 'staging' | 'development' */
  environment?: string;
  /** Search handler */
  onSearch?: (query: string) => void;
}

export function TopBar({ title, actions, userName, environment, onSearch }: TopBarProps) {
  return (
    <div className="flex items-center justify-between w-full gap-4">
      {/* Left: title / breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        {title && (
          <h1 className="text-sm font-medium text-arc-text-2 truncate">{title}</h1>
        )}
      </div>

      {/* Center: search (optional) */}
      {onSearch && (
        <div className="hidden md:flex flex-1 max-w-md">
          <div className="relative w-full">
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-arc-text-3"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              placeholder="Search..."
              className="w-full pl-10 pr-4 py-1.5 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none transition-colors"
              onChange={(e) => onSearch(e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Right: actions + profile */}
      <div className="flex items-center gap-3 shrink-0">
        {environment && environment !== 'production' && (
          <span className={[
            'text-[0.625rem] font-bold uppercase tracking-widest px-2 py-0.5 rounded-[var(--arc-radius-small)]',
            environment === 'staging'
              ? 'bg-arc-warning-dim text-arc-warning'
              : 'bg-arc-info-dim text-arc-info',
          ].join(' ')}>
            {environment}
          </span>
        )}

        {actions}

        {userName && (
          <div className="flex items-center gap-2 pl-3 border-l border-arc-border-1">
            <div className="w-7 h-7 rounded-full bg-arc-bg-3 border border-arc-border-2 flex items-center justify-center">
              <span className="text-[0.6875rem] font-semibold text-arc-text-2">
                {userName.charAt(0).toUpperCase()}
              </span>
            </div>
            <span className="text-[0.8125rem] text-arc-text-2 hidden sm:block">{userName}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default TopBar;
