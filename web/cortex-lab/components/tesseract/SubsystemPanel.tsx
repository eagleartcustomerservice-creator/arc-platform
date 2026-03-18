'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { api } from '@arc/shared/lib/api-client';
import { SUBSYSTEMS } from '../../lib/tesseract/types';

interface SubsystemPanelProps {
  vertexIndex: number;
  anchorX: number;
  anchorY: number;
  containerRect: DOMRect;
  onClose: () => void;
}

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

export function SubsystemPanel({ vertexIndex, anchorX, anchorY, containerRect, onClose }: SubsystemPanelProps) {
  const sub = SUBSYSTEMS[vertexIndex];
  const [stats, setStats] = useState<Record<string, number | string> | null>(null);
  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const chatRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Fetch stats on mount
  useEffect(() => {
    let cancelled = false;
    api.cortex.subsystemStatus(sub.slug)
      .then(data => {
        if (!cancelled && data?.stats) setStats(data.stats);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [sub.slug]);

  // Scroll chat to bottom
  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    if (!text || streaming) return;
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: text }]);
    setStreaming(true);

    try {
      const result = await api.cortex.chat(`[${sub.name}] ${text}`);
      setMessages(prev => [...prev, { role: 'assistant', content: result?.response ?? 'No response' }]);
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', content: 'Failed to reach Cortex.' }]);
    } finally {
      setStreaming(false);
    }
  }, [input, streaming, sub.name]);

  // Position: clamp within container bounds
  const panelW = 280;
  const maxPanelH = Math.min(380, containerRect.height - 16);
  let left = anchorX + 20;
  let top = anchorY - maxPanelH / 2;
  if (left + panelW > containerRect.width) left = anchorX - panelW - 20;
  if (left < 8) left = 8;
  if (top < 8) top = 8;
  if (top + maxPanelH > containerRect.height - 8) top = containerRect.height - maxPanelH - 8;

  return (
    <div
      ref={panelRef}
      className="absolute z-50"
      style={{ left, top, width: panelW, maxHeight: maxPanelH, animation: 'fadeZoomIn 200ms ease-out' }}
    >
      <style>{`
        @keyframes fadeZoomIn {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }
      `}</style>
      <div className="rounded-[10px] border border-arc-gold-border/25 bg-[rgba(12,12,12,0.97)] shadow-2xl overflow-hidden" style={{ maxHeight: maxPanelH, overflowY: 'auto' }}>
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-arc-gold-border/15">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-arc-gold-1/80 shadow-[0_0_8px_rgba(214,177,94,0.4)]" />
            <span className="text-[13px] font-semibold text-arc-gold-2">{sub.name}</span>
          </div>
          <button onClick={onClose} className="text-arc-text-3 hover:text-arc-text-1 text-sm px-1 transition-colors">&#x2715;</button>
        </div>

        {/* Stats */}
        <div className="px-4 py-3 border-b border-arc-gold-border/10">
          {loading ? (
            <div className="text-[11px] text-arc-text-3 text-center py-4">Loading...</div>
          ) : stats ? (
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(stats).slice(0, 4).map(([key, val]) => (
                <div key={key} className="rounded-md bg-arc-gold-dim/[0.06] p-2 text-center">
                  <div className="text-lg font-bold text-arc-gold-2">{val}</div>
                  <div className="text-[9px] text-arc-text-3 uppercase tracking-wide">{key.replace(/_/g, ' ')}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[11px] text-arc-text-3 text-center py-2">
              <span className="inline-block px-2 py-0.5 rounded bg-arc-bg-2 border border-arc-border-1 text-[10px]">Live data unavailable</span>
            </div>
          )}
        </div>

        {/* Mini chat */}
        <div className="px-4 py-3">
          <div className="text-[10px] text-arc-text-3 uppercase tracking-wide mb-2">Ask Cortex about {sub.name}</div>
          <div ref={chatRef} className="max-h-[120px] overflow-y-auto space-y-2 mb-2">
            {messages.map((m, i) => (
              <div key={i}>
                <div className={`text-[10px] mb-0.5 ${m.role === 'user' ? 'text-arc-text-3' : 'text-arc-gold-1'}`}>
                  {m.role === 'user' ? 'You' : 'Cortex'}
                </div>
                <div className={`text-[11px] px-2.5 py-1.5 rounded-md ${
                  m.role === 'user'
                    ? 'bg-arc-gold-dim/[0.08] text-arc-text-2 rounded-tl-sm'
                    : 'bg-arc-bg-2/50 text-arc-text-1 rounded-tl-sm'
                }`}>
                  {m.content}
                </div>
              </div>
            ))}
            {streaming && (
              <div className="text-[11px] text-arc-text-3 animate-pulse">Thinking...</div>
            )}
          </div>
          <div className="flex gap-1.5">
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && sendMessage()}
              placeholder={`Ask about ${sub.slug}...`}
              className="flex-1 bg-[rgba(30,30,30,0.8)] border border-arc-gold-border/15 rounded-md px-2.5 py-1.5 text-[11px] text-arc-text-2 outline-none placeholder:text-arc-text-3/50 focus:border-arc-gold-border/40 transition-colors"
            />
            <button
              onClick={sendMessage}
              disabled={streaming || !input.trim()}
              className="bg-arc-gold-dim/20 border border-arc-gold-border/30 rounded-md px-2.5 text-arc-gold-1 text-[11px] hover:bg-arc-gold-dim/40 disabled:opacity-30 transition-colors"
            >&rarr;</button>
          </div>
        </div>
      </div>
    </div>
  );
}
