'use client';

import { useState, useRef, useEffect, useCallback } from 'react';

export interface SelectMenuProps {
  onSelectSubject: () => void;
  onSelectBackground: () => void;
  onSelectForeground: () => void;
  onSelectSky: () => void;
  onSelectColor: () => void;
  onSelectAll: () => void;
  onDeselect: () => void;
  onInvertSelection: () => void;
  disabled?: boolean;
}

export function SelectMenu(props: SelectMenuProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  const handleItem = useCallback((fn: () => void) => {
    return () => {
      setOpen(false);
      fn();
    };
  }, []);

  const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
  const mod = isMac ? '\u2318' : 'Ctrl+';

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        className="flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium text-arc-text-2 hover:bg-arc-bg-2 disabled:opacity-40"
        onClick={() => setOpen((v) => !v)}
        disabled={props.disabled}
      >
        Select
        <svg className="h-3 w-3" viewBox="0 0 12 12" fill="none">
          <path d="M3 5l3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 min-w-[220px] rounded-md border border-arc-border-1 bg-arc-bg-1 py-1 shadow-lg">
          <MenuItem label="Select Subject" shortcut="Alt+S" onClick={handleItem(props.onSelectSubject)} />
          <MenuItem label="Select Background" shortcut="Shift+Alt+S" onClick={handleItem(props.onSelectBackground)} />
          <MenuItem label="Select Foreground" shortcut="Alt+F" onClick={handleItem(props.onSelectForeground)} />
          <MenuItem label="Select Sky" shortcut="Alt+K" onClick={handleItem(props.onSelectSky)} />
          <MenuItem label="Select Color\u2026" shortcut="Alt+C" onClick={handleItem(props.onSelectColor)} />
          <div className="my-1 border-t border-arc-border-1" />
          <MenuItem label="Select All" shortcut={`${mod}A`} onClick={handleItem(props.onSelectAll)} />
          <MenuItem label="Deselect" shortcut={`${mod}D`} onClick={handleItem(props.onDeselect)} />
          <MenuItem label="Invert Selection" shortcut={`${mod}Shift+I`} onClick={handleItem(props.onInvertSelection)} />
        </div>
      )}
    </div>
  );
}

function MenuItem(props: { label: string; shortcut?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="flex w-full items-center justify-between px-3 py-1.5 text-xs text-arc-text-2 hover:bg-arc-bg-2"
      onClick={props.onClick}
    >
      <span>{props.label}</span>
      {props.shortcut && (
        <span className="ml-4 text-[10px] text-arc-text-3">{props.shortcut}</span>
      )}
    </button>
  );
}
