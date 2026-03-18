'use client';

import { useState } from 'react';

interface PanelWrapperProps {
  title: string;
  active?: boolean;
  children: React.ReactNode;
}

export function PanelWrapper({ title, active, children }: PanelWrapperProps) {
  const [open, setOpen] = useState(true);

  return (
    <div className="px-3 py-3">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between mb-2"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-arc-text-2">
            {title}
          </span>
          {active && (
            <span className="h-1.5 w-1.5 rounded-full bg-arc-gold-1" />
          )}
        </div>
        <svg
          className={`h-3.5 w-3.5 text-arc-text-3 transition-transform ${open ? 'rotate-0' : '-rotate-90'}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && <div className="space-y-3">{children}</div>}
    </div>
  );
}
