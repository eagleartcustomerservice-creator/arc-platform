'use client';

import React, { useEffect, useRef, useState } from 'react';

interface Action { label: string; message: string; }

const ALL_ACTIONS: Action[] = [
  { label: '📅 Create event', message: 'Create a calendar event for me' },
  { label: '🗑 Delete event', message: 'Delete a calendar event for me' },
  { label: '📋 Add block', message: 'Add a time block to my routine' },
  { label: '💰 Log expense', message: 'Log an expense for me' },
  { label: '📊 Update budget', message: 'Update a budget category for me' },
  { label: '✓ Mark habit done', message: 'Mark a habit as done for today' },
  { label: '✉️ Send email', message: 'Compose a new email' },
  { label: '↩ Reply to email', message: 'Reply to an email' },
  { label: '🗑 Trash thread', message: 'Move an email thread to trash' },
  { label: '👤 Add contact', message: 'Add a new contact' },
  { label: '📝 New note', message: 'Create a new note' },
  { label: '📌 Pin note', message: 'Pin one of my notes' },
  { label: '✏️ Update note', message: 'Update one of my notes' },
  { label: '🗑 Delete note', message: 'Delete one of my notes' },
];

interface Props {
  onSelect: (message: string) => void;
  onClose: () => void;
}

export function CommandPalette({ onSelect, onClose }: Props) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const filtered = query.trim()
    ? ALL_ACTIONS.filter((a) =>
        a.label.toLowerCase().includes(query.toLowerCase()) ||
        a.message.toLowerCase().includes(query.toLowerCase())
      )
    : ALL_ACTIONS;

  return (
    <div
      className="absolute inset-0 z-50 flex items-start justify-center pt-8 bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-72 rounded-xl border border-arc-border-1 bg-[#0e0f14] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3 pt-3 pb-2 border-b border-arc-border-1/50">
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
            placeholder="Search actions…"
            className="w-full bg-transparent text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none"
          />
        </div>
        <div className="max-h-64 overflow-y-auto py-1">
          {filtered.length === 0 && (
            <p className="px-3 py-2 text-[11px] text-arc-text-3">No matching actions.</p>
          )}
          {filtered.map((action) => (
            <button
              key={action.label}
              onClick={() => onSelect(action.message)}
              className="w-full text-left px-3 py-2 text-[11px] text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1 transition-colors flex items-center gap-2"
            >
              <span>{action.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
