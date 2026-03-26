'use client';

import { useState, useRef, useEffect } from 'react';
import type { ZoneConfig } from '../../lib/multiZoneCanvas';

interface ZoneActionsProps {
  zones: ZoneConfig[];
  activeZone: string;
  onApplyToAll: () => void;
  onCopyToZone: (targetId: string) => void;
}

export function ZoneActions({
  zones,
  activeZone,
  onApplyToAll,
  onCopyToZone,
}: ZoneActionsProps) {
  // Don't render if single zone
  if (zones.length <= 1) return null;

  const otherZones = zones.filter((z) => z.panelId !== activeZone);

  return (
    <div className="flex items-center gap-2">
      {/* Apply to All */}
      <button
        type="button"
        onClick={onApplyToAll}
        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-arc-border-2 text-arc-text-2 hover:border-[#f77f00] hover:text-[#f77f00] transition-colors whitespace-nowrap"
      >
        Apply to All Zones
      </button>

      {/* Copy to... dropdown */}
      {otherZones.length > 0 && (
        <CopyToDropdown
          zones={otherZones}
          onCopyToZone={onCopyToZone}
        />
      )}
    </div>
  );
}

// Dropdown sub-component
function CopyToDropdown({
  zones,
  onCopyToZone,
}: {
  zones: ZoneConfig[];
  onCopyToZone: (targetId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-arc-border-2 text-arc-text-2 hover:border-[#f77f00] hover:text-[#f77f00] transition-colors whitespace-nowrap"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        Copy to&hellip;
        <svg
          className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`}
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
        >
          <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 mt-1 min-w-[140px] rounded-lg border border-arc-border-1 bg-arc-bg-2 shadow-xl z-50 py-1 overflow-hidden"
        >
          {zones.map((zone) => (
            <button
              key={zone.panelId}
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => {
                onCopyToZone(zone.panelId);
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 text-xs text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1 transition-colors"
            >
              {zone.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
