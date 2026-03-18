'use client';

import type { ReactNode } from 'react';

/**
 * ARC SideNav — Navigation items for the left rail
 *
 * Icons + labels, collapsible-aware. Active state uses gold-dim background.
 */

export interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  /** Mark as active (will be gold-highlighted) */
  active?: boolean;
  /** Optional badge count */
  badge?: number;
}

export interface SideNavProps {
  items: NavItem[];
  /** Current pathname for auto-active detection */
  currentPath?: string;
}

export function SideNav({ items, currentPath }: SideNavProps) {
  return (
    <div className="space-y-0.5">
      {items.map((item) => {
        const isActive = item.active ?? currentPath === item.href;

        return (
          <a
            key={item.href}
            href={item.href}
            className={[
              'flex items-center gap-3 px-3 py-2 rounded-[var(--arc-radius-button)] text-sm font-medium',
              'transition-all duration-[var(--arc-transition-fast)]',
              isActive
                ? 'bg-arc-gold-dim text-arc-gold-1'
                : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1',
            ].join(' ')}
          >
            <span className={`w-5 h-5 shrink-0 ${isActive ? 'text-arc-gold-1' : 'text-arc-text-3'}`}>
              {item.icon}
            </span>
            <span className="truncate">{item.label}</span>
            {item.badge !== undefined && item.badge > 0 && (
              <span className="ml-auto text-[0.625rem] font-semibold bg-arc-gold-1 text-arc-black px-1.5 py-0.5 rounded-full min-w-[1.25rem] text-center">
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            )}
          </a>
        );
      })}
    </div>
  );
}

/** Section divider for nav groups */
export function NavSection({ label }: { label: string }) {
  return (
    <div className="px-3 pt-5 pb-1.5">
      <span className="text-[0.625rem] font-semibold uppercase tracking-[0.1em] text-arc-text-3">
        {label}
      </span>
    </div>
  );
}

export default SideNav;
