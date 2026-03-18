'use client';

/**
 * Admin Header Component
 *
 * Top navigation bar with search, notifications, and user menu
 */

import { GlobalSearch } from './GlobalSearch';
import { NotificationCenter } from './NotificationCenter';

export function AdminHeader() {
  return (
    <header className="bg-arc-bg-2 border-b border-arc-border-1 sticky top-0 z-30">
      <div className="px-6 py-4">
        <div className="flex items-center justify-between">
          {/* Left: Title or breadcrumb */}
          <div>
            <h2 className="text-2xl font-bold text-arc-text-1">Admin Portal</h2>
          </div>

          {/* Right: Search, Notifications, User */}
          <div className="flex items-center gap-4">
            {/* Global Search */}
            <GlobalSearch />

            {/* Notifications */}
            <NotificationCenter />

            {/* Quick Actions */}
            <div className="h-8 w-px bg-arc-bg-3" />

            <button
              onClick={() => alert('Quick action: New certification (TODO)')}
              className="px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium text-sm transition-colors"
            >
              + New
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
