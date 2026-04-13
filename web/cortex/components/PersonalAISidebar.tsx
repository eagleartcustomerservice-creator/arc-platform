'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useCortexChat } from '../hooks/useCortexChat';
import { useAIChat } from '@/lib/personalAI/useAIChat';
import { MessageBubble } from './MessageBubble';
import { CommandPalette } from './CommandPalette';

type Tab = 'canvas' | 'calendar' | 'storyboard' | 'finance' | 'routine' | 'notes' | 'contacts' | 'email';

interface Chip { label: string; message: string; }

const TAB_CHIPS: Record<Tab, Chip[]> = {
  canvas:     [{ label: '📝 New note', message: 'Create a new note' }, { label: '📅 Create event', message: 'Create a calendar event for me' }, { label: '💰 Log expense', message: 'Log an expense for me' }],
  calendar:   [{ label: '📅 Create event', message: 'Create a calendar event for me' }, { label: '🗑 Delete event', message: 'Delete a calendar event for me' }, { label: '📋 Add block', message: 'Add a time block to my routine' }],
  storyboard: [{ label: '📝 New note', message: 'Create a new note' }, { label: '📅 Create event', message: 'Create a calendar event for me' }],
  finance:    [{ label: '💰 Log expense', message: 'Log an expense for me' }, { label: '📊 Update budget', message: 'Update a budget category for me' }],
  routine:    [{ label: '✓ Mark habit done', message: 'Mark a habit as done for today' }, { label: '➕ Add block', message: 'Add a time block to my routine' }],
  notes:      [{ label: '📝 New note', message: 'Create a new note' }, { label: '📌 Pin note', message: 'Pin one of my notes' }, { label: '🔍 Search notes', message: 'Search my notes' }],
  contacts:   [{ label: '👤 Add contact', message: 'Add a new contact' }],
  email:      [{ label: '✉️ Compose email', message: 'Compose a new email' }, { label: '↩ Reply to email', message: 'Reply to an email' }, { label: '🗑 Trash thread', message: 'Move an email thread to trash' }],
};

const ALL_ACTIONS: Chip[] = [
  { label: '📅 Create event', message: 'Create a calendar event for me' },
  { label: '🗑 Delete event', message: 'Delete a calendar event for me' },
  { label: '💰 Log expense', message: 'Log an expense for me' },
  { label: '📊 Update budget', message: 'Update a budget category for me' },
  { label: '✓ Mark habit done', message: 'Mark a habit as done for today' },
  { label: '📋 Add block', message: 'Add a time block to my routine' },
  { label: '✉️ Send email', message: 'Compose a new email' },
  { label: '↩ Reply email', message: 'Reply to an email' },
  { label: '🗑 Trash thread', message: 'Move an email thread to trash' },
  { label: '👤 Add contact', message: 'Add a new contact' },
  { label: '📝 New note', message: 'Create a new note' },
  { label: '📌 Pin note', message: 'Pin one of my notes' },
  { label: '✏️ Edit note', message: 'Update one of my notes' },
  { label: '🗑 Delete note', message: 'Delete one of my notes' },
];

interface Props { activeTab: Tab; unreadEmailCount?: number; }

export function PersonalAISidebar({ activeTab, unreadEmailCount = 0 }: Props) {
  const {
    messages, isStreaming, currentStream,
    sendMessage, confirmAction, cancelAction, newChat,
  } = useCortexChat();
  const { alerts, dismissAlert, triggerScan } = useAIChat();
  const [showGrid, setShowGrid] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, currentStream]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); setShowPalette(true); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const visibleAlerts = alerts.filter((a) => !a.dismissed && (a.severity === 'warn' || a.severity === 'critical'));
  const primaryChips = TAB_CHIPS[activeTab] ?? [];
  const crossChips: Chip[] = [];
  if (unreadEmailCount > 0) crossChips.push({ label: `✉ ${unreadEmailCount} unread`, message: 'Summarize my unread emails' });

  const handleChip = (chip: Chip) => {
    sendMessage(chip.message);
    setShowGrid(false);
  };

  const handleSend = () => {
    const text = draft.trim();
    if (!text || isStreaming) return;
    setDraft('');
    sendMessage(text);
  };

  return (
    <div className="w-[300px] shrink-0 border-l border-arc-border-1/50 flex flex-col h-full bg-[#090a0d]">
      {/* Header */}
      <div className="flex items-center justify-between px-3 h-10 border-b border-arc-border-1/50 shrink-0">
        <div className="flex items-center gap-2">
          <div className="h-1.5 w-1.5 rounded-full bg-cyan-400 shadow-[0_0_5px_#22d3ee]" />
          <span className="text-[11px] font-semibold text-arc-text-1 tracking-wide">Cortex AI</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowPalette(true)}
            className="border border-arc-border-2 rounded px-1.5 py-0.5 text-[9px] text-arc-text-3 hover:text-arc-text-1 transition-colors"
            title="Open command palette (⌘K)"
          >
            ⌘K
          </button>
          <button onClick={triggerScan} className="text-[9px] uppercase tracking-widest text-arc-text-3 hover:text-arc-text-1 transition-colors">Scan</button>
          <button onClick={newChat} className="text-[9px] uppercase tracking-widest text-arc-text-3 hover:text-arc-text-1 transition-colors">Clear</button>
        </div>
      </div>

      {/* Notifications */}
      {visibleAlerts.length > 0 && (
        <div className="shrink-0 flex flex-col gap-1 p-2 border-b border-arc-border-1/50">
          {visibleAlerts.map((alert) => (
            <div
              key={alert.id}
              className={[
                'flex items-start justify-between gap-2 rounded px-2 py-1.5 text-[10px]',
                alert.severity === 'critical'
                  ? 'border border-red-500/30 bg-red-950/40 text-red-300'
                  : 'border border-yellow-500/30 bg-yellow-950/40 text-yellow-200',
              ].join(' ')}
            >
              <span>{alert.message}</span>
              <button onClick={() => dismissAlert(alert.id)} className="shrink-0 opacity-60 hover:opacity-100 text-[9px]" aria-label={`dismiss alert: ${alert.message}`}>✕</button>
            </div>
          ))}
        </div>
      )}

      {/* Action chips */}
      <div className="shrink-0 p-2 border-b border-arc-border-1/50">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[8px] uppercase tracking-widest text-arc-text-3">Actions</span>
          <button
            onClick={() => setShowGrid((v) => !v)}
            className="text-[8px] text-arc-text-3 hover:text-arc-text-1 transition-colors"
          >
            {showGrid ? 'Hide ↑' : 'All actions ↓'}
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[...primaryChips, ...crossChips].map((chip) => (
            <button
              key={chip.label}
              onClick={() => handleChip(chip)}
              className="rounded-full border border-arc-border-2 bg-arc-bg-3 px-2.5 py-1 text-[9px] text-arc-text-2 hover:text-arc-text-1 hover:border-cyan-500/30 transition-colors"
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* All actions grid */}
        {showGrid && (
          <div className="mt-2 pt-2 border-t border-arc-border-1/50">
            <div className="text-[8px] uppercase tracking-widest text-arc-text-3 mb-1.5">All Actions</div>
            <div className="flex flex-wrap gap-1">
              {ALL_ACTIONS.map((chip) => (
                <button
                  key={chip.label}
                  onClick={() => handleChip(chip)}
                  className="rounded border border-arc-border-2 bg-arc-bg-3 px-2 py-0.5 text-[8px] text-arc-text-3 hover:text-arc-text-1 hover:border-cyan-500/30 transition-colors"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Chat thread */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-2 min-h-0">
        {messages.length === 0 && !isStreaming && (
          <p className="text-[11px] text-arc-text-3 text-center mt-8">Ask anything or tap an action above.</p>
        )}
        {messages.map((msg) => (
          <MessageBubble
            key={msg.id}
            message={msg}
            onConfirmAction={confirmAction}
            onCancelAction={cancelAction}
          />
        ))}
        {isStreaming && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-[#0d0f14] border border-[#1a2030]/50 px-4 py-3 text-arc-text-1">
              {currentStream ? (
                <p className="text-sm leading-relaxed whitespace-pre-wrap">
                  {currentStream}<span className="inline-block h-4 w-0.5 animate-pulse bg-cyan-400 ml-0.5" />
                </p>
              ) : (
                <div className="flex items-center gap-1.5 py-1">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-cyan-400 [animation-delay:0ms]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-cyan-400 [animation-delay:150ms]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-cyan-400 [animation-delay:300ms]" />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="shrink-0 border-t border-arc-border-1/50 p-2">
        <div className="flex gap-2">
          <textarea
            aria-label="Message Cortex AI"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
            placeholder="Ask Cortex anything…"
            rows={2}
            disabled={isStreaming}
            className="flex-1 resize-none rounded border border-arc-border-2 bg-arc-bg-3 px-2 py-1.5 text-[11px] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-cyan-500/40 transition-colors disabled:opacity-50"
          />
          <button
            onClick={handleSend}
            disabled={isStreaming || !draft.trim()}
            className="self-end px-3 py-1.5 rounded text-[10px] bg-cyan-900/40 text-cyan-300 border border-cyan-500/20 hover:bg-cyan-900/60 transition-colors disabled:opacity-40"
          >
            Send
          </button>
        </div>
      </div>

      {/* ⌘K Command Palette */}
      {showPalette && (
        <CommandPalette
          onSelect={(message) => { sendMessage(message); setShowPalette(false); }}
          onClose={() => setShowPalette(false)}
        />
      )}
    </div>
  );
}
