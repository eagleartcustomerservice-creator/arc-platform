'use client';

import { useState, useMemo } from 'react';
import type { ChatSession } from '../hooks/useCortexChat';

interface SessionSidebarProps {
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSelect: (sessionId: string) => void;
  onNewChat: () => void;
  onDelete: (sessionId: string) => void;
}

function groupSessions(sessions: ChatSession[]) {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86_400_000;

  const groups: { label: string; items: ChatSession[] }[] = [
    { label: 'Today', items: [] },
    { label: 'Yesterday', items: [] },
    { label: 'Older', items: [] },
  ];

  for (const s of sessions) {
    const t = new Date(s.last_message_at || s.last_active || s.created_at).getTime();
    if (t >= todayStart) groups[0].items.push(s);
    else if (t >= yesterdayStart) groups[1].items.push(s);
    else groups[2].items.push(s);
  }

  return groups.filter((g) => g.items.length > 0);
}

export function SessionSidebar({ sessions, activeSessionId, onSelect, onNewChat, onDelete }: SessionSidebarProps) {
  const [collapsed, setCollapsed] = useState(true);
  const groups = useMemo(() => groupSessions(sessions), [sessions]);

  if (collapsed) {
    return (
      <div className="flex w-10 shrink-0 flex-col items-center border-r border-arc-border-1/50 bg-[#0E0F14]/60 backdrop-blur-xl py-3 relative z-30">
        <button
          onClick={() => setCollapsed(false)}
          className="rounded p-1.5 text-arc-text-3 hover:bg-arc-bg-3 hover:text-arc-text-1"
          aria-label="Expand sidebar"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 18l6-6-6-6" /></svg>
        </button>
      </div>
    );
  }

  return (
    <div className="flex w-64 shrink-0 flex-col border-r border-arc-border-1/50 bg-[#0E0F14]/60 backdrop-blur-xl relative z-30">
      {/* Header */}
      <div className="flex h-12 items-center justify-between border-b border-arc-border-1 px-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">Sessions</span>
        <button
          onClick={() => setCollapsed(true)}
          className="rounded p-1 text-arc-text-3 hover:bg-arc-bg-3 hover:text-arc-text-1"
          aria-label="Collapse sidebar"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
      </div>

      {/* New Chat button */}
      <div className="px-3 py-2">
        <button
          onClick={onNewChat}
          className="flex w-full items-center gap-2 rounded-lg border border-arc-border-2 px-3 py-2 text-sm text-arc-text-2 transition-colors hover:bg-arc-bg-3 hover:text-arc-text-1"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14" /></svg>
          New Chat
        </button>
      </div>

      {/* Session list */}
      <nav className="flex-1 overflow-y-auto px-2 py-1" aria-label="Chat sessions">
        {groups.map((group) => (
          <div key={group.label} className="mb-3">
            <h3 className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
              {group.label}
            </h3>
            <ul role="list" className="space-y-0.5">
              {group.items.map((session) => {
                const isActive = session.session_id === activeSessionId;
                return (
                  <li key={session.session_id} className="group relative">
                    <button
                      onClick={() => onSelect(session.session_id)}
                      className={[
                        'block w-full truncate rounded-lg px-3 py-2 text-left text-sm transition-colors',
                        isActive
                          ? 'bg-cyan-500/10 text-cyan-400'
                          : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1',
                      ].join(' ')}
                    >
                      {session.preview || 'New conversation'}
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); onDelete(session.session_id); }}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-arc-text-3 opacity-0 transition-opacity hover:bg-arc-bg-3 hover:text-red-400 group-hover:opacity-100"
                      aria-label="Delete session"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {sessions.length === 0 && (
          <p className="px-2 py-4 text-center text-xs text-arc-text-3">No conversations yet</p>
        )}
      </nav>
    </div>
  );
}
